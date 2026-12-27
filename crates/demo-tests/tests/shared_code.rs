//! Protocol 28: one change to a shared code reference, two contracts affected.

use demo_tests::{shared_code, strategy_evil, strategy_honest, vault_locked, START_BALANCE};
use soroban_sdk::{
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    Address, BytesN, Env, IntoVal,
};

struct Shared {
    env: Env,
    client: shared_code::Client<'static>,
    set: shared_code::SharedSet,
    owner: Address,
    operator: Address,
    token: TokenClient<'static>,
    honest: BytesN<32>,
    evil: BytesN<32>,
}

fn setup() -> Shared {
    let env = Env::default();
    env.mock_all_auths();
    let token = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();
    let honest = env.deployer().upload_contract_wasm(strategy_honest::WASM);
    let evil = env.deployer().upload_contract_wasm(strategy_evil::WASM);
    let config = shared_code::Config {
        token: token.clone(),
        strategy_hash: honest.clone(),
        vault_locked_hash: env.deployer().upload_contract_wasm(vault_locked::WASM),
    };
    let client = shared_code::Client::new(&env, &env.register(shared_code::WASM, (config,)));
    let (owner, operator) = (Address::generate(&env), Address::generate(&env));
    StellarAssetClient::new(&env, &token).mint(&owner, &START_BALANCE);
    let set = client.create(&owner, &operator);
    Shared {
        token: TokenClient::new(&env, &token),
        client,
        set,
        owner,
        operator,
        honest,
        evil,
        env,
    }
}

#[test]
fn one_change_makes_both_vaults_refuse() {
    let s = setup();
    let vaults = [&s.set.vault_a, &s.set.vault_b].map(|id| vault_locked::Client::new(&s.env, id));
    for vault in &vaults {
        vault.approve_strategy(&s.honest);
        vault.deposit(&s.owner, &100);
    }

    s.client.replace(&s.owner, &s.evil);

    for vault in &vaults {
        assert_eq!(
            vault.try_deposit(&s.owner, &50),
            Err(Ok(vault_locked::Error::CodeChanged))
        );
    }
    assert_eq!(s.token.balance(&s.owner), START_BALANCE - 200);
}

#[test]
fn sets_of_other_owners_keep_their_code() {
    let s = setup();
    let other = Address::generate(&s.env);
    let set = s.client.create(&other, &s.operator);

    s.client.replace(&s.owner, &s.evil);

    let vault = vault_locked::Client::new(&s.env, &set.vault_a);
    vault.approve_strategy(&s.honest);
}

#[test]
fn only_the_operator_can_replace_the_code() {
    let s = setup();
    let replace_as = |signer: &Address| {
        s.client
            .mock_auths(&[MockAuth {
                address: signer,
                invoke: &MockAuthInvoke {
                    contract: &s.client.address,
                    fn_name: "replace",
                    args: (&s.owner, &s.evil).into_val(&s.env),
                    sub_invokes: &[],
                },
            }])
            .try_replace(&s.owner, &s.evil)
    };
    assert!(replace_as(&s.owner).is_err());
    assert_eq!(replace_as(&s.operator), Ok(Ok(())));
}

#[test]
fn a_set_is_created_once_and_must_exist() {
    let s = setup();
    assert_eq!(
        s.client.try_create(&s.owner, &s.operator),
        Err(Ok(shared_code::Error::AlreadyCreated))
    );
    assert_eq!(
        s.client.try_replace(&Address::generate(&s.env), &s.evil),
        Err(Ok(shared_code::Error::NotCreated))
    );
}
