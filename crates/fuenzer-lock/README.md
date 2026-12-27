# fuenzer-lock

A Rust library for Stellar smart contracts. Your contract refuses to pay another
contract while its code is not the one you approved.

```sh
cargo add fuenzer-lock
```

Needs `soroban-sdk` 30.

```rust,ignore
// Once, with the admin address from your own storage:
fuenzer_lock::approve(&env, &admin, &dep, &hash)?;

// Right before every call:
fuenzer_lock::check(&env, &dep)?;
client.deposit(&vault, &amount);
```

Make no other call between `check` and the payment.

It stops new payments. Money already inside the other contract is still at risk,
and a swap that is undone before you pay goes unnoticed. Read
[all limits](https://github.com/Yogs4R/fuenzer-lock#limits) and the
[security review](https://github.com/Yogs4R/fuenzer-lock/blob/main/docs/SECURITY-REVIEW.md)
before you use it.

Not audited. MIT license.
