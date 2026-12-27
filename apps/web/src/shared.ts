// The Protocol 28 demo: two contracts run the code one reference points at, and
// one change replaces the code of both.

import { readContractCode } from "@fuenzer-lock/core";
import deployment from "../../../deployments/testnet.json" with { type: "json" };
import { configuredHash } from "./demo.ts";
import { SHARED_LABELS } from "./labels.ts";
import { DemoError, getServer, sleep } from "./network.ts";
import {
  Demo,
  address,
  contracts,
  depositArgs,
  fundAccounts,
  hashArg,
  publicKey,
  refusal,
  transact,
  type Progress,
  type Session,
  type Step,
} from "./runner.ts";

const DEPOSIT = 50;

interface SharedSet {
  strategy_a: string;
  strategy_b: string;
  vault_a: string;
  vault_b: string;
}

export interface SharedView extends Progress {
  /** Hash each contract runs now. */
  hashes?: [string, string];
  approved?: string;
  /** Error code each vault refused with. */
  refusedWith?: [number, number];
}

type SharedSession = Session<SharedView, SharedSet>;

const approve = (letter: "a" | "b") => ({
  id: `approve-${letter}`,
  busy: `Approving contract ${letter.toUpperCase()}...`,
  run: async (session: SharedSession) => {
    const [hash] = session.view.hashes!;
    const label = letter === "a" ? SHARED_LABELS.approveA : SHARED_LABELS.approveB;
    await transact(session, `approve-${letter}`, label, {
      signer: session.visitor,
      contract: contracts(session)[`vault_${letter}`],
      method: "approve_strategy",
      args: [hashArg(hash)],
    });
    if (letter === "b") session.view.approved = hash;
  },
});

const steps: Step<SharedView, SharedSet>[] = [
  {
    button: "Approve both contracts",
    actions: [
      fundAccounts,
      {
        id: "create",
        busy: "Creating two contracts...",
        run: async (session) => {
          const value = await transact(session, "create", SHARED_LABELS.create, {
            signer: session.visitor,
            contract: deployment.contracts.sharedCode,
            method: "create",
            args: [address(publicKey(session.visitor)), address(publicKey(session.operator))],
          });
          session.set = value as SharedSet;
          session.view.hashes = await strategyHashes(session);
        },
      },
      approve("a"),
      approve("b"),
    ],
  },
  {
    button: "Replace the shared code",
    actions: [
      {
        id: "replace",
        busy: "Replacing the code...",
        run: async (session) => {
          await transact(session, "replace", SHARED_LABELS.replace, {
            signer: session.operator,
            contract: deployment.contracts.sharedCode,
            method: "replace",
            args: [
              address(publicKey(session.visitor)),
              hashArg(deployment.wasmHashes.strategyEvil),
            ],
          });
          session.view.hashes = await strategyHashes(session);
        },
      },
    ],
  },
  {
    button: `Deposit ${DEPOSIT} XLM for each`,
    actions: [
      {
        id: "deposit",
        busy: "Depositing...",
        run: async (session) => {
          const { vault_a, vault_b } = contracts(session);
          const [a, b] = await Promise.all(
            [vault_a, vault_b].map((contract) =>
              refusal({ contract, method: "deposit", args: depositArgs(session, DEPOSIT) }),
            ),
          );
          session.view.refusedWith = [a!, b!];
        },
      },
    ],
  },
];

export const createSharedDemo = () =>
  new Demo<SharedView, SharedSet>({
    storageKey: "fuenzer-lock-shared-demo",
    contract: deployment.contracts.sharedCode,
    steps,
    emptyView: () => ({ step: 0, transactions: [] }),
    prepare: async (view) => {
      if (view.hashes) return;
      const hash = await configuredHash(deployment.contracts.sharedCode);
      view.hashes = [hash, hash];
    },
  });

/** Read both hashes, each through its own contract. */
async function strategyHashes(session: SharedSession): Promise<[string, string]> {
  const server = await getServer();
  const { strategy_a, strategy_b } = contracts(session);
  for (let attempt = 0; attempt < 5; attempt++) {
    const [a, b] = await Promise.all(
      [strategy_a, strategy_b].map((id) => readContractCode(server, id)),
    );
    const previous = session.view.approved;
    if (a!.wasmHash !== previous && b!.wasmHash !== previous) return [a!.wasmHash, b!.wasmHash];
    await sleep(1_000);
  }
  throw new DemoError("Testnet has not shown the new code yet.");
}
