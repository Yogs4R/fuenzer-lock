#!/usr/bin/env bash
# Pack the command line tool like npm does, install it in an empty folder and run
# it. Catches files or dependencies missing from the package.
set -euo pipefail
cd "$(dirname "$0")/.."

folder="$(mktemp -d)"
trap 'rm -rf "$folder"' EXIT
npm pack -w fuenzer-lock --pack-destination "$folder" --silent
cd "$folder"
npm init -y >/dev/null
npm install --no-audit --no-fund ./fuenzer-lock-*.tgz
npx --no-install fuenzer-lock --help
