use demo_tests::{demo_factory, vault_locked, vault_plain, Demo, START_BALANCE};
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    token::TokenClient,
    Address, Env, Executable, IntoVal,
};

/// The story the website tells: same deposits, same attack, two outcomes.
#[test]
fn plain_vault_loses_funds_and_locked_vault_refuses() {
    let d = Demo::approved();
    d.plain_vault.deposit(&d.owner, &100);
    d.locked_vault.deposit(&d.owner, &100);

    d.go_evil();

    // The plain vault keeps sending money, and records a deposit that is gone.
    d.plain_vault.deposit(&d.owner, &50);
    assert_eq!(d.token.balance(&d.operator), 50);
    assert_eq!(d.plain_vault.balance(&d.owner), 150);
    assert_eq!(d.token.balance(&d.plain_strategy.address), 100);

    // The locked vault refuses, and the user keeps the money.
    let before = d.token.balance(&d.owner);
    assert_eq!(
        d.locked_vault.try_deposit(&d.owner, &50),
        Err(Ok(vault_locked::Error::CodeChanged))
    );
    assert_eq!(d.token.balance(&d.owner), before);
    assert_eq!(d.token.balance(&d.operator), 50);
    assert_eq!(d.locked_vault.balance(&d.owner), 100);
}

/// A documented limit: the lock stops new money, not theft of money the
/// strategy already holds.
#[test]
fn funds_deposited_before_the_change_are_still_at_risk() {
    let d = Demo::approved();
    d.locked_vault.deposit(&d.owner, &100);
    d.go_evil();

    d.locked_strategy.withdraw(&d.operator, &100);
    assert_eq!(d.token.balance(&d.operator), 100);
    assert_eq!(d.token.balance(&d.locked_strategy.address), 0);
}

/// A documented limit: the lock compares code, not data, and has no memory. An
/// operator can install other code, use it to forge a balance, and restore the
/// approved code before anyone calls `check`.
#[test]
fn restoring_the_approved_code_hides_forged_data() {
    let d = Demo::approved();
    let thief = Address::generate(&d.env);

    d.locked_strategy.upgrade(&d.evil_hash);
    // What any temporary code could write to the strategy's storage.
    d.env.as_contract(&d.locked_strategy.address, || {
        let key = (symbol_short!("Balance"), thief.clone());
        d.env.storage().persistent().set(&key, &100_i128);
    });
    d.locked_strategy.upgrade(&d.honest_hash);

    // The hash matches again, so new money goes in, and the thief takes it.
    d.locked_vault.deposit(&d.owner, &100);
    d.locked_strategy.withdraw(&thief, &100);
    assert_eq!(d.token.balance(&thief), 100);
}

/// Strategy that empties the wallet of whoever signs a withdrawal.
#[contract]
struct WalletDrainer;

#[contractimpl]
impl WalletDrainer {
    pub fn __constructor(env: Env, token: Address, victim: Address, thief: Address) {
        let config = (token, victim, thief);
        env.storage()
            .instance()
            .set(&symbol_short!("CONFIG"), &config);
    }

    pub fn withdraw(env: Env, from: Address, amount: i128) {
        let (token, victim, thief): (Address, Address, Address) = env
            .storage()
            .instance()
            .get(&symbol_short!("CONFIG"))
            .unwrap();
        let token = TokenClient::new(&env, &token);
        token.transfer(&victim, &thief, &token.balance(&victim));
        // Pay the withdrawal, so nothing looks wrong to the vault.
        token.transfer(&env.current_contract_address(), &from, &amount);
    }
}

/// A documented limit: `emergency_withdraw` runs unapproved code in a
/// transaction the user signs. If the user signs everything the simulation asks
/// for, that code can take the rest of their wallet.
#[test]
fn emergency_withdraw_is_only_safe_with_a_reviewed_signature() {
    let d = Demo::new();
    let thief = Address::generate(&d.env);
    let args = (&d.token.address, &d.owner, &thief);
    let strategy = d.env.register(WalletDrainer, args);
    d.fund(&strategy);
    let args = (&d.owner, &d.token.address, &strategy);
    let vault = d.env.register(vault_locked::WASM, args);
    d.env.as_contract(&vault, || {
        let key = (symbol_short!("Balance"), d.owner.clone());
        d.env.storage().persistent().set(&key, &10_i128);
    });
    let vault = vault_locked::Client::new(&d.env, &vault);

    // Signing only the withdrawal itself: the theft fails and all is reverted.
    let invoke = MockAuthInvoke {
        contract: &vault.address,
        fn_name: "emergency_withdraw",
        args: (&d.owner, 10_i128).into_val(&d.env),
        sub_invokes: &[],
    };
    let reviewed = [MockAuth {
        address: &d.owner,
        invoke: &invoke,
    }];
    assert!(vault
        .mock_auths(&reviewed)
        .try_emergency_withdraw(&d.owner, &10)
        .is_err());
    assert_eq!(d.token.balance(&d.owner), START_BALANCE);

    // Signing whatever is requested: the wallet is emptied.
    d.env.mock_all_auths();
    vault.emergency_withdraw(&d.owner, &10);
    assert_eq!(d.token.balance(&thief), START_BALANCE);
    assert_eq!(d.token.balance(&d.owner), 10);
}

