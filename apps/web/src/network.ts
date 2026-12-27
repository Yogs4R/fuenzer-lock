// Sends and reads contract calls on testnet, straight from the browser.

import { connect } from "@fuenzer-lock/core";
import {
  Account,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  rpc,
  scValToNative,
  type xdr,
} from "@stellar/stellar-sdk";

const TIMEOUT_SECONDS = 60;
const POLL_MS = 1_000;

/** A problem the visitor can read about. `cause` keeps the technical detail. */
export class DemoError extends Error {
  override name = "DemoError";
}

/** The contract refused the call while it was simulated. Nothing was sent. */
export class Refused extends Error {
  readonly code: number | undefined;
  constructor(detail: string) {
    super(detail);
    const match = /Error\(Contract, #(\d+)\)/.exec(detail);
    this.code = match ? Number(match[1]) : undefined;
  }
}

/** A transaction that was signed, and maybe sent. Stored before sending. */
export interface Pending {
  hash: string;
  /** Unix time in seconds after which the network can no longer accept it. */
  expires: number;
}

export interface Call {
  contract: string;
  method: string;
  args: xdr.ScVal[];
}

let connection: Promise<rpc.Server> | undefined;

export function getServer(): Promise<rpc.Server> {
  connection ??= connect("testnet").catch((cause: unknown) => {
    connection = undefined;
    throw new DemoError("The Stellar testnet server did not answer.", { cause });
  });
  return connection;
}

async function simulate(source: Account, call: Call) {
  const server = await getServer();
  const transaction = new TransactionBuilder(source, {
    fee: "100000",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(new Contract(call.contract).call(call.method, ...call.args))
    .setTimeout(TIMEOUT_SECONDS)
    .build();
  const simulation = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(simulation)) throw new Refused(simulation.error);
  return { server, transaction, simulation };
}

/** Read from a contract without sending a transaction. */
export async function read<T>(call: Call): Promise<T> {
  const nobody = new Account(Keypair.random().publicKey(), "0");
  const { simulation } = await simulate(nobody, call);
  if (!simulation.result) throw new DemoError("The testnet server sent an empty answer.");
  return scValToNative(simulation.result.retval) as T;
}

/**
 * Send a call and wait until a ledger includes it. `remember` stores the
 * transaction before it is sent, so a retry can look it up instead of paying
 * twice.
 */
export async function send(
  signer: Keypair,
  call: Call,
  remember: (pending: Pending) => void,
): Promise<{ hash: string; value: unknown }> {
  const server = await getServer();
  const account = await server.getAccount(signer.publicKey());
  const { transaction, simulation } = await simulate(account, call);
  const ready = rpc.assembleTransaction(transaction, simulation).build();
  ready.sign(signer);
  const pending = {
    hash: Array.from(ready.hash(), (byte) => byte.toString(16).padStart(2, "0")).join(""),
    expires: Number(ready.timeBounds?.maxTime ?? 0),
  };
  remember(pending);
  const { status } = await server.sendTransaction(ready);
  if (status === "ERROR" || status === "TRY_AGAIN_LATER") {
    throw new DemoError("Testnet is busy and did not accept the transaction.");
  }
  const result = await confirm(pending);
  if (!result) throw new DemoError("Testnet did not confirm the transaction in time.");
  return result;
}

/**
 * Wait for a transaction. Returns undefined once it can no longer succeed, and
 * throws if it failed.
 */
export async function confirm(
  pending: Pending,
): Promise<{ hash: string; value: unknown } | undefined> {
  const server = await getServer();
  for (;;) {
    const result = await server.getTransaction(pending.hash);
    if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      const value = result.returnValue ? scValToNative(result.returnValue) : undefined;
      return { hash: pending.hash, value };
    }
    if (result.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new DemoError("The transaction failed on testnet.");
    }
    // Compare with ledger time: the visitor's clock may be wrong.
    if (result.latestLedgerCloseTime > pending.expires) return undefined;
    await sleep(POLL_MS);
  }
}

/** Create and fund an account with Friendbot, the testnet faucet. */
export async function fund(address: string): Promise<void> {
  const server = await getServer();
  let cause: unknown;
  try {
    await server.fundAddress(address);
    return;
  } catch (error) {
    cause = error;
  }
  // Friendbot may have worked even if its answer got lost.
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await server.getAccount(address);
      return;
    } catch {
      await sleep(POLL_MS);
    }
  }
  throw new DemoError("Friendbot, which funds test accounts, did not answer.", { cause });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
