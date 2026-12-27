// Runs the real CLI as a separate process against a fake RPC server that speaks
// JSON-RPC and XDR, so exit codes are tested the way CI sees them.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Address, Networks, StrKey, nativeToScVal, xdr, type rpc } from "@stellar/stellar-sdk";

const BIN = fileURLToPath(new URL("../bin/fuenzer-lock.js", import.meta.url));
const contractId = (n: number) => StrKey.encodeContract(new Uint8Array(32).fill(n));
const [A, B, OWNER, TOKEN, MISSING] = [1, 2, 3, 4, 5].map(contractId) as [
  string,
  string,
  string,
  string,
  string,
];
const V1 = "11".repeat(32);
const V2 = "22".repeat(32);
const TAG = "stable";

const bytes = (hex: string) => Uint8Array.from(Buffer.from(hex, "hex"));
const wasm = (hash: string) => xdr.ContractExecutable.contractExecutableWasm(bytes(hash));
const externalRef = (tag = TAG) =>
  xdr.ContractExecutable.contractExecutableExternalRef(
    new xdr.ContractExecutableExternalRef({
      executableOwner: new Address(OWNER).toScAddress(),
      tag,
    }),
  );

/** What the fake network holds. Tests change it to simulate an upgrade. */
let executables: Map<string, xdr.ContractExecutable>;
let refHash: string;
let passphrase: string;
let respond: ((body: string) => { status: number; body: string }) | undefined;

/** Code changes the fake server knows, and the ledgers it keeps. */
let events: { ledger: number; id: string; from: xdr.ScVal; to: xdr.ScVal }[];
let failEvents: (request: number) => object | undefined;
let eventRequests: number;
const OLDEST = 10_000;
const LATEST = 45_000;
const closedAt = (ledger: number) => Math.floor(Date.now() / 1_000) - (LATEST - ledger) * 5;

let server: Server;
let rpcUrl: string;
let cwd: string;

beforeEach(async () => {
  executables = new Map<string, xdr.ContractExecutable>([
    [A, wasm(V1)],
    [B, externalRef()],
    [TOKEN, xdr.ContractExecutable.contractExecutableStellarAsset()],
  ]);
  refHash = V1;
  passphrase = Networks.TESTNET;
  respond = undefined;
  events = [];
  failEvents = () => undefined;
  eventRequests = 0;
  server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const reply = respond?.(body) ?? { status: 200, body: answer(JSON.parse(body)) };
    response.writeHead(reply.status, { "content-type": "application/json" }).end(reply.body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  rpcUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  cwd = await mkdtemp(join(tmpdir(), "fuenzer-lock-"));
});

afterEach(async () => {
  await stopServer();
  await rm(cwd, { recursive: true });
});

function stopServer(): Promise<void> {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(() => resolve()));
}

interface Request {
  id: number;
  method: string;
  params?: { keys: string[] };
}

function answer(request: Request): string {
  const reply = (result: unknown) => JSON.stringify({ jsonrpc: "2.0", id: request.id, result });
  if (request.method === "getNetwork") return reply({ passphrase, protocolVersion: "30" });
  if (request.method === "getHealth") {
    return reply({ status: "healthy", latestLedger: LATEST, oldestLedger: OLDEST });
  }
  if (request.method === "getLedgers") {
    const { startLedger } = request.params as unknown as { startLedger: number };
    const ledger = { sequence: startLedger, ledgerCloseTime: String(closedAt(startLedger)) };
    return reply({ ledgers: [{ ...ledger, hash: "", headerXdr: "", metadataXdr: "" }] });
  }
  if (request.method === "getEvents") return answerEvents(request);
  assert.equal(request.method, "getLedgerEntries");
  const entries = request.params!.keys.flatMap((encoded) => {
    const key = xdr.LedgerKey.fromXDR(encoded, "base64");
    assert.equal(key.type, "contractData");
    const { contract, key: dataKey, durability } = key.value;
    const id = Address.fromScAddress(contract).toString();
    let val: xdr.ScVal;
    if (dataKey.type === "scvExecutableTag") {
      if (id !== OWNER) return [];
      val = xdr.ScVal.scvBytes(bytes(refHash));
    } else {
      const executable = executables.get(id);
      if (!executable) return [];
      val = xdr.ScVal.scvContractInstance(
        new xdr.ScContractInstance({ executable, storage: null }),
      );
    }
    const data = new xdr.ContractDataEntry({
      ext: xdr.ExtensionPoint.v0(),
      contract,
      key: dataKey,
      durability,
      val,
    });
    const entry = xdr.LedgerEntryData.contractData(data).toXDR("base64");
    return [{ key: encoded, xdr: entry, lastModifiedLedgerSeq: 1, liveUntilLedgerSeq: 9_999 }];
  });
  return reply({ entries, latestLedger: 100 });
}

