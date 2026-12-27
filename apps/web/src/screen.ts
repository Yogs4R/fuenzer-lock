// Draws the state of the demo. It knows nothing about the network.

import type { View } from "./demo.ts";

const SQUARES = 15;
const XLM_PER_SQUARE = 10;
const FLIP_MS = 26;

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const grid = find("#hash");
const status = find("#code-status");
const announcer = find("#announcer");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const cells = addSpans(grid, 64);
const vaults = {
  plain: vault("#plain"),
  locked: vault("#locked"),
};
let shownHash: string | undefined;
let flip = 0;

export function draw(view: View): void {
  drawHash(view.hash, view.approved);

  const { plain, locked } = view;
  drawSquares(vaults.plain.squares, plain.held, "stolen", plain.stolen);
  vaults.plain.held.textContent = `${plain.held} XLM held`;
  setLines(vaults.plain.outcome, plain.stolen > 0 ? [`${plain.stolen} XLM stolen`] : []);

  drawSquares(vaults.locked.squares, locked.held, "kept", locked.kept);
  vaults.locked.held.textContent = `${locked.held} XLM held`;
  setLines(
    vaults.locked.outcome,
    locked.refusedWith === undefined ? [] : [`${locked.kept} XLM kept`],
    locked.refusedWith === undefined ? undefined : `CodeChanged ${locked.refusedWith}`,
  );
}

function drawHash(hash: string | undefined, approved: string | undefined): void {
  if (hash === undefined) {
    grid.setAttribute("aria-label", "Code hash, loading");
    return;
  }
  const isChanged = (index: number) => approved !== undefined && hash[index] !== approved[index];
  const total = cells.filter((_, index) => isChanged(index)).length;
  const summary =
    approved === undefined
      ? "Not approved yet"
      : total === 0
        ? "Same as approved"
        : `${total} of 64 changed`;

  if (hash !== shownHash) {
    // Animate only a change the visitor can see happen, not a page load.
    const animate = shownHash !== undefined && total > 0 && !reducedMotion.matches;
    const run = ++flip;
    grid.setAttribute("aria-label", `Code hash ${hash}`);
    let order = 0;
    cells.forEach((cell, index) => {
      const show = () => {
        cell.textContent = hash[index]!;
        cell.classList.toggle("changed", isChanged(index));
        cell.classList.toggle("flip", animate && isChanged(index));
      };
      if (!animate || !isChanged(index)) return show();
      const position = ++order;
      setTimeout(() => {
        if (run !== flip) return;
        show();
        setStatus(`${position} of 64 changed`, true);
      }, position * FLIP_MS);
    });
    shownHash = hash;
    if (!animate) setStatus(summary, total > 0);
    announce(summary);
  } else if (total === 0) {
    if (status.textContent !== summary) announce(summary);
    setStatus(summary, false);
  }
}

function setStatus(text: string, changed: boolean): void {
  status.textContent = text;
  status.classList.toggle("changed", changed);
}

/** Tell screen readers what happened. */
export function announce(text: string): void {
  announcer.textContent = text;
}

function drawSquares(
  { element, squares }: { element: HTMLElement; squares: HTMLElement[] },
  held: number,
  extraState: "stolen" | "kept",
  extra: number,
): void {
  const heldSquares = Math.round(held / XLM_PER_SQUARE);
  const extraSquares = Math.round(extra / XLM_PER_SQUARE);
  squares.forEach((square, index) => {
    square.className =
      index < heldSquares ? "held" : index < heldSquares + extraSquares ? extraState : "";
  });
  const label = extra > 0 ? `${held} XLM held, ${extra} XLM ${extraState}` : `${held} XLM held`;
  element.setAttribute("aria-label", label);
}

function setLines(element: HTMLElement, lines: string[], errorCode?: string): void {
  const spans = lines.map((line) => span(line));
  if (errorCode !== undefined) spans.push(span(errorCode, "error-code"));
  element.replaceChildren(...spans);
}

function vault(selector: string) {
  const element = find(`${selector} .squares`);
  return {
    squares: { element, squares: addSpans(element, SQUARES) },
    held: find(`${selector} p.held`),
    outcome: find(`${selector} .outcome`),
  };
}

function addSpans(parent: HTMLElement, count: number): HTMLElement[] {
  const spans = Array.from({ length: count }, () => span(""));
  parent.append(...spans);
  return spans;
}

function span(text: string, className = ""): HTMLElement {
  const element = document.createElement("span");
  element.textContent = text;
  element.className = className;
  return element;
}
