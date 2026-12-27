// The main demo: the same deposits and the same attack on two vaults.

import { readContractCode } from "@fuenzer-lock/core";
import deployment from "../../../deployments/testnet.json" with { type: "json" };
import { MAIN_LABELS } from "./labels.ts";
import { DemoError, getServer, read, sleep } from "./network.ts";
import {
  Demo,
  STROOPS,
  address,
  contracts,
  depositArgs,
  fundAccounts,
  hashArg,
  publicKey,
  refusal,
  toHex,
  transact,
  type Progress,
  type Session,
  type Step,
} from "./runner.ts";

const FIRST_DEPOSIT = 100;
const SECOND_DEPOSIT = 50;

interface DemoSet {
  plain_strategy: string;
  plain_vault: string;
  locked_strategy: string;
  locked_vault: string;
}

/** Amounts are in XLM and come from the network. */
export interface View extends Progress {
  /** Hash the strategies run now. */
  hash?: string;
  /** Hash the visitor approved. */
  approved?: string;
  plain: { held: number; stolen: number };
  locked: { held: number; kept: number; refusedWith?: number };
}

type DemoSession = Session<View, DemoSet>;

const steps: Step<View, DemoSet>[] = [
  {
    button: "Approve this code",
    actions: [
      fundAccounts,
      {
        id: "create",
        busy: "Creating your contracts...",
        run: async (session) => {
          const value = await transact(session, "create", MAIN_LABELS.create, {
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
          await transact(session, "approve", MAIN_LABELS.approve, {
            signer: session.visitor,
            contract: contracts(session).locked_vault,
            method: "approve_strategy",
            args: [hashArg(hash)],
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
          await deposit(session, "deposit-plain", "plain", FIRST_DEPOSIT, MAIN_LABELS.depositPlain);
          session.view.plain.held = await balance(contracts(session).plain_strategy);
        },
      },
      {
        id: "deposit-locked",
        busy: "Depositing in the locked vault...",
        run: async (session) => {
          await deposit(
            session,
            "deposit-locked",
            "locked",
            FIRST_DEPOSIT,
            MAIN_LABELS.depositLocked,
          );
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
          await deposit(session, "attack-plain", "plain", SECOND_DEPOSIT, MAIN_LABELS.attackPlain);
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

export const createDemo = () =>
  new Demo<View, DemoSet>({
    storageKey: "fuenzer-lock-demo",
    contract: deployment.contracts.demoFactory,
    steps,
    emptyView: () => ({
      step: 0,
      plain: { held: 0, stolen: 0 },
      locked: { held: 0, kept: 0 },
      transactions: [],
    }),
    prepare: async (view) => {
      view.hash ??= await configuredHash(deployment.contracts.demoFactory);
    },
  });

/** The hash new sets start with, read from the contract that creates them. */
export async function configuredHash(contract: string): Promise<string> {
  const config = await read<{ strategy_hash: Uint8Array }>({
    contract,
    method: "config",
    args: [],
  });
  return toHex(config.strategy_hash);
}

function deposit(
  session: DemoSession,
  action: string,
  vault: "plain" | "locked",
  amount: number,
  label: string,
) {
  return transact(session, action, label, {
    signer: session.visitor,
    contract: contracts(session)[`${vault}_vault`],
    method: "deposit",
    args: depositArgs(session, amount),
  });
}

async function replaceCode(session: DemoSession, action: string, vault: "plain" | "locked") {
  await transact(
    session,
    action,
    vault === "plain" ? MAIN_LABELS.replacePlain : MAIN_LABELS.replaceLocked,
    {
      signer: session.operator,
      contract: contracts(session)[`${vault}_strategy`],
      method: "upgrade",
      args: [hashArg(deployment.wasmHashes.strategyEvil)],
    },
  );
}

/** The hash both strategies run. They always change together in this demo. */
async function strategyHash(session: DemoSession): Promise<string> {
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

async function vaultBalance(session: DemoSession, vault: string): Promise<number> {
  const stroops = await read<bigint>({
    contract: vault,
    method: "balance",
    args: [address(publicKey(session.visitor))],
  });
  return Number(stroops) / STROOPS;
}