/** Like the real server: 10,000 ledgers per request, then a cursor. */
function answerEvents({ id, params }: Request): string {
  const error = failEvents(++eventRequests);
  if (error) return JSON.stringify({ jsonrpc: "2.0", id, error });
  const { startLedger, filters, pagination } = params as unknown as {
    startLedger?: number;
    filters: rpc.Api.EventFilter[];
    pagination: { cursor?: string; limit: number };
  };
  const [cursorLedger = 0n, cursorIndex = 0n] =
    pagination.cursor === undefined
      ? []
      : [BigInt(pagination.cursor.split("-")[0]!) >> 32n, BigInt(pagination.cursor.split("-")[1]!)];
  const first = startLedger ?? Number(cursorLedger);
  const last = Math.min(first + 9_999, LATEST);
  assert.deepEqual(filters[0]?.topics?.[0]?.[1], "**");
  const found = events
    .map((event, index) => ({ ...event, index: BigInt(index + 1) }))
    .filter(({ id }) => filters[0]!.contractIds!.includes(id))
    .filter(({ ledger, index }) => ledger >= first && ledger <= last && index > cursorIndex % MAX)
    .slice(0, pagination.limit);
  const token = (ledger: number, index: bigint) => `${BigInt(ledger) << 32n}-${index}`;
  const full = found.length === pagination.limit;
  return JSON.stringify({
    jsonrpc: "2.0",
    id,
    result: {
      events: found.map(({ ledger, id: contract, from, to, index }) => ({
        type: "system",
        ledger,
        ledgerClosedAt: new Date(closedAt(ledger) * 1_000).toISOString(),
        contractId: contract,
        id: token(ledger, index),
        txHash: `${index}`.padStart(64, "0"),
        topic: [xdr.ScVal.scvSymbol("executable_update"), from, to].map((v) => v.toXDR("base64")),
        value: xdr.ScVal.scvVec([]).toXDR("base64"),
      })),
      cursor: full ? token(found.at(-1)!.ledger, found.at(-1)!.index) : token(last, MAX),
      latestLedger: LATEST,
      oldestLedger: OLDEST,
      latestLedgerCloseTime: String(closedAt(LATEST)),
      oldestLedgerCloseTime: String(closedAt(OLDEST)),
    },
  });
}

/** Marks a cursor behind the last event of a ledger. */
const MAX = 4_294_967_295n;

interface Output {
  code: number | null;
  stdout: string;
  stderr: string;
}

function cli(...args: string[]): Promise<Output> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BIN, ...args], {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const output = { stdout: "", stderr: "" };
    child.stdout.on("data", (chunk) => (output.stdout += chunk));
    child.stderr.on("data", (chunk) => (output.stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, ...output }));
  });
}

const online = (...args: string[]) => cli(...args, "--rpc-url", rpcUrl);
const lockPath = () => join(cwd, "fuenzer.lock.json");
const readLock = async () => JSON.parse(await readFile(lockPath(), "utf8"));

async function addBoth(): Promise<void> {
  assert.equal((await online("add", "vault", A)).code, 0);
  assert.equal((await online("add", "pool", B)).code, 0);
}

