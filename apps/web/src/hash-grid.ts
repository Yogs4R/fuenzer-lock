// A code hash as 64 cells. Characters that differ from the approved hash flip to
// red one at a time.

const FLIP_MS = 26;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

export class HashGrid {
  readonly #grid: HTMLElement;
  readonly #status: HTMLElement;
  readonly #cells: HTMLElement[];
  #shown: string | undefined;
  #run = 0;

  constructor(grid: HTMLElement, status: HTMLElement) {
    this.#grid = grid;
    this.#status = status;
    this.#cells = Array.from({ length: 64 }, () => document.createElement("span"));
    grid.append(...this.#cells);
  }

  /** Draw the hash. Returns what changed in words, or undefined if nothing did. */
  draw(hash: string | undefined, approved: string | undefined): string | undefined {
    const key = `${hash} ${approved}`;
    if (key === this.#shown) return undefined;
    const isUpdate = this.#shown !== undefined;
    this.#shown = key;
    const run = ++this.#run;

    if (hash === undefined) {
      this.#cells.forEach((cell) => cell.replaceChildren());
      this.#grid.setAttribute("aria-label", "Code hash, loading");
      this.#setStatus("", false);
      return undefined;
    }

    const isChanged = (index: number) => approved !== undefined && hash[index] !== approved[index];
    const total = this.#cells.filter((_, index) => isChanged(index)).length;
    const summary =
      approved === undefined
        ? "Not approved yet"
        : total === 0
          ? "Same as approved"
          : `${total} of 64 changed`;
    this.#grid.setAttribute("aria-label", `Code hash ${hash}`);

    // Animate a change the visitor sees happen, not a page load.
    const animate = isUpdate && total > 0 && !reducedMotion.matches;
    let order = 0;
    this.#cells.forEach((cell, index) => {
      const show = () => {
        cell.textContent = hash[index]!;
        cell.classList.toggle("changed", isChanged(index));
        cell.classList.toggle("flip", animate && isChanged(index));
      };
      if (!animate || !isChanged(index)) return show();
      const position = ++order;
      setTimeout(() => {
        if (run !== this.#run) return;
        show();
        this.#setStatus(`${position} of 64 changed`, true);
      }, position * FLIP_MS);
    });
    if (!animate) this.#setStatus(summary, total > 0);
    return isUpdate ? summary : undefined;
  }

  #setStatus(text: string, changed: boolean): void {
    this.#status.textContent = text;
    this.#status.classList.toggle("changed", changed);
  }
}
