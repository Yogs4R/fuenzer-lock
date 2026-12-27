# fuenzer-lock

Record the code hashes of the Stellar contracts you depend on, and fail when
they change.

```sh
npx fuenzer-lock add <name> <contract>
npx fuenzer-lock check
```

Needs Node.js 22.12 or newer. To install it for good:
`npm install -g fuenzer-lock`

| Command | What it does |
|---|---|
| `hash <contract>` | Shows the hash of the code a contract runs, and where it comes from |
| `add <name> <contract>` | Records a contract in `fuenzer.lock.json` |
| `check [--json]` | Compares every recorded contract with the network |
| `update <name> [--yes]` | Shows the old and new hash, then records the new one |
| `history <name>` | Lists code changes the server still knows, also ones that were undone |

Commit `fuenzer.lock.json` and run `check` in CI. It exits with 0 if every
contract matches, 1 if one changed, and 2 if it could not check.

`history` finds what `check` can't: code that was replaced and then put back. It
prints the period it searched. RPC servers keep events for a limited time, about
7 days on testnet. It exits with 0 only if it could search back to the day you
recorded the contract and found no change, with 1 if the code changed, and with 2
if it can't know. A change of a Protocol 28 code reference leaves no event, so for
contracts that use one the answer is 2 at best.

The default network is testnet. For mainnet, pass `--network mainnet` and
`--rpc-url`. Reading mainnet has not been tested. The tool only reads: it sends
no transactions and never asks for a secret key.

It is an early warning. Code can still change after it looks. To refuse a
payment inside the transaction, use the
[Rust library](https://github.com/Yogs4R/fuenzer-lock#install-the-library).

Not audited. MIT license.
