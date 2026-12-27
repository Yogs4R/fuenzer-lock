// The parts of the page that have nothing to do with the demos.

import menuIcon from "@primer/octicons/build/svg/three-bars-16.svg?raw";
import closeIcon from "@primer/octicons/build/svg/x-16.svg?raw";

export function setUpMenu(): void {
  const toggle = document.querySelector<HTMLButtonElement>(".menu-button")!;
  const menu = document.querySelector<HTMLElement>("#menu")!;
  const isOpen = () => menu.classList.contains("open");
  const setOpen = (open: boolean) => {
    menu.classList.toggle("open", open);
    toggle.innerHTML = open ? closeIcon : menuIcon;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };
  setOpen(false);
  toggle.addEventListener("click", () => {
    setOpen(!isOpen());
    // The links come before the button in the page, so move the focus to them.
    if (isOpen()) menu.querySelector("a")!.focus();
  });
  document.addEventListener("click", (event) => {
    // The icon that was pressed is already replaced, so look at the event's path.
    if (isOpen() && !event.composedPath().includes(toggle)) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !isOpen()) return;
    setOpen(false);
    toggle.focus();
  });
}

/** Links to a section scroll there and leave the address without a "#". */
export function setUpLinks(): void {
  document.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    const section = link && document.querySelector<HTMLElement>(link.hash);
    if (!section) return;
    event.preventDefault();
    section.scrollIntoView();
    // Like the browser does, so the Tab key continues from there.
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
  });

  // A shared link such as /#install still works. Jump there at once: a smooth
  // scroll would miss it, because the lists above are filled in the meantime.
  const arrive = () => {
    if (!location.hash) return;
    const section = document.getElementById(location.hash.slice(1));
    history.replaceState(null, "", location.pathname + location.search);
    section?.scrollIntoView({ behavior: "instant" });
  };
  if (document.readyState === "complete") arrive();
  else addEventListener("load", () => setTimeout(arrive));
}

/** Without JavaScript both panels are visible, so the tabs are added here. */
export function setUpTabs(): void {
  const list = document.querySelector<HTMLElement>("[role=tablist]")!;
  const tabs = [...list.querySelectorAll<HTMLButtonElement>("[role=tab]")];
  const select = (selected: HTMLButtonElement) => {
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")!)!.hidden = !active;
    }
  };
  list.hidden = false;
  select(tabs[0]!);
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(tab));
    tab.addEventListener("keydown", (event) => {
      const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (move === undefined) return;
      const next = tabs[(index + move + tabs.length) % tabs.length]!;
      select(next);
      next.focus();
    });
  });
}

export function setUpCopyButtons(): void {
  let count = 0;
  for (const snippet of document.querySelectorAll<HTMLElement>(".snippet")) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy";
    button.textContent = "Copy";
    // Announces "Copied" to screen readers.
    button.setAttribute("aria-live", "polite");
    button.addEventListener("click", async () => {
      const code = snippet.querySelector("code")!.textContent;
      const copied = await navigator.clipboard.writeText(code).then(
        () => true,
        () => false,
      );
      button.textContent = copied ? "Copied" : "Select and copy";
      setTimeout(() => (button.textContent = "Copy"), 2_000);
    });
    const title = snippet.querySelector("h3")!;
    button.setAttribute("aria-describedby", (title.id = `snippet-${++count}`));
    title.after(button);
  }
}
