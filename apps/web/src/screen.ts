// Draws the state of the demos. It knows nothing about the network.

import type { View } from "./demo.ts";
import { HashGrid } from "./hash-grid.ts";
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

  drawSquares(vaults.plain.squares, plain.held, "stolen", plain.stolen);
  vaults.plain.held.textContent = `${plain.held} XLM held`;
  setLines(vaults.plain.outcome, plain.stolen > 0 ? [`${plain.stolen} XLM stolen`] : []);

  const refused = locked.refusedWith !== undefined;
  drawSquares(vaults.locked.squares, locked.held, "kept", locked.kept);
  vaults.locked.held.textContent = `${locked.held} XLM held`;
  setLines(
    vaults.locked.outcome,
    refused ? [`${locked.kept} XLM kept`, `CodeChanged ${locked.refusedWith}`] : [],
  );

  drawTransactions(
    find("#transactions-list"),
    view.transactions,
    refused ? `Deposit ${locked.kept} XLM in the locked vault` : undefined,
  );
  find("#transactions-empty").hidden = view.transactions.length > 0;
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
    view.refusedWith && "Both deposits",
  );
  if (view.refusedWith) announce("Both payments refused.");
  else if (changes[0]) announce(`Both contracts: ${changes[0]}`);
}

/** Tell screen readers what happened, once. */
function announce(text: string): void {
  if (announcer.textContent !== text) announcer.textContent = text;
}

function drawTransactions(
  list: HTMLElement,
  transactions: Transaction[],
  refused: string | undefined,
): void {
  const items: HTMLElement[] = transactions.map(({ label, hash }) => {
    const link = document.createElement("a");
    link.href = EXPLORER + hash;
    link.target = "_blank";
    link.rel = "noopener";
    link.append(span(label), span(`${hash.slice(0, 8)}...`, "mono"));
    link.setAttribute("aria-label", `${label}, opens the explorer in a new tab`);
    return link;
  });
  if (refused !== undefined) {
    const row = document.createElement("div");
    row.append(span(refused), span("Refused in simulation, nothing was sent", "reason"));
    items.push(row);
  }
  list.replaceChildren(
    ...items.map((item) => {
      const row = document.createElement("li");
      row.append(item);
      return row;
    }),
  );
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
    held: find(`${selector} p.held`),
    outcome: find(`${selector} .outcome`),
  };
}

function span(text: string, className = ""): HTMLElement {
  const element = document.createElement("span");
  element.textContent = text;
  element.className = className;
  return element;
}
