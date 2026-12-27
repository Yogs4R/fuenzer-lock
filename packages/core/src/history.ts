import { rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { toHex, type CodeReference } from "./index.ts";

/** What a contract was set to run: its own Wasm, or a Protocol 28 reference. */
export type Executable =
  { source: "wasm"; wasmHash: string } | { source: "externalRef"; ref: CodeReference };

export interface CodeChange {
  ledger: number;
  closedAt: Date;
  transaction: string;
  from: Executable;
  to: Executable;
}

export interface CodeHistory {
  /** The ledgers that were searched. Nothing is known about earlier ones. */
  start: { ledger: number; closedAt: Date };
  end: { ledger: number; closedAt: Date };
  /** Oldest first. */
  changes: CodeChange[];
}

/** The subset of `rpc.Server` this file uses. */
export type HistoryReader = Pick<rpc.Server, "getHealth" | "_getLedgers" | "getEvents">;

const TOPIC = "executable_update";
const PAGE_SIZE = 100;
/** The oldest ledgers can disappear while the search starts. */
const START_MARGIN = 20;

/**
 * Find every code change of a contract in the ledgers the server still has.
 * Throws if the search can't reach the newest ledger.
 *
 * A change of a Protocol 28 reference emits no event, so it is not in the list.
 */
export async function readCodeHistory(
  server: HistoryReader,
  contractId: string,
): Promise<CodeHistory> {
  const { oldestLedger, latestLedger: target } = await server.getHealth();
  const startLedger = Math.min(oldestLedger + START_MARGIN, target);
  // Only the time is needed, so skip decoding the whole ledger.
  const { ledgers } = await server._getLedgers({ startLedger, pagination: { limit: 1 } });
  const first = ledgers[0];
  if (first?.sequence !== startLedger) {
    throw new Error("The RPC server did not return the first ledger of the search");
  }

  const filters: rpc.Api.EventFilter[] = [
    {
      type: "system",
      contractIds: [contractId],
      topics: [[xdr.ScVal.scvSymbol(TOPIC).toXDR("base64"), "**"]],
    },
  ];
  const changes: CodeChange[] = [];
  let page = await retry(() => server.getEvents({ startLedger, filters, limit: PAGE_SIZE }));
  for (;;) {
    changes.push(...page.events.map((event) => parseChange(event, contractId)));
    // One request looks at 10,000 ledgers at most, so an empty page is not the
    // end. The end is a page that isn't full and whose cursor reached the target.
    if (page.events.length < PAGE_SIZE && ledgerOf(page.cursor) >= target) break;
    const { cursor } = page;
    page = await retry(() => server.getEvents({ cursor, filters, limit: PAGE_SIZE }));
    if (page.cursor === cursor && page.events.length === 0) {
      if (ledgerOf(cursor) >= target) break;
      throw new Error("The RPC server stopped before the newest ledger");
    }
  }
  return {
    start: { ledger: startLedger, closedAt: fromUnix(first.ledgerCloseTime) },
    end: { ledger: page.latestLedger, closedAt: fromUnix(page.latestLedgerCloseTime) },
    changes,
  };
}

function parseChange(event: rpc.Api.EventResponse, contractId: string): CodeChange {
  const [name, from, to] = event.topic.map((topic): unknown => scValToNative(topic));
  if (
    event.type !== "system" ||
    event.contractId?.contractId() !== contractId ||
    name !== TOPIC ||
    event.topic.length !== 3
  ) {
    throw new Error("The RPC server returned an event that was not asked for");
  }
  return {
    ledger: event.ledger,
    closedAt: validDate(new Date(event.ledgerClosedAt)),
    transaction: event.txHash,
    from: parseExecutable(from),
    to: parseExecutable(to),
  };
}

function parseExecutable(value: unknown): Executable {
  if (Array.isArray(value)) {
    const [kind, content] = value as [unknown, unknown];
    if (kind === "Wasm" && content instanceof Uint8Array) {
      return { source: "wasm", wasmHash: toHex(content) };
    }
    if (kind === "ExternalRef" && typeof content === "object" && content !== null) {
      const { owner, tag } = content as { owner?: unknown; tag?: unknown };
      if (typeof owner === "string" && tag !== undefined) {
        const text = tag instanceof Uint8Array ? new TextDecoder().decode(tag) : String(tag);
        return { source: "externalRef", ref: { owner, tag: text } };
      }
    }
  }
  throw new Error("The RPC server returned a code change this version can't read");
}

/** A cursor starts with the ledger number, shifted by 32 bits. */
function ledgerOf(cursor: string): number {
  return Number(BigInt(cursor.split("-")[0]!) >> 32n);
}

function fromUnix(seconds: string | number): Date {
  return validDate(new Date(Number(seconds) * 1_000));
}

function validDate(date: Date): Date {
  if (Number.isNaN(date.getTime())) throw new Error("The RPC server returned an invalid time");
  return date;
}

/** Public servers sometimes refuse a long search and accept it a moment later. */
async function retry<T>(request: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      const busy = (error as { code?: unknown } | null)?.code === -32001;
      if (!busy || attempt === 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 500));
    }
  }
}
