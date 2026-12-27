# Product requirements

English version of [`PRD.id.md`](PRD.id.md), which is in Indonesian.

## Summary

Fuenzer Lock makes a Stellar smart contract refuse to call another contract if
that contract's code changed since it was last approved. Think of
`package-lock.json`, for contracts that hold money.

## Problem

DeFi applications often send funds to contracts written by others. If such a
contract can be upgraded, its owner can replace the code without the application
knowing, and the application keeps sending funds.

Protocol 28 widens the risk: one owner can replace the code of many contracts
with one change.

## Users

| User | Need |
|---|---|
| Developers of vaults, escrows and aggregators | Stop sending funds when a dependency's code changes |
| Teams that use CI | Hear about a change before they release |
| Judges and the public | See the proof without installing a wallet |

End users benefit too, but don't use Fuenzer Lock directly.

## Outputs

| Output | Purpose | When it acts |
|---|---|---|
| **Rust library** `fuenzer-lock` | The main product, used inside a contract | While the transaction runs |
| **Command line tool** `fuenzer-lock` | Records and checks contract hashes | Before a release, in a terminal or CI |
| **Demo website** | Proof anyone can try | On testnet |

The command line tool alone is not enough, because code can change after it
looks. The library checks inside the transaction that makes the call.

## Requirements

### Library

- L1. The admin approves a dependency by naming the hash they reviewed. If the
  current hash differs, the approval fails.
- L2. The check fails if the dependency is not approved, its code changed, or its
  address is not a Wasm contract.
- L3. The admin can revoke an approval.
- L4. Changes made through a Protocol 28 code reference are detected too.
- L5. Every failure has its own error code.
- L6. `check_all` checks several contracts, including indirect dependencies that
  are listed. If one fails, all are refused.
- L7. `approve_next` approves the next hash early, so a planned upgrade doesn't
  interrupt the service. Once the new version is live and checked, the old one is
  no longer accepted.

### Command line tool

- C1. `hash <contract>` shows the code hash and where it comes from.
- C2. `add <name> <contract>` records a contract in `fuenzer.lock.json`.
- C3. `check` compares every contract with its record.
- C4. `update <name>` shows the old and new hash and asks before recording.
- C5. `history <name>` shows every code change the RPC server still has, also
  undone ones, and the period it searched. It exits with 0 only if that period
  reaches back to the recording and has no change.
- C5. Exit codes: 0 match, 1 changed, 2 could not check. A network problem never
  counts as a match.
- C6. It only reads. It never asks for or stores a secret key.

### Website

- W1. Works on a phone, without a wallet or an account.
- W2. Every visitor gets their own demo contracts.
- W3. Shows four steps: approve, deposit, replace the code, compare the vaults.
- W4. Every transaction links to testnet. The refusal has no link, because it
  fails in simulation and is never sent.
- W5. Says "Testnet, no real money".
- W6. If testnet has problems, offers a recorded run that is clearly labelled.
- W7. English only.
- W8. Shows the Protocol 28 scenario: one change, two contracts.
- W9. Shows the code hash of any testnet contract, without a score or a verdict.

### Not included

A token, AI features, a backend, login, a database, a mainnet deployment, and
protection for contracts that don't use the library.

## Limits

See [Limits in the README](../README.md#limits).

## Roadmap

See [Roadmap in the README](../README.md#roadmap).
