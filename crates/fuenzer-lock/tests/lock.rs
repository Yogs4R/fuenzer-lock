//! Runs the library inside a small consumer contract, against dependencies that
//! run real Wasm. Build the fixture first: `stellar contract build`.

use fuenzer_lock::{LockError, LockKey};
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{
        storage::Persistent as _, Address as _, AuthorizedFunction, IssuerFlags, MockAuth,
        MockAuthInvoke,
    },
    vec, Address, Bytes, BytesN, Env, IntoVal, String, Symbol, Vec,
};

mod dependency {
    soroban_sdk::contractimport!(file = "../../target/wasm32v1-none/release/test_dependency.wasm");
}

const ADMIN: Symbol = symbol_short!("ADMIN");

#[contract]
struct Consumer;

#[contractimpl]
impl Consumer {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&ADMIN, &admin);
    }

    pub fn approve(env: Env, dep: Address, expected: BytesN<32>) -> Result<(), LockError> {
        fuenzer_lock::approve(&env, &Self::admin(&env), &dep, &expected)
    }

    pub fn approve_next(env: Env, dep: Address, next: BytesN<32>) -> Result<(), LockError> {
        fuenzer_lock::approve_next(&env, &Self::admin(&env), &dep, &next)
    }

    /// Wrong on purpose: `approve` already asks for the admin's signature.
    pub fn approve_with_extra_auth(
        env: Env,
        dep: Address,
        expected: BytesN<32>,
    ) -> Result<(), LockError> {
        Self::admin(&env).require_auth();
        fuenzer_lock::approve(&env, &Self::admin(&env), &dep, &expected)
    }

    pub fn revoke(env: Env, dep: Address) {
        fuenzer_lock::revoke(&env, &Self::admin(&env), &dep)
    }

    pub fn check(env: Env, dep: Address) -> Result<(), LockError> {
        fuenzer_lock::check(&env, &dep)
    }

    pub fn check_all(env: Env, deps: Vec<Address>) -> Result<(), LockError> {
        fuenzer_lock::check_all(&env, &deps)
    }

    /// Calls `a`, then checks `b` again before it would call `b`. Calling `a`
    /// replaces the code of `b`.
    pub fn call_a_then_b(
        env: Env,
        a: Address,
        b: Address,
        new_b: BytesN<32>,
    ) -> Result<(), LockError> {
        fuenzer_lock::check_all(&env, &vec![&env, a.clone(), b.clone()])?;
        dependency::Client::new(&env, &a).upgrade_other(&b, &new_b);
        fuenzer_lock::check(&env, &b)
    }

    pub fn current_hash(env: Env, dep: Address) -> Result<BytesN<32>, LockError> {
        fuenzer_lock::current_hash(&env, &dep)
    }

    fn admin(env: &Env) -> Address {
        env.storage().instance().get(&ADMIN).unwrap()
    }
}

struct Setup {
    env: Env,
    admin: Address,
    consumer: ConsumerClient<'static>,
    v1: BytesN<32>,
    v2: BytesN<32>,
    v3: BytesN<32>,
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let consumer = ConsumerClient::new(&env, &env.register(Consumer, (&admin,)));
    let [v1, v2, v3] = [1, 2, 3].map(|version| upload(&env, version));
    Setup {
        env,
        admin,
        consumer,
        v1,
        v2,
        v3,
    }
}

/// Upload the fixture as a distinct version: a trailing custom Wasm section
/// changes the hash and leaves the behavior alone.
fn upload(env: &Env, version: u8) -> BytesN<32> {
    let mut wasm = Bytes::from_slice(env, dependency::WASM);
    // Section id 0, 3 bytes long: a 1-byte name "v", then the version.
    wasm.extend_from_array(&[0, 3, 1, b'v', version]);
    env.deployer().upload_contract_wasm(wasm)
}

impl Setup {
    /// Deploy a dependency that runs v1.
    fn deploy(&self) -> dependency::Client<'static> {
        let id = self.env.register(dependency::WASM, ());
        let dep = dependency::Client::new(&self.env, &id);
        dep.upgrade(&self.v1);
        dep
    }

    /// Deploy a dependency that runs v1, and approve it.
    fn deploy_approved(&self) -> dependency::Client<'static> {
        let dep = self.deploy();
        self.consumer.approve(&dep.address, &self.v1);
        dep
    }

    fn auth<'a>(&self, address: &'a Address, invoke: &'a MockAuthInvoke<'a>) -> [MockAuth<'a>; 1] {
        [MockAuth { address, invoke }]
    }
}

#[test]
fn approved_dependency_passes() {
    let s = setup();
    let dep = s.deploy_approved();
    assert_eq!(s.consumer.current_hash(&dep.address), s.v1);
    s.consumer.check(&dep.address);
}

// Errors

#[test]
fn unapproved_dependency_is_not_approved() {
    let s = setup();
    let dep = s.deploy();
    assert_eq!(
        s.consumer.try_check(&dep.address),
        Err(Ok(LockError::NotApproved))
    );
}

