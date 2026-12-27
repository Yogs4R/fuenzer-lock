import "@fontsource-variable/schibsted-grotesk/wght.css";
import "@fontsource-variable/martian-mono/wght.css";
import "./style.css";
import type { Demo, View } from "./demo.ts";
import { setUpGitHubButton } from "./github.ts";
import { announce, draw } from "./screen.ts";

const button = document.querySelector<HTMLButtonElement>("#next")!;
const stepLabel = document.querySelector<HTMLElement>("#step")!;
const problem = document.querySelector<HTMLElement>("#problem")!;

const EMPTY: View = {
  step: 0,
  plain: { held: 0, stolen: 0 },
  locked: { held: 0, kept: 0 },
  transactions: [],
};

let demo: Demo | undefined;
let onClick: () => Promise<void> = start;
let working = false;

setUpMenu();
void setUpGitHubButton();
draw(EMPTY);
void run(start);

button.addEventListener("click", () => void run(onClick));

/** Run one task at a time. If it fails, the button offers it again. */
async function run(task: () => Promise<void>): Promise<void> {
  if (working) return;
  working = true;
  problem.hidden = true;
  try {
    await task();
  } catch (error) {
    console.error(error);
    onClick = task;
    setButton("Try again", false);
    problem.textContent = explain(error);
    problem.hidden = false;
  } finally {
    working = false;
  }
}

/** Load the Stellar SDK after the page is visible, then the first hash. */
async function start(): Promise<void> {
  setButton("Reading the code from testnet...", true);
  const module = await import("./demo.ts");
  demo ??= new module.Demo();
  demo.view.hash ??= await module.initialHash();
  draw(demo.view);
  await offerNextStep();
}

async function offerNextStep(): Promise<void> {
  const { STEPS } = await import("./demo.ts");
  const { step } = demo!.view;
  const next = STEPS[step];
  if (next) {
    stepLabel.textContent = `Step ${step + 1} of ${STEPS.length}. `;
    setButton(next.button, false);
    onClick = runStep;
  } else {
    stepLabel.textContent = "Demo finished. ";
    setButton("Start over", false);
    onClick = async () => {
      demo!.restart();
      draw(demo!.view);
      await offerNextStep();
    };
  }
}

async function runStep(): Promise<void> {
  await demo!.next((busy) => {
    setButton(busy, true);
    draw(demo!.view);
  });
  draw(demo!.view);
  const { plain, locked } = demo!.view;
  if (locked.refusedWith !== undefined) {
    announce(
      `Plain vault: ${plain.stolen} XLM stolen. ` +
        `With Fuenzer Lock: payment refused, ${locked.kept} XLM kept.`,
    );
  }
  await offerNextStep();
}

/** `aria-disabled` keeps the keyboard focus on the button while it works. */
function setButton(text: string, busy: boolean): void {
  button.textContent = text;
  button.setAttribute("aria-disabled", String(busy));
}

function explain(error: unknown): string {
  const known = error instanceof Error && error.name === "DemoError";
  const what = known ? error.message : "The Stellar testnet did not answer.";
  return `${what} Completed steps are saved.`;
}

function setUpMenu(): void {
  const toggle = document.querySelector<HTMLButtonElement>(".menu-button")!;
  const menu = document.querySelector<HTMLElement>("#menu")!;
  const setOpen = (open: boolean) => {
    menu.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
  };
  toggle.addEventListener("click", () => setOpen(!menu.classList.contains("open")));
  menu.addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !menu.classList.contains("open")) return;
    setOpen(false);
    toggle.focus();
  });
}
