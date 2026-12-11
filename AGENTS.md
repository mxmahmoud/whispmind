# Engineering guide

This is an independent AGPL-3.0 fork of [Nootion](https://github.com/btronquo/Nootion). Read the owning issue and [governance](docs/downstream/GOVERNANCE.md). For delivery use [release policy](docs/downstream/RELEASE.md) and [security review](docs/downstream/SECURITY-REVIEW.md); for MCP/API use [architecture](docs/ARCHITECTURE.md), [MCP](docs/MCP.md) and [API](docs/API.md).

- **Verify assumptions.** Resolve relevant revisions to SHAs, check concurrent work and existing native behavior. State material assumptions or blockers; ask only when the missing decision matters.
- **Simplicity first.** Reuse native mechanisms. Protect demonstrated risks at the narrowest functional boundary; avoid speculative layers, gates and documentation. Preserve standard installation, upgrade, restart and desktop behavior without new required infrastructure or configuration.
- **Surgical changes.** Match existing style, touch only the required scope, remove superseded code and docs. Every changed line should serve the objective. Keep one current authority per contract; replace stale guidance, do not append history.
- **Verifiable goals.** Define behavioral acceptance, witness the failure, make the smallest change and verify the exact revision using real default paths. Scale checks to risk. Proceed autonomously within approved scope; consult the owner only for material uncertainty, new risk, scope changes or required authorization. Stop at completion.
- **Docs with the change.** A PR that adds, changes or removes an MCP tool, an API or MCP contract, or user-visible behavior updates the documentation it affects in the same PR ([MCP](docs/MCP.md), [API](docs/API.md), [architecture](docs/ARCHITECTURE.md), [security review](docs/downstream/SECURITY-REVIEW.md) when relevant). After the merge, update the epic (#1): delivered scope and current `develop`.
- **Public work.** Use concise English issues, PRs and Conventional Commits; keep descriptions current and link technical evidence, not progress journals or approval transcripts. Use synthetic data. Never publish private information or credentials.
- **Boundaries.** No direct protected-branch pushes, weakened checks, permission bypass, unauthorized merges, releases or deployment. Independent review and explicit owner decisions remain required where specified. No unsolicited upstream PRs.

Adapted from [Karpathy-inspired coding guidance](https://github.com/multica-ai/andrej-karpathy-skills/blob/2c606141936f1eeef17fa3043a72095b4765b9c2/CLAUDE.md).
