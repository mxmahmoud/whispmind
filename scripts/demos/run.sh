#!/usr/bin/env bash
# Films the clips of the README again (docs/media), in the app as it is in this working tree, with made-up data.
# Everything runs in Docker. Look at the new clips before committing them.
#
#   scripts/demos/run.sh [scene…]     views together form ask routine; "phone" and "hero" need more (README.md)
#   APP=ghcr.io/mxmahmoud/whispmind:6.3.2 scripts/demos/run.sh views     in a released version, without building
set -euo pipefail
cd "$(dirname "$0")/../.."

command -v docker >/dev/null || { echo "Docker is required." >&2; exit 1; }
# Git Bash on Windows: keep container paths as they are, and give Docker the folders as Windows paths.
export MSYS_NO_PATHCONV=1
here="$PWD"
if command -v cygpath >/dev/null; then here="$(cygpath -w "$PWD")"; fi

[ $# -gt 0 ] || set -- views together form ask routine
case " $* " in *" phone "*) : "${PHONE:?The name of the container with the Android emulator (README.md)}" ;; esac

name="whispmind-demos-$$"
cleanup() {
  docker rm --force --volumes "$name-app" "$name-service" "$name-recorder" >/dev/null 2>&1 || true
  # A network with a container on it can't be removed.
  if [ -n "${PHONE:-}" ]; then docker network disconnect --force "$name" "$PHONE" >/dev/null 2>&1 || true; fi
  docker network rm "$name" "$name-pages" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# The routine reads web pages, which the app never does on its own network. The made-up ones stand on a network with
# addresses kept for documentation (RFC 5737), which lead nowhere on the internet. This network comes first of all, so
# that a second run stops here: it would build other images under the same names.
docker network create --internal --subnet 203.0.113.0/24 "$name-pages" >/dev/null || {
  echo "Another run is going on, or left its network behind: docker network ls --filter name=whispmind-demos" >&2
  exit 1
}
# No way out of this network either: nothing filmed here reaches the internet.
docker network create --internal "$name" >/dev/null

if [ -z "${APP:-}" ]; then
  APP=whispmind:demos
  docker build --file docker/Dockerfile --tag "$APP" .
fi
docker build --file scripts/demos/server.Dockerfile --build-arg APP="$APP" --tag whispmind:demos-server scripts/demos
docker build --file scripts/demos/Dockerfile --tag whispmind:demos-recorder scripts

docker run --detach --name "$name-recorder" --network "$name" --shm-size 2g --volume "$here/scripts/demos:/src:ro" \
  whispmind:demos-recorder sleep infinity >/dev/null
docker exec "$name-recorder" cp -r /src/. /work/
record() { docker exec --workdir /work --env BASE=http://wm-app:3000 "$name-recorder" node "$1"; }

mkdir -p docs/media
for scene in "$@"; do
  echo "== $scene"
  docker rm --force --volumes "$name-app" "$name-service" >/dev/null 2>&1 || true
  # Scenes with the assistant have a stand-in for the AI service.
  if [ -f "scripts/demos/services/$scene.mjs" ]; then
    docker create --name "$name-service" --network "$name" --network-alias wm-service \
      --volume "$here/scripts/demos/services:/services:ro" whispmind:demos-recorder node "/services/$scene.mjs" >/dev/null
    docker network connect "$name-pages" "$name-service"
    docker start "$name-service" >/dev/null
  fi
  # A server of its own for each scene, as a scene changes the data. Its secret is for this run only. The clock is in UTC;
  # the routine is filmed from five minutes before 8:00 in Berlin, when it runs by itself.
  start="06:58:00"
  if [ "$scene" = routine ]; then start="05:55:00"; fi
  docker run --detach --name "$name-app" --network "$name" --network-alias wm-app \
    --env APP_URL=http://wm-app:3000 --env APP_SECRET="$(od -An -tx1 -N24 /dev/urandom | tr -d ' \n')" \
    --env TZ=Europe/Berlin --env FAKETIME="@2027-04-13 $start" \
    whispmind:demos-server >/dev/null
  docker network connect "$name-pages" "$name-app"
  record seed.mjs
  if [ "$scene" = phone ]; then
    docker network connect --alias wm-phone "$name" "$PHONE"
    read -rp "On the phone, sign in at http://wm-app:3000 and put up the widget (README.md). Then press Enter. "
  fi
  record "scenes/$scene.mjs"
  for file in "$scene.webp" "$scene-still.webp"; do docker cp "$name-recorder:/work/out/$file" docs/media/; done
done
echo "The clips are in docs/media: look at them before committing."
