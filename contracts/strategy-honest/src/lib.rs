//! Demo strategy: holds deposits and pays them back.
//!
//! The operator can replace the code at any time, which is the risk
//! fuenzer-lock is about.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token::TokenClient, Address, BytesN,
    ContractExecutable, Env,
};

/// About 30 and 120 days, at 5 seconds per ledger.
const TTL_THRESHOLD: u32 = 30 * 17_280;
const TTL_EXTEND_TO: u32 = 120 * 17_280;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InsufficientBalance = 2,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Operator,
    Token,
    Balance(Address),
}

#[contract]
pub struct Strategy;

#[contractimpl]
impl Strategy {
    pub fn __constructor(env: Env, operator: Address, token: Address) {
        let storage = env.storage().instance();
        storage.set(&DataKey::Operator, &operator);
        storage.set(&DataKey::Token, &token);
    }

    /// Pull `amount` from `from`, which must have given this contract an
    /// allowance.
    pub fn deposit(env: Env, from: Address, amount: i128) -> Result<(), Error> {
        from.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let balance = Self::balance(env.clone(), from.clone());
        set_balance(&env, &from, balance + amount);

        let this = env.current_contract_address();
        token(&env).transfer_from(&this, &from, &this, &amount);
        Ok(())
    }

    pub fn withdraw(env: Env, from: Address, amount: i128) -> Result<(), Error> {
        from.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let balance = Self::balance(env.clone(), from.clone());
        if balance < amount {
            return Err(Error::InsufficientBalance);
        }
        set_balance(&env, &from, balance - amount);

        token(&env).transfer(&env.current_contract_address(), &from, &amount);
        Ok(())
    }

    pub fn balance(env: Env, owner: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&DataKey::Balance(owner))
            .unwrap_or(0)
    }

    /// Replace the code of this contract. Only the operator can do it.
    pub fn upgrade(env: Env, hash: BytesN<32>) {
        operator(&env).require_auth();
        env.deployer()
            .update_current_contract(ContractExecutable::Wasm(hash));
    }
}

fn operator(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Operator).unwrap()
}

fn token(env: &Env) -> TokenClient<'_> {
    let address: Address = env.storage().instance().get(&DataKey::Token).unwrap();
    TokenClient::new(env, &address)
}

fn set_balance(env: &Env, owner: &Address, balance: i128) {
    let key = DataKey::Balance(owner.clone());
    let storage = env.storage();
    storage.persistent().set(&key, &balance);
    storage
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    storage.instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}
