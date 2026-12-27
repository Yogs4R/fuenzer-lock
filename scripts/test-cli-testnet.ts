// Tests the CLI against real contracts on testnet: a strategy that replaces its
// own code, and a contract that runs code through a Protocol 28 reference.
//
// Usage: stellar contract build && npm run test:testnet

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair, Networks, Operation, TransactionBuilder, contract } from "@stellar/stellar-sdk";
import deployment from "../deployments/testnet.json" with { type: "json" };
import { EXPLORER, connect, hex, send, server, signedBy, type Tx } from "./testnet.ts";

interface Factory {
  create(args: {
    owner: string;
    operator: string;
  }): Tx<contract.Result<{ plain_strategy: string }>>;
}
interface Strategy {
  upgrade(args: { hash: Uint8Array }): Tx<null>;
}
interface Fixture {
  set_ref(args: { tag: string; hash: Uint8Array }): Tx<null>;
  deploy_ref(args: { tag: string; salt: Uint8Array }): Tx<string>;
}

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const BIN = path("../packages/cli/bin/fuenzer-lock.js");
const FIXTURE = path("../target/wasm32v1-none/release/test_dependency.wasm");
const TAG = "stable";

const cwd = mkdtempSync(join(tmpdir(), "fuenzer-lock-testnet-"));

/** Run the CLI, print what it says, and require an exit code. */
function cli(expected: number, ...args: string[]): string {
  const { status, stdout, stderr } = spawnSync(process.execPath, [BIN, ...args], {
    cwd,
    encoding: "utf8",
  });
  const output = `${stdout}${stderr}`.trimEnd();
  console.log(`  $ fuenzer-lock ${args.join(" ")}`);
  console.log(output.replace(/^/gm, "    "));
  console.log(`    exit code ${status}`);
  assert.equal(status, expected);
  return output;
}

async function upload(wasm: Uint8Array, signer: Keypair): Promise<void> {
  const account = await server.getAccount(signer.publicKey());
  const transaction = await server.prepareTransaction(
    new TransactionBuilder(account, { fee: "100000", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.uploadContractWasm({ wasm }))
      .setTimeout(60)
      .build(),
  );
  transaction.sign(signer);
  const { hash } = await server.sendTransaction(transaction);
  assert.equal((await server.pollTransaction(hash)).status, "SUCCESS");
  console.log(`  ok  upload the fixture\n      ${EXPLORER}/tx/${hash}`);
}

async function main(): Promise<void> {
  const { contracts, wasmHashes } = deployment;
  const key = Keypair.random();
  const user = key.publicKey();
  await server.fundAddress(user);

  console.log("1. A contract that replaces its own code");
  const factory = await connect<Factory>(contracts.demoFactory, key);
  const set = await send("create a demo set", factory.create({ owner: user, operator: user }));
  const strategyId = set.unwrap().plain_strategy;
  const added = cli(0, "add", "strategy", strategyId);
  assert.ok(added.includes(wasmHashes.strategyHonest));
  cli(0, "check");
  const strategy = await connect<Strategy>(strategyId, key);
  cli(0, "history", "strategy");
  const evil = hex(wasmHashes.strategyEvil);
  await send("replace the strategy's code", strategy.upgrade({ hash: evil }));
  assert.ok(cli(1, "check").includes(wasmHashes.strategyEvil));

  console.log("\n   The operator puts the recorded code back");
  const honest = hex(wasmHashes.strategyHonest);
  await send("restore the recorded code", strategy.upgrade({ hash: honest }));
  cli(0, "check");
  const undone = cli(1, "history", "strategy");
  assert.match(undone, /replaced 2 times[^]*recorded code runs again/);
  assert.ok(undone.includes(wasmHashes.strategyEvil));

  console.log("\n2. A contract that runs code through a Protocol 28 reference");
  const wasm = readFileSync(FIXTURE);
  const fixtureHash = createHash("sha256").update(wasm).digest("hex");
  await upload(wasm, key);
  const options = { ...signedBy(key), wasmHash: fixtureHash };
  const owner = await send("deploy the owner", contract.Client.deploy<Fixture>(null, options));
  const ownerId = (owner as unknown as contract.Client).options.contractId;
  await send("point the reference at v1", owner.set_ref({ tag: TAG, hash: hex(fixtureHash) }));
  const salt = new Uint8Array(32).fill(1);
  const userId = await send("deploy a contract that uses it", owner.deploy_ref({ tag: TAG, salt }));

  const shown = cli(0, "hash", userId);
  assert.ok(shown.includes(fixtureHash));
  assert.ok(shown.includes(`externalRef (owner ${ownerId}, tag "${TAG}")`));
  cli(0, "add", "referenced", userId);
  cli(0, "check");
  await send("point the reference at v2", owner.set_ref({ tag: TAG, hash: evil }));
  const changed = cli(1, "check");
  assert.match(changed, /match +strategy\n[^]*changed +referenced/);
  assert.ok(changed.includes(wasmHashes.strategyEvil));
  assert.match(cli(1, "history", "referenced"), /without an event/);
  await send("point the reference back at v1", owner.set_ref({ tag: TAG, hash: hex(fixtureHash) }));
  cli(0, "check");
  // Neither change left an event, so the answer has to be "unknown".
  assert.match(cli(2, "history", "referenced"), /leaves no event/);
  await send("point the reference at v2 again", owner.set_ref({ tag: TAG, hash: evil }));
  cli(0, "update", "referenced", "--yes");
  cli(0, "check");

  console.log("\n3. A built-in token has no code to lock");
  cli(2, "hash", contracts.nativeToken);

  console.log("\nAll testnet checks passed");
}

try {
  await main();
} finally {
  rmSync(cwd, { recursive: true });
}
