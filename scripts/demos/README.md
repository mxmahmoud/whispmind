# The clips of the README

`run.sh` films the clips in `docs/media` again: the real app, with the made-up garden club of `seed.mjs`. Everything runs
in Docker, on a network without a way out.

```bash
scripts/demos/run.sh                  # all of them but "phone" and "hero"
scripts/demos/run.sh views form       # these two
APP=ghcr.io/mxmahmoud/whispmind:6.3.2 scripts/demos/run.sh views   # in a released version, without building
```

Look at the new clips before committing them, and commit only final ones: every version stays in the git history. Each
clip has a still, for people who want no motion and for places that don't play the clip.

## How it works

1. **A take.** `lib/take.mjs` drives the app in a browser and takes a picture after every small step of the pointer and of
   the typing: 30 of them are a second of the clip, however long they took. The app's own transitions are slowed down to
   match. The pointer isn't in the pictures: where it is, what it presses, where the camera looks and the line below are
   written to `track.json`.
2. **The edit.** `lib/stage.html` draws the window or the phone, the camera, the pointer and the line for each picture.
   `lib/edit.mjs` has it draw them all and packs them into an animated WebP. GitHub shows that in a README as it does any
   picture; it removes a video file.
3. **A scene** (`scenes/`) says who does what. `scenes/hero.mjs` takes its best seconds from the other scenes.

The server's clock starts on a spring morning (`server.Dockerfile`), so that the dates don't depend on the day of the
filming.

## What isn't the app

- What the AI service and the web search answer in "ask" and "routine" comes from the small stand-ins in `services/`, so
  that a clip can be filmed again without an account. Finding the page, naming the source, the card with Apply, the
  routine's run, its new rows and their order are the app's own work.
- Waiting is cut out: a model on a small computer takes longer, and a widget is asked to refresh with its round arrow.

## The clips "phone" and "hero"

"phone" shows the published Android app in an emulator, beside the laptop's window. That needs a container of your own,
with the Android SDK and `/dev/kvm`:

1. In it, start an emulator with Android 16, 1080 x 2400 pixels and a display density of 480, install the app, turn on the
   demo mode of the status bar, and run `lib/android-server.mjs`.
2. `PHONE=<the container's name> scripts/demos/run.sh phone views together hero`
3. When the script waits, sign in on the phone as Ada (`seed.mjs` has her password), put the widget *A list* with
   *Shopping* on the home screen, and press Enter.

"hero" is put together from the takes of "views", "together" and "phone", so it is filmed after them in the same run.
