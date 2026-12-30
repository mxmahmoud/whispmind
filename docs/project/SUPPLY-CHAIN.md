# Supply chain

How Whispmind keeps third-party code from reaching users unreviewed. This covers npm packages, Rust
crates, container base images and GitHub Actions, and the Android app's Gradle build, an exception. Report a
weakness privately (see `SECURITY.md`).

## Principles

1. **Nothing changes without a reviewed pull request.** Dependency updates, outside contributions and
   changes from related projects all arrive as pull requests that a maintainer reads and merges by hand.
   Auto-merge is disabled. No workflow can push to `main`.
2. **Everything builds and runs in containers.** Installing dependencies, building, testing and
   packaging happen in Docker images pinned by digest. Tests run with networking switched off.
3. **Exact, verifiable inputs.** Lockfiles are committed and installs use them unchanged. Base images and
   GitHub Actions are pinned to digests and commit SHAs, not tags.
4. **Least privilege.** Workflow tokens are read-only by default; only the release workflows can publish,
   and only after a maintainer has approved their build jobs in a protected environment.

## npm packages

| Safeguard | Where |
| --- | --- |
| Lockfile committed; installs fail if it does not match `package.json` (`--frozen-lockfile`) | `docker/Dockerfile.ci` |
| Lockfile check: every package comes from `registry.npmjs.org` with a `sha512` integrity hash; no git, URL or file sources; one YAML document, so that scanners read all of it | `scripts/ci/check-lockfile.mjs` |
| Dependencies of dependencies come only from the registry, never from a git repository or a URL (`blockExoticSubdeps`) | `pnpm-workspace.yaml` |
| Install scripts run only for an allowlist of packages (`allowBuilds`); an install stops when a dependency has an install script that is not listed, so a new one is reviewed before it runs (`strictDepBuilds`) | `pnpm-workspace.yaml` |
| New releases are not installed until they have been public for 7 days (release-age delay), which leaves time for a compromised version to be noticed and pulled. Every install checks each lockfile entry against it, so a lockfile that brings in a younger version fails | `pnpm-workspace.yaml` |
| A version published with less evidence of where it was built than an earlier release of the same package (no trusted publishing or provenance where an earlier one had it) is refused, on every install too (`trustPolicy: no-downgrade`) | `pnpm-workspace.yaml` |
| Known vulnerabilities: `pnpm audit` on production dependencies | CI `supply-chain` job |
| Known vulnerabilities and known malicious packages: OSV-Scanner, which includes the OpenSSF malicious-packages feed | CI `supply-chain` job |
| Advisories that do not apply, or have no fix yet, are listed with a reason and an end date; after that date CI fails on them again | `osv-scanner.toml` |
| Pull requests that add or change dependencies are checked against the GitHub Advisory Database and licence policy | CI `dependency-review` job |
| Update pull requests from Dependabot wait 7 days after a release (14 for major versions) | `.github/dependabot.yml` |

`site/`, which builds the guides as web pages, has its own `package-lock.json`, covered by OSV-Scanner and dependency
review.

pnpm itself is the version named in the root `package.json` (`packageManager`). The images install it with npm,
with install scripts turned off; the desktop workflow installs it with `pnpm/action-setup`, pinned to a commit.

## Rust crates (desktop shell)

`apps/desktop/src-tauri/Cargo.lock` is committed. OSV-Scanner scans it, Dependabot proposes updates
with a cooldown, and the desktop build uses `--locked`.

Cargo has no minimum release age, and Dependabot's cooldown applies only to the crates it updates: an update
can bring along crates further down that were published days ago. Before merging, list the new versions in
the lockfile with their publication dates (crates.io) and hold any younger than 7 days at their previous
release with `cargo update -p <crate> --precise <version>`, run in a container. The exception is a release that corrects
a vulnerability: compare the published crate with its repository's tag, read what changed, and say so in the pull request.
zbus 6.10.0 and 5.19.2 came in like this a day after their release (RUSTSEC-2026-0740).

