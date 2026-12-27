# Releasing

A tag like `v0.1.0` runs [release.yml](../.github/workflows/release.yml):

1. It checks that the tag, `packages/cli/package.json` and `Cargo.toml` have the
   same version, and that the tag is on `main`.
2. It runs all of CI.
3. It publishes the command line tool to npm and the library to crates.io.
4. It creates a GitHub Release with notes made from the commit messages.

The website is separate. Every push to `main` deploys it after CI passes.

## One-time setup

Save both tokens in Settings > Secrets and variables > Actions. Never put them
anywhere else.

| Secret | Where to create it | Scope |
|---|---|---|
| `NPM_TOKEN` | npmjs.com > Access Tokens > Granular | Read and write for packages, with "bypass 2FA". The first release needs all packages. Limit it to `fuenzer-lock` afterwards |
| `CARGO_REGISTRY_TOKEN` | crates.io > Account Settings > API Tokens | `publish-new` and `publish-update`, crate `fuenzer-lock`. crates.io also needs a verified email address |

Without a token, that registry is skipped with a warning and the GitHub Release
is still created. Add the token later and run the workflow again from the
Actions page: a version that is already published is skipped.

## Release a version

`v0.1.0` needs no version change. For later versions, first commit the new number
to `main`:

```sh
# Edit version in Cargo.toml and packages/cli/package.json, then:
cargo update --workspace
npm install
git commit -am "chore(release): v0.2.0"
git push origin main
```

When CI has passed, tag it:

```sh
git tag v0.2.0
git push origin v0.2.0
```

From a phone: Releases > Draft a new release > type a new tag `v0.2.0` on `main` >
Publish. The workflow fills in the notes.

A version like `0.2.0-beta.1` goes to the npm tag `next` and is marked as a
pre-release.

## If something goes wrong

- **The first job failed.** Nothing was published. Delete the tag, fix the
  version, and tag again.
- **One registry failed.** Run the failed jobs again.
- **A bad version was published.** A version number can't be used twice. Release a
  fix with the next number, then run `npm deprecate fuenzer-lock@0.2.0 "use 0.2.1"`
  and `cargo yank fuenzer-lock@0.2.0`.
