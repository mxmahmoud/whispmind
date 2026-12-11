# Provenance

Whispmind is free software under the [GNU Affero General Public License v3.0](../../LICENSE). It builds on
two earlier AGPL-3.0 projects, whose authors keep the copyright of their work:

| Source | Author | Imported commit | Date |
| --- | --- | --- | --- |
| [btronquo/Nootion](https://github.com/btronquo/Nootion) (`develop`) | btronquo and contributors | `3e3b6bbf5ba43069a1e0f9271005caf6fab064d2` | 2026-12-11 |
| [borotj/Nootion](https://github.com/borotj/Nootion) (`develop`), a fork of the above | borotj and contributors | `6453a192d1dc9c97758f9a4b910fe0eaa4c325e5` | 2026-12-11 |

Both share release 4.4.0 (`0aeb42c`) as their last common version. Whispmind combines them: the first
import commit is the original project unchanged; the second merges the fork's changes; how overlapping or
contradictory changes were resolved is recorded in [MERGE-DECISIONS.md](MERGE-DECISIONS.md). Everything
after that is Whispmind's own work (renaming, CI, fixes, features), visible in the git history.

The upstream git history is not included: this repository uses SHA-256 object ids, which cannot hold the
SHA-1 history of the sources. The commits above identify the exact imported code.

Third-party components keep their own licences (see the package manifests, `pnpm-lock.yaml`,
`apps/desktop/src-tauri/Cargo.lock`, and bundled assets such as Leaflet's licence file).

## Names and trademarks

Whispmind is not affiliated with, endorsed by or sponsored by Notion Labs, Inc. "Notion" is a trademark of
Notion Labs, Inc. and is used here only to describe interoperability (importing from and exporting for
Notion).
