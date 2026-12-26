# fuenzer-lock

package-lock for smart contracts: if a dependency's code changes, your contract
stops sending it money.

- **Library** (`crates/fuenzer-lock`): your Stellar contract checks the code hash
  of a dependency in the same transaction, right before it calls it.
- **CLI** (`packages/cli`): records the hashes of the contracts you depend on and
  fails in CI when one changes.

Not audited. The demo runs on testnet only.

## CLI

Needs Node.js 22.12 or newer.

```sh
git clone https://github.com/Yogs4R/fuenzer-lock.git
cd fuenzer-lock
npm ci

npx fuenzer-lock hash CC7LVVLLU6E3IBQ62PJ2TJ2FWGQRB2O5DWOGCQXDCHIUABP6JARDEONK
npx fuenzer-lock add factory CC7LVVLLU6E3IBQ62PJ2TJ2FWGQRB2O5DWOGCQXDCHIUABP6JARDEONK
npx fuenzer-lock check
```

| Command | What it does |
|---|---|
| `hash <contract>` | Shows the hash of the code a contract runs, and where it comes from |
| `add <name> <contract>` | Records a contract in `fuenzer.lock.json` |
| `check [--json]` | Compares every recorded contract with the network |
| `update <name> [--yes]` | Shows the old and new hash, then records the new one |

Commit `fuenzer.lock.json` and run `check` in CI:

| Exit code | Meaning |
|---|---|
| 0 | Every contract matches |
| 1 | At least one contract changed |
| 2 | Could not check, for example because the network is down |

The default network is testnet. For mainnet, pass `--network mainnet` and
`--rpc-url` with a server from the
[provider list](https://developers.stellar.org/docs/data/apis/rpc/providers).
The CLI only reads: it sends no transactions and never asks for a secret key.

The CLI is an early warning. Code can still change after the check, which is why
the library checks inside the transaction.

## Demo

```sh
npm run demo
```

It runs the attack on testnet with throwaway accounts: a plain vault loses the
deposit, and a vault with fuenzer-lock refuses to send it.

## Development

```sh
stellar contract build      # Stellar CLI v30 or newer. The tests need the Wasm
cargo test
npm test
npm run test:testnet        # the CLI against real contracts, about 1 minute
```

Limits and known risks are in [docs/SECURITY-REVIEW.md](docs/SECURITY-REVIEW.md).

## License

MIT
