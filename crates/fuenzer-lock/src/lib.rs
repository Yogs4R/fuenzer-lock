//! package-lock for smart contracts: if a dependency's code changes, your
//! contract stops calling it.
//!
//! The admin of your contract approves the Wasm hash they reviewed. Your
//! contract calls [`check`] right before it calls the dependency, in the same
//! transaction. If the dependency runs any other code, `check` fails and the
//! transaction reverts.
//!
//! # Rules for integrators
//!
//! - Read `admin` from your own contract's storage. If a caller can choose the
//!   admin address, anyone can approve any code.
//! - [`approve`], [`approve_next`] and [`revoke`] call `admin.require_auth()`.
//!   Don't call it again for the same address in the same function: the host
//!   rejects a second `require_auth` in one invocation.
//! - Make no other call between [`check`] and the call to the dependency.
//! - If you call several dependencies, call [`check`] again right before each
//!   one. See [`check_all`].
//! - Don't use [`check`] to authenticate the contract that called you. A caller
//!   can switch its code to an approved hash just before the call, while its old
//!   code keeps running.
//! - Propagate the error. Ignoring the result of [`check`] removes the
//!   protection.
//!
//! # Limits
//!
//! - The lock compares code, not data, and only at the moment of the call. Whoever
//!   controls an upgradeable dependency can install other code, use it to rewrite
//!   the dependency's storage, and restore the approved code. The hash matches
//!   again and [`check`] passes. Prefer dependencies whose upgrades are
//!   time-locked or controlled by a multisig, and watch for upgrades.
//! - Funds a dependency already holds are at risk once its code changes.
//! - If your contract has an exit that skips [`check`], it runs unapproved code
//!   in a transaction the user signs. Tell users to refuse any extra call, such
//!   as a token transfer, that the simulation asks them to authorize.
#![no_std]

use soroban_sdk::{
    contracterror, contractevent, contracttype, Address, BytesN, Env, Executable, Vec,
};

/// Why a dependency was refused. The codes are public and never renumbered.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum LockError {
    /// The admin has not approved this dependency.
    NotApproved = 7001,
    /// The dependency no longer runs the approved code.
    CodeChanged = 7002,
    /// The address has no Wasm code: an account, a built-in token contract, or
    /// an address where nothing is deployed.
    NotAContract = 7003,
    /// The reviewed hash is not the hash the dependency runs right now.
    HashMismatch = 7004,
}

/// Persistent storage keys, kept in the storage of the contract that uses the
/// library. The names are prefixed so they don't collide with your own keys.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum LockKey {
    /// Approved hash of a dependency.
    FuenzerLock(Address),
    /// Hash approved ahead of a planned upgrade.
    FuenzerNext(Address),
}

/// The approved hash of `dependency` is now `hash`.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LockApproved {
    #[topic]
    pub dependency: Address,
    pub hash: BytesN<32>,
}

/// `hash` will be accepted once `dependency` upgrades to it.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LockNextApproved {
    #[topic]
    pub dependency: Address,
    pub hash: BytesN<32>,
}

/// `dependency` is no longer approved.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LockRevoked {
    #[topic]
    pub dependency: Address,
}

/// Approve the code `dep` runs right now.
///
/// `expected` is the hash the admin reviewed. If the dependency changed between
/// the review and this call, the approval fails with
/// [`LockError::HashMismatch`]. Clears any hash left by [`approve_next`].
pub fn approve(
    env: &Env,
    admin: &Address,
    dep: &Address,
    expected: &BytesN<32>,
) -> Result<(), LockError> {
    admin.require_auth();
    if current_hash(env, dep)? != *expected {
        return Err(LockError::HashMismatch);
    }
    store(env, &LockKey::FuenzerLock(dep.clone()), expected);
    remove(env, &LockKey::FuenzerNext(dep.clone()));
    LockApproved {
        dependency: dep.clone(),
        hash: expected.clone(),
    }
    .publish(env);
    Ok(())
}

