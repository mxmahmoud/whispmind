# Contributing to Whispmind

Thank you for wanting to help! Bug reports, translations, documentation, design feedback and code are all
welcome. This page explains how to get started and how changes get in.

## Ways to help

- **Report a bug** or **suggest a feature**: open an issue with the matching template.
- **Translate**: the interface exists in English, French, German, Spanish and Italian
  (`packages/shared/src/i18n/`). Missing texts fall back to English; new languages are welcome.
- **Improve the docs** in `docs/`.
- **Write code**: pick an issue labelled `good first issue` or `help wanted`, or open an issue first for
  anything larger, so we can agree on the approach before you spend time on it.
- **Security problems**: please do **not** open a public issue — see [SECURITY.md](SECURITY.md).

## Development setup

Everything builds and runs in Docker, so you only need Docker and git.

```bash
git clone https://github.com/mxmahmoud/whispmind.git
cd whispmind

# Run every check the CI runs (install, typecheck, lint, translations, build, tests):
scripts/docker/check.sh

# Or one stage at a time:
docker build -f docker/Dockerfile.ci --target check .   # typecheck, lint, translations
docker build -f docker/Dockerfile.ci --target test .    # tests (run with no network)

# Start a development server with live reload (http://localhost:5173):
docker compose -f docker/compose.dev.yml up
```

The development server mounts your checkout so that changes show at once. Use it for your own code; to try
someone else's branch, use `scripts/docker/check.sh`, which copies the sources into the image instead.

You can also work without Docker (Node.js 26 and the pnpm version in `package.json`), but please run
`scripts/docker/check.sh` before opening a pull request.

## Pull requests

1. Fork the repository and create a branch from `main` (`fix/…`, `feat/…`, `docs/…`).
2. Keep a pull request focused on one change. Add or update tests for behaviour changes.
3. Write user-facing texts in `packages/shared/src/i18n/en.ts` (other languages optional).
4. Database changes: add a migration with `pnpm --filter @whispmind/server db:generate` (in the dev
   container); never edit a migration that has been released.
5. Sign off your commits (`git commit -s`): it certifies you wrote the change or have the right to submit
   it under the project's licence ([Developer Certificate of Origin](https://developercertificate.org/)).
6. Fill in the pull request template.

### How pull requests are reviewed

- A maintainer reviews every pull request by hand. Nothing is merged automatically — no auto-merge,
  no merge bots.
- CI runs inside containers with a read-only token and no secrets. For first-time contributors a
  maintainer approves the CI run after reading the change.
- Changes to `.github/`, `docker/`, `scripts/`, package manifests, the lockfile or the desktop build
  configuration get an extra careful review. New dependencies need a short justification in the PR.
- We may ask for changes, split a large PR, or decline a change that does not fit the project. That is
  never personal.

## Code style

- TypeScript, formatted with Prettier (`pnpm format`), linted with ESLint.
- Comments explain *why*, in plain English.
- Keep server access checks on every route; when in doubt, ask in the PR.

## Licence

Whispmind is licensed under the [GNU AGPL-3.0](LICENSE). By contributing you agree that your contribution
is licensed under the same terms. Whispmind builds on earlier open-source work; see
[docs/project/PROVENANCE.md](docs/project/PROVENANCE.md).

## Code of conduct

Please be kind and constructive. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