#[test]
fn addresses_without_wasm_are_not_contracts() {
    let s = setup();
    let empty = Address::generate(&s.env);
    let sac = s.env.register_stellar_asset_contract_v2(s.admin.clone());
    // The issuer of the asset is a real account in the test ledger.
    sac.issuer().set_flag(IssuerFlags::RevocableFlag);
    let account = sac.issuer().address();
    assert!(account.exists());

    for address in [empty, sac.address(), account] {
        let expected = Err(Ok(LockError::NotAContract));
        assert_eq!(s.consumer.try_check(&address), expected);
        assert_eq!(s.consumer.try_approve(&address, &s.v1), expected);
        assert_eq!(
            s.consumer.try_current_hash(&address),
            Err(Ok(LockError::NotAContract))
        );
    }
}

#[test]
fn approving_a_hash_that_is_not_running_is_a_mismatch() {
    let s = setup();
    let dep = s.deploy();
    // The admin reviewed v1, but the code changed before the approval landed.
    dep.upgrade(&s.v2);
    assert_eq!(
        s.consumer.try_approve(&dep.address, &s.v1),
        Err(Ok(LockError::HashMismatch))
    );
    assert_eq!(
        s.consumer.try_check(&dep.address),
        Err(Ok(LockError::NotApproved))
    );
}

#[test]
fn error_codes_are_stable() {
    assert_eq!(LockError::NotApproved as u32, 7001);
    assert_eq!(LockError::CodeChanged as u32, 7002);
    assert_eq!(LockError::NotAContract as u32, 7003);
    assert_eq!(LockError::HashMismatch as u32, 7004);
}

// Admin signature

#[test]
fn approve_needs_the_admin_signature() {
    let s = setup();
    let dep = s.deploy();
    let attacker = Address::generate(&s.env);
    let invoke = MockAuthInvoke {
        contract: &s.consumer.address,
        fn_name: "approve",
        args: (&dep.address, &s.v1).into_val(&s.env),
        sub_invokes: &[],
    };

    let as_attacker = s.auth(&attacker, &invoke);
    let result = s.consumer.mock_auths(&as_attacker);
    assert!(result.try_approve(&dep.address, &s.v1).is_err());
    assert_eq!(
        s.consumer.try_check(&dep.address),
        Err(Ok(LockError::NotApproved))
    );

    let as_admin = s.auth(&s.admin, &invoke);
    s.consumer
        .mock_auths(&as_admin)
        .approve(&dep.address, &s.v1);
    s.consumer.check(&dep.address);
}

#[test]
fn approve_next_and_revoke_need_the_admin_signature() {
    let s = setup();
    let dep = s.deploy_approved();

    s.env.set_auths(&[]);
    assert!(s.consumer.try_approve_next(&dep.address, &s.v2).is_err());
    assert!(s.consumer.try_revoke(&dep.address).is_err());
    s.consumer.check(&dep.address);

    s.env.mock_all_auths();
    s.consumer.approve_next(&dep.address, &s.v2);
    assert_admin_signed(&s, "approve_next");
    s.consumer.revoke(&dep.address);
    assert_admin_signed(&s, "revoke");
}

fn assert_admin_signed(s: &Setup, function: &str) {
    let auths = s.env.auths();
    assert_eq!(auths.len(), 1);
    let (address, invocation) = &auths[0];
    assert_eq!(*address, s.admin);
    match &invocation.function {
        AuthorizedFunction::Contract((contract, name, _)) => {
            assert_eq!(*contract, s.consumer.address);
            assert_eq!(*name, Symbol::new(&s.env, function));
        }
        other => panic!("unexpected authorization: {other:?}"),
    }
}

#[test]
fn a_second_require_auth_for_the_admin_fails() {
    let s = setup();
    let dep = s.deploy();
    assert!(s
        .consumer
        .try_approve_with_extra_auth(&dep.address, &s.v1)
        .is_err());
}

// Limits

/// `check` says which code a contract runs when you call it. It can't identify
/// the contract that is calling you, which may have switched code just before.
#[test]
fn check_does_not_authenticate_a_caller() {
    let s = setup();
    let dep = s.deploy_approved();
    dep.upgrade(&s.v2);

    // v2 is not approved, but it is v2 that runs while this check passes.
    dep.switch_and_get_checked(&s.consumer.address, &s.v1);
}

// Direct upgrade

#[test]
fn replaced_code_is_refused_until_approved_again() {
    let s = setup();
    let dep = s.deploy_approved();

    dep.upgrade(&s.v2);
    assert_eq!(
        s.consumer.try_check(&dep.address),
        Err(Ok(LockError::CodeChanged))
    );

    s.consumer.approve(&dep.address, &s.v2);
    s.consumer.check(&dep.address);
}

#[test]
fn revoked_dependency_is_refused() {
    let s = setup();
    let dep = s.deploy_approved();
    s.consumer.approve_next(&dep.address, &s.v2);

    s.consumer.revoke(&dep.address);
    for hash in [&s.v1, &s.v2] {
        dep.upgrade(hash);
        assert_eq!(
            s.consumer.try_check(&dep.address),
            Err(Ok(LockError::NotApproved))
        );
    }
}

