import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import {
  NETWORKS,
  connect,
  isNetwork,
  readCodeHistory,
  readContractCode,
  type ContractCode,
  type Executable,
  type Network,
} from "@fuenzer-lock/core";
import {
  LOCKFILE,
  isValidName,
  loadLockfile,
  saveLockfile,
  type LockedContract,
  type Lockfile,
} from "./lockfile.ts";

/** Exit codes. FAILED never means "nothing changed". */
const MATCH = 0;
const CHANGED = 1;
const FAILED = 2;

const USAGE = `Record the code hashes of the Stellar contracts you depend on.

Usage:
  fuenzer-lock hash <contract>          Show the hash of the code a contract runs
  fuenzer-lock add <name> <contract>    Record a contract in ${LOCKFILE}
  fuenzer-lock check [--json]           Compare every recorded contract
  fuenzer-lock update <name> [--yes]    Accept the new code of a contract
  fuenzer-lock history <name>           List code changes, also ones that were undone

Options:
  --network <testnet|mainnet>   Default: the one in ${LOCKFILE}, else testnet
  --rpc-url <url>               Required for mainnet
  --help

Exit codes: 0 everything matches, 1 something changed, 2 could not check.
history exits with 0 only if it could search back to the day of recording.
It only reads from the network and never asks for a secret key.`;

interface Options {
  network?: Network;
  rpcUrl?: string;
  json: boolean;
  yes: boolean;
}

interface CheckResult {
  name: string;
  id: string;
  status: "match" | "changed" | "error";
  expected: string;
  actual?: string;
  message?: string;
}

export async function main(argv: string[]): Promise<number> {
  try {
    return await run(argv);
  } catch (error) {
    console.error(`Error: ${messageOf(error)}`);
    return FAILED;
  }
}

async function run(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      network: { type: "string" },
      "rpc-url": { type: "string" },
      json: { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return MATCH;
  }
  if (values.network !== undefined && !isNetwork(values.network)) {
    throw new Error(`Unknown network. Use one of: ${Object.keys(NETWORKS).join(", ")}`);
  }
  const options: Options = {
    network: values.network,
    rpcUrl: values["rpc-url"],
    json: values.json,
    yes: values.yes,
  };

  const [command, ...args] = positionals;
  if (options.json && command !== "check") throw new Error("--json only works with check");
  if (options.yes && command !== "update") throw new Error("--yes only works with update");
  const [first = "", second = ""] = args;
  if (command === "hash" && args.length === 1) return hash(first, options);
  if (command === "add" && args.length === 2) return add(first, second, options);
  if (command === "check" && args.length === 0) return check(options);
  if (command === "update" && args.length === 1) return update(first, options);
  if (command === "history" && args.length === 1) return history(first, options);
  console.error(USAGE);
  return FAILED;
}

async function hash(id: string, options: Options): Promise<number> {
  const network = options.network ?? (await loadLockfile())?.network ?? "testnet";
  const code = await readContractCode(await connect(network, options.rpcUrl), id);
  console.log(`hash     ${code.wasmHash}`);
  console.log(`source   ${describeSource(code)}`);
  console.log(`network  ${network}`);
  return MATCH;
}

async function add(name: string, id: string, options: Options): Promise<number> {
  if (!isValidName(name)) {
    throw new Error("Invalid name. Use up to 64 letters, digits, - and _");
  }
  const existing = await loadLockfile();
  const network = networkFor(existing, options);
  const lock: Lockfile = existing ?? { version: 1, network, contracts: {} };
  if (Object.hasOwn(lock.contracts, name)) {
    throw new Error(`"${name}" is already recorded. Use: fuenzer-lock update ${name}`);
  }
  const code = await readContractCode(await connect(network, options.rpcUrl), id);
  lock.contracts[name] = record(id, code);
  await saveLockfile(lock);
  console.log(`Added ${name} (${network})`);
  console.log(`hash     ${code.wasmHash}`);
  console.log(`source   ${describeSource(code)}`);
  return MATCH;
}

