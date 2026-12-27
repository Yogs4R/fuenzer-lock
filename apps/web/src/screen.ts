// Draws the state of the demos. It knows nothing about the network.

import type { View } from "./demo.ts";
import { HashGrid } from "./hash-grid.ts";
import { MAIN_LABELS, MAIN_REFUSED, SHARED_LABELS, SHARED_REFUSED } from "./labels.ts";
import type { Transaction } from "./runner.ts";
import type { SharedView } from "./shared.ts";

const EXPLORER = "https://stellar.expert/explorer/testnet/tx/";
const SQUARES = 15;
const XLM_PER_SQUARE = 10;

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const announcer = find("#announcer");
const mainGrid = new HashGrid(find("#hash"), find("#code-status"));
const vaults = { plain: vault("#plain"), locked: vault("#locked") };
const shared = ["a", "b"].map((letter) => ({
  grid: new HashGrid(find(`#shared-${letter} .hash`), find(`#shared-${letter} .code-status`)),
  outcome: find(`#shared-${letter} .outcome`),
}));

export function drawMain(view: View, recorded: boolean): void {
  const change = mainGrid.draw(view.hash, view.approved);
  const { plain, locked } = view;

  const codeChanged = view.approved !== undefined && view.hash !== view.approved;
  const refused = locked.refusedWith !== undefined;
  find("#approved-hash").textContent = view.approved
    ? `${view.approved.slice(0, 8)}...${view.approved.slice(-8)}`
    : "None yet";

  drawSquares(vaults.plain.squares, plain.held, "stolen", plain.stolen);
  drawSquares(vaults.locked.squares, locked.held, "kept", locked.kept);
  if (refused) {
    drawText(
      vaults.plain,
      plain.stolen,
      "stolen",
      `Sent ${plain.stolen} XLM to the new code. The operator took it.`,
    );
    drawText(vaults.locked, 0, "stolen", `Refused. The ${locked.kept} XLM never left your wallet.`);
  } else {
    const waiting = "Waiting for the first deposit.";
    drawText(
      vaults.plain,
      plain.held,
      "held",
      codeChanged ? "Doesn't look at the code." : plain.held ? "Paid without a check." : waiting,
    );
    drawText(
      vaults.locked,
      locked.held,
      "held",
      codeChanged
        ? "Will check before it pays."
        : locked.held
          ? "Checked the code, then paid."
          : waiting,
    );
  }
  vaults.plain.amount.classList.toggle("stolen", plain.stolen > 0);

  drawTransactions(
    find("#transactions-list"),
    view.transactions,
    Object.values(MAIN_LABELS),
    MAIN_REFUSED,
    locked.refusedWith,
  );
  find("#transactions-recorded").hidden = !recorded;

  if (refused) {
    announce(
      `Plain vault: ${plain.stolen} XLM stolen. ` +
        `With Fuenzer Lock: payment refused, ${locked.kept} XLM kept.`,
    );
  } else if (change) {
    announce(change);
  }
}

export function drawShared(view: SharedView): void {
  const changes = shared.map(({ grid, outcome }, index) => {
    const code = view.refusedWith?.[index];
    setLines(outcome, code === undefined ? [] : ["Payment refused", `CodeChanged ${code}`]);
    return grid.draw(view.hashes?.[index], view.approved);
  });
  drawTransactions(
    find("#shared-transactions"),
    view.transactions,
    Object.values(SHARED_LABELS),
    SHARED_REFUSED,
    view.refusedWith?.[0],
  );
  if (view.refusedWith) announce("Both payments refused.");
  else if (changes[0]) announce(`Both contracts: ${changes[0]}`);
}

/** Tell screen readers what happened, once. */
function announce(text: string): void {
  if (announcer.textContent !== text) announcer.textContent = text;
}

/** Confirmed transactions link to the explorer. The others say "not yet". */
function drawTransactions(
  list: HTMLElement,
  transactions: Transaction[],
  labels: string[],
  refusedLabel: string,
  refusedWith: number | undefined,
): void {
  const confirmed = transactions.map(({ label, hash }) => {
    const link = document.createElement("a");
    link.href = EXPLORER + hash;
    link.target = "_blank";
    link.rel = "noopener";
    link.append(span(label), span(hash.slice(0, 8), "mono"));
    link.setAttribute("aria-label", `${label}, opens the explorer in a new tab`);
    return link;
  });
  const waiting = labels.slice(transactions.length).map((label) => row(label, "not yet"));
  const refused =
    refusedWith === undefined
      ? row(refusedLabel, "not yet")
      : row(refusedLabel, `CodeChanged ${refusedWith}`);
  refused.classList.toggle("waiting", refusedWith === undefined);
  waiting.forEach((item) => item.classList.add("waiting"));
  list.replaceChildren(
    ...[...confirmed, ...waiting, refused].map((item) => {
      const entry = document.createElement("li");
      entry.append(item);
      return entry;
    }),
  );
}

function row(label: string, result: string): HTMLElement {
  const element = document.createElement("div");
  element.append(span(label), span(result, "reason"));
  return element;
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
    const state =
      index < heldSquares ? "held" : index < heldSquares + extraSquares ? extraState : "";
    square.style.setProperty("--index", String(index % 10));
    // No attribute for an empty square, so it has no animation.
    if (state) square.className = state;
    else square.removeAttribute("class");
  });
  const label = extra > 0 ? `${held} XLM held, ${extra} XLM ${extraState}` : `${held} XLM held`;
  element.setAttribute("aria-label", label);
}

function drawText(
  vault: { amount: HTMLElement; label: HTMLElement; explanation: HTMLElement },
  amount: number,
  label: string,
  explanation: string,
): void {
  vault.amount.textContent = `${amount} XLM`;
  vault.label.textContent = label;
  vault.explanation.textContent = explanation;
}

/** The first line is the outcome, the second an error code. */
function setLines(element: HTMLElement, lines: string[]): void {
  element.replaceChildren(...lines.map((line, index) => span(line, index ? "error-code" : "")));
}

function vault(selector: string) {
  const element = find(`${selector} .squares`);
  const squares = Array.from({ length: SQUARES }, () => span(""));
  element.append(...squares);
  return {
    squares: { element, squares },
    amount: find(`${selector} .amount`),
    label: find(`${selector} .amount-label`),
    explanation: find(`${selector} .explanation`),
  };
}

function span(text: string, className = ""): HTMLElement {
  const element = document.createElement("span");
  element.textContent = text;
  element.className = className;
  return element;
}