// Protocol 28 executable references

#[test]
fn one_reference_change_is_detected_in_two_contracts() {
    let s = setup();
    let owner = s.deploy();
    let tag = String::from_str(&s.env, "stable");
    owner.set_ref(&tag, &s.v1);
    let deps = [1u8, 2].map(|n| owner.deploy_ref(&tag, &BytesN::from_array(&s.env, &[n; 32])));

    for dep in &deps {
        assert_eq!(s.consumer.current_hash(dep), s.v1);
        s.consumer.approve(dep, &s.v1);
        s.consumer.check(dep);
    }

    owner.set_ref(&tag, &s.v2);

    for dep in &deps {
        assert_eq!(s.consumer.current_hash(dep), s.v2);
        assert_eq!(s.consumer.try_check(dep), Err(Ok(LockError::CodeChanged)));
    }
}

// check_all

#[test]
fn check_all_passes_when_every_dependency_matches() {
    let s = setup();
    let (a, b) = (s.deploy_approved(), s.deploy_approved());
    s.consumer
        .check_all(&vec![&s.env, a.address.clone(), b.address.clone()]);
    s.consumer.check_all(&vec![&s.env]);
}

#[test]
fn check_all_fails_when_one_dependency_changed() {
    let s = setup();
    let (a, b) = (s.deploy_approved(), s.deploy_approved());
    b.upgrade(&s.v2);
    assert_eq!(
        s.consumer
            .try_check_all(&vec![&s.env, a.address.clone(), b.address.clone()]),
        Err(Ok(LockError::CodeChanged))
    );
}

#[test]
fn check_all_fails_when_one_dependency_is_not_approved() {
    let s = setup();
    let (a, b) = (s.deploy_approved(), s.deploy());
    assert_eq!(
        s.consumer
            .try_check_all(&vec![&s.env, a.address.clone(), b.address.clone()]),
        Err(Ok(LockError::NotApproved))
    );
}

#[test]
fn check_before_each_call_catches_a_change_made_by_the_previous_call() {
    let s = setup();
    let (a, b) = (s.deploy_approved(), s.deploy_approved());

    // `a` leaves the code of `b` alone, so both checks pass.
    s.consumer.call_a_then_b(&a.address, &b.address, &s.v1);

    // `b` changes while `a` runs, after `check_all` accepted it.
    assert_eq!(
        s.consumer.try_call_a_then_b(&a.address, &b.address, &s.v2),
        Err(Ok(LockError::CodeChanged))
    );
    // The failed call reverted, including the change to `b`.
    s.consumer.check(&b.address);
}

// approve_next

#[test]
fn planned_upgrade_passes_before_and_after_it_happens() {
    let s = setup();
    let dep = s.deploy_approved();
    s.consumer.approve_next(&dep.address, &s.v2);
    s.consumer.check(&dep.address);

    dep.upgrade(&s.v2);
    s.consumer.check(&dep.address);
    s.consumer.check(&dep.address);
}

#[test]
fn rollback_after_a_planned_upgrade_is_refused() {
    let s = setup();
    let dep = s.deploy_approved();
    s.consumer.approve_next(&dep.address, &s.v2);
    dep.upgrade(&s.v2);
    s.consumer.check(&dep.address);

    dep.upgrade(&s.v1);
    assert_eq!(
        s.consumer.try_check(&dep.address),
        Err(Ok(LockError::CodeChanged))
    );
}

#[test]
fn unplanned_upgrade_is_refused_while_another_is_planned() {
    let s = setup();
    let dep = s.deploy_approved();
    s.consumer.approve_next(&dep.address, &s.v2);

    dep.upgrade(&s.v3);
    assert_eq!(
        s.consumer.try_check(&dep.address),
        Err(Ok(LockError::CodeChanged))
    );
}

#[test]
fn approve_next_needs_an_approved_dependency() {
    let s = setup();
    let dep = s.deploy();
    assert_eq!(
        s.consumer.try_approve_next(&dep.address, &s.v2),
        Err(Ok(LockError::NotApproved))
    );
}

#[test]
fn approve_clears_the_planned_hash() {
    let s = setup();
    let dep = s.deploy_approved();
    s.consumer.approve_next(&dep.address, &s.v2);
    s.consumer.approve(&dep.address, &s.v1);

    dep.upgrade(&s.v2);
    assert_eq!(
        s.consumer.try_check(&dep.address),
        Err(Ok(LockError::CodeChanged))
    );
}

// Storage

#[test]
fn approvals_live_as_long_as_the_network_allows() {
    let s = setup();
    let dep = s.deploy_approved();
    s.consumer.approve_next(&dep.address, &s.v2);
    s.env.as_contract(&s.consumer.address, || {
        let max_ttl = s.env.storage().max_ttl();
        let storage = s.env.storage().persistent();
        for key in [
            LockKey::FuenzerLock(dep.address.clone()),
            LockKey::FuenzerNext(dep.address.clone()),
        ] {
            assert_eq!(storage.get_ttl(&key), max_ttl);
        }
    });
}
