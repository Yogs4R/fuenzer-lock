import "@fontsource-variable/schibsted-grotesk/wght.css";
import "@fontsource-variable/martian-mono/standard.css";
import "./style.css";
import { setUpControls } from "./controls.ts";
import type { View } from "./demo.ts";
import { setUpGitHubButton } from "./github.ts";
import { setUpCopyButtons, setUpMenu, setUpTabs } from "./page.ts";
import type { Recording } from "./runner.ts";
import { drawMain, drawShared } from "./screen.ts";
import type { SharedView } from "./shared.ts";

setUpMenu();
setUpTabs();
setUpCopyButtons();
void setUpGitHubButton();

async function recordings() {
  const { default: runs } = await import("../../../deployments/recorded-runs.json");
  return runs as unknown as { main: Recording<View>; shared: Recording<SharedView> };
}

setUpControls<View>({
  root: document.querySelector<HTMLElement>("#demo")!,
  conclusion: "Same payment, same moment. Only one vault checked.",
  load: async () => (await import("./demo.ts")).createDemo(),
  loadRecording: async () => (await recordings()).main,
  draw: drawMain,
});

setUpControls<SharedView>({
  root: document.querySelector<HTMLElement>("#shared")!,
  conclusion: "One change, two contracts, both payments refused.",
  load: async () => (await import("./shared.ts")).createSharedDemo(),
  loadRecording: async () => (await recordings()).shared,
  draw: drawShared,
});
