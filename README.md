<p align="center">
  <img src="apps/web/public/og.png" alt="Fuenzer Lock: when the code changes, the money stops" width="70%" />
</p>

<h1 align="center">Fuenzer Lock</h1>

<p align="center">
  <b>package-lock for smart contracts</b><br>
  If a dependency's code changes, your Stellar contract stops sending it money.
</p>

<p align="center">
  <a href="https://github.com/Yogs4R/fuenzer-lock/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Yogs4R/fuenzer-lock/ci.yml?branch=main&style=flat-square&label=CI" alt="CI status" /></a>
  <a href="https://crates.io/crates/fuenzer-lock"><img src="https://img.shields.io/crates/v/fuenzer-lock?style=flat-square&logo=rust&logoColor=white" alt="crates.io version" /></a>
  <a href="https://www.npmjs.com/package/fuenzer-lock"><img src="https://img.shields.io/npm/v/fuenzer-lock?style=flat-square&logo=npm&logoColor=white" alt="npm version" /></a>
  <img src="https://img.shields.io/badge/Stellar-testnet-15181B?style=flat-square&logo=stellar&logoColor=white" alt="Stellar testnet" />
  <img src="https://img.shields.io/badge/soroban--sdk-30-1F3DFF?style=flat-square&logo=rust&logoColor=white" alt="soroban-sdk 30" />
  <img src="https://img.shields.io/badge/Node.js-22.12%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 22.12 or newer" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow?style=flat-square" alt="MIT license" /></a>
</p>

<p align="center">
  <a href="https://lock.fuenzer.web.id"><b>Try the demo</b></a> •
  <a href="https://youtu.be/SzLDwWX6FGI"><b>Watch the video</b></a> •
  <a href="#the-problem">About</a> •
  <a href="#preview">Preview</a> •
  <a href="#install-the-library">Library</a> •
  <a href="#install-the-command-line-tool">Command line</a> •
  <a href="#how-to-run">How to run</a> •
  <a href="#proof-on-testnet">Proof</a> •
  <a href="#limits">Limits</a> •
  <a href="docs/ARCHITECTURE.md">Architecture</a> •
  <a href="docs/SECURITY-REVIEW.md">Security review</a>
</p>

---

