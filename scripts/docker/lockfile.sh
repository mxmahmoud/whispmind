#!/usr/bin/env bash
# Changes dependencies inside Docker: runs pnpm on copies of the manifests and the lockfile, resolving versions
# without downloading or running any package (--lockfile-only), then writes back package.json files and
# pnpm-lock.yaml. The release-age rule in pnpm-workspace.yaml applies. Review the diff before committing,
# then run scripts/docker/check.sh (see docs/project/SUPPLY-CHAIN.md).
#
#   scripts/docker/lockfile.sh install                                    # re-resolve after editing a package.json
#   scripts/docker/lockfile.sh add pdfjs-dist@6.5.438 --filter @whispmind/web
#   scripts/docker/lockfile.sh update vitest --recursive
set -euo pipefail
cd "$(dirname "$0")/../.."
[ "$#" -gt 0 ] || { sed -n '2,9p' "$0" >&2; exit 2; }
command -v docker >/dev/null || { echo "Docker is required." >&2; exit 1; }

export MSYS_NO_PATHCONV=1 # Git Bash on Windows: keep container paths as written
here="$PWD"
command -v cygpath >/dev/null && here="$(cygpath -w "$PWD")"

docker build --quiet --file docker/Dockerfile.ci --target base --tag whispmind-ci:base . >/dev/null
docker run --rm -v "$here:/host" whispmind-ci:base bash -c '
  set -euo pipefail
  cd /host
  files=(package.json pnpm-lock.yaml pnpm-workspace.yaml apps/*/package.json packages/*/package.json)
  mkdir /work && cp --parents "${files[@]}" /work && cd /work
  pnpm "$@" --lockfile-only --ignore-scripts
  for f in package.json pnpm-lock.yaml apps/*/package.json packages/*/package.json; do
    cmp -s "$f" "/host/$f" || { cp "$f" "/host/$f"; echo "updated $f"; }
  done
' bash "$@"
