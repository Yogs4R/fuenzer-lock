#!/usr/bin/env bash
# Build the demo contracts, upload them to testnet, deploy the factory and
# shared-code, and write deployments/testnet.json. Needs the Stellar CLI v30+ and jq.
#
# The deployer is a throwaway testnet key, kept in the Stellar CLI's own config
# directory and never in this repository.
set -euo pipefail
cd "$(dirname "$0")/.."

key="${DEPLOYER_KEY:-fuenzer-deployer}"
wasm_dir=target/wasm32v1-none/release
log="$(mktemp)"
trap 'rm -f "$log"' EXIT

if ! stellar keys address "$key" >/dev/null 2>&1; then
  stellar keys generate "$key" --network testnet --fund >/dev/null 2>&1
fi

stellar contract build --locked

upload() {
  echo "Uploading $1" >&2
  stellar contract upload --wasm "$wasm_dir/$1.wasm" --source "$key" --network testnet
}

strategy_honest="$(upload strategy_honest)"
strategy_evil="$(upload strategy_evil)"
vault_plain="$(upload vault_plain)"
vault_locked="$(upload vault_locked)"
demo_factory="$(upload demo_factory)"
shared_code="$(upload shared_code)"
token="$(stellar contract id asset --asset native --network testnet)"

config="$(jq -nc \
  --arg token "$token" --arg strategy "$strategy_honest" \
  --arg plain "$vault_plain" --arg locked "$vault_locked" \
  '{token: $token, strategy_hash: $strategy, vault_plain_hash: $plain, vault_locked_hash: $locked}')"

shared_config="$(jq -c '{token, strategy_hash, vault_locked_hash}' <<<"$config")"

# Print the ID of the new contract and the hash of the transaction.
deploy() {
  local id
  id="$(stellar contract deploy --wasm-hash "$1" --source "$key" --network testnet \
    -- --config "$2" 2> >(tee "$log" >&2))"
  echo "$id $(grep -oE '[0-9a-f]{64}' "$log" | tail -1)"
}
read -r factory factory_transaction < <(deploy "$demo_factory" "$config")
read -r shared shared_transaction < <(deploy "$shared_code" "$shared_config")

# Entries start with about 7 days to live on testnet. Keep the demo available for
# about 120 days.
extend() {
  stellar contract extend "$@" --ledgers-to-extend 2073600 --durability persistent \
    --source "$key" --network testnet >/dev/null
}
echo "Extending the lifetime of the demo" >&2
extend --id "$factory"
extend --id "$shared"
for hash in "$strategy_honest" "$strategy_evil" "$vault_plain" "$vault_locked" "$demo_factory" "$shared_code"; do
  extend --wasm-hash "$hash"
done

jq -n \
  --arg token "$token" --arg factory "$factory" --arg factoryTransaction "$factory_transaction" \
  --arg honest "$strategy_honest" --arg evil "$strategy_evil" \
  --arg plain "$vault_plain" --arg locked "$vault_locked" --arg demo "$demo_factory" \
  --arg shared "$shared" --arg sharedTransaction "$shared_transaction" --arg sharedCode "$shared_code" \
  --arg date "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  '{
    network: "testnet",
    deployedAt: $date,
    contracts: {demoFactory: $factory, sharedCode: $shared, nativeToken: $token},
    wasmHashes: {
      strategyHonest: $honest,
      strategyEvil: $evil,
      vaultPlain: $plain,
      vaultLocked: $locked,
      demoFactory: $demo,
      sharedCode: $sharedCode
    },
    transactions: {deployFactory: $factoryTransaction, deploySharedCode: $sharedTransaction}
  }' > deployments/testnet.json
cat deployments/testnet.json
