#!/usr/bin/env bash
# Takes the documentation screenshots again (docs/screenshots), from a fresh server with the demo content.
# Everything runs in Docker: the server is built from this working tree, the browser comes from a pinned image.
# Review the new pictures before committing them.
#
#   scripts/screenshots/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

command -v docker >/dev/null || { echo "Docker is required." >&2; exit 1; }
# Git Bash on Windows: keep container paths as they are, and give Docker the folders as Windows paths.
export MSYS_NO_PATHCONV=1
here="$PWD"
if command -v cygpath >/dev/null; then here="$(cygpath -w "$PWD")"; fi

# The browser image matches playwright-core in package.json.
BROWSER_IMAGE=mcr.microsoft.com/playwright@sha256:9beb546099e11f52d62e505537914870e01a67e0e6b00ae41da4775324e73dbe
name="whispmind-screenshots-$$"

cleanup() {
  docker rm -f "$name-app" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker build --file docker/Dockerfile --tag whispmind:screenshots .
docker network create "$name" >/dev/null
# A secret for this run only: the server and its data are thrown away afterwards.
docker run --detach --name "$name-app" --network "$name" \
  --env APP_URL="http://$name-app:3000" \
  --env APP_SECRET="$(od -An -tx1 -N24 /dev/urandom | tr -d ' \n')" \
  whispmind:screenshots >/dev/null

docker run --rm --network "$name" \
  --volume "$here/scripts/screenshots:/src:ro" \
  --volume "$here/docs/screenshots:/out" \
  --env BASE="http://$name-app:3000" --env OUT=/out \
  "$BROWSER_IMAGE" \
  sh -c 'cp -r /src /work && cd /work && npm ci --ignore-scripts --no-audit --no-fund >/dev/null && node capture.mjs'

echo "Screenshots written to docs/screenshots: review them with git diff before committing."