Fuenzer Lock is a Rust library for Stellar smart contracts, with a command line
tool and a [demo you can try in your browser](https://lock.fuenzer.web.id). It refuses to pay
while the code is not the one you approved.

> [!WARNING]
> Testnet demo. Not audited.

## The problem

DeFi contracts often send money to contracts written by someone else: a vault
pays a strategy, an aggregator pays a pool. If that other contract can be
upgraded, its owner can replace the code at any time. Your contract doesn't
notice and keeps paying.

Since Protocol 28, contracts can also share one code reference. Whoever controls
the reference replaces the code of all of them with one change.

## Who it is for

- **Developers of vaults, escrows and aggregators** add the library, so their
  contract stops paying when a dependency's code changes.
- **Teams that depend on contracts they can't change** run the command line tool
  in CI, so they hear about a change before they release.

## How it works

1. **Approve.** Your admin reviews the dependency's code and approves its hash.
2. **Check.** Right before it pays, your contract compares the hash the
   dependency runs now with the approved one, in the same transaction.
3. **Refuse.** If they differ, the call fails and the transaction is undone.

## Preview

<p align="center">
  <img src="docs/images/demo-desktop.png" alt="The website after the attack: the plain vault lost 50 XLM, the locked vault lost nothing" width="72%" />
  &nbsp;
  <img src="docs/images/demo-phone.png" alt="The same screen on a phone" width="20%" />
</p>
<p align="center">
  <i>Both vaults got the same payment after the code was replaced. Only one checked.</i>
</p>

## Install the library

In your contract's folder, with `soroban-sdk` 30:

```sh
cargo add fuenzer-lock
```

```rust
use fuenzer_lock::LockError;

/// `expected` is the hash the admin reviewed.
pub fn approve_strategy(env: Env, expected: BytesN<32>) -> Result<(), LockError> {
    // Read the admin from storage. Never take it from the caller.
    fuenzer_lock::approve(&env, &admin(&env), &strategy(&env), &expected)
}

pub fn deposit(env: Env, user: Address, amount: i128) -> Result<(), LockError> {
    user.require_auth();
    let strategy = strategy(&env);
    // Move tokens and update balances here, before the check.
    fuenzer_lock::check(&env, &strategy)?;
    StrategyClient::new(&env, &strategy).deposit(&env.current_contract_address(), &amount);
    Ok(())
}
```

`admin` and `strategy` read addresses your contract stored when it was deployed.
[`vault-locked`](contracts/vault-locked/src/lib.rs) is a complete example.

| Function | What it does |
|---|---|
| `approve` | Approves the code a dependency runs now, if it is the hash you reviewed |
| `approve_next` | Approves the next version early, so a planned upgrade doesn't stop payments |
| `check`, `check_all` | Fail unless the dependencies run approved code |
| `revoke` | Withdraws an approval |
| `current_hash` | Reads the hash a dependency runs now |

| Error | Meaning |
|---|---|
| `NotApproved` 7001 | Nobody approved this dependency |
| `CodeChanged` 7002 | It no longer runs the approved code |
| `NotAContract` 7003 | The address has no Wasm code |
| `HashMismatch` 7004 | The reviewed hash is not the one it runs now |

Read the [rules for integrators](crates/fuenzer-lock/src/lib.rs) before you use
it. The most important one: make no other call between `check` and the payment.

## Install the command line tool

Needs Node.js 22.12 or newer.

```sh
npx fuenzer-lock add factory CC7LVVLLU6E3IBQ62PJ2TJ2FWGQRB2O5DWOGCQXDCHIUABP6JARDEONK
npx fuenzer-lock check
```

To install it for good: `npm install -g fuenzer-lock`

| Command | What it does |
|---|---|
| `hash <contract>` | Shows the hash of the code a contract runs, and where it comes from |
| `add <name> <contract>` | Records a contract in `fuenzer.lock.json` |
| `check [--json]` | Compares every recorded contract with the network |
| `update <name> [--yes]` | Shows the old and new hash, then records the new one |
| `history <name>` | Lists code changes the server still knows, also ones that were undone |

Commit `fuenzer.lock.json` and run `check` in CI. It exits with 0 if every
contract matches, 1 if one changed, and 2 if it could not check, for example
because the network is down.

`history` finds what `check` can't: code that was replaced and then put back. It
prints the period it searched. RPC servers keep events for a limited time, about
7 days on testnet. It exits with 0 only if it could search back to the day you
recorded the contract and found no change, with 1 if the code changed, and with 2
if it can't know. A change of a Protocol 28 code reference leaves no event, so for
contracts that use one the answer is 2 at best.

The default network is testnet. For mainnet, pass `--network mainnet` and
`--rpc-url` with a server from the
[provider list](https://developers.stellar.org/docs/data/apis/rpc/providers).
Reading mainnet has not been tested. The tool only reads: it sends no
transactions and never asks for a secret key.

It is an early warning. Code can still change after it looks, which is why the
library checks inside the transaction.

## How to run

Needs Node.js 22.12 or newer and an internet connection. No environment variables, wallet or secret keys.

Open [lock.fuenzer.web.id](https://lock.fuenzer.web.id). You need no wallet. Or
run it in the terminal:

```sh
git clone https://github.com/Yogs4R/fuenzer-lock.git
cd fuenzer-lock
npm ci
npm run demo
```

It takes about 40 seconds and runs the attack on testnet with throwaway
accounts. Two vaults get the same deposits, and then the strategies' code is
replaced. The plain vault loses the next deposit. The vault with Fuenzer Lock
refuses to send it.

To run the website locally: `npm run dev -w @fuenzer-lock/web`

## Proof on testnet

If stellar.expert is unavailable, use the official links.

| Contract | ID | Official link |
|---|---|---|
| Demo factory | [`CC7LVVLLU6E3IBQ62PJ2TJ2FWGQRB2O5DWOGCQXDCHIUABP6JARDEONK`](https://stellar.expert/explorer/testnet/contract/CC7LVVLLU6E3IBQ62PJ2TJ2FWGQRB2O5DWOGCQXDCHIUABP6JARDEONK) | [Stellar Lab](https://lab.stellar.org/r/testnet/contract/CC7LVVLLU6E3IBQ62PJ2TJ2FWGQRB2O5DWOGCQXDCHIUABP6JARDEONK) |
| Shared code (Protocol 28) | [`CCLXVWTVWO2SH3X6OG3IU5VWG2O6XDQNYMXNRG5Y6THYIVSX5NBOJLDD`](https://stellar.expert/explorer/testnet/contract/CCLXVWTVWO2SH3X6OG3IU5VWG2O6XDQNYMXNRG5Y6THYIVSX5NBOJLDD) | [Stellar Lab](https://lab.stellar.org/r/testnet/contract/CCLXVWTVWO2SH3X6OG3IU5VWG2O6XDQNYMXNRG5Y6THYIVSX5NBOJLDD) |

One run of the demo, recorded on 27 December 2026:

| Step | Transaction | Official link |
|---|---|---|
| Create your set of contracts | [`5c5a854f`](https://stellar.expert/explorer/testnet/tx/5c5a854fbdef883f4a27d08935b9a886df83afa0baaaabc1783b6bd2e30eaa90) | [Horizon](https://horizon-testnet.stellar.org/transactions/5c5a854fbdef883f4a27d08935b9a886df83afa0baaaabc1783b6bd2e30eaa90) |
| Approve the code | [`f486c9bf`](https://stellar.expert/explorer/testnet/tx/f486c9bf662c882e2fef2ee6d7fbcbb3085d70b5f177f535f96b0998e8f556e3) | [Horizon](https://horizon-testnet.stellar.org/transactions/f486c9bf662c882e2fef2ee6d7fbcbb3085d70b5f177f535f96b0998e8f556e3) |
| Deposit 100 XLM in the plain vault | [`9da30c96`](https://stellar.expert/explorer/testnet/tx/9da30c96666483f012fb609f06f91fe5eb9155d6adabe4066782fd7be662b27b) | [Horizon](https://horizon-testnet.stellar.org/transactions/9da30c96666483f012fb609f06f91fe5eb9155d6adabe4066782fd7be662b27b) |
| Deposit 100 XLM in the locked vault | [`d3694130`](https://stellar.expert/explorer/testnet/tx/d3694130b24622c54ba23040b0d462d5ba3a4e34967fc70a7ca95633e044f350) | [Horizon](https://horizon-testnet.stellar.org/transactions/d3694130b24622c54ba23040b0d462d5ba3a4e34967fc70a7ca95633e044f350) |
| Replace the code behind the plain vault | [`20d266c2`](https://stellar.expert/explorer/testnet/tx/20d266c2728a370d2666830ed2ab7497fb310ab2e37055994a992f7cec84f021) | [Horizon](https://horizon-testnet.stellar.org/transactions/20d266c2728a370d2666830ed2ab7497fb310ab2e37055994a992f7cec84f021) |
| Replace the code behind the locked vault | [`f3f8b318`](https://stellar.expert/explorer/testnet/tx/f3f8b3188ddaf6b101bc8fd05496d7d53a900263abee7764ac0cd7641fb04de2) | [Horizon](https://horizon-testnet.stellar.org/transactions/f3f8b3188ddaf6b101bc8fd05496d7d53a900263abee7764ac0cd7641fb04de2) |
| Deposit 50 XLM in the plain vault | [`0d29bb10`](https://stellar.expert/explorer/testnet/tx/0d29bb10968379df96cd228c7399121a1663986f1604e39b764395148ab10849) | [Horizon](https://horizon-testnet.stellar.org/transactions/0d29bb10968379df96cd228c7399121a1663986f1604e39b764395148ab10849) |
| Deposit 50 XLM in the locked vault | Refused: `CodeChanged` 7002 | None, never sent |

One change to shared code, two contracts:

| Step | Transaction | Official link |
|---|---|---|
| Create two contracts that share code | [`84740784`](https://stellar.expert/explorer/testnet/tx/8474078424b6ca1691ccf51bcd783403813eb67a165d666990ffdba4056819ec) | [Horizon](https://horizon-testnet.stellar.org/transactions/8474078424b6ca1691ccf51bcd783403813eb67a165d666990ffdba4056819ec) |
| Approve the code of contract A | [`6cbe6440`](https://stellar.expert/explorer/testnet/tx/6cbe6440e43147a92473192fa25ad900940a685dd7d469a696ba73c8539b0248) | [Horizon](https://horizon-testnet.stellar.org/transactions/6cbe6440e43147a92473192fa25ad900940a685dd7d469a696ba73c8539b0248) |
| Approve the code of contract B | [`644ecd54`](https://stellar.expert/explorer/testnet/tx/644ecd541e67816b679a0a83f340f0bc477c8b73b209e29692013ef905a517d6) | [Horizon](https://horizon-testnet.stellar.org/transactions/644ecd541e67816b679a0a83f340f0bc477c8b73b209e29692013ef905a517d6) |
| Replace the shared code, once | [`2adf10a1`](https://stellar.expert/explorer/testnet/tx/2adf10a1f3444b8db87f393272a11eebe52181e585fcdf901761439135b91709) | [Horizon](https://horizon-testnet.stellar.org/transactions/2adf10a1f3444b8db87f393272a11eebe52181e585fcdf901761439135b91709) |
| Deposit in both vaults | Refused: `CodeChanged` 7002, twice | None, never sent |

Code replaced and put back, which only `history` shows:

| Step | Transaction | Official link |
|---|---|---|
| Replace the code | [`21ea9d78`](https://stellar.expert/explorer/testnet/tx/21ea9d7843fdc1f6080dba535163e62269b72d6d67cc0acf22077a44081078ac) | [Horizon](https://horizon-testnet.stellar.org/transactions/21ea9d7843fdc1f6080dba535163e62269b72d6d67cc0acf22077a44081078ac) |
| Put the recorded code back | [`5b413ca0`](https://stellar.expert/explorer/testnet/tx/5b413ca05832c9d86ef6d9215cb93d4aaeb88b22c317c91d87b8dce1bad8cee0) | [Horizon](https://horizon-testnet.stellar.org/transactions/5b413ca05832c9d86ef6d9215cb93d4aaeb88b22c317c91d87b8dce1bad8cee0) |

A refused deposit fails while it is simulated, so it is never sent and has no
transaction. CI rebuilds the contracts and compares them with the hashes in
[deployments/testnet.json](deployments/testnet.json).

## Limits

1. **Money already inside the other contract is still at risk.** Fuenzer Lock
   stops new payments, not a theft of what is already there.
2. **A swap that is undone before you pay goes unnoticed.** An owner can change
   the code, edit the records, and put the approved code back. The hash matches
   again, and new deposits can be stolen. Prefer dependencies whose upgrades are
   time-locked or need several signers, and run `fuenzer-lock history` to see
   swaps afterwards.
3. **Contracts behind the other contract need their own approval.** Only the
   addresses you list in `check_all` are checked.
4. It protects only contracts that use the library.
5. It is as safe as the admin key. Use a multisig admin.
6. An exit that skips the check, like the demo vault's `emergency_withdraw`, runs
   code nobody approved. Users should refuse any extra transfer it asks them to
   sign.
7. `check` can't prove who called your contract.
8. No third party has audited it.

Tests demonstrate limits 1, 2, 6 and 7. See the
[security review](docs/SECURITY-REVIEW.md).

## Roadmap

- A maximum amount per dependency, to limit what an owner can steal
- Finding indirect dependencies automatically
- A third-party audit

## Other projects

These projects work on related problems. Some fit your case better, and they can
be used together.

| Project | What it does | How Fuenzer Lock differs |
|---|---|---|
| [Keyholder](https://github.com/bagusardin25/Keyholder) | Shows who can change a contract's code, before you trust it | Acts after a change, inside your contract |
| [Proofgate](https://github.com/Soro-merge/proofgate) | Blocks a contract's own upgrade until attesters approve and a delay has passed | Installed by the contract that pays, without help from the other side |
| [SoroGuard](https://github.com/bldalex21-hub/soroguard) | Scans source code and stores the results on-chain | Doesn't judge code, only notices that it changed |
| [Asset Guard](https://github.com/dnxcore/asset-guard) | Checks that a token comes from the right issuer | Checks the code of Wasm contracts, not tokens |

## Development

```sh
stellar contract build      # Stellar CLI v30 or newer. The tests need the Wasm
cargo test
npm test
npm run test:testnet        # the command line tool against real contracts
npm run record              # record a new demo run for the website
```

| Document | Content |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | How the contracts, library, tool and website work |
| [Requirements](docs/PRD.md) | What the project has to do, and for whom |
| [Security review](docs/SECURITY-REVIEW.md) | What was checked, what was found, what it can't detect |
| [Releasing](docs/RELEASING.md) | How a version reaches GitHub, npm and crates.io |
| [Contributing](CONTRIBUTING.md) | Set up, checks and rules for changes |
| [Security policy](SECURITY.md) | How to report a vulnerability |
| [Code of Conduct](CODE_OF_CONDUCT.md) | How we treat each other |

## License

[MIT](LICENSE)
