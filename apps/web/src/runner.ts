// Runs a demo made of steps. Every action is recorded once the network confirms
// it, so a retry or a page reload continues where it stopped.

import { Address, Keypair, nativeToScVal } from "@stellar/stellar-sdk";
import {
  DemoError,
  Refused,
  confirm,
  fund,
  read,
  send,
  type Call,
  type Pending,
} from "./network.ts";

export const STROOPS = 10_000_000;
const CODE_CHANGED = 7002;

export interface Transaction {
  label: string;
  hash: string;
}

/** What every demo shows. */
export interface Progress {
  /** Completed steps. */
  step: number;
  transactions: Transaction[];
}

/** A finished run, shown when testnet doesn't answer. */
export interface Recording<V extends Progress> {
  recordedAt: string;
  buttons: string[];
  /** The view before the first step and after each one. */
  views: V[];
}

export interface Session<V extends Progress, S> {
  storageKey: string;
  /** The contract that creates the set. A new deployment starts a new session. */
  contract: string;
  visitor: string;
  operator: string;
  set?: S;
  done: string[];
  pending?: Pending & { action: string };
  view: V;
}

export interface Action<V extends Progress, S> {
  id: string;
  busy: string;
  run(session: Session<V, S>): Promise<void>;
}

export interface Step<V extends Progress, S> {
  button: string;
  actions: Action<V, S>[];
}

export interface Definition<V extends Progress, S> {
  storageKey: string;
  contract: string;
  steps: Step<V, S>[];
  emptyView(): V;
  /** Fill in what the network knows before the first step. */
  prepare(view: V): Promise<void>;
}

export class Demo<V extends Progress, S> {
  readonly #definition: Definition<V, S>;
  #session: Session<V, S>;

  constructor(definition: Definition<V, S>) {
    this.#definition = definition;
    this.#session = load(definition) ?? newSession(definition);
  }

  get view(): V {
    return this.#session.view;
  }

  get buttons(): string[] {
    return this.#definition.steps.map(({ button }) => button);
  }

  async prepare(): Promise<void> {
    if (this.view.step === 0) await this.#definition.prepare(this.view);
  }

  /** Run the next step. `onProgress` is called whenever something changed. */
  async next(onProgress: (busy: string) => void): Promise<void> {
    const session = this.#session;
    const step = this.#definition.steps[session.view.step];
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

  /** New accounts and a new set of contracts. */
  restart(): void {
    this.#session = newSession(this.#definition);
    save(this.#session);
  }
}

/** Create and fund the two throwaway accounts. */
export const fundAccounts = {
  id: "accounts",
  busy: "Creating test accounts...",
  run: async ({ visitor, operator }: { visitor: string; operator: string }) => {
    await Promise.all([visitor, operator].map((secret) => fund(publicKey(secret))));
  },
};

/** Send a transaction, or find the one an earlier attempt already sent. */
export async function transact<V extends Progress, S>(
  session: Session<V, S>,
  action: string,
  label: string,
  { signer, ...call }: Call & { signer: string },
): Promise<unknown> {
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

/** Simulate a call that must be refused because the code changed. */
export async function refusal(call: Call): Promise<number> {
  try {
    await read(call);
  } catch (error) {
    if (error instanceof Refused && error.code === CODE_CHANGED) return error.code;
    throw error;
  }
  throw new DemoError("The locked vault did not refuse the deposit. Nothing was sent.");
}

export function depositArgs(session: { visitor: string }, amount: number) {
  return [
    address(publicKey(session.visitor)),
    nativeToScVal(BigInt(amount * STROOPS), { type: "i128" }),
  ];
}

/** The contracts of this visitor. */
export function contracts<V extends Progress, S>(session: Session<V, S>): S {
  if (!session.set) throw new DemoError("Your contracts are missing. Start over.");
  return session.set;
}

function newSession<V extends Progress, S>(definition: Definition<V, S>): Session<V, S> {
  return {
    storageKey: definition.storageKey,
    contract: definition.contract,
    visitor: Keypair.random().secret(),
    operator: Keypair.random().secret(),
    done: [],
    view: definition.emptyView(),
  };
}

function load<V extends Progress, S>({
  storageKey,
  contract,
}: Definition<V, S>): Session<V, S> | undefined {
  try {
    const stored = sessionStorage.getItem(storageKey);
    const session = JSON.parse(stored ?? "null") as Session<V, S> | null;
    return session?.contract === contract ? session : undefined;
  } catch {
    return undefined;
  }
}

/**
 * This includes the keys of the two throwaway testnet accounts, so the demo can
 * continue after a reload. They hold test money only, and closing the tab deletes
 * them.
 */
function save<V extends Progress, S>(session: Session<V, S>): void {
  try {
    sessionStorage.setItem(session.storageKey, JSON.stringify(session));
  } catch {
    // Without storage the demo still works, it just can't survive a reload.
  }
}

export const publicKey = (secret: string) => Keypair.fromSecret(secret).publicKey();
export const address = (id: string) => new Address(id).toScVal();
export const hashArg = (hash: string) =>
  nativeToScVal(Uint8Array.from(hash.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16)));
export const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
