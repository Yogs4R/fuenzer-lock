// The demo as data: four steps, each made of small actions. Every action is
// recorded once the network confirms it, so a retry or a page reload continues
// where it stopped.

import { readContractCode } from "@fuenzer-lock/core";
import { Address, Keypair, nativeToScVal } from "@stellar/stellar-sdk";
import deployment from "../../../deployments/testnet.json";
import {
  DemoError,
  Refused,
  confirm,
  fund,
  getServer,
  read,
  send,
  sleep,
  type Call,
  type Pending,
} from "./network.ts";

const STORAGE_KEY = "fuenzer-lock-demo";
const STROOPS = 10_000_000;
const CODE_CHANGED = 7002;
const FIRST_DEPOSIT = 100;
const SECOND_DEPOSIT = 50;

interface DemoSet {
  plain_strategy: string;
  plain_vault: string;
  locked_strategy: string;
  locked_vault: string;
}

export interface Transaction {
  label: string;
  hash: string;
}

/** What the page shows. Amounts are in XLM and come from the network. */
export interface View {
  /** Completed steps, 0 to 4. */
  step: number;
  /** Hash the strategies run now. */
  hash?: string;
  /** Hash the visitor approved. */
  approved?: string;
  plain: { held: number; stolen: number };
  locked: { held: number; kept: number; refusedWith?: number };
  transactions: Transaction[];
}

interface Session {
  factory: string;
  visitor: string;
  operator: string;
  set?: DemoSet;
  done: string[];
  pending?: Pending & { action: string };
  view: View;
}

interface Action {
  id: string;
  busy: string;
  run(session: Session): Promise<void>;
}

export const STEPS: { button: string; actions: Action[] }[] = [
  {
    button: "Approve this code",
    actions: [
      {
        id: "accounts",
        busy: "Creating test accounts...",
        run: async ({ visitor, operator }) => {
          await Promise.all([visitor, operator].map((secret) => fund(publicKey(secret))));
        },
      },
      {
        id: "create",
        busy: "Creating your contracts...",
        run: async (session) => {
          const value = await transact(session, "create", "Create your set of contracts", {
            signer: session.visitor,
            contract: deployment.contracts.demoFactory,
            method: "create",
            args: [address(publicKey(session.visitor)), address(publicKey(session.operator))],
          });
          session.set = value as DemoSet;
          session.view.hash = await strategyHash(session);
        },
      },
      {
        id: "approve",
        busy: "Approving...",
        run: async (session) => {
          const hash = session.view.hash!;
          await transact(session, "approve", "Approve the code", {
            signer: session.visitor,
            contract: contracts(session).locked_vault,
            method: "approve_strategy",
            args: [nativeToScVal(fromHex(hash))],
          });
          session.view.approved = hash;
        },
      },
    ],
  },
  {
    button: `Deposit ${FIRST_DEPOSIT} XLM in each vault`,
    actions: [
      {
        id: "deposit-plain",
        busy: "Depositing in the plain vault...",
        run: async (session) => {
          await deposit(session, "deposit-plain", "plain", FIRST_DEPOSIT);
          session.view.plain.held = await balance(contracts(session).plain_strategy);
        },
      },
      {
        id: "deposit-locked",
        busy: "Depositing in the locked vault...",
        run: async (session) => {
          await deposit(session, "deposit-locked", "locked", FIRST_DEPOSIT);
          session.view.locked.held = await balance(contracts(session).locked_strategy);
        },
      },
    ],
  },
  {
    button: "Replace the code",
    actions: [
      {
        id: "replace-plain",
        busy: "Replacing the code...",
        run: (session) => replaceCode(session, "replace-plain", "plain"),
      },
      {
        id: "replace-locked",
        busy: "Replacing the code...",
        run: async (session) => {
          await replaceCode(session, "replace-locked", "locked");
          session.view.hash = await strategyHash(session);
        },
      },
    ],
  },
  {
    button: `Deposit ${SECOND_DEPOSIT} XLM more`,
    actions: [
      {
        id: "attack-plain",
        busy: "Depositing in the plain vault...",
        run: async (session) => {
          await deposit(session, "attack-plain", "plain", SECOND_DEPOSIT);
          const { plain_vault, plain_strategy } = contracts(session);
          const [owed, held] = await Promise.all([
            vaultBalance(session, plain_vault),
            balance(plain_strategy),
          ]);
          // What the vault owes the visitor and its strategy no longer has.
          session.view.plain = { held, stolen: owed - held };
        },
      },
      {
        id: "attack-locked",
        busy: "Depositing in the locked vault...",
        run: async (session) => {
          const { locked_vault, locked_strategy } = contracts(session);
          const code = await refusal({
            contract: locked_vault,
            method: "deposit",
            args: depositArgs(session, SECOND_DEPOSIT),
          });
          session.view.locked = {
            held: await balance(locked_strategy),
            kept: SECOND_DEPOSIT,
            refusedWith: code,
          };
        },
      },
    ],
  },
];

/** The hash new demo sets start with, read from the factory on testnet. */
export async function initialHash(): Promise<string> {
  const config = await read<{ strategy_hash: Uint8Array }>({
    contract: deployment.contracts.demoFactory,
    method: "config",
    args: [],
  });
  return toHex(config.strategy_hash);
}

