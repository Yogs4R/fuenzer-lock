#!/usr/bin/env bash
# Check that the locally built contracts are the ones recorded in
# deployments/testnet.json. Run `stellar contract build` first.
set -euo pipefail
cd "$(dirname "$0")/.."

status=0
while read -r name expected; do
  file="target/wasm32v1-none/release/$name.wasm"
  actual="$(sha256sum "$file" | cut -d' ' -f1)"
  if [ "$actual" = "$expected" ]; then
    echo "ok        $name $actual"
  else
    echo "MISMATCH  $name built $actual, deployed $expected"
    status=1
  fi
done < <(jq -r '.wasmHashes | {
  strategy_honest: .strategyHonest,
  strategy_evil: .strategyEvil,
  vault_plain: .vaultPlain,
  vault_locked: .vaultLocked,
  demo_factory: .demoFactory,
  shared_code: .sharedCode
} | to_entries[] | "\(.key) \(.value)"' deployments/testnet.json)
exit "$status"
