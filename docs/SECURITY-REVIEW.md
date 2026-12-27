# Security review

Self-review of the library and the demo contracts, in two passes:

1. The checklist in `.claude/skills/stellar-smart-contracts/security.md`.
2. A focused review with the method of Cloudflare's
   [security-audit-skill](https://github.com/cloudflare/security-audit-skill)
   (commit `ff8913c`), done by one AI agent. The skill's full audit, with
   separate reviewers and verifiers, was not run.

Date: 2026-12-26. No third party has audited this code.

The `shared-code` demo contract was added on 2026-12-27 and is not covered by the
second pass. Its tests check that only the operator can replace the code and that
other visitors' sets are unaffected.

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

## Findings of the second pass

Each finding was reproduced with a test first. None can be detected by a contract
on Stellar today, so the fix is documentation and the contract code is unchanged.

| # | Severity | Finding | Test |
|---|---|---|---|
| 1 | High | An operator can install other code, forge a balance in storage, and restore the approved code. `check` passes, and the operator can withdraw new deposits. | `restoring_the_approved_code_hides_forged_data` |
| 2 | Medium | `emergency_withdraw` runs unapproved code. If the user signs every authorization the simulation asks for, that code can take the rest of their wallet. | `emergency_withdraw_is_only_safe_with_a_reviewed_signature` |
| 3 | Medium | A contract that uses `check` to authenticate its caller can be fooled: the caller switches to an approved hash while its old code still runs. | `check_does_not_authenticate_a_caller` |

Also confirmed by a test: calling `require_auth` for the admin before `approve`
in the same function fails, as documented.

## Fixed during the first pass

- `vault-locked.withdraw` read a token balance between the hash check and the
  strategy call. The check now comes immediately before the call.
- The factory would have been archived after about 7 days on testnet. The deploy
  script now extends it to about 120 days.

## Accepted risks

- The three findings above. They are listed as limits in the library docs.
- Money a strategy already holds is at risk once its code changes. See the test
  `funds_deposited_before_the_change_are_still_at_risk`.
- `emergency_withdraw` runs unapproved code. A malicious strategy can make it
  fail, but the user's vault balance is then unchanged.
- The admin of `vault-locked` can't be changed after deployment. Production
  contracts should support that and use a multisig admin.
- `strategy-evil` is malicious on purpose. Never use it outside the demo.
