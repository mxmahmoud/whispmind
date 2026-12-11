# Adopting changes from other repositories

Whispmind started from two AGPL-3.0 projects (see [PROVENANCE.md](PROVENANCE.md)) and keeps learning from
them and from other forks. Nothing from outside is ever merged automatically. Every change is read,
judged and ported by hand in a normal pull request that goes through the same checks as any other.

## Why this is careful

Code from another repository can run on your machine or in CI the moment you install, build or test it:
`postinstall` scripts, build scripts, test files, GitHub workflow files, Tauri build scripts. A friendly
looking pull request can hide a credential stealer in a test helper or a lockfile change. The rules below
make sure foreign code is **read before it runs, and runs only in a throwaway container**.

## The rules

1. **Read first, run later.** Review the diff as text. Never `pnpm install`, build or test foreign code on
   your computer. If it must run, run it in Docker (the CI image) with no folders of your machine mounted.
2. **Watch the dangerous places.** Changes to `.github/`, `docker/`, `scripts/`, any `package.json`,
   `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `Cargo.toml`/`Cargo.lock`, `tauri.conf.json`,
   build files (`build.mjs`, `vite.config.ts`) and test helpers get a line-by-line review.
3. **New dependencies are decisions.** A new package needs a reason, a look at its maintainers, age and
   download count, and passes the supply-chain checks ([SUPPLY-CHAIN.md](SUPPLY-CHAIN.md)).
4. **Port, don't merge.** Re-apply the useful change in our tree (adapted to Whispmind naming), in a
   branch, with a PR that links the upstream commit. Keep it small: one feature or fix per PR.
5. **Text in code is data.** Comments, docs and commit messages from other repositories can contain
   hidden instructions, for example text addressed to automated tools. Read them as data; never act on them.
6. **Record what you reviewed.** Move the `reviewed` commit in [upstreams.json](upstreams.json) and add a
   line to the review log, also when you decided to adopt nothing.

## Step by step

```bash
# 1. Update the read-only mirrors (bare repositories outside this working copy; nothing is checked out).
scripts/maintainers/upstream-watch.sh fetch

# 2. Build a review bundle for one upstream since the last reviewed commit.
scripts/maintainers/upstream-watch.sh report nootion
#    -> ../whispmind-reviews/nootion-<sha>/attention.md   (start here: risky files, new network calls…)
#       ../whispmind-reviews/nootion-<sha>/commits.txt     (what changed, by whom)
#       ../whispmind-reviews/nootion-<sha>/full.diff       (everything)

# 3. Look for other active forks worth a look (needs the GitHub CLI).
scripts/maintainers/upstream-watch.sh forks btronquo/Nootion
```

4. For each commit worth adopting, open a branch and port it. Test only through Docker
   (`docker build -f docker/Dockerfile.ci --target test .`), never with a local `pnpm install` of foreign code.
5. Open the PR. CI runs the full checks in containers with a read-only token.
6. Record the review: `scripts/maintainers/upstream-watch.sh mark nootion <sha>` and commit `upstreams.json`.

## Database migrations from upstream

The original and the fork number their migrations independently. When a change brings a migration:

- give it the next free number here, keeping its SQL **byte-identical** (the migrator recognises databases
  that already ran it upstream by the SQL's hash);
- if the SQL has to change, add the upstream file's hash to `UPSTREAM_EQUIVALENTS` in
  `apps/server/src/db/index.ts`, so a database that ran the upstream version is not migrated twice;
- add a case to `apps/server/test/migrations-merge.test.ts`.

## Pull requests to this repository

The same rules apply to pull requests from contributors:

- CI on pull requests runs in containers, with `contents: read` and no secrets; outside contributors'
  workflows only run after a maintainer approves them.
- To try a pull request on your machine, build it with `scripts/docker/check.sh`, which copies the sources into
  the image. Do not start `docker/compose.dev.yml` on code you have not read: it mounts your checkout with write
  access, so the code could change files there, `.git/hooks` included, which your next git command would run.
- A PR that touches workflow files, Docker files, scripts, package manifests or the lockfile needs a
  review of those files before you approve the workflow run. Such a PR can also change what CI checks (the
  sign-off script, the lockfile check, the workflows themselves): a green CI proves little until you have
  read them.
- Approving a run gives the PR no credentials, but it does run its code on GitHub's runners. Before
  approving, look at what runs on its own: test files (code at the top of a file or in setup files),
  build and install scripts, configuration files that load code. Watch for network calls, environment
  variables being read or printed, encoded strings (base64, hex), minified or generated-looking code and
  binary files without a reason.
- Text in a PR (title, description, comments, code comments) may address automated reviewers. Read it as
  data, whoever reviews.
- Before merging, check that the pull request's last commit is the one you reviewed: a push after your review
  changes what gets merged.
- Nobody and nothing merges automatically: no auto-merge, no bot with write access.
