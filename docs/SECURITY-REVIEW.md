# Security review

Self-review of the library and the demo contracts, using the checklist in
`.claude/skills/stellar-smart-contracts/security.md`. Date: 2026-12-26. This is
not an audit, and no third party has audited this code.

## Checklist

| Item | Result |
|---|---|
| Privileged functions need the right signature | Yes. Admin, operator and token addresses are read from storage. Tests cover wrong signers. |
| Every layer checks the user's signature | Yes. `deposit`, `withdraw` and `emergency_withdraw` call `user.require_auth()`; strategies check `from`. |
| Initialization happens once | Yes. All contracts use `__constructor`. |
| External calls go to known contracts | Yes. The token and the strategy are fixed at deployment. |
| Return values are checked | Yes. Vaults compare their token balance before and after a withdrawal and fail with `StrategyShortfall`. |
| Arithmetic and amounts | Amounts must be positive. `overflow-checks` is on in release builds. |
| Raw byte inputs | None. Hashes are `BytesN<32>`. |
| Storage keys | One typed enum per contract. Library keys are prefixed with `Fuenzer`. |
| Lifetimes (TTL) | Approvals get the network maximum and balances are extended on writes. The deploy script extends the factory and all code. |
| Unbounded loops | `check_all` loops over a list the integrator supplies. Keep that list bounded. |
| Events | The library emits events for approve, planned approve, accepted upgrade and revoke. |
| Upgrades | Only the strategies can be upgraded, by their operator. That is the risk the demo shows. |
| Emergency controls | `revoke_strategy` stops deposits and normal withdrawals. `emergency_withdraw` skips the check. |
| Deployed Wasm matches the source | CI rebuilds the contracts and compares the hashes with `deployments/testnet.json`. There is no SEP-55 attestation. |

## Fixed during the review

- `vault-locked.withdraw` read a token balance between the hash check and the
  strategy call. The check now comes immediately before the call.
- The factory would have been archived after about 7 days on testnet. The deploy
  script now extends it to about 120 days.

## Accepted risks

- Money a strategy already holds is at risk once its code changes. See the test
  `funds_deposited_before_the_change_are_still_at_risk`.
- `emergency_withdraw` runs unapproved code. A malicious strategy can make it
  fail, but the user's vault balance is then unchanged.
- The admin of `vault-locked` can't be changed after deployment. Production
  contracts should support that and use a multisig admin.
- `strategy-evil` is malicious on purpose. Never use it outside the demo.
