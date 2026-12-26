//! Deploys an isolated demo set per visitor. It never holds funds.
//!
//! Each vault gets its own strategy. With a shared one, the plain vault's losses
//! would eat into the locked vault's funds and make the comparison misleading.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, xdr::ToXdr, Address,
    BytesN, ConstructorArgs, ContractExecutable, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    AlreadyCreated = 1,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub token: Address,
    pub strategy_hash: BytesN<32>,
    pub vault_plain_hash: BytesN<32>,
    pub vault_locked_hash: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DemoSet {
    pub plain_strategy: Address,
    pub plain_vault: Address,
    pub locked_strategy: Address,
    pub locked_vault: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DemoCreated {
    #[topic]
    pub owner: Address,
    pub demo: DemoSet,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Config,
}

#[contract]
pub struct DemoFactory;

#[contractimpl]
impl DemoFactory {
    pub fn __constructor(env: Env, config: Config) {
        env.storage().instance().set(&DataKey::Config, &config);
    }

    pub fn config(env: Env) -> Config {
        env.storage().instance().get(&DataKey::Config).unwrap()
    }

    /// Deploy two strategies run by `operator` and two vaults. `owner` becomes
    /// the admin of the locked vault, and can create one set.
    ///
    /// Addresses depend only on `owner`, so visitors don't contend for storage.
    pub fn create(env: Env, owner: Address, operator: Address) -> Result<DemoSet, Error> {
        owner.require_auth();
        let config = Self::config(env.clone());
        let token = config.token;

        if env
            .deployer()
            .with_current_contract(salt(&env, &owner, 0))
            .deployed_address()
            .exists()
        {
            return Err(Error::AlreadyCreated);
        }

        let deploy_strategy = |index| {
            deploy(
                &env,
                salt(&env, &owner, index),
                &config.strategy_hash,
                (&operator, &token),
            )
        };
        let plain_strategy = deploy_strategy(0);
        let locked_strategy = deploy_strategy(1);
        let demo = DemoSet {
            plain_vault: deploy(
                &env,
                salt(&env, &owner, 2),
                &config.vault_plain_hash,
                (&token, &plain_strategy),
            ),
            locked_vault: deploy(
                &env,
                salt(&env, &owner, 3),
                &config.vault_locked_hash,
                (&owner, &token, &locked_strategy),
            ),
            plain_strategy,
            locked_strategy,
        };
        DemoCreated {
            owner,
            demo: demo.clone(),
        }
        .publish(&env);
        Ok(demo)
    }
}

fn salt(env: &Env, owner: &Address, index: u8) -> BytesN<32> {
    let mut seed = owner.to_xdr(env);
    seed.push_back(index);
    env.crypto().sha256(&seed).into()
}

fn deploy(env: &Env, salt: BytesN<32>, hash: &BytesN<32>, args: impl ConstructorArgs) -> Address {
    env.deployer()
        .with_current_contract(salt)
        .deploy_contract(ContractExecutable::Wasm(hash.clone()), args)
}
