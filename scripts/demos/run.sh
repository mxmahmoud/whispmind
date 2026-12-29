#!/usr/bin/env bash
# Films the clips of the README again (docs/media), in the app as it is in this working tree, with made-up data.
# Everything runs in Docker. Look at the new clips before committing them. Several runs may go on at the same time.
#
#   scripts/demos/run.sh [scene…]     views together form ask assistant voice routine; "whole", "phone" and "hero": see README.md
#   APP=ghcr.io/mxmahmoud/whispmind:6.3.3 scripts/demos/run.sh views     in a released version, without building
#   DEMO_LANG=de scripts/demos/run.sh views       the German interface and sample data: views-de.webp
#   TAKES=<folder> scripts/demos/run.sh views     keeps what was filmed in <folder>/<language>/<scene>, for web.sh
set -euo pipefail

command -v docker >/dev/null || { echo "Docker is required." >&2; exit 1; }
# Git Bash on Windows: keep container paths as they are, and give Docker the folders as Windows paths.
export MSYS_NO_PATHCONV=1
path() { if command -v cygpath >/dev/null; then cygpath -am "$1"; else realpath "$1"; fi; }
if [ -n "${TAKES:-}" ]; then
  mkdir -p "$TAKES"
  TAKES="$(path "$TAKES")" # Before going to another folder: it may be given from this one.
fi
cd "$(dirname "$0")/../.."
here="$(path .)"

[ $# -gt 0 ] || set -- views together form ask assistant voice routine
for scene in "$@"; do [ -f "scripts/demos/scenes/$scene.mjs" ] || { echo "No such scene: $scene" >&2; exit 1; }; done
# The language of the interface and of the sample data.
DEMO_LANG="${DEMO_LANG:-en}"
suffix=""
if [ "$DEMO_LANG" != en ]; then
  suffix="-$DEMO_LANG"
  [ -f "scripts/demos/words/$DEMO_LANG.mjs" ] || { echo "No texts in this language: scripts/demos/words/$DEMO_LANG.mjs" >&2; exit 1; }
fi
case " $* " in *" phone "*) : "${PHONE:?The name of the container with the Android emulator (README.md)}" ;; esac

# Containers, networks and images of this run have a name of their own, so that two runs don't meet.
name="whispmind-demos-$(od -An -tx1 -N4 /dev/urandom | tr -d ' \n')"
cleanup() {
  docker rm --force --volumes "$name-app" "$name-service" "$name-recorder" >/dev/null 2>&1 || true
  # A network with a container on it can't be removed.
  if [ -n "${PHONE:-}" ]; then docker network disconnect --force "$name" "$PHONE" >/dev/null 2>&1 || true; fi
  docker network rm "$name" "$name-pages" >/dev/null 2>&1 || true
  docker image rm "$name:server" "$name:app" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# Networks without a way out: nothing filmed here reaches the internet. Their addresses are some of those kept for
# documentation (RFC 5737), which lead nowhere: each run takes the first free sixteenth of them.
network() { # <name> <the first three numbers of the addresses>
  local part said
  for part in $(seq 0 16 240); do
    if said="$(docker network create --internal --subnet "$2.$part/28" "$1" 2>&1)"; then return; fi
  done
  echo "No network: $said" >&2
  echo "If all addresses are taken: docker network ls --filter name=whispmind-demos shows the runs, and what a broken one left behind" >&2
  return 1
}
network "$name" 198.51.100
# The routine reads web pages, which the app never does on its own network. The made-up ones stand on this one.
network "$name-pages" 203.0.113

if [ -z "${APP:-}" ]; then
  APP="$name:app"
  docker build --file docker/Dockerfile --tag "$APP" .
fi
docker build --file scripts/demos/server.Dockerfile --build-arg APP="$APP" --tag "$name:server" scripts/demos
docker build --file scripts/demos/Dockerfile --tag whispmind:demos-recorder scripts

docker run --detach --name "$name-recorder" --network "$name" --shm-size 2g --volume "$here/scripts/demos:/src:ro" \
  whispmind:demos-recorder sleep infinity >/dev/null
docker exec "$name-recorder" cp -r /src/. /work/
record() { docker exec --workdir /work --env BASE="$base" --env SERVER=http://wm-app:3000 --env DEMO_LANG="$DEMO_LANG" "$name-recorder" node "$@"; }

mkdir -p docs/media
for scene in "$@"; do
  echo "== $scene"
  docker rm --force --volumes "$name-app" "$name-service" >/dev/null 2>&1 || true
  # A page gets the microphone over HTTPS or on this very computer: for the browser, that is what ".localhost" says (lib/browser.mjs).
  if [ "$scene" = voice ]; then base=http://hotel.localhost:3000; else base=http://wm-app:3000; fi
  # Scenes with the assistant have a stand-in for the AI service, and for the speech service, which the app names on screen.
  if [ -f "scripts/demos/services/$scene.mjs" ]; then
    docker create --name "$name-service" --network "$name" --network-alias wm-service --network-alias speech.hotel.example --env DEMO_LANG="$DEMO_LANG" \
      --volume "$here/scripts/demos:/src:ro" whispmind:demos-recorder node "/src/services/$scene.mjs" >/dev/null
    docker network connect "$name-pages" "$name-service"
    docker start "$name-service" >/dev/null
  fi
  # Each scene has its hour of the day at the hotel. The clock is in UTC, two hours behind Berlin; the routine is filmed from
  # five minutes before 7:30, when it runs by itself.
  case "$scene" in
    routine) start="05:25:00" ;;
    together | whole) start="07:44:30" ;;
    phone) start="09:17:00" ;;
    form) start="13:09:00" ;;
    ask) start="17:59:00" ;;
    assistant) start="15:59:00" ;;
    voice) start="08:39:00" ;;
    *) start="06:58:00" ;;
  esac
  # A server of its own for each scene, as a scene changes the data. Its secret is for this run only.
  docker run --detach --name "$name-app" --network "$name" --network-alias wm-app \
    --env APP_URL="$base" --env APP_SECRET="$(od -An -tx1 -N24 /dev/urandom | tr -d ' \n')" \
    --env TZ=Europe/Berlin --env FAKETIME="@2027-04-15 $start" \
    "$name:server" >/dev/null
  docker network connect "$name-pages" "$name-app"
  record seed.mjs
  if [ "$scene" = phone ]; then
    docker network connect --alias wm-phone "$name" "$PHONE"
    # By hand, or by a command in the phone's container: PHONE_SETUP="bash /setup.sh".
    if [ -n "${PHONE_SETUP:-}" ]; then docker exec "$PHONE" $PHONE_SETUP
    else read -rp "On the phone, sign in at http://wm-app:3000 and put up the widget (README.md). Then press Enter. "; fi
  fi
  record "scenes/$scene.mjs"
  if [ -n "${TAKES:-}" ]; then
    rm -rf "${TAKES:?}/$DEMO_LANG/$scene" # An older take may have more pictures.
    mkdir -p "$TAKES/$DEMO_LANG"
    docker cp "$name-recorder:/work/out/$scene" "$TAKES/$DEMO_LANG/"
  fi
  record cut.mjs "$scene"
  for file in "$scene$suffix.webp" "$scene$suffix-still.webp"; do docker cp "$name-recorder:/work/out/$file" docs/media/; done
done
echo "The clips are in docs/media: look at them before committing."