test("hash shows the hash and where it comes from", async () => {
  const direct = await online("hash", A);
  assert.equal(direct.code, 0);
  assert.match(direct.stdout, new RegExp(`hash +${V1}\\nsource +wasm\\n`));

  const reference = await online("hash", B);
  assert.equal(reference.code, 0);
  assert.match(reference.stdout, new RegExp(`hash +${V1}\\n`));
  assert.ok(reference.stdout.includes(`externalRef (owner ${OWNER}, tag "${TAG}")`));
});

test("hash fails for anything without Wasm code", async () => {
  for (const [id, message] of [
    [TOKEN, /built-in token contract/],
    [MISSING, /Could not obtain contract instance/],
    ["not-a-contract", /Not a contract address/],
  ] as const) {
    const result = await online("hash", id);
    assert.equal(result.code, 2);
    assert.match(result.stderr, message);
  }
});

test("add writes the lock file and refuses to overwrite a name", async () => {
  await addBoth();
  const lock = await readLock();
  assert.equal(lock.version, 1);
  assert.equal(lock.network, "testnet");
  const { recordedAt, ...vault } = lock.contracts.vault;
  assert.deepEqual(vault, { id: A, wasmHash: V1, source: "wasm" });
  assert.ok(!Number.isNaN(Date.parse(recordedAt)));
  assert.equal(lock.contracts.pool.source, "externalRef");

  assert.equal((await online("add", "vault", B)).code, 2);
  assert.equal((await online("add", "__proto__", A)).code, 2);
  assert.deepEqual(await readLock(), lock);
});

test("check exits with 0 when everything matches", async () => {
  await addBoth();
  const result = await online("check");
  assert.equal(result.code, 0);
  assert.match(result.stdout, /match +vault\nmatch +pool/);
});

test("check exits with 1 when a contract changed its own code", async () => {
  await addBoth();
  executables.set(A, wasm(V2));
  const result = await online("check");
  assert.equal(result.code, 1);
  assert.match(result.stdout, new RegExp(`changed +vault\\n +recorded ${V1}\\n +running +${V2}`));
  assert.match(result.stdout, /match +pool/);
});

test("check exits with 1 when a Protocol 28 reference points at new code", async () => {
  await addBoth();
  refHash = V2;
  const result = await online("check", "--json");
  assert.equal(result.code, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.exitCode, 1);
  assert.deepEqual(
    report.contracts.map((c: { name: string; status: string }) => [c.name, c.status]),
    [
      ["vault", "match"],
      ["pool", "changed"],
    ],
  );
});

test("check exits with 1 when the same code now comes from a reference", async () => {
  await addBoth();
  executables.set(A, externalRef());
  const result = await online("check");
  assert.equal(result.code, 1);
  assert.match(result.stdout, /source was wasm, now externalRef/);
});

test("check exits with 2 when the network is down", async () => {
  await addBoth();
  await stopServer();
  const result = await online("check");
  assert.equal(result.code, 2);
  assert.doesNotMatch(result.stdout, /match/);

  const json = await online("check", "--json");
  assert.equal(json.code, 2);
  assert.ok(
    JSON.parse(json.stdout).contracts.every((c: { status: string }) => c.status === "error"),
  );
  assert.equal((await online("hash", A)).code, 2);
});

test("check exits with 2 when the server answers with an error or garbage", async () => {
  await addBoth();
  const broken = [
    { status: 500, body: "{}" },
    { status: 200, body: "<html>" },
    { status: 200, body: "{}" },
    { status: 200, body: '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"boom"}}' },
  ];
  for (const reply of broken) {
    // Broken from the start, then broken only after the connection worked.
    for (const method of ["", "getLedgerEntries"]) {
      respond = (body) =>
        body.includes(method) ? reply : { status: 200, body: answer(JSON.parse(body)) };
      const result = await online("check");
      assert.equal(result.code, 2, `${reply.status} ${reply.body} ${method}`);
      assert.doesNotMatch(result.stdout, /match/);
    }
  }
});