async function check(options: Options): Promise<number> {
  const lock = await requireLockfile();
  const entries = Object.entries(lock.contracts);
  if (entries.length === 0) throw new Error(`${LOCKFILE} has no contracts to check`);
  const network = networkFor(lock, options);

  let results: CheckResult[];
  try {
    const server = await connect(network, options.rpcUrl);
    results = await Promise.all(
      entries.map(async ([name, locked]): Promise<CheckResult> => {
        const base = { name, id: locked.id, expected: locked.wasmHash };
        try {
          const code = await readContractCode(server, locked.id);
          return { ...base, actual: code.wasmHash, ...compare(locked, code) };
        } catch (error) {
          return { ...base, status: "error", message: messageOf(error) };
        }
      }),
    );
  } catch (error) {
    // No server: every contract is unchecked, and --json output stays valid.
    const message = messageOf(error);
    results = entries.map(([name, { id, wasmHash }]) => ({
      name,
      id,
      status: "error",
      expected: wasmHash,
      message,
    }));
  }

  // A proven change is reported as such, even if another contract failed.
  const has = (status: CheckResult["status"]) => results.some((r) => r.status === status);
  const exitCode = has("changed") ? CHANGED : has("error") ? FAILED : MATCH;

  if (options.json) {
    console.log(JSON.stringify({ network, exitCode, contracts: results }, null, 2));
    return exitCode;
  }
  for (const { name, status, expected, actual, message } of results) {
    console.log(`${status.padEnd(8)} ${name}`);
    if (status === "changed") {
      console.log(`         recorded ${expected}\n         running  ${actual}`);
    }
    if (message !== undefined) console.log(`         ${message}`);
  }
  return exitCode;
}

async function update(name: string, options: Options): Promise<number> {
  const lock = await requireLockfile();
  const locked = lockedContract(lock, name);
  const server = await connect(networkFor(lock, options), options.rpcUrl);
  const code = await readContractCode(server, locked.id);
  if (compare(locked, code).status === "match") {
    console.log(`${name} has not changed`);
    return MATCH;
  }

  console.log(`${name}  ${locked.id}`);
  console.log(`old hash    ${locked.wasmHash}\nnew hash    ${code.wasmHash}`);
  console.log(`old source  ${locked.source}\nnew source  ${describeSource(code)}`);
  if (!options.yes && !(await confirm("Have you reviewed the new code? Accept it? [y/N] "))) {
    console.log("Not updated");
    return CHANGED;
  }
  lock.contracts[name] = record(locked.id, code);
  await saveLockfile(lock);
  console.log(`Updated ${name}`);
  return MATCH;
}

/**
 * List the code changes the RPC server still knows. `check` compares two moments
 * and can't see a change that was undone in between.
 */
