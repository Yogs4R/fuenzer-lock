use demo_tests::{vault_locked, vault_plain, Demo, START_BALANCE};
use soroban_sdk::{
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    Address, IntoVal,
};

#[test]
fn deposit_and_withdraw_round_trip() {
    let d = Demo::approved();
    d.plain_vault.deposit(&d.owner, &100);
    d.locked_vault.deposit(&d.owner, &100);
    assert_eq!(d.token.balance(&d.owner), START_BALANCE - 200);
    assert_eq!(d.plain_strategy.balance(&d.plain_vault.address), 100);
    assert_eq!(d.locked_strategy.balance(&d.locked_vault.address), 100);

    d.plain_vault.withdraw(&d.owner, &40);
    d.locked_vault.withdraw(&d.owner, &40);
    assert_eq!(d.plain_vault.balance(&d.owner), 60);
    assert_eq!(d.locked_vault.balance(&d.owner), 60);
    assert_eq!(d.token.balance(&d.owner), START_BALANCE - 120);
    assert_eq!(d.token.balance(&d.plain_vault.address), 0);
    assert_eq!(d.token.balance(&d.locked_vault.address), 0);
}

#[test]
fn deposits_leave_no_allowance() {
    let d = Demo::approved();
    d.plain_vault.deposit(&d.owner, &100);
    d.locked_vault.deposit(&d.owner, &100);
    for (vault, strategy) in [
        (&d.plain_vault.address, &d.plain_strategy.address),
        (&d.locked_vault.address, &d.locked_strategy.address),
    ] {
        assert_eq!(d.token.allowance(vault, strategy), 0);
    }
}

#[test]
fn zero_and_negative_amounts_are_rejected() {
    let d = Demo::approved();
    d.plain_vault.deposit(&d.owner, &100);
    d.locked_vault.deposit(&d.owner, &100);
    for amount in [0, -1, i128::MIN] {
        let plain = Err(Ok(vault_plain::Error::InvalidAmount));
        assert_eq!(d.plain_vault.try_deposit(&d.owner, &amount), plain);
        assert_eq!(d.plain_vault.try_withdraw(&d.owner, &amount), plain);

        let locked = Err(Ok(vault_locked::Error::InvalidAmount));
        let vault = &d.locked_vault;
        assert_eq!(vault.try_deposit(&d.owner, &amount), locked);
        assert_eq!(vault.try_withdraw(&d.owner, &amount), locked);
        assert_eq!(vault.try_emergency_withdraw(&d.owner, &amount), locked);
    }
}

#[test]
fn withdrawing_more_than_the_balance_is_rejected() {
    let d = Demo::approved();
    d.plain_vault.deposit(&d.owner, &100);
    d.locked_vault.deposit(&d.owner, &100);
    assert_eq!(
        d.plain_vault.try_withdraw(&d.owner, &101),
        Err(Ok(vault_plain::Error::InsufficientBalance))
    );
    assert_eq!(
        d.locked_vault.try_withdraw(&d.owner, &101),
        Err(Ok(vault_locked::Error::InsufficientBalance))
    );
}

#[test]
fn deposit_without_enough_tokens_changes_nothing() {
    let d = Demo::approved();
    let amount = START_BALANCE + 1;
    assert!(d.plain_vault.try_deposit(&d.owner, &amount).is_err());
    assert!(d.locked_vault.try_deposit(&d.owner, &amount).is_err());
    assert_eq!(d.plain_vault.balance(&d.owner), 0);
    assert_eq!(d.locked_vault.balance(&d.owner), 0);
    assert_eq!(d.token.balance(&d.owner), START_BALANCE);
}

#[test]
fn deposit_needs_only_the_users_signature() {
    let d = Demo::approved();
    let vault = &d.locked_vault.address;
    let transfer = MockAuthInvoke {
        contract: &d.token.address,
        fn_name: "transfer",
        args: (&d.owner, vault, 100_i128).into_val(&d.env),
        sub_invokes: &[],
    };
    let sub_invokes = [transfer];
    let invoke = MockAuthInvoke {
        contract: vault,
        fn_name: "deposit",
        args: (&d.owner, 100_i128).into_val(&d.env),
        sub_invokes: &sub_invokes,
    };

    let stranger = Address::generate(&d.env);
    let as_stranger = [MockAuth {
        address: &stranger,
        invoke: &invoke,
    }];
    let result = d.locked_vault.mock_auths(&as_stranger);
    assert!(result.try_deposit(&d.owner, &100).is_err());

    let as_owner = [MockAuth {
        address: &d.owner,
        invoke: &invoke,
    }];
    d.locked_vault.mock_auths(&as_owner).deposit(&d.owner, &100);
    assert_eq!(d.locked_vault.balance(&d.owner), 100);
}

#[test]
fn only_the_admin_can_manage_the_lock() {
    let d = Demo::new();
    let stranger = Address::generate(&d.env);
    let vault = &d.locked_vault;

    let invoke = |fn_name| MockAuthInvoke {
        contract: &vault.address,
        fn_name,
        args: (&d.honest_hash,).into_val(&d.env),
        sub_invokes: &[],
    };
    let approve = invoke("approve_strategy");
    let as_stranger = [MockAuth {
        address: &stranger,
        invoke: &approve,
    }];
    let result = vault.mock_auths(&as_stranger);
    assert!(result.try_approve_strategy(&d.honest_hash).is_err());

    let as_admin = [MockAuth {
        address: &d.owner,
        invoke: &approve,
    }];
    vault.mock_auths(&as_admin).approve_strategy(&d.honest_hash);

    let next = invoke("approve_next_strategy");
    let as_stranger = [MockAuth {
        address: &stranger,
        invoke: &next,
    }];
    let result = vault.mock_auths(&as_stranger);
    assert!(result.try_approve_next_strategy(&d.honest_hash).is_err());

    d.env.set_auths(&[]);
    assert!(vault.try_revoke_strategy().is_err());
}

#[test]
fn only_the_operator_can_upgrade_a_strategy() {
    let d = Demo::new();
    let invoke = MockAuthInvoke {
        contract: &d.plain_strategy.address,
        fn_name: "upgrade",
        args: (&d.evil_hash,).into_val(&d.env),
        sub_invokes: &[],
    };
    for (address, allowed) in [(&d.owner, false), (&d.operator, true)] {
        let auths = [MockAuth {
            address,
            invoke: &invoke,
        }];
        let result = d.plain_strategy.mock_auths(&auths);
        assert_eq!(result.try_upgrade(&d.evil_hash).is_ok(), allowed);
    }
}

#[test]
fn strategies_only_pay_out_what_the_caller_deposited() {
    let d = Demo::approved();
    d.plain_vault.deposit(&d.owner, &100);
    let stranger = Address::generate(&d.env);
    assert!(d.plain_strategy.try_withdraw(&stranger, &1).is_err());
    assert!(d.plain_strategy.try_deposit(&stranger, &-1).is_err());
}
