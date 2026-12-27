#!/usr/bin/env bash
# Print the notes of a release: the commits since the previous tag, grouped by
# their Conventional Commit type. Usage: scripts/release-notes.sh v0.1.0
set -euo pipefail
cd "$(dirname "$0")/.."

tag="$1"
previous="$(git describe --tags --abbrev=0 --match 'v*.*.*' "$tag^" 2>/dev/null || true)"
commits="$(git log --no-merges --reverse --format='%s (%h)' "${previous:+$previous..}$tag")"

section() {
  local lines
  lines="$(grep -E "^($2)(\([^)]*\))?!?: " <<<"$commits" | sed -E 's/^[a-z]+(\(([^)]*)\))?!?: /- \2: /; s/^- : /- /' || true)"
  if [ -n "$lines" ]; then printf '## %s\n\n%s\n\n' "$1" "$lines"; fi
}

section "What's new" feat
section "Bug fixes" fix
section "Documentation" docs
section "Maintenance" "refactor|chore|perf|build|ci|test|style|revert"

echo "Testnet demo. Not audited."
if [ -n "$previous" ]; then
  echo
  echo "Full list: https://github.com/Yogs4R/fuenzer-lock/compare/$previous...$tag"
fi
