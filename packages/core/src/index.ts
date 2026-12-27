import { Address, Networks, StrKey, rpc } from "@stellar/stellar-sdk";

export * from "./history.ts";

export const NETWORKS = {
  testnet: {
    passphrase: Networks.TESTNET as string,
    rpcUrl: "https://soroban-testnet.stellar.org" as string | undefined,
  },
  // SDF runs no public mainnet RPC, so the user has to choose a provider.
  mainnet: { passphrase: Networks.PUBLIC as string, rpcUrl: undefined as string | undefined },
};

export type Network = keyof typeof NETWORKS;

/** Where a contract's code hash comes from. */
export type CodeSource = "wasm" | "externalRef";

/** A Protocol 28 executable reference: the owner can change the code. */
export interface CodeReference {
  owner: string;
  tag: string;
}

export interface ContractCode {
  /** SHA-256 of the running Wasm, in lowercase hex. */
  wasmHash: string;
  source: CodeSource;
  ref?: CodeReference;
}

/** The subset of `rpc.Server` this package uses. */
export type HashReader = Pick<
  rpc.Server,
  "getContractInstance" | "getExternalRefWasmHash" | "getNetwork"
>;

/** Why a contract has no hash to read. Other errors mean the network failed. */
export type NoCodeReason = "invalid-id" | "not-found" | "built-in-token" | "broken-reference";

export class NoCodeError extends Error {
  override name = "NoCodeError";
  readonly reason: NoCodeReason;
  constructor(reason: NoCodeReason, message: string, options?: ErrorOptions) {
    super(message, options);
    this.reason = reason;
  }
}

export function isNetwork(value: unknown): value is Network {
  return typeof value === "string" && Object.hasOwn(NETWORKS, value);
}

export function isContractId(value: unknown): value is string {
  return typeof value === "string" && StrKey.isValidContract(value);
}

/**
 * Connect to an RPC server and make sure it serves `network`. Reading from the
 * wrong network would compare unrelated contracts.
 */
export async function connect(
  network: Network,
  rpcUrl = NETWORKS[network].rpcUrl,
): Promise<rpc.Server> {
  if (rpcUrl === undefined) {
    throw new Error(
      `${network} has no default RPC server. Pass --rpc-url with one from ` +
        "https://developers.stellar.org/docs/data/apis/rpc/providers",
    );
  }
  const { protocol, hostname } = new URL(rpcUrl);
  const isLocal = protocol === "http:" && ["localhost", "127.0.0.1"].includes(hostname);
  if (protocol !== "https:" && !isLocal) {
    throw new Error("The RPC URL must use https");
  }
  const server = new rpc.Server(rpcUrl, { allowHttp: isLocal, timeout: 15_000 });
  const { passphrase } = await server.getNetwork();
  if (passphrase !== NETWORKS[network].passphrase) {
    throw new Error(`The RPC server is not on ${network}`);
  }
  return server;
}

/** Read the hash of the code `contractId` runs right now. Throws if it can't. */
export async function readContractCode(
  server: HashReader,
  contractId: string,
): Promise<ContractCode> {
  if (!isContractId(contractId)) {
    throw new NoCodeError(
      "invalid-id",
      "Not a contract address. It starts with C and has 56 characters",
    );
  }
  const { executable } = await server
    .getContractInstance(contractId)
    .catch(missing("not-found", "There is no contract with this address on this network"));
  switch (executable.type) {
    case "contractExecutableWasm":
      return { wasmHash: toHex(executable.wasmHash.value), source: "wasm" };
    case "contractExecutableExternalRef": {
      const ref = executable.externalRef;
      return {
        wasmHash: toHex(
          await server
            .getExternalRefWasmHash(ref)
            .catch(missing("broken-reference", "The code reference does not lead to any code")),
        ),
        source: "externalRef",
        ref: {
          owner: Address.fromScAddress(ref.executableOwner).toString(),
          tag: ref.tag.toString(),
        },
      };
    }
    case "contractExecutableStellarAsset":
      throw new NoCodeError(
        "built-in-token",
        "This is a built-in token contract. It has no Wasm code to lock",
      );
  }
}

/** The SDK rejects with `{code, message}`, and 400 or 404 mean the entry is not there. */
function missing(reason: NoCodeReason, message: string) {
  return (cause: unknown): never => {
    const code = (cause as { code?: unknown } | null)?.code;
    if (code === 404 || code === 400) throw new NoCodeError(reason, message, { cause });
    throw cause;
  };
}

export function toHex(bytes: Uint8Array): string {
  if (bytes.length !== 32) {
    throw new Error("The RPC server returned an invalid Wasm hash");
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
