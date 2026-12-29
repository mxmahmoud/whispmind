# The clips of the README

`run.sh` films the clips in `docs/media` again: the real app, with the made-up small hotel of `seed.mjs`, shortly before
the season. Everything runs in Docker, on networks without a way out.

```bash
scripts/demos/run.sh                  # all of them but "whole", "phone" and "hero"
scripts/demos/run.sh views form       # these two
APP=ghcr.io/mxmahmoud/whispmind:6.3.3 scripts/demos/run.sh views   # in a released version, without building
DEMO_LANG=de scripts/demos/run.sh views                            # in German: views-de.webp
```

Look at the new clips before committing them, and commit only final ones: every version stays in the git history. Each
clip has a still, for people who want no motion and for places that don't play the clip. The README shows the English
ones: those in another language have it in their name and aren't committed.

Several runs may go on at the same time: each has containers, networks and data of its own, and removes them at the end.
Only the image `whispmind:demos-recorder` stays, for the next run.

## How it works

1. **A take.** `lib/take.mjs` drives the app in a browser and takes a picture after every small step of the pointer and of
   the typing: 30 of them are a second of the clip, however long they took. The app's own transitions are slowed down to
   match. The pointer isn't in the pictures: where it is, what it presses, where the camera looks and the line below are
   written to `track.json`.
2. **The edit.** `cut.mjs` says which takes make a clip. `lib/stage.html` draws the window or the phone, the camera, the
   pointer and the line for each picture. `lib/edit.mjs` has it draw them all and packs them into an animated WebP. GitHub
   shows that in a README as it does any picture; it removes a video file.
3. **A scene** (`scenes/`) says who does what: "views", "routine", "together", "phone", "form", "ask", "assistant" and
   "voice" are a day at the hotel, each close to one thing. "whole" shows the app's whole window: the start page, a list, a page, the assistant, the
   routines. "hero" writes a page and takes its other seconds from three of them: it begins with the whole window, so that
   nobody takes the app for a board alone.

"ask" isn't in the README any more: "assistant" shows more of the same. It stays, as "whole" and the tests share its stand-in.

The server's clock starts on a day in spring (`server.Dockerfile`), at the hour of the scene (`run.sh`), so that the dates
don't depend on the day of the filming.

## Another language

The scenes are written in English. What a viewer reads goes through `t()` (`lib/words.mjs`), which looks it up in
`words/<language>.mjs`; a text missing there stops the filming. Where a language needs other sizes, a scene asks `by()`.
A new language needs its words, its line in `LOCALES`, an entry in every `by()` (also in `services/`), and a look at every
picture.

## Videos for a website

A website can show a video, which is smaller and sharper than the README's animated picture:

```bash
TAKES=<folder> DEMO_LANG=de scripts/demos/run.sh views
DEMO_LANG=de scripts/demos/web.sh <the same folder> <folder for the videos> views
```

`TAKES` keeps the takes, and `web.sh` cuts them again, larger, into `views-de.mp4` and `.webm` with a still as `.webp` and
`.avif` (`video.sh`). It films nothing: what was looked at is what is shown. It tries many qualities at once and takes the
best one of at most 400 KB (`MAX=900000` allows a long clip more), which keeps a computer busy for some minutes. The sound of "voice" comes on top of that, and its subtitles as `voice-de.vtt`.

## The clip with the voice

"voice" is the only one with sound. A take is filmed slower than the clip runs, and a sound can't wait for the pictures. So
its two windows are filmed at an even pace, six times slower than the clip (`SLOW` in `lib/spoken.mjs`), and all that is heard
is played six times slower too:

- `lib/mic.mjs` stands in for the microphone of the phone's page: the scene plays the recordings of what Mia says into it.
  How loud it is, the pause that ends a turn and the request to the speech service are the app's own.
- `services/voice.mjs` stands in for the speech service. It understands nothing: it answers with the next sentence of the
  scene. It reads aloud what it has a recording of; anything else stops the filming.
- `lib/take.mjs` notes the picture at which each sound begins. `video.sh` puts the recordings there at their own speed, for
  the website, and `cut.mjs` writes them as subtitles (`.vtt`). In the picture they stand in both, the clip and the video.
- A browser gives a page the microphone only over HTTPS or on this very computer, so for this scene it finds the app as
  `hotel.localhost`.

When a take says that pictures were late, the computer was too busy: film it again. The recordings are in `voices/`, where
`voices/README.md` says how they were made. `apps/server/test/demo-voice.test.ts` fails when the app's own sentences are no
longer those of the recordings.

## What isn't the app

- What the AI service and the web search answer in "ask" and "routine" comes from the small stand-ins in `services/`, so
  that a clip can be filmed again without an account. Finding the page, naming the source, the card with Apply, the
  routine's run, its new rows and their order are the app's own work.
- In "voice", what is heard is recorded (synthetic voices), what the speech service understands comes from its stand-in, and
  the phone is a browser window of that size.
- Waiting is cut out or shorter: a model on a small computer takes longer, and the pause that ends a turn lasts a second and
  a half.

The stand-in of "ask" answers by the words of what the chat sends a model. `apps/server/test/demo-ask.test.ts` asks it
the two questions of the scene through the real chat, so that a change of that exchange shows in the tests, and not only
when a clip is filmed again. `demo-assistant.test.ts` and `demo-voice.test.ts` do the same for the other two.

## The clips "whole", "phone" and "hero"

"whole" is a video for a website; the README has only its first seconds, in "hero". Its `whole.webp` isn't committed.

"phone" shows the published Android app in an emulator, beside the reception's window. That needs a container of your own,
with the Android SDK and `/dev/kvm`, on a Docker network of its own:

1. In it, start an emulator with Android 16, 1080 x 2400 pixels, a display density of 480 and the language of the clip,
   install the app, turn on the demo mode of the status bar, and run `lib/android-server.mjs`.
2. `PHONE=<the container's name> scripts/demos/run.sh phone whole together hero`
3. When the script waits, sign in on the phone as Mia (`seed.mjs` has her password), put the widget *A list* with
   *Rooms today* on the home screen, and press Enter. `PHONE_SETUP="<command>"` has a script in the container do that.

"hero" is put together from the takes of "whole", "together" and "phone", so it is filmed after them in the same run.