`Cargo.lock` lists the crates of every system at once, also those that no build of the app contains. zbus 5 and what
belongs to it (`zbus_names`, `zvariant`) are such a case: `tauri-plugin-opener` and `tauri-plugin-single-instance` use
them on Linux only, and there the app does without both plugins (`src/opener.rs`, `src/single_instance.rs`, with zbus 6).
`cargo tree --locked --target <target>` shows what a build really contains. The desktop workflow does this for the Linux
build and fails when zbus 5 is back in it ("No zbus 5 in the Linux build"). OSV-Scanner reads the lockfile, not the
build, and goes on reporting these crates until both plugins have a release with zbus 6.

## Node in the desktop app

The desktop app ships the Node release of the Docker images, which runs its local server. The build downloads it from
nodejs.org and checks it against the SHA-256 checksums written in `apps/desktop/scripts/prepare-local-server.mjs`, not
against a list downloaded with it. When moving to another release, copy them from that release's `SHASUMS256.txt` after
checking its signature (`SHASUMS256.txt.sig`) against the key of a releaser listed in Node's README.

The images' tags name their Node release (`node:26.15.1-alpine@sha256:…`), and `apps/server/test/node-version.test.ts`
fails when the script's `NODE_VERSION` is another one. An update of the images, Dependabot's included (it moves the tag
with the digest), therefore moves the desktop app's Node in the same change, Node's security releases too. A new major
also moves esbuild's target, `@types/node` and the desktop workflow's Node, and may raise the oldest macOS the desktop
app runs on (`minimumSystemVersion` in `tauri.conf.json`, from the "Supported platforms" of Node's `BUILDING.md`).

## Android app (Gradle)

The Android project is generated in the Desktop workflow by Tauri's command line (`tauri android init`, from the
locked `@tauri-apps/cli`), then built by Gradle. Gradle itself is pinned: the workflow stops unless the template
names the expected version, gives the Gradle wrapper the SHA-256 that Gradle publishes for that distribution, so
that another or altered download stops the build, and checks the template's wrapper JAR against the checksum Gradle
publishes for it.

The workflow puts the files of `apps/desktop/android/` into the generated project (the app's activity, the device's
speech, notifications with their sign, the widgets, and the network settings), and adds the permissions for the local
network, the microphone and notifications to its manifest, with the parts that Android starts for notifications and
widgets. They use what Android and the libraries of Tauri's template offer, and bring no library of their own; their
tests run with the JUnit that the template names. The finished .apk may name no permission beyond a fixed list. The
generated activity is checked against a SHA-256 kept in the workflow before it is replaced, so a changed template stops
the build until somebody has read the new file. The NDK and the Android build tools are those of the runner's image:
they are not pinned here, and the build needs NDK r28 or later.

