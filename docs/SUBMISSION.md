# DoraHacks submission

## Name

Fuenzer Lock

## One sentence

package-lock for smart contracts: if a dependency's code changes, your contract
stops sending it money.

## Description

**The problem.** Stellar contracts often pay contracts written by someone else.
If the other contract can be upgraded, its owner can replace the code at any
time, and the paying contract doesn't notice. Since Protocol 28, one change to a
shared code reference can replace the code of many contracts at once.

**What it does.** Fuenzer Lock is a small Rust library. Your admin approves the
hash of the code they reviewed. Right before every payment, in the same
transaction, your contract compares that hash with the code the other contract
runs now. It refuses to pay while the code is not the one you approved. A command
line tool runs the same comparison in CI, as an early warning. Its `history` command
lists code swaps that were undone, as far back as the server keeps events.

**What you can try.** The website runs the attack live on testnet, from a phone,
without a wallet. Two vaults get the same deposits. Then the code behind them is
replaced. The plain vault loses the next deposit, and the vault with Fuenzer Lock
refuses to send it. A second demo replaces the code of two contracts with one
Protocol 28 change, and both payments are refused.

**What it can't do.** Money already inside the other contract is still at risk. A
swap that is undone before you pay goes unnoticed: an owner can change the code,
edit the records, and put the approved code back. Contracts behind the other
contract need their own approval. No third party has audited the code.

**Built with.** Rust and soroban-sdk 30 on Protocol 30, `Address::executable()`,
Protocol 28 executable references, TypeScript, `@stellar/stellar-sdk` 17, Vite.

## Links

- Repository: https://github.com/Yogs4R/fuenzer-lock
- Demo: https://lock.fuenzer.web.id
- Video: https://youtu.be/SzLDwWX6FGI
- Rust library: https://crates.io/crates/fuenzer-lock
- Command line tool: https://www.npmjs.com/package/fuenzer-lock
- Security review: https://github.com/Yogs4R/fuenzer-lock/blob/main/docs/SECURITY-REVIEW.md

## Testnet evidence

If stellar.expert is unavailable, use the official links.

- Demo factory: https://stellar.expert/explorer/testnet/contract/CC7LVVLLU6E3IBQ62PJ2TJ2FWGQRB2O5DWOGCQXDCHIUABP6JARDEONK
  - Official: https://lab.stellar.org/r/testnet/contract/CC7LVVLLU6E3IBQ62PJ2TJ2FWGQRB2O5DWOGCQXDCHIUABP6JARDEONK
- Shared code: https://stellar.expert/explorer/testnet/contract/CCLXVWTVWO2SH3X6OG3IU5VWG2O6XDQNYMXNRG5Y6THYIVSX5NBOJLDD
  - Official: https://lab.stellar.org/r/testnet/contract/CCLXVWTVWO2SH3X6OG3IU5VWG2O6XDQNYMXNRG5Y6THYIVSX5NBOJLDD
- Code approved: https://stellar.expert/explorer/testnet/tx/f486c9bf662c882e2fef2ee6d7fbcbb3085d70b5f177f535f96b0998e8f556e3
  - Official: https://horizon-testnet.stellar.org/transactions/f486c9bf662c882e2fef2ee6d7fbcbb3085d70b5f177f535f96b0998e8f556e3
- Code behind the locked vault replaced: https://stellar.expert/explorer/testnet/tx/f3f8b3188ddaf6b101bc8fd05496d7d53a900263abee7764ac0cd7641fb04de2
  - Official: https://horizon-testnet.stellar.org/transactions/f3f8b3188ddaf6b101bc8fd05496d7d53a900263abee7764ac0cd7641fb04de2
- 50 XLM stolen from the plain vault: https://stellar.expert/explorer/testnet/tx/0d29bb10968379df96cd228c7399121a1663986f1604e39b764395148ab10849
  - Official: https://horizon-testnet.stellar.org/transactions/0d29bb10968379df96cd228c7399121a1663986f1604e39b764395148ab10849
- One change replaces the code of two contracts: https://stellar.expert/explorer/testnet/tx/2adf10a1f3444b8db87f393272a11eebe52181e585fcdf901761439135b91709
  - Official: https://horizon-testnet.stellar.org/transactions/2adf10a1f3444b8db87f393272a11eebe52181e585fcdf901761439135b91709

The locked vault refuses with `CodeChanged` (7002). That deposit fails in
simulation and is never sent, so it has no transaction. All steps are in the
[README](../README.md#proof-on-testnet).

One command reproduces the main demo, after `npm ci`: `npm run demo`
