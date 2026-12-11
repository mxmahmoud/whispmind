#!/usr/bin/env bash
# Runs every check the CI runs, inside Docker: lockfile policy, typecheck, lint, translations, build,
# tests (with no network) and the dependency audit. Nothing is installed or run on this machine.
#
#   scripts/docker/check.sh            all stages
#   scripts/docker/check.sh test       one stage (check, build, test or audit)
set -euo pipefail
cd "$(dirname "$0")/../.."

command -v docker >/dev/null || { echo "Docker is required." >&2; exit 1; }
stages=("${@:-check test audit}")
# shellcheck disable=SC2206
stages=(${stages[*]})

failed=()
for stage in "${stages[@]}"; do
  echo "==> $stage"
  if ! docker build --file docker/Dockerfile.ci --target "$stage" --tag "whispmind-ci:$stage" .; then
    failed+=("$stage")
  fi
done

if [ ${#failed[@]} -gt 0 ]; then
  echo "Failed: ${failed[*]}" >&2
  exit 1
fi
echo "All checks passed: ${stages[*]}"
