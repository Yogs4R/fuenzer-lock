//! Demo vault without protection: it trusts whatever code its strategy runs.
//!
//! Compare with `vault-locked`, which is the same vault plus fuenzer-lock.
#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, token::TokenClient,
    Address, Env,
};

/// About 30 and 120 days, at 5 seconds per ledger.
const TTL_THRESHOLD: u32 = 30 * 17_280;
const TTL_EXTEND_TO: u32 = 120 * 17_280;

#[contractclient(name = "StrategyClient")]
pub trait StrategyInterface {
    fn deposit(env: Env, from: Address, amount: i128);
    fn withdraw(env: Env, from: Address, amount: i128);
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InsufficientBalance = 2,
    StrategyShortfall = 3,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Token,
    Strategy,
    Balance(Address),
}

#[contract]
pub struct Vault;

#[contractimpl]
impl Vault {
    pub fn __constructor(env: Env, token: Address, strategy: Address) {
        let storage = env.storage().instance();
        storage.set(&DataKey::Token, &token);
        storage.set(&DataKey::Strategy, &strategy);
    }

    pub fn deposit(env: Env, user: Address, amount: i128) -> Result<(), Error> {
        user.require_auth();
        let strategy = strategy(&env);
        credit(&env, &user, amount)?;
        collect(&env, &user, &strategy, amount);
        StrategyClient::new(&env, &strategy).deposit(&env.current_contract_address(), &amount);
        Ok(())
    }

    pub fn withdraw(env: Env, user: Address, amount: i128) -> Result<(), Error> {
        user.require_auth();
        let (vault, strategy) = (env.current_contract_address(), strategy(&env));
        debit(&env, &user, amount)?;
        let before = token(&env).balance(&vault);
        StrategyClient::new(&env, &strategy).withdraw(&vault, &amount);
        pay_out(&env, &user, amount, before)
    }

    /// What the vault owes `user`, according to its own records.
    pub fn balance(env: Env, user: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&DataKey::Balance(user))
            .unwrap_or(0)
    }
}

/// Pay the user with what the strategy sent since `before`. Fails if the
/// strategy sent less than it was asked for.
fn pay_out(env: &Env, user: &Address, amount: i128, before: i128) -> Result<(), Error> {
    let vault = env.current_contract_address();
    let token = token(env);
    if token.balance(&vault) - before < amount {
        return Err(Error::StrategyShortfall);
    }
    token.transfer(&vault, user, &amount);
    Ok(())
}

fn token(env: &Env) -> TokenClient<'_> {
    let address: Address = env.storage().instance().get(&DataKey::Token).unwrap();
    TokenClient::new(env, &address)
}

fn strategy(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Strategy).unwrap()
}

/// Take `amount` from the user and let the strategy pull exactly that much. The
/// allowance expires with the current ledger.
fn collect(env: &Env, user: &Address, strategy: &Address, amount: i128) {
    let vault = env.current_contract_address();
    let token = token(env);
    token.transfer(user, &vault, &amount);
    token.approve(&vault, strategy, &amount, &env.ledger().sequence());
}

fn credit(env: &Env, user: &Address, amount: i128) -> Result<(), Error> {
    if amount <= 0 {
        return Err(Error::InvalidAmount);
    }
    let balance = Vault::balance(env.clone(), user.clone());
    set_balance(env, user, balance + amount);
    Ok(())
}

fn debit(env: &Env, user: &Address, amount: i128) -> Result<(), Error> {
    if amount <= 0 {
        return Err(Error::InvalidAmount);
    }
    let balance = Vault::balance(env.clone(), user.clone());
    if balance < amount {
        return Err(Error::InsufficientBalance);
    }
    set_balance(env, user, balance - amount);
    Ok(())
}

fn set_balance(env: &Env, user: &Address, balance: i128) {
    let key = DataKey::Balance(user.clone());
    let storage = env.storage();
    storage.persistent().set(&key, &balance);
    storage
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    storage.instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}
