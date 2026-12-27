# Contributing

Thank you for helping. By taking part you agree to the
[Code of Conduct](CODE_OF_CONDUCT.md). Report security problems as described in
[SECURITY.md](SECURITY.md), not in an issue.

For a larger change, open an issue first so we can agree on the approach.

## Set up

You need:

- Rust with the `wasm32v1-none` target (`rust-toolchain.toml` installs both)
- [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30 or newer
- Node.js 22.12 or newer

```sh
git clone https://github.com/Yogs4R/fuenzer-lock.git
cd fuenzer-lock
npm ci
stellar contract build   # the tests need the compiled contracts
```

## Where things are

| Folder | Content |
|---|---|
| `crates/fuenzer-lock` | The Rust library |
| `packages/cli`, `packages/core` | The command line tool, and the code that reads hashes |
| `contracts` | The demo contracts |
| `apps/web` | The website. [DESIGN.md](DESIGN.md) describes how it looks |
| `docs` | [Architecture](docs/ARCHITECTURE.md), [requirements](docs/PRD.md), [security review](docs/SECURITY-REVIEW.md), [releasing](docs/RELEASING.md) |

## Check your change

CI runs these. Run them before you open a pull request:

```sh
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
npm run typecheck
npm test
npm run build -w @fuenzer-lock/web
```

`npm run test:testnet` and `npm run demo` use the real testnet and are not part
of CI.

## Rules

- Testnet only. Never commit a secret key.
- A change to the library needs a test that fails without it.
- The contracts on testnet must match the source. If a change alters a Wasm hash,
  CI fails until the maintainer deploys the contracts again. Say so in the pull
  request.
- If the website stores new data or contacts a new service, update
  `apps/web/privacy.html`.
- Don't write that Fuenzer Lock is audited or that it guarantees anything.
- Write code, comments and documentation in English.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org). The release
notes are made from them.

| Type | Use |
|---|---|
| `feat` | Something new for users |
| `fix` | A bug fix |
| `docs` | Documentation |
| `test`, `refactor`, `chore`, `ci`, `build` | Everything else |

Example: `feat(cli): add check command`
