//! Test fixture only: anyone can replace its code. Never use it for anything else.
#![no_std]

use soroban_sdk::{
    contract, contractimpl, symbol_short, vec, Address, BytesN, ContractExecutable,
    ContractExecutableRef, Env, String,
};

#[contract]
pub struct TestDependency;

#[contractimpl]
impl TestDependency {
    /// Replace this contract's own code.
    pub fn upgrade(env: Env, hash: BytesN<32>) {
        env.deployer()
            .update_current_contract(ContractExecutable::Wasm(hash));
    }

    /// Replace the code of another contract that runs this fixture.
    pub fn upgrade_other(env: Env, other: Address, hash: BytesN<32>) {
        TestDependencyClient::new(&env, &other).upgrade(&hash);
    }

    /// Switch to `hash`, then ask `consumer` to check this contract while the
    /// old code is still running.
    pub fn switch_and_get_checked(env: Env, consumer: Address, hash: BytesN<32>) {
        env.deployer()
            .update_current_contract(ContractExecutable::Wasm(hash));
        let this = env.current_contract_address();
        env.invoke_contract::<()>(
            &consumer,
            &symbol_short!("check"),
            vec![&env, this.to_val()],
        );
    }

    /// Point a Protocol 28 executable reference owned by this contract at `hash`.
    pub fn set_ref(env: Env, tag: String, hash: BytesN<32>) {
        env.executable_refs().set(&tag, &hash);
    }

    /// Deploy a contract that runs whatever code the reference points at.
    pub fn deploy_ref(env: Env, tag: String, salt: BytesN<32>) -> Address {
        let owner = env.current_contract_address();
        env.deployer().with_current_contract(salt).deploy_contract(
            ContractExecutable::ExternalRef(ContractExecutableRef { owner, tag }),
            (),
        )
    }
}
