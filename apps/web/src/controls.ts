// The button that moves a demo forward, its messages, and the recorded run that
// replaces the demo when testnet doesn't answer.

import type { Demo, Progress, Recording } from "./runner.ts";

interface Options<V extends Progress> {
  root: HTMLElement;
  /** Said next to the button when the demo is finished. */
  conclusion: string;
  /** Loaded after the page is visible, because the Stellar SDK is large. */
  load(): Promise<Demo<V, unknown>>;
  loadRecording(): Promise<Recording<V>>;
  draw(view: V, recorded: boolean): void;
}

export function setUpControls<V extends Progress>(options: Options<V>): void {
  const { root, draw } = options;
  const find = <T extends HTMLElement>(name: string) => root.querySelector<T>(`.${name}`)!;
  const button = find<HTMLButtonElement>("next");
  const recordedButton = find<HTMLButtonElement>("see-recorded");
  const recordedLabel = find("recorded-label");
  const stepLabel = find("step");
  const problem = find("problem");

  let demo: Demo<V, unknown> | undefined;
  let onClick = start;
  let working = false;

  button.addEventListener("click", () => void run(onClick));
  recordedButton.addEventListener("click", () => {
    void run(async () => {
      // The button that had the focus disappears.
      button.focus();
      await play();
    });
  });
  void run(start);

  /** Run one task at a time. If it fails, the button offers it again. */
  async function run(task: () => Promise<void>): Promise<void> {
    if (working) return;
    working = true;
    problem.hidden = true;
    recordedButton.hidden = true;
    try {
      await task();
    } catch (error) {
      console.error(error);
      onClick = task;
      setButton("Try again", false);
      problem.textContent = explain(error, demo?.view.step ?? 0);
      problem.hidden = false;
      recordedButton.hidden = false;
    } finally {
      working = false;
    }
  }

  async function start(): Promise<void> {
    recordedLabel.hidden = true;
    setButton("Reading the code from testnet...", true);
    demo ??= await options.load();
    draw(demo.view, false);
    await demo.prepare();
    offerNextStep(demo);
  }

  function offerNextStep(live: Demo<V, unknown>): void {
    const { view, buttons } = live;
    draw(view, false);
    showStep(view.step, buttons, "Start over");
    onClick = async () => {
      if (view.step < buttons.length) {
        await live.next((busy) => {
          setButton(busy, true);
          draw(view, false);
        });
        offerNextStep(live);
      } else {
        live.restart();
        await start();
      }
    };
  }

  async function play(): Promise<void> {
    const { recordedAt, buttons, views } = await options.loadRecording();
    const date = new Date(recordedAt).toLocaleDateString("en", { dateStyle: "long" });
    recordedLabel.textContent = `Recorded run from ${date}. Real testnet results, not live.`;
    recordedLabel.hidden = false;
    const show = (step: number) => {
      draw(views[step]!, true);
      showStep(step, buttons, "Try the live demo");
      onClick = step < buttons.length ? async () => show(step + 1) : start;
    };
    show(0);
  }

  function showStep(step: number, buttons: string[], last: string): void {
    const next = buttons[step];
    stepLabel.textContent = next
      ? `Step ${step + 1} of ${buttons.length}. `
      : `${options.conclusion} `;
    setButton(next ?? last, false);
  }

  /** `aria-disabled` keeps the keyboard focus on the button while it works. */
  function setButton(text: string, busy: boolean): void {
    button.textContent = text;
    button.setAttribute("aria-disabled", String(busy));
  }
}

function explain(error: unknown, completed: number): string {
  const known = error instanceof Error && error.name === "DemoError";
  const what = known ? error.message : "The Stellar testnet did not answer.";
  return completed > 0 ? `${what} Completed steps are saved.` : what;
}