The libraries Gradle then downloads are an exception to the rules above: the Android Gradle plugin, Kotlin and
the AndroidX libraries come from Google's Maven repository and Maven Central, in the versions the template names,
with no lockfile or checksums in this repository, no OSV scan, no Dependabot update and no release-age delay. Some
of them are compiled into the .apk that the release signs. The project, and these versions with it, change with
each Tauri update, which a verification file would have to follow ([IMPROVEMENTS.md](IMPROVEMENTS.md)). When
reviewing an update of `@tauri-apps/cli`, read the changes to its Android template's Gradle and library versions;
a new Gradle version needs its checksums, from [gradle.org](https://gradle.org/release-checksums/), set in
`.github/workflows/desktop.yml`. Read the template's `MainActivity.kt` and `AndroidManifest.xml` too, and start the
Desktop workflow by hand before the release: the stops above show only in a build.

## iPhone and iPad app (Xcode)

The Xcode project is generated in the Desktop workflow by Tauri's command line (`tauri ios init`), as Android's is, and built
with the Xcode and the iOS SDK of the runner's image (`macos-26-intel`), which are not pinned further. Three things come from
outside besides the npm packages and crates:

- **XcodeGen** writes the project. Tauri would install it with Homebrew in the version of the day. The workflow takes a fixed
  release instead and checks it against a SHA-256 kept there. For another version, set both, after reading its release notes.
  An empty stand-in takes the place of `idevicesyslog`, which Tauri asks for too and a build doesn't use.
- **swift-rs**, the Swift side of a crate of the same name, is a package that Tauri's own Swift code takes from GitHub by a version
  ("1.0.9 or later") and without a lock file. The workflow reads after the build which commit was taken, and stops unless it
  is the one it names. That comes after the code was compiled, but before anything is kept. When it stops: read the
  changes in swift-rs, then set the new commit.
- **CocoaPods** comes with the runner. Tauri asks whether it is there; the app has no pods.

The template isn't compared as a whole: `prepare-ios-project.sh` stops when the places it needs are gone, and
`check-ios-ipa.mjs` judges the finished file. When reviewing an update of `@tauri-apps/cli`, read the changes to its iOS
template (`project.yml`) too. The `objc2` crate, a dependency of the app for iOS alone, is the one through which Tauri
itself speaks to Apple's systems, in the same version.

## Container images

- Base images are referenced by digest, the Node images with their full Node release in the tag; Dependabot proposes
  updates of both.
- The documentation's screenshots and the README's clips are taken with Playwright's browser image, pinned by digest in
  `scripts/screenshots/run.sh` and `scripts/demos/Dockerfile`. Dependabot doesn't follow these: a maintainer moves both
  by hand, together with `playwright-core` in `scripts/screenshots/package.json`. Nothing of them is in a release.
- The build context leaves out what Git leaves out (local data folders, databases, environment files, bundles, local
  notes files, and for the CI image the folders the desktop build generates), so that `COPY . .` brings no local file
  into a build stage. The lists are `.dockerignore` and `docker/Dockerfile.ci.dockerignore`: a new line in the root
  `.gitignore` gets its twin in both.
- The production image is scanned with OSV-Scanner for its Alpine packages, and a CycloneDX SBOM is attached to
  every CI run. The JavaScript packages inside the image are the ones in `pnpm-lock.yaml`, which the lockfile scan
  covers; Node itself comes with the digest-pinned base image.
- Release images are pushed to `ghcr.io/mxmahmoud/whispmind` only by the release workflow. Each platform is built
  on a runner of its own kind (amd64, arm64) by a job in the `release` environment, which must require a
  maintainer's approval ([REPOSITORY-SETTINGS.md](REPOSITORY-SETTINGS.md)); that job scans the image with
  OSV-Scanner as in CI, then pushes it by digest only, without a tag, with BuildKit's provenance and SBOM. A last
  job, outside that environment, starts only once both approved jobs have succeeded and runs no project code: it
  joins the two platforms under the version's tags and signs the build provenance of the joined image
  (`actions/attest-build-provenance`). It starts no builder: `docker buildx imagetools` works against the registry.
  The BuildKit image the platform jobs build in (`moby/buildkit`, in `.github/workflows/release.yml`) is pinned by
  digest, like the base images; Dependabot doesn't follow it, so a maintainer moves it by hand, to a release public
  for at least 7 days. Verify that an image was built by the release workflow, from a release tag, on GitHub's
  runners:

  ```bash
  gh attestation verify oci://ghcr.io/mxmahmoud/whispmind:<tag> --repo mxmahmoud/whispmind \
    --signer-workflow mxmahmoud/whispmind/.github/workflows/release.yml \
    --source-ref refs/tags/<tag> --deny-self-hosted-runners
  ```

## GitHub Actions

- Every action is pinned to a full commit SHA, with the version in a comment; Dependabot updates them. Few
  third-party actions are used: what the runner or a container can do, they do.
- `permissions` default to `contents: read`; a job that needs more asks for it, with a comment saying why.
- Checkouts use `persist-credentials: false`.
- **Pull requests never get credentials.** No workflow uses `pull_request_target` or `workflow_run`; jobs that
  run pull request code have a read-only token and no secrets. Outside contributors' runs wait for a
  maintainer's approval.
- **Code that may be untrusted never runs next to a write token.** Jobs that install or build (and so run
  dependencies' code) have read-only tokens; jobs with write permissions run no project code: they publish
  what the build jobs produced. Image builds run inside BuildKit containers, which never see the job's token.
- **Release jobs restore no cache.** Caches are written only by pushes to `main`; a pull request's run can
  read them, never change them.
- **Secrets live only in the protected `release` environment**, given to a job started from a release tag after
  a maintainer approves it ([REPOSITORY-SETTINGS.md](REPOSITORY-SETTINGS.md)).
- Values from events (titles, branch names) never go straight into `run:` scripts; they pass through `env`.
- The `Workflow audit` CI job runs [zizmor](https://docs.zizmor.sh/) on every change to the workflows, and
  CodeQL scans JavaScript/TypeScript, Rust and the workflows themselves.

## What other projects' incidents taught

| Incident | What happened | Safeguard here |
| --- | --- | --- |
| [TanStack, May 2026](https://tanstack.com/blog/npm-supply-chain-compromise-postmortem) | A `pull_request_target` workflow checked out a fork's code; it wrote a poisoned pnpm store into the Actions cache of `main`, which the release workflow restored; the payload read the release job's OIDC token from the runner's memory and published 84 malicious versions. | No `pull_request_target`; caches written only by `main`, never restored by release jobs; jobs with publishing rights run no project code. |
| [HashiCorp, December 2026](https://www.stepsecurity.io/blog/hashicorp-ci-bot-compromise-timeline) | Tokens of long-lived bot accounts with write access were used to push branches whose workflows read repository secrets, and pull requests whose test files sent secrets away, encoded to get past log masking. | No bot accounts or long-lived write tokens; no repository secrets, only environment secrets behind approval and tag rules; pull request jobs have no secrets. |
| [tj-actions/changed-files, March 2025](https://github.com/advisories/GHSA-mrrh-fwg8-r2c3) | A popular action's tags were moved to a malicious commit that printed secrets into the logs. | Actions pinned to commit SHAs, updated by reviewed pull requests after a cooldown. |
| [Nx, August 2025](https://nx.dev/blog/s1ngularity-postmortem) | A pull request title was echoed into a shell step of a `pull_request_target` workflow; the injected commands ran with that workflow's write token, which started the publish workflow holding the npm token. The same workflow, left on older branches, stayed exploitable after the fix ([GHSL-2025-111](https://securitylab.github.com/advisories/GHSL-2025-111_nrwl_nx/)). | No `pull_request_target`; event values pass through `env`; zizmor and CodeQL check for both. No long-lived branches that keep old workflows. |
| npm worms (Shai-Hulud, 2025–2026) | Stolen maintainer tokens published versions whose install scripts stole more tokens. | Install scripts only for an allowlist; new versions wait 7 days; a version published with less trust evidence than earlier ones is refused; OSV-Scanner's malicious-package feed; installs only in containers. |

## Reviewing a dependency update

1. Read the changelog and the diff of the package (for example on npmjs.com's code tab or with
   `npm diff`), looking for new install scripts, network or filesystem access, obfuscated code or new
   maintainers.
2. Check the CI results: lockfile check, audit, OSV-Scanner, dependency review, tests.
3. Prefer updates that have been public for at least a week. Treat a new release of a rarely updated
   package, or a sudden maintainer change, with extra care.
4. An update of the Node images moves both of them (`docker/Dockerfile`, `docker/Dockerfile.ci`) to the same release
   in one change, with `NODE_VERSION` and the six `NODE_SHA256` values in
   `apps/desktop/scripts/prepare-local-server.mjs` (see [Node in the desktop app](#node-in-the-desktop-app)): the
   tests fail until they match.
5. Never approve an update you cannot explain. Closing it is always safe.

To add or update an npm package yourself, change it inside Docker with `scripts/docker/lockfile.sh` (for
example `scripts/docker/lockfile.sh add <name>@<version> --filter @whispmind/web`): it resolves versions on
copies of the manifests without downloading or running any package, under the 7-day release-age rule. Then
review the lockfile diff and run `scripts/docker/check.sh`. pnpm checks every lockfile entry against the 7-day rule
on each install, the CI's included: a lockfile that holds a younger version (one that a Dependabot update brought
along, for example) fails until that version is old enough. To accept one sooner, once it is reviewed, list it with its
version (`name@1.2.3`) under `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`, with a comment saying why, and remove
the entry once the version is older than 7 days.
