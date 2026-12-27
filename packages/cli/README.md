# fuenzer-lock

Record the code hashes of the Stellar contracts you depend on, and fail when
they change.

```sh
npm install -g fuenzer-lock
```

Needs Node.js 22.12 or newer.

```sh
fuenzer-lock add <name> <contract>
fuenzer-lock check
```

| Command | What it does |
|---|---|
| `hash <contract>` | Shows the hash of the code a contract runs, and where it comes from |
| `add <name> <contract>` | Records a contract in `fuenzer.lock.json` |
| `check [--json]` | Compares every recorded contract with the network |
| `update <name> [--yes]` | Shows the old and new hash, then records the new one |

Commit `fuenzer.lock.json` and run `check` in CI. It exits with 0 if every
contract matches, 1 if one changed, and 2 if it could not check.

The default network is testnet. For mainnet, pass `--network mainnet` and
`--rpc-url`. Reading mainnet has not been tested. The tool only reads: it sends
no transactions and never asks for a secret key.

It is an early warning. Code can still change after it looks. To refuse a
payment inside the transaction, use the
[Rust library](https://github.com/Yogs4R/fuenzer-lock#install-the-library).

Not audited. MIT license.
