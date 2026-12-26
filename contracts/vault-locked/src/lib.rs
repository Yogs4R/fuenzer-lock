//! Demo vault protected by fuenzer-lock: it refuses to call its strategy when the
//! strategy's code is not the code the admin approved.
#![no_std]

use fuenzer_lock::LockError;
use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, token::TokenClient,
    Address, BytesN, Env,
};

/// About 30 and 120 days, at 5 seconds per ledger.
const TTL_THRESHOLD: u32 = 30 * 17_280;
const TTL_EXTEND_TO: u32 = 120 * 17_280;

#[contractclient(name = "StrategyClient")]
pub trait StrategyInterface {
    fn deposit(env: Env, from: Address, amount: i128);
    fn withdraw(env: Env, from: Address, amount: i128);
}

/// The lock errors keep the codes they have in fuenzer-lock.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InsufficientBalance = 2,
    StrategyShortfall = 3,
    NotApproved = 7001,
    CodeChanged = 7002,
    NotAContract = 7003,
    HashMismatch = 7004,
}

impl From<LockError> for Error {
    fn from(error: LockError) -> Self {
        match error {
            LockError::NotApproved => Error::NotApproved,
            LockError::CodeChanged => Error::CodeChanged,
            LockError::NotAContract => Error::NotAContract,
            LockError::HashMismatch => Error::HashMismatch,
        }
    }
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Admin,
    Token,
    Strategy,
    Balance(Address),
}

#[contract]
pub struct Vault;

#[contractimpl]
impl Vault {
    pub fn __constructor(env: Env, admin: Address, token: Address, strategy: Address) {
        let storage = env.storage().instance();
        storage.set(&DataKey::Admin, &admin);
        storage.set(&DataKey::Token, &token);
        storage.set(&DataKey::Strategy, &strategy);
    }

    /// Approve the code the strategy runs now. `expected` is the reviewed hash.
    pub fn approve_strategy(env: Env, expected: BytesN<32>) -> Result<(), Error> {
        fuenzer_lock::approve(&env, &admin(&env), &strategy(&env), &expected)?;
        Ok(())
    }

    /// Approve the strategy's next version ahead of a planned upgrade.
    pub fn approve_next_strategy(env: Env, next: BytesN<32>) -> Result<(), Error> {
        fuenzer_lock::approve_next(&env, &admin(&env), &strategy(&env), &next)?;
        Ok(())
    }

    /// Stop using the strategy until it is approved again.
    pub fn revoke_strategy(env: Env) {
        fuenzer_lock::revoke(&env, &admin(&env), &strategy(&env));
    }

    pub fn deposit(env: Env, user: Address, amount: i128) -> Result<(), Error> {
        user.require_auth();
        let strategy = strategy(&env);
        credit(&env, &user, amount)?;
        collect(&env, &user, &strategy, amount);
        fuenzer_lock::check(&env, &strategy)?;
        StrategyClient::new(&env, &strategy).deposit(&env.current_contract_address(), &amount);
        Ok(())
    }

    pub fn withdraw(env: Env, user: Address, amount: i128) -> Result<(), Error> {
        user.require_auth();
        let (vault, strategy) = (env.current_contract_address(), strategy(&env));
        debit(&env, &user, amount)?;
        let before = token(&env).balance(&vault);
        fuenzer_lock::check(&env, &strategy)?;
        StrategyClient::new(&env, &strategy).withdraw(&vault, &amount);
        pay_out(&env, &user, amount, before)
    }

    /// Withdraw without checking the strategy's code, up to the user's own
    /// balance. This runs whatever code the strategy has now, so it can fail.
    pub fn emergency_withdraw(env: Env, user: Address, amount: i128) -> Result<(), Error> {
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

fn admin(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Admin).unwrap()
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
