// Runs both website demos on testnet and saves what they showed. The website
// offers the recording, labelled as one, when testnet doesn't answer.
//
// Usage: npm run record

import { writeFile } from "node:fs/promises";
import { createDemo } from "../apps/web/src/demo.ts";
import type { Demo, Progress, Recording } from "../apps/web/src/runner.ts";
import { createSharedDemo } from "../apps/web/src/shared.ts";

const FILE = new URL("../deployments/recorded-runs.json", import.meta.url);

async function record<V extends Progress, S>(demo: Demo<V, S>): Promise<Recording<V>> {
  await demo.prepare();
  const views = [structuredClone(demo.view)];
  while (demo.view.step < demo.buttons.length) {
    await demo.next(() => {});
    views.push(structuredClone(demo.view));
  }
  return { recordedAt: new Date().toISOString(), buttons: demo.buttons, views };
}

const [main, shared] = await Promise.all([record(createDemo()), record(createSharedDemo())]);
await writeFile(FILE, `${JSON.stringify({ main, shared }, null, 2)}\n`);
for (const { label, hash } of [main, shared].flatMap(({ views }) => views.at(-1)!.transactions)) {
  console.log(`${label}\n  https://stellar.expert/explorer/testnet/tx/${hash}`);
}
