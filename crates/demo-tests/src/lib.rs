//! Shared setup for the demo contract tests. Everything runs the compiled Wasm,
//! the same files that are deployed. Build it first: `stellar contract build`.

use soroban_sdk::{
    testutils::Address as _,
    token::{StellarAssetClient, TokenClient},
    Address, BytesN, Env,
};

macro_rules! import {
    ($name:ident, $file:literal) => {
        pub mod $name {
            soroban_sdk::contractimport!(file = $file);
        }
    };
}

import!(
    strategy_honest,
    "../../target/wasm32v1-none/release/strategy_honest.wasm"
);
import!(
    strategy_evil,
    "../../target/wasm32v1-none/release/strategy_evil.wasm"
);
import!(
    vault_plain,
    "../../target/wasm32v1-none/release/vault_plain.wasm"
);
import!(
    vault_locked,
    "../../target/wasm32v1-none/release/vault_locked.wasm"
);
import!(
    demo_factory,
    "../../target/wasm32v1-none/release/demo_factory.wasm"
);
import!(
    shared_code,
    "../../target/wasm32v1-none/release/shared_code.wasm"
);

pub const START_BALANCE: i128 = 1_000;

/// One demo set, created by the factory. Signatures are mocked.
pub struct Demo {
    pub env: Env,
    pub token: TokenClient<'static>,
    pub factory: demo_factory::Client<'static>,
    /// Admin of the locked vault, and a depositor in both vaults.
    pub owner: Address,
    pub operator: Address,
    pub plain_strategy: strategy_honest::Client<'static>,
    pub plain_vault: vault_plain::Client<'static>,
    pub locked_strategy: strategy_honest::Client<'static>,
    pub locked_vault: vault_locked::Client<'static>,
    pub honest_hash: BytesN<32>,
    pub evil_hash: BytesN<32>,
}

impl Demo {
    pub fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
        let deployer = env.deployer();
        let honest_hash = deployer.upload_contract_wasm(strategy_honest::WASM);
        let evil_hash = deployer.upload_contract_wasm(strategy_evil::WASM);
        let config = demo_factory::Config {
            token: sac.address(),
            strategy_hash: honest_hash.clone(),
            vault_plain_hash: deployer.upload_contract_wasm(vault_plain::WASM),
            vault_locked_hash: deployer.upload_contract_wasm(vault_locked::WASM),
        };
        let factory = demo_factory::Client::new(&env, &env.register(demo_factory::WASM, (config,)));

        let (owner, operator) = (Address::generate(&env), Address::generate(&env));
        let set = factory.create(&owner, &operator);
        let demo = Self {
            token: TokenClient::new(&env, &sac.address()),
            plain_strategy: strategy_honest::Client::new(&env, &set.plain_strategy),
            plain_vault: vault_plain::Client::new(&env, &set.plain_vault),
            locked_strategy: strategy_honest::Client::new(&env, &set.locked_strategy),
            locked_vault: vault_locked::Client::new(&env, &set.locked_vault),
            factory,
            owner,
            operator,
            honest_hash,
            evil_hash,
            env,
        };
        demo.fund(&demo.owner);
        demo
    }

    /// Like [`Demo::new`], with the honest strategy approved.
    pub fn approved() -> Self {
        let demo = Self::new();
        demo.locked_vault.approve_strategy(&demo.honest_hash);
        demo
    }

    pub fn fund(&self, user: &Address) {
        StellarAssetClient::new(&self.env, &self.token.address).mint(user, &START_BALANCE);
    }

    /// The operator installs the malicious code in both strategies.
    pub fn go_evil(&self) {
        self.plain_strategy.upgrade(&self.evil_hash);
        self.locked_strategy.upgrade(&self.evil_hash);
    }
}

impl Default for Demo {
    fn default() -> Self {
        Self::new()
    }
}
