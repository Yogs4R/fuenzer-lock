// Runs the whole fuenzer-lock story on testnet with real transactions:
// approve, deposit, replace the strategy's code, deposit again.
//
// Usage: npm run demo
//
// It creates two throwaway accounts funded by Friendbot. Their keys stay in
// memory and are gone when the script ends.

import { Keypair, Networks, contract, rpc } from "@stellar/stellar-sdk";
import deployment from "../deployments/testnet.json" with { type: "json" };

const RPC_URL = "https://soroban-testnet.stellar.org";
const EXPLORER = "https://stellar.expert/explorer/testnet";
const XLM = 10_000_000n;
const CODE_CHANGED = 7002;

type Tx<T> = Promise<contract.AssembledTransaction<T>>;
type Result = contract.Result<void>;

interface DemoSet {
  plain_strategy: string;
  plain_vault: string;
  locked_strategy: string;
  locked_vault: string;
}
interface Factory {
  create(args: { owner: string; operator: string }): Tx<contract.Result<DemoSet>>;
}
interface Strategy {
  upgrade(args: { hash: Uint8Array }): Tx<null>;
}
interface Vault {
  deposit(args: { user: string; amount: bigint }): Tx<Result>;
  balance(args: { user: string }): Tx<bigint>;
}
interface LockedVault extends Vault {
  approve_strategy(args: { expected: Uint8Array }): Tx<Result>;
}
interface Token {
  balance(args: { id: string }): Tx<bigint>;
}

const server = new rpc.Server(RPC_URL);

function connect<T>(contractId: string, signer: Keypair): Promise<contract.Client & T> {
  return contract.Client.from<T>({
    contractId,
    rpcUrl: RPC_URL,
    networkPassphrase: Networks.TESTNET,
    publicKey: signer.publicKey(),
    ...contract.basicNodeSigner(signer, Networks.TESTNET),
  });
}

/** Sign, send, wait for the ledger, and print the link of the transaction. */
async function send<T>(label: string, pending: Tx<T>): Promise<T> {
  const sent = await (await pending).signAndSend();
  const status = sent.getTransactionResponse?.status;
  if (status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`${label}: transaction ended as ${status}`);
  }
  console.log(`  ok  ${label}\n      ${EXPLORER}/tx/${sent.sendTransactionResponse?.hash}`);
  return sent.result;
}

async function read(pending: Tx<bigint>): Promise<bigint> {
  return (await pending).result;
}

function expect(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Unexpected result: ${message}`);
}

const hex = (hash: string) => Uint8Array.from(Buffer.from(hash, "hex"));
const xlm = (stroops: bigint) => `${Number(stroops) / Number(XLM)} XLM`;

async function main(): Promise<void> {
  const { contracts, wasmHashes } = deployment;
  const visitor = Keypair.random();
  const operator = Keypair.random();
  const user = visitor.publicKey();

  console.log("fuenzer-lock demo. Testnet, no real money.\n");
  console.log("Setup: two throwaway accounts and an isolated set of contracts");
  await Promise.all([visitor, operator].map((key) => server.fundAddress(key.publicKey())));
  const factory = await connect<Factory>(contracts.demoFactory, visitor);
  const created = await send(
    "create two strategies and two vaults",
    factory.create({ owner: user, operator: operator.publicKey() }),
  );
  const set = created.unwrap();
  for (const [name, id] of Object.entries(set)) {
    console.log(`      ${name.padEnd(15)} ${EXPLORER}/contract/${id}`);
  }

  const [plainVault, lockedVault, plainStrategy, lockedStrategy, token] = await Promise.all([
    connect<Vault>(set.plain_vault, visitor),
    connect<LockedVault>(set.locked_vault, visitor),
    connect<Strategy>(set.plain_strategy, operator),
    connect<Strategy>(set.locked_strategy, operator),
    connect<Token>(contracts.nativeToken, visitor),
  ]);
  const tokensOf = (id: string) => read(token.balance({ id }));

  console.log("\n1. The admin approves the strategy code they reviewed");
  await send(
    `approve ${wasmHashes.strategyHonest.slice(0, 8)}...`,
    lockedVault.approve_strategy({ expected: hex(wasmHashes.strategyHonest) }),
  );

  console.log("\n2. The visitor deposits 100 XLM in each vault");
  await send("plain vault: deposit", plainVault.deposit({ user, amount: 100n * XLM }));
  await send("locked vault: deposit", lockedVault.deposit({ user, amount: 100n * XLM }));

  console.log("\n3. The operator replaces the code of both strategies");
  const evil = { hash: hex(wasmHashes.strategyEvil) };
  await send("plain vault's strategy: upgrade", plainStrategy.upgrade(evil));
  await send("locked vault's strategy: upgrade", lockedStrategy.upgrade(evil));

  console.log("\n4. The visitor deposits 50 XLM more in each vault");
  const operatorBefore = await tokensOf(operator.publicKey());
  await send("plain vault: deposit", plainVault.deposit({ user, amount: 50n * XLM }));
  const stolen = (await tokensOf(operator.publicKey())) - operatorBefore;
  expect(stolen === 50n * XLM, `the operator received ${xlm(stolen)}`);

  const refused = await lockedVault.deposit({ user, amount: 50n * XLM });
  const simulation = refused.simulation;
  expect(
    simulation !== undefined &&
      rpc.Api.isSimulationError(simulation) &&
      simulation.error.includes(`Error(Contract, #${CODE_CHANGED})`),
    "the locked vault did not fail with CodeChanged",
  );
  console.log(`  no  locked vault: refused with CodeChanged (${CODE_CHANGED})`);
  console.log("      The simulation already fails, so nothing is sent and there is no link.");

  const [plainOwed, plainHeld, lockedOwed, lockedHeld] = await Promise.all([
    read(plainVault.balance({ user })),
    tokensOf(set.plain_strategy),
    read(lockedVault.balance({ user })),
    tokensOf(set.locked_strategy),
  ]);
  expect(plainOwed === 150n * XLM && plainHeld === 100n * XLM, "plain vault balances");
  expect(lockedOwed === 100n * XLM && lockedHeld === 100n * XLM, "locked vault balances");

  console.log("\nResult");
  console.log(`  plain vault   owes ${xlm(plainOwed)}, its strategy holds ${xlm(plainHeld)}`);
  console.log(`                ${xlm(stolen)} went to the operator`);
  console.log(`  locked vault  owes ${xlm(lockedOwed)}, its strategy holds ${xlm(lockedHeld)}`);
  console.log("\nLimit: the 100 XLM each strategy already held is still at risk, because the");
  console.log("operator controls the new code. fuenzer-lock stops new money from going in.");
}

main().catch((error: unknown) => {
  console.error(`\nDemo failed: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
