#!/usr/bin/env bash
# Makes videos for a website of the takes that run.sh kept: <scene>-<language>.mp4 (H.264) and .webm (AV1), 1920 x 1200 pixels
# and a still of each as .webp and .avif. Only "voice" has sound, and its subtitles as .vtt. Films nothing, so what was looked at is
# what is shown.
#
#   TAKES=<folder> DEMO_LANG=de scripts/demos/run.sh views together
#   DEMO_LANG=de scripts/demos/web.sh <the same folder> <folder for the videos> views together
#   MAX=900000 scripts/demos/web.sh <takes> <videos> whole     a long clip may be larger than 400,000 bytes
set -euo pipefail

export MSYS_NO_PATHCONV=1
path() { if command -v cygpath >/dev/null; then cygpath -am "$1"; else realpath "$1"; fi; }
[ $# -gt 2 ] || { sed -n '2,8p' "$0" >&2; exit 1; }
DEMO_LANG="${DEMO_LANG:-en}"
[ -d "$1/$DEMO_LANG" ] || { echo "No takes in $1/$DEMO_LANG: TAKES=$1 scripts/demos/run.sh keeps them" >&2; exit 1; }
mkdir -p "$2"
takes="$(path "$1/$DEMO_LANG")" to="$(path "$2")" here="$(path "$(dirname "$0")")"
shift 2

name="whispmind-demos-$(od -An -tx1 -N4 /dev/urandom | tr -d ' \n')-web"
trap 'docker rm --force --volumes "$name" >/dev/null 2>&1 || true' EXIT
docker build --quiet --file "$here/Dockerfile" --tag whispmind:demos-recorder "$here/.." >/dev/null
docker run --detach --name "$name" --network none --shm-size 2g --workdir /work --env DEMO_LANG="$DEMO_LANG" --env SCALE=1.5 \
  --volume "$here:/src:ro" --volume "$takes:/takes:ro" whispmind:demos-recorder sleep infinity >/dev/null
docker exec "$name" sh -c 'cp -r /src/. /work/ && cp -r /takes /work/out && mkdir /to'
docker exec "$name" node cut.mjs "$@"
docker exec --env MAX="${MAX:-400000}" "$name" bash video.sh "$@"
docker cp "$name:/to/." "$to"
