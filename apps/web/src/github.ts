// The GitHub button: official icon, and a star count only when it is known.

import mark from "@primer/octicons/build/svg/mark-github-16.svg?raw";

const API = "https://api.github.com/repos/Yogs4R/fuenzer-lock";
const CACHE_KEY = "github-stars";
const CACHE_MS = 10 * 60 * 1_000;

export async function setUpGitHubButton(): Promise<void> {
  document.querySelector(".github-mark")!.innerHTML = mark;
  document.querySelector(".github-mark svg")!.setAttribute("aria-hidden", "true");
  const stars = cached() ?? (await fetchStars());
  if (stars === undefined) return;
  const count = document.querySelector<HTMLElement>(".github-count")!;
  count.textContent = new Intl.NumberFormat("en", { notation: "compact" }).format(stars);
  count.hidden = false;
}

function cached(): number | undefined {
  try {
    const { stars, at } = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? "{}");
    return Number.isInteger(stars) && Date.now() - at < CACHE_MS ? stars : undefined;
  } catch {
    return undefined;
  }
}

async function fetchStars(): Promise<number | undefined> {
  try {
    const response = await fetch(API);
    if (!response.ok) return undefined;
    const { stargazers_count: stars } = await response.json();
    if (!Number.isInteger(stars)) return undefined;
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ stars, at: Date.now() }));
    return stars;
  } catch {
    return undefined;
  }
}
