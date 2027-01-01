<div align="center">

<img src="assets/brand/logo.webp" width="96" alt="">

# Whispmind

**Notes, lists and plans for your family, club or small team, on your own server.**

[Website](https://mxmahmoud.github.io/whispmind/) · [Getting started](#getting-started) · [Every feature](README_DETAILS.md) · [Guides](README_DETAILS.md#documentation) · [What's new](CHANGELOG.md)

[![Latest release](https://img.shields.io/github/v/release/mxmahmoud/whispmind?label=release&color=2f8fbf)](https://github.com/mxmahmoud/whispmind/releases/latest)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-1f56ae)](LICENSE)

<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/hero-still.webp">
  <source type="image/webp" srcset="docs/media/hero.webp">
  <img src="docs/media/hero-still.webp" width="100%" alt="The whole app, with its sidebar and a start page of figures, a calendar, tasks and a chart. From it a list opens as a board, and a card moves. Then a shopping list is written on a page, two people write on the same page, and a room is ticked off on a phone">
</picture>
</p>

</div>

Whispmind is an open-source workspace: pages to write in and databases to keep track of things, shared with the people
you choose. It runs in one Docker container on a small home server, and all your data stays there, in one folder. The
clips show it in a small hotel, as an example.

## See the same list as a board, a calendar or a timeline

Enter things once, then choose how to look at them. Move a card on the board, and its status changes in every view.
[More about databases](docs/DATABASES.md)

<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/views-still.webp">
  <source type="image/webp" srcset="docs/media/views.webp">
  <img src="docs/media/views-still.webp" width="100%" alt="A list of tasks is shown as a table, then as a board where a card is dragged from To do to In progress, then as a calendar and as a timeline">
</picture>
</p>

## Write on the same page together

See each other's cursors and words as you type. Mark any words to leave a comment.
[More about pages](docs/EDITOR.md)

<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/together-still.webp">
  <source type="image/webp" srcset="docs/media/together.webp">
  <img src="docs/media/together-still.webp" width="100%" alt="Two people write the plan of a wedding party at the same time, each with their own cursor. A third marks the words “two high chairs” and comments: They are in the cellar">
</picture>
</p>

## Tick it off on your phone, and everyone sees it

The Android app puts your lists on the home screen. [More about the widgets](docs/DESKTOP.md#widgets-on-the-home-screen)

<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/phone-still.webp">
  <source type="image/webp" srcset="docs/media/phone.webp">
  <img src="docs/media/phone-still.webp" width="100%" alt="A list of rooms on a computer and on the home screen of an Android phone: room 12 is ticked off on the phone, then ticked on the computer too">
</picture>
</p>

## Let people sign up without an account

Turn a list into a form and share its link. Every answer becomes a new row, right away.
[More about forms](docs/DATABASES.md#public-forms)

<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/form-still.webp">
  <source type="image/webp" srcset="docs/media/form.webp">
  <img src="docs/media/form-still.webp" width="100%" alt="On a phone, someone without an account fills in the form “Guided walk tomorrow” and sends it. Their name appears as a new row in the list on a computer">
</picture>
</p>

## Ask your own pages

The assistant answers from what you may read and names the page. What it needs for an answer it looks up by itself: in
your pages and, once you say yes, on the web. It can also make changes: they wait until you press Apply, or are made at
once with an Undo beside them, as you choose. Several that wait stand in one list, and one press applies them. For what
only adds something where nobody else reads, it is enough to say or type "Apply". Deleting always asks first: the list
names all that would go, it goes to the trash, and Undo brings it back.
[More about the assistant](docs/AI_ASSISTANT.md)

<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/assistant-still.webp">
  <source type="image/webp" srcset="docs/media/assistant.webp">
  <img src="docs/media/assistant-still.webp" width="100%" alt="Asked “What do we do on Saturday if it rains?”, the assistant answers from the page about the wedding party and names it. Asked to delete the old bookings, it shows a list that names both, above a red button: “Move 2 items to the trash”. After one press the two rows are gone from the table and stand in the trash. Undo all brings them back">
</picture>
</p>

## Or just say it

In the voice chat you speak, and the answer is read aloud and written down. "Add batteries to the shopping list" is done
while your hands are full, and "Undo" takes it back. "Remind me tomorrow at 8 to call the plumber" sets a reminder, and
you can lock the phone while it works: the answer waits for you. Notes you dictate one after the other go to the same
page. Tap to interrupt the voice; with a speech service, you can choose to interrupt it by speaking, too. Turn the
microphone off with a button, and choose how fast it speaks. The clip is silent here; the
[website](https://mxmahmoud.github.io/whispmind/#voice) has it with sound.
[More about talking with the assistant](docs/AI_ASSISTANT.md#talking-with-the-assistant)

<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/voice-still.webp">
  <source type="image/webp" srcset="docs/media/voice.webp">
  <img src="docs/media/voice-still.webp" width="100%" alt="On a phone, someone asks aloud where the band is setting up on Saturday, and the answer is read aloud and written in the chat. “Add batteries to the shopping list” adds a row, which appears in the list on a computer, and “Undo” takes it away again. Beside the large button for talking are one that turns the microphone off and one that ends the voice chat, and below them the language and the speed. What is spoken stands below the picture as subtitles">
</picture>
</p>

## Find fresh ideas every morning

Choose a time and say in your own words what to look for: the best finds are added to your list. Routines can also
remind you, add the tasks that come back every week, or tell you what is new and keep silent when nothing is.
[More about routines](docs/ROUTINES.md)

<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/routine-still.webp">
  <source type="image/webp" srcset="docs/media/routine.webp">
  <img src="docs/media/routine-still.webp" width="100%" alt="A routine is set to run every day at 7:30 and told in one sentence what to look for. At 7:30, four new tips are in the list, sorted by rating, with date and price">
</picture>
</p>

The assistant and the web search are optional and off until an administrator turns them on. The assistant uses a model on
your own network, or an AI service with your own key, which then receives what it needs from your pages. The web search
needs a search service too, and the voice chat a speech service, both of which can be your own; or the browser or the phone
recognises what you say. Reminders and everything else work without AI.

## Good to know

- **Offline:** over HTTPS, pages you have opened stay readable and editable, and sync when the connection is back.
- **Everywhere:** in the browser, as an app for Windows, macOS, Linux and Android, and from the home screen of an iPhone
  or iPad.
- **Moving in:** import Markdown, HTML, Word and CSV files, or your pages and databases from other tools.
- **Private:** no telemetry, and a new server contacts no outside service by itself.
- **Seven languages:** English, German, French, Spanish, Italian, Turkish and Arabic, which reads from right to left.

There is a lot more: [every feature, one by one](README_DETAILS.md#all-features).

## Getting started

To try it on your own computer, with [Docker](https://docs.docker.com/get-started/get-docker/):

```bash
docker run -d --name whispmind -p 3000:3000 \
  -e APP_URL=http://localhost:3000 \
  -e APP_SECRET=$(openssl rand -hex 32) \
  -v whispmind-data:/data \
  ghcr.io/mxmahmoud/whispmind:latest
```

<details>
<summary>The same on Windows, in PowerShell</summary>

```powershell
docker run -d --name whispmind -p 3000:3000 `
  -e APP_URL=http://localhost:3000 `
  -e "APP_SECRET=$(-join ((1..32) | % { '{0:x2}' -f (Get-Random -Max 256) }))" `
  -v whispmind-data:/data `
  ghcr.io/mxmahmoud/whispmind:latest
```

</details>

Open <http://localhost:3000>, create your account, and a setup assistant shows you the rest.

For a server that stays, with HTTPS, access from your phone, updates and backups, follow the
[deployment guide](docs/DEPLOYMENT.md). Without any server, the [desktop app](https://github.com/mxmahmoud/whispmind/releases/latest) keeps a space on your computer.

## Taking part

Bug reports, ideas, translations and code are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). For a security issue, see
[SECURITY.md](SECURITY.md). To build on Whispmind, there are an [API](docs/API.md), [plugins](docs/PLUGINS.md) and
[access for AI agents](docs/MCP.md).

## Credits

Whispmind builds on [Nootion](https://github.com/btronquo/Nootion), by btronquo and its contributors, and on
[a fork of it](https://github.com/borotj/Nootion) by borotj, both under the AGPL-3.0.
[docs/project/PROVENANCE.md](docs/project/PROVENANCE.md) records the imported code and how the two were combined.

The clips show the real app with a made-up hotel. What the AI and the web search answer in them is scripted, and waiting
is cut out: [scripts/demos](scripts/demos/README.md) says how they are filmed.

## License

[AGPL-3.0](LICENSE)