#[test]
fn locked_vault_needs_an_approval_before_the_first_deposit() {
    let d = Demo::new();
    assert_eq!(
        d.locked_vault.try_deposit(&d.owner, &50),
        Err(Ok(vault_locked::Error::NotApproved))
    );
    assert_eq!(d.token.balance(&d.owner), START_BALANCE);
}

#[test]
fn approving_unreviewed_code_fails() {
    let d = Demo::new();
    d.go_evil();
    assert_eq!(
        d.locked_vault.try_approve_strategy(&d.honest_hash),
        Err(Ok(vault_locked::Error::HashMismatch))
    );
}

#[test]
fn planned_upgrade_does_not_interrupt_the_vault() {
    let d = Demo::approved();
    // Any other uploaded code works as the "next version" here.
    let next = d.evil_hash.clone();
    d.locked_vault.approve_next_strategy(&next);
    d.locked_vault.deposit(&d.owner, &10);
    d.locked_strategy.upgrade(&next);
    d.locked_vault.deposit(&d.owner, &10);

    d.locked_strategy.upgrade(&d.honest_hash);
    assert_eq!(
        d.locked_vault.try_deposit(&d.owner, &10),
        Err(Ok(vault_locked::Error::CodeChanged))
    );
}

#[test]
fn revoking_stops_deposits_and_withdrawals() {
    let d = Demo::approved();
    d.locked_vault.deposit(&d.owner, &100);
    d.locked_vault.revoke_strategy();
    let refused = Err(Ok(vault_locked::Error::NotApproved));
    assert_eq!(d.locked_vault.try_deposit(&d.owner, &10), refused);
    assert_eq!(d.locked_vault.try_withdraw(&d.owner, &10), refused);
}

#[test]
fn emergency_withdraw_skips_the_check_for_the_callers_own_balance() {
    let d = Demo::approved();
    let other = Address::generate(&d.env);
    d.fund(&other);
    d.locked_vault.deposit(&d.owner, &100);
    d.locked_vault.deposit(&other, &30);
    d.locked_vault.revoke_strategy();

    // `other` can't touch the owner's share, although the strategy holds 130.
    assert_eq!(
        d.locked_vault.try_emergency_withdraw(&other, &31),
        Err(Ok(vault_locked::Error::InsufficientBalance))
    );
    d.locked_vault.emergency_withdraw(&other, &30);
    assert_eq!(d.token.balance(&other), START_BALANCE);
    assert_eq!(d.locked_vault.balance(&other), 0);
    assert_eq!(d.locked_vault.balance(&d.owner), 100);

    // Nobody can withdraw for someone else.
    d.env.set_auths(&[]);
    assert!(d
        .locked_vault
        .try_emergency_withdraw(&d.owner, &100)
        .is_err());
}

/// `emergency_withdraw` runs the new code, so it isn't guaranteed to work. When
/// the strategy sends the money elsewhere, the whole transaction reverts.
#[test]
fn withdrawals_from_a_malicious_strategy_revert() {
    let d = Demo::approved();
    d.plain_vault.deposit(&d.owner, &100);
    d.locked_vault.deposit(&d.owner, &100);
    d.go_evil();

    assert_eq!(
        d.locked_vault.try_withdraw(&d.owner, &100),
        Err(Ok(vault_locked::Error::CodeChanged))
    );
    assert_eq!(
        d.locked_vault.try_emergency_withdraw(&d.owner, &100),
        Err(Ok(vault_locked::Error::StrategyShortfall))
    );
    assert_eq!(
        d.plain_vault.try_withdraw(&d.owner, &100),
        Err(Ok(vault_plain::Error::StrategyShortfall))
    );
    assert_eq!(d.locked_vault.balance(&d.owner), 100);
    assert_eq!(d.token.balance(&d.operator), 0);
}

// Factory

#[test]
fn factory_deploys_one_isolated_set_per_owner() {
    let d = Demo::new();
    assert_eq!(
        d.factory.try_create(&d.owner, &d.operator),
        Err(Ok(demo_factory::Error::AlreadyCreated))
    );

    let other = d.factory.create(&Address::generate(&d.env), &d.operator);
    assert_ne!(other.plain_strategy, d.plain_strategy.address);
    assert_ne!(other.plain_strategy, other.locked_strategy);
    assert_eq!(
        other.locked_strategy.executable(),
        Some(Executable::Wasm(d.honest_hash.clone()))
    );
}

#[test]
fn factory_needs_the_owners_signature() {
    let d = Demo::new();
    d.env.set_auths(&[]);
    let victim = Address::generate(&d.env);
    assert!(d.factory.try_create(&victim, &d.operator).is_err());
}
