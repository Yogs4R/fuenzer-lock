//! Demo of a Protocol 28 executable reference: two strategies run the code one
//! reference points at, so one change replaces the code of both.
//!
//! Every visitor gets a reference, two strategies and a locked vault for each.
//! This contract never holds funds.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, xdr::ToXdr, Address, BytesN,
    ConstructorArgs, ContractExecutable, ContractExecutableRef, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    AlreadyCreated = 1,
    NotCreated = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub token: Address,
    pub strategy_hash: BytesN<32>,
    pub vault_locked_hash: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SharedSet {
    pub strategy_a: Address,
    pub strategy_b: Address,
    pub vault_a: Address,
    pub vault_b: Address,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Config,
    /// Who may change the reference of an owner's set.
    Operator(Address),
}

#[contract]
pub struct SharedCode;

#[contractimpl]
impl SharedCode {
    pub fn __constructor(env: Env, config: Config) {
        env.storage().instance().set(&DataKey::Config, &config);
    }

    pub fn config(env: Env) -> Config {
        env.storage().instance().get(&DataKey::Config).unwrap()
    }

    /// Deploy two strategies that share one code reference, and two vaults that
    /// `owner` administers. An owner can create one set.
    pub fn create(env: Env, owner: Address, operator: Address) -> Result<SharedSet, Error> {
        owner.require_auth();
        let operator_key = DataKey::Operator(owner.clone());
        if env.storage().persistent().has(&operator_key) {
            return Err(Error::AlreadyCreated);
        }
        env.storage().persistent().set(&operator_key, &operator);

        let config = Self::config(env.clone());
        let tag = owner.to_string();
        env.executable_refs().set(&tag, &config.strategy_hash);
        let shared = ContractExecutable::ExternalRef(ContractExecutableRef {
            owner: env.current_contract_address(),
            tag,
        });
        let locked = ContractExecutable::Wasm(config.vault_locked_hash);

        let deploy_strategy =
            |index| deploy(&env, &owner, index, &shared, (&operator, &config.token));
        let (strategy_a, strategy_b) = (deploy_strategy(0), deploy_strategy(1));
        let deploy_vault = |index, strategy: &Address| {
            let args = (&owner, &config.token, strategy);
            deploy(&env, &owner, index, &locked, args)
        };
        Ok(SharedSet {
            vault_a: deploy_vault(2, &strategy_a),
            vault_b: deploy_vault(3, &strategy_b),
            strategy_a,
            strategy_b,
        })
    }

    /// Replace the code of both strategies in `owner`'s set with one change.
    /// Only the set's operator can do this.
    pub fn replace(env: Env, owner: Address, hash: BytesN<32>) -> Result<(), Error> {
        let operator: Address = env
            .storage()
            .persistent()
            .get(&DataKey::Operator(owner.clone()))
            .ok_or(Error::NotCreated)?;
        operator.require_auth();
        env.executable_refs().set(&owner.to_string(), &hash);
        Ok(())
    }
}

fn deploy(
    env: &Env,
    owner: &Address,
    index: u8,
    executable: &ContractExecutable,
    args: impl ConstructorArgs,
) -> Address {
    let mut seed = owner.to_xdr(env);
    seed.push_back(index);
    env.deployer()
        .with_current_contract(env.crypto().sha256(&seed))
        .deploy_contract(executable.clone(), args)
}
