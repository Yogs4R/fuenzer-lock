// Sections come in as the visitor scrolls to them, each in its own way. The page
// is complete without this: nothing is hidden unless this script runs, and
// nothing moves when the visitor prefers reduced motion.

const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";

type Move = (group: HTMLElement) => void;

/** Move up out of a mask, for headings. */
const unmask: Move = (group) =>
  play([group], 700, 0, {
    clipPath: ["inset(0 0 100% 0)", "inset(0 0 -20% 0)"],
    transform: ["translateY(70%)", "none"],
  });

/** Come up one after another. */
const rise: Move = (group) =>
  play(partsOf(group), 600, 70, { opacity: [0, 1], transform: ["translateY(22px)", "none"] });

/** Come in from the left like lines of a log. */
const slide: Move = (group) =>
  play(partsOf(group), 550, 50, { opacity: [0, 1], transform: ["translateX(-32px)", "none"] });

/** Open from left to right, like typing. */
const wipe: Move = (group) =>
  play([group], 800, 0, { clipPath: ["inset(0 100% 0 0)", "inset(0 0 0 0)"] });

/** Fill a hash diagonally, cell by cell. */
const ripple: Move = (group) =>
  [...group.children].forEach((cell, index) => {
    const distance = (index % 16) + Math.floor(index / 16) * 2;
    play([cell], 420, 0, { opacity: [0, 1], transform: ["scale(0.3)", "none"] }, distance * 22);
  });

const MOVES: [selector: string, move: Move][] = [
  [".section h2, .closing h2", unmask],
  [".section h2 + p, .shared-action, .tabs, .limits, .questions, .closing-actions", rise],
  [".transactions, .steps", slide],
  [".contract .hash", ripple],
  [".snippet pre", wipe],
];

export function setUpReveal(): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  if (scrollY === 0) ripple(document.querySelector<HTMLElement>("#hash")!);

  const moves = new Map<Element, Move>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        target.classList.remove("before-reveal");
        moves.get(target)!(target as HTMLElement);
      }
    },
    // Less than the footer's height, or the last part of the page would never show
    // on a tall screen.
    { rootMargin: "0px 0px -40px 0px" },
  );
  for (const [selector, move] of MOVES) {
    for (const group of document.querySelectorAll(selector)) {
      // Never hide what the visitor already sees.
      const { top, height } = group.getBoundingClientRect();
      if (height > 0 && top < innerHeight) continue;
      moves.set(group, move);
      group.classList.add("before-reveal");
      observer.observe(group);
    }
  }
}

function partsOf(group: HTMLElement): Element[] {
  return group.matches("ul, dl, .questions, .closing-actions") ? [...group.children] : [group];
}

function play(
  elements: Element[],
  duration: number,
  stagger: number,
  frames: PropertyIndexedKeyframes,
  delay = 0,
): void {
  elements.forEach((element, index) =>
    element.animate(frames, {
      duration,
      delay: delay + index * stagger,
      easing: EASE,
      fill: "backwards",
    }),
  );
}
