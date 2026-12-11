# Supply chain

How Whispmind keeps third-party code from reaching users unreviewed. This covers npm packages, Rust
crates, container base images and GitHub Actions. Report a weakness privately (see `SECURITY.md`).

## Principles

1. **Nothing changes without a reviewed pull request.** Dependency updates, outside contributions and
   changes from related projects all arrive as pull requests that a maintainer reads and merges by hand.
   Auto-merge is disabled. No workflow can push to `main`.
2. **Everything builds and runs in containers.** Installing dependencies, building, testing and
   packaging happen in Docker images pinned by digest. Tests run with networking switched off.
3. **Exact, verifiable inputs.** Lockfiles are committed and installs use them unchanged. Base images and
   GitHub Actions are pinned to digests and commit SHAs, not tags.
4. **Least privilege.** Workflow tokens are read-only by default; only the release workflow can publish,
   and it runs in a protected environment that needs a maintainer's approval.

## npm packages

| Safeguard | Where |
| --- | --- |
| Lockfile committed; installs fail if it does not match `package.json` (`--frozen-lockfile`) | `docker/Dockerfile.ci` |
| Lockfile check: every package comes from `registry.npmjs.org` with a `sha512` integrity hash; no git, URL or file sources | `scripts/ci/check-lockfile.mjs` |
| Install scripts run only for an allowlist of packages that need a native build | root `package.json`, `pnpm` settings |
| New releases are not installed until they have been public for a while (release-age delay), which leaves time for a compromised version to be noticed and pulled | `pnpm-workspace.yaml` |
| Known vulnerabilities: `pnpm audit` on production dependencies | CI `supply-chain` job |
| Known vulnerabilities and known malicious packages: OSV-Scanner, which includes the OpenSSF malicious-packages feed | CI `supply-chain` job |
| Advisories that do not apply, or have no fix yet, are listed with a reason and an end date; after that date CI fails on them again | `osv-scanner.toml` |
| Pull requests that add or change dependencies are checked against the GitHub Advisory Database and licence policy | CI `dependency-review` job |
| Update pull requests from Dependabot wait 7 days after a release (14 for major versions) | `.github/dependabot.yml` |

The website under `site/` has its own `package-lock.json`, covered by OSV-Scanner and dependency review.

## Rust crates (desktop shell)

`apps/desktop/src-tauri/Cargo.lock` is committed. OSV-Scanner scans it, Dependabot proposes updates
with a cooldown, and the desktop build uses `--locked`.

## Container images

- Base images are referenced by digest; Dependabot proposes digest updates.
- The production image is scanned with OSV-Scanner, and a CycloneDX SBOM is attached to every CI run.
- Release images are pushed to `ghcr.io/mxmahmoud/whispmind` only by the release workflow, in the
  `release` environment, which must require a maintainer's approval
  ([REPOSITORY-SETTINGS.md](REPOSITORY-SETTINGS.md)). They carry signed build provenance
  (`actions/attest-build-provenance`). Verify an image with
  `gh attestation verify oci://ghcr.io/mxmahmoud/whispmind:<tag> --repo mxmahmoud/whispmind`.

## GitHub Actions

- Every action is pinned to a full commit SHA, with the version in a comment; Dependabot updates them.
- `permissions` default to `contents: read`; jobs that need more ask for it explicitly.
- Checkouts use `persist-credentials: false`.
- No workflow uses `pull_request_target` or runs untrusted pull request code with secrets.
- Workflows from first-time and outside contributors need a maintainer's approval before they run.
- CodeQL scans JavaScript/TypeScript, Rust and the workflows themselves.

## Reviewing a dependency update

1. Read the changelog and the diff of the package (for example on npmjs.com's code tab or with
   `npm diff`), looking for new install scripts, network or filesystem access, obfuscated code or new
   maintainers.
2. Check the CI results: lockfile check, audit, OSV-Scanner, dependency review, tests.
3. Prefer updates that have been public for at least a week. Treat a new release of a rarely updated
   package, or a sudden maintainer change, with extra care.
4. Never approve an update you cannot explain. Closing it is always safe.
