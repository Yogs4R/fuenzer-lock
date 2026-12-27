// "Check a contract": reads the code hash of any testnet contract. It gives no
// verdict, because a hash only says which code runs.

import type { ContractCode } from "@fuenzer-lock/core";
import { HashGrid } from "./hash-grid.ts";

const NAME = "my-dependency";

const PROBLEMS = {
  "invalid-id": "This is not a contract ID. It starts with C and has 56 characters.",
  "not-found":
    "There is no contract with this ID on testnet. Is it on mainnet? See the note below.",
  "built-in-token":
    "This is a token contract built into Stellar. It has no Wasm code, so there is no hash to lock.",
  "broken-reference":
    "This contract uses shared code, but the reference doesn't lead to any code right now.",
};

export function setUpCheck(): void {
  const root = document.querySelector<HTMLElement>("#check")!;
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const input = find<HTMLInputElement>("input");
  const button = find<HTMLButtonElement>(".button");
  const problem = find(".problem");
  const hash = find(".hash");
  const status = find(".code-status");
  const source = find(".source");
  const snippet = find(".snippet");
  const grid = new HashGrid(hash, document.createElement("p"));
  let working = false;
  clear();

  find("form").addEventListener("submit", (event) => {
    event.preventDefault();
    void read();
  });
  for (const example of root.querySelectorAll<HTMLButtonElement>("[data-contract]")) {
    example.addEventListener("click", () => {
      if (working) return;
      input.value = example.dataset.contract!;
      void read();
    });
  }

  async function read(): Promise<void> {
    if (working) return;
    working = true;
    clear();
    source.textContent = "";
    setButton("Reading the code...", true);
    // Only a valid ID is sent, so a pasted secret key never leaves the browser.
    const id = input.value.trim();
    try {
      const [{ isContractId, readContractCode }, { getServer }] = await Promise.all([
        import("@fuenzer-lock/core"),
        import("./network.ts"),
      ]);
      if (!isContractId(id)) return showProblem(PROBLEMS["invalid-id"]);
      show(id, await readContractCode(await getServer(), id));
    } catch (error) {
      console.error(error);
      showProblem(explain(error));
    } finally {
      working = false;
      setButton("Read the code", false);
    }
  }

  function show(id: string, code: ContractCode): void {
    grid.draw(code.wasmHash, undefined);
    status.textContent = `${id.slice(0, 4)}...${id.slice(-4)}`;
    source.textContent = code.ref
      ? `Source: shared reference "${code.ref.tag}", kept by ${code.ref.owner}. ` +
        "Whoever controls it can replace this code."
      : "Source: wasm. The contract points to this code itself.";
    find("code.command").textContent = `npx fuenzer-lock add ${NAME} ${id}`;
    snippet.hidden = false;
  }

  function showProblem(text: string): void {
    problem.textContent = text;
    problem.hidden = false;
  }

  /** An old result must not stay next to a new ID. */
  function clear(): void {
    grid.draw(undefined, undefined);
    hash.setAttribute("aria-label", "No code hash yet");
    status.textContent = "";
    source.textContent = "Enter an ID or choose an example.";
    snippet.hidden = true;
    problem.hidden = true;
  }

  /** `aria-disabled` keeps the keyboard focus on the button while it works. */
  function setButton(text: string, busy: boolean): void {
    button.textContent = text;
    button.setAttribute("aria-disabled", String(busy));
  }
}

function explain(error: unknown): string {
  const reason = (error as { reason?: keyof typeof PROBLEMS } | null)?.reason;
  return reason ? PROBLEMS[reason] : "The Stellar testnet server did not answer. Try again.";
}