/// Approve the next version of an already approved dependency, before it is
/// deployed, so a planned upgrade doesn't interrupt your contract.
///
/// The current version stays accepted until [`check`] sees the next one. To
/// cancel a planned upgrade, call [`approve`] again with the current hash.
pub fn approve_next(
    env: &Env,
    admin: &Address,
    dep: &Address,
    next: &BytesN<32>,
) -> Result<(), LockError> {
    admin.require_auth();
    if !env
        .storage()
        .persistent()
        .has(&LockKey::FuenzerLock(dep.clone()))
    {
        return Err(LockError::NotApproved);
    }
    store(env, &LockKey::FuenzerNext(dep.clone()), next);
    LockNextApproved {
        dependency: dep.clone(),
        hash: next.clone(),
    }
    .publish(env);
    Ok(())
}

/// Fail unless `dep` runs approved code. Call it right before calling `dep`.
///
/// When `dep` runs the hash given to [`approve_next`], that hash becomes the
/// approved one and the previous version is no longer accepted. This is the only
/// case in which `check` writes to storage.
pub fn check(env: &Env, dep: &Address) -> Result<(), LockError> {
    let running = current_hash(env, dep)?;
    let storage = env.storage().persistent();

    let lock_key = LockKey::FuenzerLock(dep.clone());
    let approved: BytesN<32> = storage.get(&lock_key).ok_or(LockError::NotApproved)?;
    if running == approved {
        return Ok(());
    }

    let next_key = LockKey::FuenzerNext(dep.clone());
    if storage.get(&next_key) == Some(running.clone()) {
        store(env, &lock_key, &running);
        remove(env, &next_key);
        LockApproved {
            dependency: dep.clone(),
            hash: running,
        }
        .publish(env);
        return Ok(());
    }

    Err(LockError::CodeChanged)
}

/// [`check`] every address in `deps` and stop at the first failure.
///
/// Include indirect dependencies: only the addresses you list are checked. An
/// empty list passes.
///
/// The result only holds until the next call to another contract. If you call
/// several dependencies in a row, the first one can cause the code of the second
/// to change before you reach it. Call [`check`] again right before each call:
///
/// ```ignore
/// // Fail early, before doing any work.
/// fuenzer_lock::check_all(&env, &vec![&env, a.clone(), b.clone()])?;
///
/// fuenzer_lock::check(&env, &a)?;
/// AClient::new(&env, &a).deposit(&vault, &amount);
///
/// // Calling `a` may have changed `b`, so the first result is stale.
/// fuenzer_lock::check(&env, &b)?;
/// BClient::new(&env, &b).deposit(&vault, &amount);
/// ```
pub fn check_all(env: &Env, deps: &Vec<Address>) -> Result<(), LockError> {
    deps.iter().try_for_each(|dep| check(env, &dep))
}

/// Remove the approval of `dep`, including any hash left by [`approve_next`].
pub fn revoke(env: &Env, admin: &Address, dep: &Address) {
    admin.require_auth();
    remove(env, &LockKey::FuenzerLock(dep.clone()));
    remove(env, &LockKey::FuenzerNext(dep.clone()));
    LockRevoked {
        dependency: dep.clone(),
    }
    .publish(env);
}

/// The Wasm hash `dep` runs right now, following Protocol 28 executable
/// references to the actual code.
pub fn current_hash(_env: &Env, dep: &Address) -> Result<BytesN<32>, LockError> {
    match dep.executable() {
        Some(Executable::Wasm(hash)) => Ok(hash),
        _ => Err(LockError::NotAContract),
    }
}

/// Write a hash and keep it live as long as the network allows. If an entry is
/// ever missing, `check` refuses the dependency.
fn store(env: &Env, key: &LockKey, hash: &BytesN<32>) {
    let max_ttl = env.storage().max_ttl();
    let storage = env.storage().persistent();
    storage.set(key, hash);
    storage.extend_ttl(key, max_ttl, max_ttl);
}

fn remove(env: &Env, key: &LockKey) {
    env.storage().persistent().remove(key);
}
