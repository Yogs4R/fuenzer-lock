import { readFile, rename, writeFile } from "node:fs/promises";
import { isContractId, isNetwork, type CodeSource, type Network } from "@fuenzer-lock/core";

export const LOCKFILE = "fuenzer.lock.json";

export interface LockedContract {
  id: string;
  wasmHash: string;
  source: CodeSource;
  recordedAt: string;
}

export interface Lockfile {
  version: 1;
  network: Network;
  contracts: Record<string, LockedContract>;
}

/** Read the lock file, or return undefined if there is none. */
export async function loadLockfile(): Promise<Lockfile | undefined> {
  let text: string;
  try {
    text = await readFile(LOCKFILE, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    return parse(JSON.parse(text));
  } catch (error) {
    throw new Error(`${LOCKFILE} is not valid: ${(error as Error).message}`);
  }
}

/** Replace the lock file in one step, so a crash can't leave half of it. */
export async function saveLockfile(lock: Lockfile): Promise<void> {
  const temporary = `${LOCKFILE}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(lock, null, 2)}\n`);
  await rename(temporary, LOCKFILE);
}

export function isValidName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(name);
}

function parse(value: unknown): Lockfile {
  if (!isObject(value)) throw new Error("expected an object");
  if (value.version !== 1) throw new Error("unsupported version");
  if (!isNetwork(value.network)) throw new Error("unknown network");
  if (!isObject(value.contracts)) throw new Error("missing contracts");

  const contracts: Lockfile["contracts"] = {};
  for (const [name, entry] of Object.entries(value.contracts)) {
    const at = `contract ${JSON.stringify(name)}`;
    if (!isValidName(name)) throw new Error(`${at}: invalid name`);
    if (!isObject(entry)) throw new Error(`${at}: expected an object`);
    const { id, wasmHash, source, recordedAt } = entry;
    if (!isContractId(id)) throw new Error(`${at}: invalid id`);
    if (typeof wasmHash !== "string" || !/^[0-9a-f]{64}$/.test(wasmHash)) {
      throw new Error(`${at}: invalid wasmHash`);
    }
    if (source !== "wasm" && source !== "externalRef") throw new Error(`${at}: invalid source`);
    if (typeof recordedAt !== "string") throw new Error(`${at}: invalid recordedAt`);
    contracts[name] = { id, wasmHash, source, recordedAt };
  }
  return { version: 1, network: value.network, contracts };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
