#!/usr/bin/env bash
# Build the demo contracts, upload them to testnet, deploy the factory and write
# deployments/testnet.json. Needs the Stellar CLI v30+ and jq.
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
token="$(stellar contract id asset --asset native --network testnet)"

config="$(jq -nc \
  --arg token "$token" --arg strategy "$strategy_honest" \
  --arg plain "$vault_plain" --arg locked "$vault_locked" \
  '{token: $token, strategy_hash: $strategy, vault_plain_hash: $plain, vault_locked_hash: $locked}')"

factory="$(stellar contract deploy --wasm-hash "$demo_factory" --source "$key" \
  --network testnet -- --config "$config" 2> >(tee "$log" >&2))"
transaction="$(grep -oE '[0-9a-f]{64}' "$log" | tail -1)"

# Entries start with about 7 days to live on testnet. Keep the demo available for
# about 120 days.
extend() {
  stellar contract extend "$@" --ledgers-to-extend 2073600 --durability persistent \
    --source "$key" --network testnet >/dev/null
}
echo "Extending the lifetime of the demo" >&2
extend --id "$factory"
for hash in "$strategy_honest" "$strategy_evil" "$vault_plain" "$vault_locked" "$demo_factory"; do
  extend --wasm-hash "$hash"
done

jq -n \
  --arg token "$token" --arg factory "$factory" --arg transaction "$transaction" \
  --arg honest "$strategy_honest" --arg evil "$strategy_evil" \
  --arg plain "$vault_plain" --arg locked "$vault_locked" --arg demo "$demo_factory" \
  --arg date "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  '{
    network: "testnet",
    deployedAt: $date,
    contracts: {demoFactory: $factory, nativeToken: $token},
    wasmHashes: {
      strategyHonest: $honest,
      strategyEvil: $evil,
      vaultPlain: $plain,
      vaultLocked: $locked,
      demoFactory: $demo
    },
    transactions: {deployFactory: $transaction}
  }' > deployments/testnet.json
cat deployments/testnet.json