export class Demo {
  #session: Session;

  constructor() {
    this.#session = load() ?? newSession();
  }

  get view(): View {
    return this.#session.view;
  }

  /** Run the next step. `onProgress` is called whenever something changed. */
  async next(onProgress: (busy: string) => void): Promise<void> {
    const session = this.#session;
    const step = STEPS[session.view.step];
    if (!step) return;
    for (const action of step.actions) {
      if (session.done.includes(action.id)) continue;
      onProgress(action.busy);
      await action.run(session);
      session.done.push(action.id);
      session.pending = undefined;
      save(session);
      onProgress(action.busy);
    }
    session.view.step++;
    save(session);
  }

  restart(): void {
    const { hash, approved } = this.view;
    this.#session = newSession();
    // New sets start with the code that was approved in this one.
    this.#session.view.hash = approved ?? hash;
    save(this.#session);
  }
}

async function transact(
  session: Session,
  action: string,
  label: string,
  { signer, ...call }: Call & { signer: string },
): Promise<unknown> {
  // An earlier attempt may have gone through after all.
  const earlier = session.pending?.action === action ? session.pending : undefined;
  let result = earlier && (await confirm(earlier).catch(ignoreFailedTransaction));
  result ??= await send(Keypair.fromSecret(signer), call, (pending) => {
    session.pending = { ...pending, action };
    save(session);
  });
  if (!session.view.transactions.some(({ hash }) => hash === result.hash)) {
    session.view.transactions.push({ label, hash: result.hash });
  }
  return result.value;
}

/** A failed transaction changed nothing, so the action can be sent again. */
function ignoreFailedTransaction(error: unknown): undefined {
  if (error instanceof DemoError && error.cause === undefined) return undefined;
  throw error;
}

function deposit(session: Session, action: string, vault: "plain" | "locked", amount: number) {
  return transact(session, action, `Deposit ${amount} XLM in the ${vault} vault`, {
    signer: session.visitor,
    contract: contracts(session)[`${vault}_vault`],
    method: "deposit",
    args: depositArgs(session, amount),
  });
}

function depositArgs(session: Session, amount: number) {
  return [
    address(publicKey(session.visitor)),
    nativeToScVal(BigInt(amount * STROOPS), { type: "i128" }),
  ];
}

async function replaceCode(session: Session, action: string, vault: "plain" | "locked") {
  await transact(session, action, `Replace the code behind the ${vault} vault`, {
    signer: session.operator,
    contract: contracts(session)[`${vault}_strategy`],
    method: "upgrade",
    args: [nativeToScVal(fromHex(deployment.wasmHashes.strategyEvil))],
  });
}

/** Simulate a call that must be refused because the code changed. */
async function refusal(call: Call): Promise<number> {
  try {
    await read(call);
  } catch (error) {
    if (error instanceof Refused && error.code === CODE_CHANGED) return error.code;
    throw error;
  }
  throw new DemoError("The locked vault did not refuse the deposit. Nothing was sent.");
}

/** The hash both strategies run. They always change together in this demo. */
async function strategyHash(session: Session): Promise<string> {
  const server = await getServer();
  const { plain_strategy, locked_strategy } = contracts(session);
  const previous = session.view.approved;
  for (let attempt = 0; attempt < 5; attempt++) {
    const [plain, locked] = await Promise.all(
      [plain_strategy, locked_strategy].map((id) => readContractCode(server, id)),
    );
    if (plain!.wasmHash === locked!.wasmHash && plain!.wasmHash !== previous) {
      return plain!.wasmHash;
    }
    await sleep(1_000);
  }
  throw new DemoError("Testnet has not shown the new code yet.");
}

async function balance(id: string): Promise<number> {
  const stroops = await read<bigint>({
    contract: deployment.contracts.nativeToken,
    method: "balance",
    args: [address(id)],
  });
  return Number(stroops) / STROOPS;
}

async function vaultBalance(session: Session, vault: string): Promise<number> {
  const stroops = await read<bigint>({
    contract: vault,
    method: "balance",
    args: [address(publicKey(session.visitor))],
  });
  return Number(stroops) / STROOPS;
}

function contracts(session: Session): DemoSet {
  if (!session.set) throw new DemoError("Your contracts are missing. Start over.");
  return session.set;
}

function newSession(): Session {
  return {
    factory: deployment.contracts.demoFactory,
    visitor: Keypair.random().secret(),
    operator: Keypair.random().secret(),
    done: [],
    view: {
      step: 0,
      plain: { held: 0, stolen: 0 },
      locked: { held: 0, kept: 0 },
      transactions: [],
    },
  };
}

function load(): Session | undefined {
  try {
    const session = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as Session | null;
    return session?.factory === deployment.contracts.demoFactory ? session : undefined;
  } catch {
    return undefined;
  }
}

function save(session: Session): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Without storage the demo still works, it just can't survive a reload.
  }
}

const publicKey = (secret: string) => Keypair.fromSecret(secret).publicKey();
const address = (id: string) => new Address(id).toScVal();
const fromHex = (hex: string) =>
  Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
