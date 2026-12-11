# Repository settings

The GitHub settings the safeguards in [SUPPLY-CHAIN.md](SUPPLY-CHAIN.md) rely on. Settings are not stored in
the repository, so maintainers check them against this list after any change of ownership or
administration, and before the first release.

## General

- **Features:** Issues on. Wiki off (documentation lives in `docs/`, where changes are reviewed). Discussions
  optional.
- **Pull requests:** allow squash merging (and rebase merging if wanted); turn off merge commits to keep
  history linear. **Allow auto-merge: off.** Automatically delete head branches: on.

## Rules for `main` (Settings › Rules › Rulesets, target: default branch)

- Restrict deletions; block force pushes; require linear history.
- Require a pull request before merging: 1 approval; dismiss stale approvals when new commits are pushed;
  require approval of the most recent push; require conversation resolution; require review from code
  owners ([CODEOWNERS](../../.github/CODEOWNERS)).
- Require status checks to pass, with the branch up to date:
  - `Lockfile, typecheck, lint, translations`
  - `Build and tests (no network)`
  - `Dependency audit and malicious-package scan`
  - `Production image, vulnerability scan, SBOM`
  - `Dependency review`
  - `Commits are signed off (DCO)`
  - `Analyze (javascript-typescript)`, `Analyze (actions)`, `Analyze (rust)`
- Bypass list: empty. Maintainers follow the same rules.

A second ruleset for tags `v*` and `desktop-v*` restricts creating, updating and deleting them to
maintainers: pushing such a tag starts a release.

## Actions (Settings › Actions › General)

- **Actions permissions:** allow actions created by GitHub and select non-GitHub actions, limited to the ones
  the workflows use: `docker/*`, `dtolnay/rust-toolchain`, `pnpm/action-setup`, `tauri-apps/tauri-action`,
  `signpath/github-action-submit-signing-request`. Require actions to be pinned to a full-length commit SHA.
- **Fork pull request workflows:** require approval for all external contributors.
- **Workflow permissions:** read repository contents and packages permissions. Do not allow GitHub Actions to
  create or approve pull requests.

## Environments (Settings › Environments)

A job that names an environment which does not exist creates it **without protection**, so create these first.

- `release` (image publishing and desktop installers): required reviewers = the maintainers; prevent
  self-review off for a single maintainer, on once there are two; deployment branches and tags: tags `v*`
  and `desktop-v*` only. Signing secrets (Apple, SignPath) are stored here, never as repository secrets.
- `github-pages` (website): deployment branches: `main` only.

## Security (Settings › Advanced Security)

- Private vulnerability reporting: on ([SECURITY.md](../../SECURITY.md)).
- Dependency graph, Dependabot alerts and Dependabot security updates: on. Their pull requests are reviewed
  like any other and never merged automatically.
- Secret scanning and push protection: on.
- Code scanning: the CodeQL workflow in `.github/workflows/codeql.yml` (leave the "default setup" off, so
  that the two do not run twice).

## Packages

The container image `ghcr.io/mxmahmoud/whispmind` is linked to this repository, and only this repository's
Actions may write to it. Make it public after the first release.