async function history(name: string, options: Options): Promise<number> {
  const lock = await requireLockfile();
  const locked = lockedContract(lock, name);
  const recordedAt = new Date(locked.recordedAt);
  if (Number.isNaN(recordedAt.getTime())) {
    throw new Error(`${LOCKFILE} is not valid: recordedAt of "${name}" is not a date`);
  }
  const server = await connect(networkFor(lock, options), options.rpcUrl);
  const code = await readContractCode(server, locked.id);
  const { start, end, changes } = await readCodeHistory(server, locked.id);

  const matchesRecord = (to: Executable) =>
    to.source === locked.source && (to.source !== "wasm" || to.wasmHash === locked.wasmHash);
  let known = changes.filter(({ closedAt }) => closedAt < recordedAt).length;
  // The server was still behind when the contract was recorded, so this change
  // came after the code that was recorded.
  while (known > 0 && !matchesRecord(changes[known - 1]!.to)) known--;
  const since = changes.slice(known);

  console.log(`${name}  ${locked.id}`);
  console.log(`recorded  ${time(recordedAt)}  ${locked.wasmHash}`);
  console.log(`searched  ${time(start.closedAt)} to ${time(end.closedAt)}`);
  console.log(`          ledger ${start.ledger} to ${end.ledger}`);
  changes.forEach(({ closedAt, transaction, from, to }, index) => {
    const note = index < known ? "  before it was recorded" : "";
    console.log(`\nchanged   ${time(closedAt)}${note}`);
    console.log(`          from ${describeExecutable(from)}`);
    console.log(`          to   ${describeExecutable(to)}`);
    console.log(`          transaction ${printable(transaction)}`);
  });
  console.log("");

  const isCurrent = compare(locked, code).status === "match";
  const gaps: string[] = [];
  if (start.closedAt > recordedAt) {
    gaps.push(
      `The server has no events from before ${time(start.closedAt)}. ` +
        "Earlier changes since you recorded it are unknown.",
    );
  }
  if ([locked, code, ...since.flatMap(({ from, to }) => [from, to])].some(isReference)) {
    gaps.push("A change of a code reference leaves no event, so this list can't show it.");
  }

  if (since.length > 0) {
    const times = since.length === 1 ? "once" : `${since.length} times`;
    console.log(`The code was replaced ${times} since you recorded it.`);
    console.log(
      isCurrent
        ? "The recorded code runs again now, so check alone would not tell you."
        : `It runs other code now: ${code.wasmHash}`,
    );
  } else if (!isCurrent) {
    console.log(`It runs other code than recorded, without an event: ${code.wasmHash}`);
  } else if (gaps.length > 0) {
    console.log("No change found, but the search is incomplete.");
  } else {
    console.log("The code was not replaced since you recorded it.");
  }
  for (const gap of gaps) console.log(gap);

  if (since.length > 0 || !isCurrent) return CHANGED;
  return gaps.length > 0 ? FAILED : MATCH;
}

function lockedContract(lock: Lockfile, name: string): LockedContract {
  if (!Object.hasOwn(lock.contracts, name)) {
    throw new Error("That name is not recorded. Use: fuenzer-lock add <name> <contract>");
  }
  return lock.contracts[name]!;
}

function compare(
  locked: LockedContract,
  code: ContractCode,
): Pick<CheckResult, "status" | "message"> {
  if (code.wasmHash !== locked.wasmHash) return { status: "changed" };
  if (code.source !== locked.source) {
    // Same code today, but someone else may now be able to change it.
    return { status: "changed", message: `source was ${locked.source}, now ${code.source}` };
  }
  return { status: "match" };
}

function record(id: string, code: ContractCode): LockedContract {
  return {
    id,
    wasmHash: code.wasmHash,
    source: code.source,
    recordedAt: new Date().toISOString(),
  };
}

function networkFor(lock: Lockfile | undefined, options: Options): Network {
  if (lock && options.network && options.network !== lock.network) {
    throw new Error(`${LOCKFILE} is for ${lock.network}, not ${options.network}`);
  }
  return lock?.network ?? options.network ?? "testnet";
}

async function requireLockfile(): Promise<Lockfile> {
  const lock = await loadLockfile();
  if (!lock) throw new Error(`No ${LOCKFILE} here. Start with: fuenzer-lock add <name> <contract>`);
  return lock;
}

async function confirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) {
    throw new Error("Can't ask for confirmation here. Review the hashes, then pass --yes");
  }
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await prompt.question(question)).trim());
  } finally {
    prompt.close();
  }
}

function describeSource({ source, ref }: ContractCode): string {
  if (!ref) return source;
  return `${source} (owner ${ref.owner}, tag "${printable(ref.tag)}")`;
}

function isReference({ source }: { source: string }): boolean {
  return source === "externalRef";
}

function describeExecutable(executable: Executable): string {
  if (executable.source === "wasm") return executable.wasmHash;
  const { owner, tag } = executable.ref;
  return `reference (owner ${owner}, tag "${printable(tag)}")`;
}

/** UTC, to the second. */
function time(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

/** The SDK rejects with plain objects as well as with errors. */
function messageOf(error: unknown): string {
  const message =
    typeof error === "object" && error !== null && "message" in error ? error.message : error;
  return printable(String(message)) || "Unknown error";
}

/** Text from the network must not be able to control the terminal. */
function printable(text: string): string {
  return text.replace(/\p{C}/gu, "?");
}
