# Container security review

Owner: #1 for sequencing; a security trigger gets its own issue. The active [security-review.json](security-review.json) applies to restricted test candidates under [native delivery](RELEASE.md). No general/stable clearance.

## Policy

| Finding | Disposition |
| --- | --- |
| Failed, invalid or incomplete scanner/required feed | Block |
| CRITICAL (including unresolved applicability) or known exploited, any severity/fix state | Block until fixed or exact explicitly accepted exception |
| Fixable HIGH or HIGH with unknown fix state | Block until fixed or exact explicitly accepted exception |
| Unfixed HIGH, noncritical and not known exploited | Report, assess and monitor if no other blocker |
| LOW/MEDIUM/INFO not known exploited | Report and monitor |
| Unknown severity | Block pending reviewed disposition |

Apply one policy to complete pnpm production audit and Trivy image reports; no scanner-level exclusions or ignore-unfixed shortcut. CISA KEV and GitHub advisory aliases supplement findings; installed Alpine origins supplement vendor coverage. Tool/feed failures block. For [Trivy 0.69.3](https://github.com/aquasecurity/trivy/blob/6fb20c8edd70745d6b34bff0387b53b03c8a760a/pkg/vulnerability/vulnerability.go), only an explicit affected/will_not_fix/fix_deferred status without a fixed version means no reported fix; absent, unknown or contradictory status/version is unknown-fix, not unfixed. Unknown critical applicability is not a waiver. Exact exceptions bind scanner, advisory, component, installed version, severity, fix and exploitation state, evidence, restrictions and explicit owner approval; changed findings no longer match. No blanket future acceptance. The exception list is empty.

## Current reviewed residual risks

| Component | Evidence and restriction |
| --- | --- |
| Tesseract 5.5.2-r0 | Upstream 5.5.3–5.5.5 security fixes; Alpine stable recipe still 5.5.2-r0. Trusted documents and uploaders only; packaged language models only. |
| System SQLite 3.53.4-r0 | CVE-2026-119371–119379 and 119591 fixed upstream in 3.54.0; embedded SQLite 3.54.1 meets threshold. System backports/reachability not established. No untrusted SQLite imports, SQL or database recovery; trusted inputs only. |
| Native-library advisory coverage | Exact 68-APK and 339 Node package identities reviewed, but bundled copies and exhaustive reachability/advisory coverage remain incomplete. Authenticated network-restricted trusted testing only; no additional known risk preapproved. |

The reviewed restrictions are bound to the [exact authorized policy merge](https://github.com/borotj/Nootion/pull/68#issuecomment-7344527050), [native independent review](https://github.com/borotj/Nootion/pull/68#pullrequestreview-6150121017) and [verified native publication](https://github.com/borotj/Nootion/actions/runs/46878674882/attempts/1) with complete [audit](https://github.com/borotj/Nootion/actions/runs/46878674882/artifacts/15602611472) and [image evidence](https://github.com/borotj/Nootion/actions/runs/46878674882/artifacts/15600204447). These are not suppressions of future findings.

Reassess the residual risks above when a scan finding, KEV entry, exposure/restriction or coverage change makes them relevant, or when current monitoring fails; changes to the installed vendor set alone do not block delivery. Require reviewed security record changes when needed, not calendar renewal or a per-image approval. Prefer supported upstream/vendor fixes; no speculative source build or stable/edge mixing. Preserve complete fresh reports; do not make new delivery depend on expired historical artifacts. Prior security decisions and evidence remain in #2, #6 and [immutable pre-transition history](https://github.com/borotj/Nootion/blob/937e6fcdd929817df98fcabbe89d6ee3d4de013e/docs/downstream/SECURITY-REVIEW.md).