test("check exits with 2 when one contract can't be read", async () => {
  await addBoth();
  executables.delete(B);
  const result = await online("check");
  assert.equal(result.code, 2);
  assert.match(result.stdout, /match +vault\nerror +pool/);

  // A change that was seen still counts as a change.
  executables.set(A, wasm(V2));
  assert.equal((await online("check")).code, 1);
});

test("check exits with 2 on the wrong network", async () => {
  await addBoth();
  passphrase = Networks.PUBLIC;
  const wrongServer = await online("check");
  assert.equal(wrongServer.code, 2);
  assert.match(wrongServer.stdout, /not on testnet/);
  assert.equal((await online("check", "--network", "mainnet")).code, 2);
});

test("check exits with 2 without a usable lock file", async () => {
  assert.equal((await online("check")).code, 2);
  const entry = { id: A, wasmHash: V1, source: "wasm", recordedAt: "2026-12-28T00:00:00Z" };
  const lock = (contracts: unknown) => ({ version: 1, network: "testnet", contracts });
  for (const content of [
    "not json",
    "[]",
    JSON.stringify(lock({})),
    JSON.stringify({ ...lock({ a: entry }), version: 2 }),
    JSON.stringify({ ...lock({ a: entry }), network: "toString" }),
    JSON.stringify(lock({ a: { ...entry, wasmHash: "" } })),
    JSON.stringify(lock({ a: { ...entry, id: "C123" } })),
    JSON.stringify(lock({ "\u001b[2J": entry })),
  ]) {
    await writeFile(lockPath(), content);
    const result = await online("check");
    assert.equal(result.code, 2, content);
    assert.ok(!result.stderr.includes("\u001b"));
  }
});

test("update shows both hashes and needs a confirmation", async () => {
  await addBoth();
  assert.match((await online("update", "vault")).stdout, /has not changed/);

  executables.set(A, wasm(V2));
  const before = await readLock();
  const refused = await online("update", "vault");
  assert.equal(refused.code, 2);
  assert.match(refused.stdout, new RegExp(`old hash +${V1}\\nnew hash +${V2}`));
  assert.deepEqual(await readLock(), before);

  assert.equal((await online("update", "vault", "--yes")).code, 0);
  assert.equal((await readLock()).contracts.vault.wasmHash, V2);
  assert.equal((await online("check")).code, 0);
  assert.equal((await online("update", "unknown", "--yes")).code, 2);
});

const wasmValue = (hash: string) =>
  xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Wasm"), xdr.ScVal.scvBytes(bytes(hash))]);

function change(ledger: number, from: string, to: string, id = A): void {
  events.push({ ledger, id, from: wasmValue(from), to: wasmValue(to) });
}

async function recordAt(name: string, ledger: number): Promise<void> {
  const lock = await readLock();
  lock.contracts[name].recordedAt = new Date(closedAt(ledger) * 1_000).toISOString();
  await writeFile(lockPath(), JSON.stringify(lock));
}

test("history exits with 0 when the whole time since recording was searched", async () => {
  await addBoth();
  await recordAt("vault", 20_000);
  change(30_000, V1, V2, OWNER); // another contract
  const result = await online("history", "vault");
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /was not replaced since/);
  assert.match(result.stdout, /ledger 10020 to 45000/);
  assert.equal(eventRequests, 4);
});

test("history shows a change that was undone, which check can't see", async () => {
  await addBoth();
  await recordAt("vault", 20_000);
  // More than one request apart, so an empty page must not end the search.
  change(20_100, V1, V2);
  change(44_990, V2, V1);
  assert.equal((await online("check")).code, 0);
  const result = await online("history", "vault");
  assert.equal(result.code, 1);
  assert.match(result.stdout, /replaced 2 times/);
  assert.match(result.stdout, /recorded code runs again/);
  assert.match(
    result.stdout,
    new RegExp(`from ${V1}\\n +to +${V2}\\n[^]*from ${V2}\\n +to +${V1}`),
  );
});

