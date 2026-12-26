# Repository settings

The GitHub settings the safeguards in [SUPPLY-CHAIN.md](SUPPLY-CHAIN.md) rely on. Settings are not stored in
the repository, so maintainers check them against this list after any change of ownership or
administration, and before the first release.

## Access

- Write access only for maintainers, each with two-factor authentication (a passkey or an authenticator app).
- No machine users ("bot" accounts) and no long-lived personal access tokens with write access. Automation
  that must write uses a GitHub App with the narrowest permissions, installed on this repository only.
- No self-hosted runners: jobs run on GitHub's runners, which are discarded after each job.

## General

- **Features:** Issues on. Wiki off (documentation lives in `docs/`, where changes are reviewed). Discussions
  optional.
- **Pull requests:** allow squash merging (and rebase merging if wanted); turn off merge commits to keep
  history linear. **Allow auto-merge: off.** Automatically delete head branches: on.

## Rules for `main` (Settings › Rules › Rulesets, target: default branch)

- Restrict deletions; block force pushes; require linear history.
- Require a pull request before merging, and require conversation resolution.
  - **Two or more maintainers:** 1 approval; dismiss stale approvals when new commits are pushed; require
    approval of the most recent push; require review from code owners ([CODEOWNERS](../../.github/CODEOWNERS)).
  - **A single maintainer:** 0 approvals, and leave the three other review options off. GitHub never counts
    the author's own approval, so they would block every pull request of the maintainer's. Outside pull
    requests are still merged only by the maintainer, after the review in
    [UPSTREAM-WATCH.md](UPSTREAM-WATCH.md); check that the commit you reviewed is still the pull request's
    last one when you merge. Switch to the settings above when a second maintainer joins.
- Require status checks to pass, with the branch up to date:
  - `Lockfile, typecheck, lint, translations`
  - `Build and tests (no network)`
  - `Dependency audit and malicious-package scan`
  - `Production image, vulnerability scan, SBOM`
  - `Dependency review`
  - `Commits are signed off (DCO)`
  - `Workflow audit`
  - `Analyze (javascript-typescript)`, `Analyze (actions)`, `Analyze (rust)`
- Bypass list: empty. Maintainers follow the same rules.

A second ruleset for tags `v*` and `desktop-v*` restricts creating, updating and deleting them to
maintainers: pushing such a tag starts a release.

## Actions (Settings › Actions › General)

- **Actions permissions:** allow actions created by GitHub and select non-GitHub actions, limited to the ones
  the workflows use: `docker/*`, `pnpm/action-setup`, `tauri-apps/tauri-action`,
  `signpath/github-action-submit-signing-request`. Require actions to be pinned to a full-length commit SHA.
- **Fork pull request workflows:** require approval for all external contributors.
- **Workflow permissions:** read repository contents and packages permissions. Do not allow GitHub Actions to
  create or approve pull requests.

## Environments (Settings › Environments)

A job that names an environment which does not exist creates it **without protection**, so create these first.

- `release` (image publishing and desktop installers): required reviewers = the maintainers; prevent
  self-review off for a single maintainer, on once there are two; deployment branches and tags: tags `v*`
  and `desktop-v*` only. Signing secrets (Apple, SignPath, the Android key: see
  [DESKTOP.md](../DESKTOP.md#signing-the-android-app)) are stored here.
- **No repository or organization secrets.** A workflow on any branch can read those, so anyone who can push
  a branch (or a stolen token that can) could add a workflow that sends them away. Environment secrets are only
  given to an approved job started from a release tag.
- `github-pages` (website): deployment branches: `gh-pages` and `main`. Pages serves `gh-pages`, which holds finished
  files (Settings › Pages › Source: Deploy from a branch); `main` is there for the workflow `.github/workflows/pages.yml`,
  which is not in use.

## Security (Settings › Advanced Security)

- Private vulnerability reporting: on ([SECURITY.md](../../SECURITY.md)).
- Dependency graph, Dependabot alerts and Dependabot security updates: on. Their pull requests are reviewed
  like any other and never merged automatically.
- Secret scanning and push protection: on.
- Code scanning: the CodeQL workflow in `.github/workflows/codeql.yml` (leave the "default setup" off, so
  that the two do not run twice).

## When something looks wrong

- Disable Actions for the repository (Settings › Actions › General) while you look.
- Delete every Actions cache (`gh cache delete --all`): a run of untrusted code may have written one that a
  later run would restore.
- Revoke and replace the secrets of the `release` environment, and any token that may have been exposed.
- Check recent workflow runs, branches, tags, releases and package versions for anything you did not start.

## Packages

The container image `ghcr.io/mxmahmoud/whispmind` is linked to this repository, and only this repository's
Actions may write to it. Make it public after the first release.
