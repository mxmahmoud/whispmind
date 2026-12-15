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
after that is Whispmind's own work (renaming, CI, fixes, features), visible in the git history, except the
changes ported later from these sources, listed below. How far each source has been reviewed is kept in
[upstreams.json](upstreams.json). Whispmind follows the original project's version numbers: it is at 5.0.1, the
original's latest release it contains.

| Source | Upstream commits | What was ported |
| --- | --- | --- |
| [btronquo/Nootion](https://github.com/btronquo/Nootion) | `a5f82007d86f8c7cbcbf6b098be49bd46053708b` | Preview and highlights of PDFs attached to pages, with migration `0071_pdf_annotations` (the original's `0060`) |
| [btronquo/Nootion](https://github.com/btronquo/Nootion) | `b0bcc702966b3eeb9c5988997c2304f15d417725` | Documentation of the features Whispmind already had (DATABASES.md, EDITOR.md, README, website) |
| [btronquo/Nootion](https://github.com/btronquo/Nootion) | `8ee2378770dda5286da37edefafbc09105d43928` | Moving blocks to another page by dropping them on its link, with `beforeBlankLine` on `POST /api/pages/:id/content`; here the editor sends blocks only to a link that holds a page id |
| [btronquo/Nootion](https://github.com/btronquo/Nootion) | `0ba41f02f576d2d7f48656c36d14f4d135338da0` | Pinch zoom and one-finger panning of the graph on touch screens |
| [borotj/Nootion](https://github.com/borotj/Nootion) | `174624feb4e5423b5104d812aaa6beeb5161c1db`, `98a2018b2b4d2e7ed7a84c1e3af0528914acce42` | Row icons through the row API and the bulk row tools of the MCP server, returned by `query_database` and `read_page`; the `UPLOAD_URLS_MAX` and `UPLOAD_RATE_LIMIT` settings |
| [borotj/Nootion](https://github.com/borotj/Nootion) | `b983abee2e47d076a9a41668e8b64a71312d17de`, `c2e704003f2899a6a9b678bdd1b7000e514785c2` | Image imports from addresses into database rows (`import_images_from_urls`), reworked here: off until an administrator turns them on, ports 80 and 443 only; the table of operation keys (migration `0072_image_imports`) is Whispmind's own |
| [borotj/Nootion](https://github.com/borotj/Nootion) | `d679d3023598d8a35ce3c90702254d01f77b9718` | Measures in `aggregate_database` and the query API (column calculations per group and in total) |
| [borotj/Nootion](https://github.com/borotj/Nootion) | `e79622eb2c21ed5d21f432bae527e697ad6e6641` | Row covers set in bulk (`set_page_covers`) and AVIF among downloaded images, reworked here: a cover from an address goes through the image imports' download path, under their switch and limits |
| [borotj/Nootion](https://github.com/borotj/Nootion) | `e79622eb2c21ed5d21f432bae527e697ad6e6641` | Upsert of rows by a unique key (`upsert_database_rows`, `POST /api/databases/:id/rows/match`) |

The upstream git history is not included: this repository uses SHA-256 object ids, which cannot hold the
SHA-1 history of the sources. The commits above identify the exact imported code.

Third-party components keep their own licences (see the package manifests, `pnpm-lock.yaml`,
`apps/desktop/src-tauri/Cargo.lock`, and bundled assets such as Leaflet's licence file).

## Names and trademarks

Whispmind is not affiliated with, endorsed by or sponsored by Notion Labs, Inc. "Notion" is a trademark of
Notion Labs, Inc. and is used here only to describe interoperability (importing from and exporting for
Notion).
