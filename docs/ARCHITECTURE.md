# Architecture

English version of [`ARCHITECTURE.id.md`](ARCHITECTURE.id.md), which is in
Indonesian.

```mermaid
flowchart LR
  U[User] -->|deposit| V[Vault with fuenzer-lock]
  V -->|1. read the current hash| S[Strategy contract]
  V -->|2. hash matches: pay| S
  V -->|2. hash changed: refuse| X[Transaction undone]
  CLI[Command line tool] -->|read through RPC| S
  CLI --> F[fuenzer.lock.json]
```

## Repository

```text
crates/fuenzer-lock/        the Rust library (main product)
crates/test-dependency/     small contract used only by tests
crates/demo-tests/          tests of the demo contracts, run on the built Wasm
contracts/strategy-honest/  honest strategy that can be upgraded
contracts/strategy-evil/    malicious version, for the demo only
contracts/vault-plain/      vault without protection
contracts/vault-locked/     vault with fuenzer-lock
contracts/demo-factory/     creates one demo set per visitor
contracts/shared-code/      two strategies behind one Protocol 28 code reference
packages/core/              reads code hashes, used by the tool and the website
packages/cli/               the command line tool
apps/web/                   the demo website (Vite)
scripts/                    demo, recording, deployment and testnet tests
deployments/                contract IDs, Wasm hashes and the recorded runs
```

| Part | Built with |
|---|---|
| Contracts | Rust, soroban-sdk 30, target `wasm32v1-none` |
| Build and deployment | Stellar CLI 30 |
| Tool, core and website | TypeScript, Node.js 22.12+, `@stellar/stellar-sdk` 17 |
| Hosting and CI | GitHub Pages, GitHub Actions |

## Library

- `approve`, `approve_next` and `revoke` call `admin.require_auth()`. The
  contract **must read the admin from its own storage**. If a caller could choose
  the admin, anyone could approve any code.
- `approve` takes the hash the admin reviewed, so code can't be swapped between
  the review and the approval.
- `check` reads the hash with `Address::executable()`, which follows Protocol 28
  references to the real hash.
- Approvals live in the persistent storage of the contract that uses the library,
  under `LockKey::FuenzerLock(Address)`. The next approved hash is under
  `LockKey::FuenzerNext(Address)`.
- When `check` first sees the next approved hash, it becomes the approved one.
  Going back to the old code is then refused.
- Lifetimes are extended on approval. Missing data leads to a refusal, never to
  an approval.
- A result of `check` is only valid until the next call to another contract. With
  several dependencies, check each one again right before its call:

  ```rust
  fuenzer_lock::check_all(&env, &vec![&env, a.clone(), b.clone()])?; // fail early
  fuenzer_lock::check(&env, &a)?;
  AClient::new(&env, &a).deposit(&vault, &amount);
  fuenzer_lock::check(&env, &b)?; // calling A may have changed B
  BClient::new(&env, &b).deposit(&vault, &amount);
  ```

## Demo contracts

The token is testnet XLM through its built-in contract, so no trustline is
needed.

- **Token flow.** A vault gives its strategy an allowance for the exact amount,
  and the strategy collects it. If the check fails, the allowance is undone too.
- **One strategy per vault.** With a shared one, the plain vault's losses would
  drain the locked vault and make the comparison misleading.
- **Withdrawals.** `withdraw` is refused after a code change.
  `emergency_withdraw` skips the check, for the signer's own balance only. It
  still calls the new code, so it can fail.
- **Shared code.** `shared-code` owns one code reference per visitor and deploys
  two strategies that use it. `replace` changes the code of both at once.
- **Lifetime.** Entries on testnet start with about 7 days to live. The
  deployment extends the demo to about 120 days.

## Command line tool

`packages/core` checks that the server serves the expected network, reads the
contract instance, and follows a Protocol 28 reference if there is one.

`fuenzer.lock.json` records the ID, the hash and its source (`wasm` or
`externalRef`). A changed source with the same hash also counts as a change,
because someone else may now control the code. If one contract changed and another
can't be read, the exit code is 1.

`history` reads the system event `executable_update` with `getEvents`. One request
searches 10,000 ledgers at most, so the tool follows the cursor to the newest
ledger and exits with 2 if the search breaks off. A change of a Protocol 28
reference emits no event, so for contracts that use one the best answer is 2.

## Website

A static site without a backend. The browser creates two throwaway testnet
accounts, a visitor and a strategy operator, and funds them with Friendbot. Their
keys stay in `sessionStorage`.

Each transaction is noted before it is sent. If the answer gets lost, a retry
looks for that transaction first, so nothing is paid twice. A reloaded page
continues where it stopped. Results appear only after the network confirms them.

"Check a contract" reads the hash of any testnet contract with `packages/core`. It
sends only a valid contract ID and gives no verdict.

If testnet doesn't answer, the page offers to try again or to see a recorded run,
which is labelled.

GitHub Actions deploys the site after all tests pass. To build for another path,
set `BASE_PATH`, for example `BASE_PATH=/fuenzer-lock/`.

The text of the page is in the HTML, so search engines and AI tools can read it
without JavaScript. `llms.txt` has a summary, and `/privacy` says what the site
stores and contacts.

A tag like `v0.1.0` publishes a release. See [RELEASING.md](RELEASING.md).

## Security

| Risk | How it is handled |
|---|---|
| Someone else approves malicious code | Admin from the contract's own storage, `require_auth`, and a test |
| Code swapped after the review | The `expected` parameter |
| A leftover allowance | Exact amount and short lifetime |
| A wrong answer from an RPC server | The tool is an early warning, the library is the guard |
| Code swapped and restored | Not detected. See [Limits](../README.md#limits) |

Details are in the [security review](SECURITY-REVIEW.md).
