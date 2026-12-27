# Design: Fuenzer Lock website

The working demo is the first screen, and the usual landing page sections follow it. The contract's code hash is the hero.

## Idea

- A Wasm hash has 64 characters, shown as a 16 x 4 grid, one character per cell.
- When the code is replaced, changed characters flip to red one at a time, about 26 ms apart. This is the main motion of the demo.
- Money is squares too: one square is 10 XLM. Both vaults show 15 squares.

## Tokens

| Role | Value |
|---|---|
| Background | `#F7F8F8` |
| Panel | `#FFFFFF` |
| Text | `#15181B` |
| Secondary text | `#525A61` |
| Hash cell | `#E6E9EB` |
| Lines | `#C9CED2`, light `#E1E4E6` |
| Action and links | `#1F3DFF` |
| Changed code and stolen money only | `#D92D20`, small text `#C2261A` |

Fonts: Schibsted Grotesk for text, Martian Mono for hashes, amounts and code. Self-host both.
Radius 1 to 2 px. No shadows. Smallest text 12 px (mono) or 14 px.

## Square states

| State | Look |
|---|---|
| Empty | 1 px `#D5D9DC` outline |
| Held by the strategy | Solid `#15181B` |
| Stolen | Red diagonal stripes with a red outline |
| Kept in the wallet | 2 px `#1F3DFF` outline |

The states differ by pattern, not only by color.

## Layout

Phone first at 390 px. The headline, hash, vaults and button fit in about one phone screen. From about 960 px every section has two columns. A phone in desktop mode is about 980 px wide, so it gets them too.

On wide screens "How it works" sits under the transactions text and "What it can't do" under the install text, so the left column has no large gaps. On a phone every section comes one after another. The background changes where the topic does: page color for the demo, the contract check and install, white for transactions and questions, `#EAEEFF` for the shared code, dark for the end. The navbar sticks to the top.

| Section | Content |
|---|---|
| Navbar | Logo and name, Demo, How it works, Install, FAQ, GitHub button. On a phone, from the right: a hamburger icon, then the GitHub button. The menu opens over the demo without moving it. No hamburger on desktop |
| Demo (`#demo`) | Left: headline, intro, hash grid, approved hash. Right: one panel with "Plain vault" and "Locked vault", then the button |
| Transactions | "Every step is a real transaction", list with explorer links. Steps that have not happened say "not yet" |
| Shared code (`#shared`) | The Protocol 28 demo: two contracts, one change, both payments refused |
| How it works (`#how`) | Approve, Check, Refuse |
| Check a contract (`#check`) | Contract ID, "Read the code", two examples. Shows the hash, its source and the command to record it. Testnet only, no score and no verdict |
| Install (`#install`) | Two tabs, "Rust library" and "Command line", dark code blocks with a title and "Copy" above each. Long commands scroll sideways. Links to crates.io and npm |
| What it can't do | Three limits, always visible, never hidden in the FAQ |
| Questions (`#faq`) | Six questions in native `<details>` |
| Closing call | Dark background, joined with the footer. "Know when the code you pay has changed." with "Add it to your contract" and "Run the demo" |
| Footer | Made by Yogs4R (https://github.com/Yogs4R), MIT license, not audited, Docs, Security review, Report, Privacy, GitHub. Centered on a phone |

Every install command must be run from a clean folder before release. If a command differs from the mockup, the page follows the real command.

## GitHub button

- Two joined parts like GitHub's own star button: the GitHub mark and "Star", then the count.
- 32 px high inside a 44 px touch target. Background `#F6F8FA`, border `#D1D9E0`, text `#25292E`, 13 px semibold, radius 6 px.
- Use the official icon unchanged: `mark-github` from `@primer/octicons`. Don't redraw or recolor it.
- Count: `stargazers_count` from `https://api.github.com/repos/Yogs4R/fuenzer-lock`, fetched in the browser without a token.
- The API allows 60 requests an hour per visitor address. Cache the count in `sessionStorage` for 10 minutes.
- If the request fails, hide the count and keep the button. Never show an invented number.
- The whole button links to the repository.

## Logo

The shield with the hash grid, used for the favicon, the navbar (28 px) and the preview image (`apps/web/public/og.png`, 1200 x 630). The favicon has a white tile behind it so it stays visible in dark browser tabs. Don't redraw or recolor it.

## Privacy page

`/privacy` uses the same header and footer with one text column, 680 px at most. It has no JavaScript.

## Flow

One button moves through the demo:

| Step | Button | Result |
|---|---|---|
| 1 | Approve this code | Status: "Same as approved" |
| 2 | Deposit 100 XLM in each vault | 10 solid squares in each vault |
| 3 | Replace the code | Hash flips, status counts the changed characters |
| 4 | Deposit 50 XLM more | Plain: 5 stolen squares, "50 XLM stolen". Locked: 5 kept squares, "0 XLM stolen". The list shows "CodeChanged 7002" |
| End | Start over | New accounts and a new demo set |

Real testnet steps take several seconds. While waiting, the button says what is happening ("Depositing...") and stays disabled. On failure, say what failed and offer "Try again" and "See a recorded run". A recorded run is labelled with its date.
Never show a result before the network confirms it.
Every amount, hash and link comes from the network. The refusal has no transaction link because it fails in simulation.

## Copy

- Headline: "When the code changes, the money stops."
- Intro: "Your contract pays another contract. Its owner can replace the code at any time. Fuenzer Lock refuses to pay while the code is not the one you approved."
- Next to the demo button: "Testnet, no real money."
- The three limits, in this order:
  1. "**Money already inside the other contract is still at risk.** Fuenzer Lock stops new payments, not a theft of what is already there."
  2. "**A swap that is undone before you pay goes unnoticed.** An owner can change the code, edit the records, and put the approved code back."
  3. "**Contracts behind the other contract need their own approval.** Only the addresses you list are checked."
- Never write "always", "guarantees" or "protects your funds".

## Motion

Each part moves into place once, when the visitor scrolls to it:

| Part | Motion |
|---|---|
| Headings, text, limits, questions | Rise, one after another |
| Transactions, How it works | Lines slide in from the left, one after another |
| Hashes | Cells grow to full size diagonally. The first one does this on load |
| Code blocks | Stretch from left to right |
| Vault squares | Pop in one at a time when money moves |

Scrolling never hides anything. A part is only shifted, and only while it is just below the screen, so a screenshot of the whole page is complete.

## Accessibility

- With `prefers-reduced-motion`, all changed characters turn red at once, and nothing slides, pops or scrolls smoothly.
- The hash grid is one image with a text label. Status changes are announced (`aria-live`).
- Touch targets are at least 44 px. Visible keyboard focus.

## Avoid

Any company logo except the GitHub mark and our own, invented numbers or testimonials, gradients, glass effects, dark crypto look, icon card grids, emoji, badges above the headline, 3D padlocks, slogans.
