// Parts of the page move into place as the visitor scrolls to them. Everything
// stays visible the whole time: a part is only shifted while it is still below
// the screen and about to come in, so a screenshot of the whole page is complete.

const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
/** Shift a part when it is this close below the screen. */
const NEAR_PX = 240;

type Move = (group: HTMLElement) => Animation[];

const riseFar: Move = (group) => shift([group], 800, 0, "translateY(48px)");
const rise: Move = (group) => shift(partsOf(group), 650, 70, "translateY(28px)");
/** Come in from the left like lines of a log. */
const slide: Move = (group) => shift(partsOf(group), 600, 45, "translateX(-32px)");
/** Stretch from left to right, like typing. */
const stretch: Move = (group) => {
  group.style.transformOrigin = "left";
  return shift([group], 700, 0, "scaleX(0.86)");
};
/** Settle a hash diagonally, cell by cell. */
const ripple: Move = (group) =>
  [...group.children].flatMap((cell, index) => {
    const distance = (index % 16) + Math.floor(index / 16) * 2;
    return shift([cell], 420, 0, "scale(0.6)", distance * 22);
  });

const MOVES: [selector: string, move: Move][] = [
  [".section h2, .closing h2", riseFar],
  [
    ".section h2 + p, .shared-action, .check-form, .tabs, .limits, .questions, .closing-actions",
    rise,
  ],
  [".transactions, .steps", slide],
  [".contract .hash", ripple],
  [".snippet pre", stretch],
];

export function setUpReveal(): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (scrollY === 0) start(ripple(document.querySelector<HTMLElement>("#hash")!));
  // Nothing moves on a page that is not scrolled.
  addEventListener("scroll", watch, { once: true, passive: true });
}

function watch(): void {
  const moves = new Map<Element, Move>();
  const ready = new Map<Element, Animation[]>();

  const visible = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        visible.unobserve(target);
        start(ready.get(target)!);
      }
    },
    // Less than the footer's height, so the last part of the page gets there too.
    { rootMargin: "0px 0px -40px 0px" },
  );
  const near = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target, boundingClientRect } of entries) {
        if (!isIntersecting) continue;
        near.unobserve(target);
        // Never move what the visitor already sees.
        if (boundingClientRect.top < innerHeight) continue;
        ready.set(target, moves.get(target)!(target as HTMLElement));
        visible.observe(target);
      }
    },
    { rootMargin: `0px 0px ${NEAR_PX}px 0px` },
  );
  for (const [selector, move] of MOVES) {
    for (const group of document.querySelectorAll(selector)) {
      moves.set(group, move);
      near.observe(group);
    }
  }
}

function partsOf(group: HTMLElement): Element[] {
  return group.matches("ul, dl, .questions, .closing-actions") ? [...group.children] : [group];
}

/** Hold the elements at `from`. `start` lets them move to their own place. */
function shift(
  elements: Element[],
  duration: number,
  stagger: number,
  from: string,
  delay = 0,
): Animation[] {
  return elements.map((element, index) => {
    const animation = element.animate(
      { transform: [from, "none"] },
      { duration, delay: delay + index * stagger, easing: EASE, fill: "backwards" },
    );
    animation.pause();
    return animation;
  });
}

function start(animations: Animation[]): void {
  for (const animation of animations) animation.play();
}
