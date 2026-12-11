# Downstream release policy

[baseline.json](baseline.json) records the immutable upstream stable revision. Develop is the protected integration/default branch; main remains protected and test-only. Feature/fix/sync PRs target develop; release/hotfix PRs target main only under a separately approved stable procedure. Keep upstream version metadata and attribution. No automatic stable/latest publication or upstream registry writes.

## Native delivery

One independently reviewed, exact owner-authorized, history-preserving PR merge authorizes ordinary compliant delivery. Preserve rulesets 28417305 (develop: strict pr-gate, merge commits) and 28364607 (main: strict test/container), PR-only changes, no force push/deletion or bypass. PRs run all five required checks: pr-classify verifies exact base/head and active policy; pr-fast-shadow handles lint/typecheck/i18n/build/browser persistence; test handles regression, audit and host PDF/OCR; container handles image health/PDF/OCR/nonroot/runtime and scan; pr-gate requires exact successful results. Main retains strict security checks. No publication credentials in PR/schedule/sync jobs.

On protected develop, exact integrated validation must pass. Build linux/amd64 once using pinned official Docker actions, refreshing vendor APK installation even with a warm cache. Test and scan that same local image under the [security policy](SECURITY-REVIEW.md); push only after success, never rebuild or transfer an archive. Bind the actual registry root to the pushed/tested identity (config or manifest ID, depending on Docker store). Attest the root using native GitHub SLSA build provenance. An independent read-only job verifies source, subject, root/platform/config, public access, original successful build/test jobs and fresh complete audit/scan evidence. Only then advance the channel, verifying root bytes before and after the copy.

| Tag | Contract |
| --- | --- |
| `develop-<full source SHA>` | Immutable by policy; never overwrite or delete to repair |
| `develop` | Moving alias to the fully validated digest; not a provenance anchor |

Use one non-cancelling native concurrency group for all develop writers. Check current protected head at write boundaries, attested previous-channel source ancestry and equality with its immutable tag. Queue order is not authority. Fail on stale/divergent source, failed checks, invalid/ambiguous evidence or registry conflict. Only the protected delivery/channel jobs may write GHCR; external registry administration is outside the serialization guarantee. Keep the existing downstream-candidate environment; verify its settings allow ordinary delivery without recurring approval before activation. No new secrets or credentials.

Store complete current audit, Trivy, runtime and vendor reports and policy disposition in native Actions artifacts (requested 90 days; actual retention bounded). Record concise digest, source, provenance and run/attempt links. Prior-channel ordering uses trusted native provenance and immutable identity, not expired ZIPs. Use historical acceptance evidence when available; a verified GitHub not-found for an already-listed historical attempt/job is unavailable, not acceptance. Reject outages, malformed or conflicting evidence and known incomplete states; exact-current reuse still requires original successful build/test metadata. No custom archive, announcement or renewal protocol.

## Retry

An ordinary reviewed, owner-authorized merge on protected develop automatically runs the native delivery sequence above. No second publication decision, release announcement or custom protocol.

For partial publication use a fresh owner dispatch of CI on exact current develop (purpose=retry, expected_sha=<full SHA>). An existing exact tag must have trusted original native provenance and successful original test/delivery jobs. Pull and freshly qualify the same digest, then finish a known incomplete channel movement or confirm the identical alias. Never rebuild, overwrite or issue new build provenance for reused content. Missing established alias, unavailable original proof, ambiguous identity, conflicting or uncertain registry state require reconciliation. Blind failed-job reruns can inherit evidence and are unsupported.

If the attestation step fails after the image was pushed (for example a transparency-log outage), that exact tag has no trusted provenance, so `retry` stops in the plan job at attestation verification and does not rebuild. Do not rerun the failed jobs. Deliver a new protected-develop commit instead (an ordinary reviewed merge builds, attests and advances the channel with a new source and digest), or reconcile the unattested tag in the registry first.

Native delivery was initialized and independently verified in [#67](https://github.com/borotj/Nootion/issues/67) ([CI](https://github.com/borotj/Nootion/actions/runs/46878674882/attempts/1)). The previous transition contract, legacy decisions and failed publication evidence remain in [immutable history](https://github.com/borotj/Nootion/tree/937e6fcdd929817df98fcabbe89d6ee3d4de013e) and #2/#6; they are not current procedures.

## Synchronization and monitoring

Keep the existing stable upstream discovery, immutable revision, serialized sync PR and conflict/protected-path checks. The repository token may dispatch read-only CI (purpose=validate, expected_sha) for the exact sync branch; it cannot merge or publish. Actions must be allowed to create PRs. Upstream changes reset security review; review compatibility and runtime/advisories in the same PR. No new deployment credentials or custom build.

An upstream migration renumbered after the downstream ones keeps a later journal timestamp (Drizzle skips older entries) and gets an `UPSTREAM_EQUIVALENTS` entry in `apps/server/src/db/index.ts` with the upstream file's SHA-256, so data folders from that upstream release upgrade; `upstream-upgrade.test.ts` covers the path.

The fresh scan of the exact image is the only security gate: delivery does not depend on external vendor watch signals or on frozen evidence hashes. The weekly CI scan re-checks the accepted channel (source identity and provenance) with fresh current-source evidence; scheduled runs are best effort, so the owner can run the same check on exact current develop with a CI dispatch (purpose=monitor, expected_sha=<full SHA>); base image and dependency updates arrive through Dependabot. Missing historical reports are not a failed fresh scan or proof of historical acceptance. Failed current checks require review.

## Consumer verification

Use [GHCR packages](https://github.com/borotj/Nootion/pkgs/container/nootion) and verify the exact digest, never just a tag or Release:

    gh attestation verify oci://ghcr.io/borotj/nootion@sha256:<digest> --repo borotj/Nootion --signer-workflow borotj/Nootion/.github/workflows/ci.yml --source-ref refs/heads/develop --source-digest <full-sha> --deny-self-hosted-runners --predicate-type https://slsa.dev/provenance/v1
    docker buildx imagetools inspect ghcr.io/borotj/nootion@sha256:<digest>

Verify root/platform/config, source and available run/attempt, verification/channel and security disposition evidence. Do not claim a historical pass when reports are unavailable. Integrators own optional manual channel use, digest pinning, backups, migration, deployment and rollback. Restricted testing only; no stable or production clearance.