test("history reads every page when one is full", async () => {
  await addBoth();
  await recordAt("vault", 20_000);
  for (let i = 0; i < 125; i++) (change(30_000, V1, V2), change(30_000, V2, V1));
  const result = await online("history", "vault");
  assert.equal(result.code, 1);
  assert.match(result.stdout, /replaced 250 times/);
});

test("history separates changes from before the recording", async () => {
  await addBoth();
  await recordAt("vault", 20_000);
  change(15_000, V2, V1);
  const before = await online("history", "vault");
  assert.equal(before.code, 0);
  assert.match(before.stdout, /before it was recorded/);

  // The recorded code was read before this change, even if the clock disagrees.
  change(19_999, V1, V2);
  executables.set(A, wasm(V2));
  const after = await online("history", "vault");
  assert.equal(after.code, 1);
  assert.match(after.stdout, /replaced once[^]*It runs other code now/);
});

test("history never calls an incomplete search safe", async () => {
  await addBoth();
  await recordAt("vault", 5_000);
  const old = await online("history", "vault");
  assert.equal(old.code, 2);
  assert.match(old.stdout, /search is incomplete/);
  assert.match(old.stdout, /no events from before/);

  const reference = await online("history", "pool");
  assert.equal(reference.code, 2);
  assert.match(reference.stdout, /code reference leaves no event/);

  refHash = V2;
  const changed = await online("history", "pool");
  assert.equal(changed.code, 1);
  assert.match(changed.stdout, /other code than recorded, without an event/);
});

test("history shows a switch to a reference", async () => {
  await addBoth();
  const ref = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("ExternalRef"),
    nativeToScVal(
      { owner: new Address(OWNER), tag: "\u001b[2J" },
      { type: { owner: ["symbol", null], tag: ["symbol", "string"] } },
    ),
  ]);
  await recordAt("vault", 20_000);
  events.push({ ledger: 30_000, id: A, from: wasmValue(V1), to: ref });
  executables.set(A, externalRef());
  const result = await online("history", "vault");
  assert.equal(result.code, 1, result.stderr);
  assert.ok(result.stdout.includes(`to   reference (owner ${OWNER}, tag "?[2J")`));
  assert.match(result.stdout, /leaves no event/);
});

test("history exits with 2 when the search breaks off", async () => {
  await addBoth();
  change(44_000, V1, V2);
  failEvents = (request) => (request >= 3 ? { code: -32603, message: "broken" } : undefined);
  const broken = await online("history", "vault");
  assert.equal(broken.code, 2);
  assert.doesNotMatch(broken.stdout, /not replaced/);

  // A busy server gets another chance.
  eventRequests = 0;
  failEvents = (request) => (request === 2 ? { code: -32001, message: "busy" } : undefined);
  assert.equal((await online("history", "vault")).code, 1);

  assert.equal((await online("history", "unknown")).code, 2);
});

test("text from the network can't control the terminal", async () => {
  executables.set(B, externalRef("\u001b[2J\u009b1m"));
  const result = await online("hash", B);
  assert.equal(result.code, 0);
  assert.ok(result.stdout.includes('tag "?[2J?1m"'));
});

test("wrong usage exits with 2, and --help with 0", async () => {
  for (const args of [
    [],
    ["unknown"],
    ["hash"],
    ["add", "vault"],
    ["check", "extra"],
    ["history"],
    ["history", "vault", "--json"],
    ["check", "--yes"],
    ["hash", A, "--json"],
    ["hash", A, "--network", "futurenet"],
    ["hash", A, "--network", "mainnet"],
    ["hash", A, "--rpc-url", "http://example.com"],
    ["hash", A, "--secret-key", "S"],
  ]) {
    assert.equal((await cli(...args)).code, 2, args.join(" "));
  }
  assert.equal((await cli("--help")).code, 0);
});
