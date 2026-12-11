# Contributing to this fork

This is an independent AGPL-3.0 fork. For downstream work, follow [AGENTS.md](AGENTS.md), [governance](docs/downstream/GOVERNANCE.md) and the [release policy](docs/downstream/RELEASE.md). The [upstream contribution policy](https://github.com/btronquo/Nootion/blob/7776d1127c10c9c2c2d2de1b9f5a5eddba251fa2/CONTRIBUTING.md) applies to the original project, which does not accept code PRs.

## Reporting a bug or suggesting an idea

Use the matching native issue template; for bugs include the version, synthetic reproduction and relevant setup. For engineering changes link the owning issue and use the PR template. Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## Building it yourself

Requirements: Node.js 26 and the pnpm version pinned in package.json. Install pnpm with npm if needed.

```bash
pnpm install
pnpm dev          # server on :3000, interface on http://localhost:5173
pnpm test         # automated tests
pnpm typecheck
pnpm lint         # mistakes the compiler doesn't see (ESLint)
pnpm format       # formatting (Prettier, 160 columns)
```

Code layout:

```
apps/server          Fastify API + Drizzle + SQLite (tests in apps/server/test)
apps/web             React + Vite + Tailwind + TipTap interface
packages/shared      Types, validation, formula and view engines, translations, shared by both
apps/server/plugins  Plugins that ship with the app (see docs/PLUGINS.md)
```

After changing `apps/server/src/db/schema.ts`, create the migration with
`pnpm --filter @nootion/server db:generate`. Migrations are applied at startup.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the parts fit together.

## Branches and delivery

Target develop with a focused feature or fix PR. Native CI validates the exact revision; independent review and explicit owner merge authorization are required. Follow the fork's release policy for candidate tags, transition and stable publication. The upstream tag/release commands do not apply here.

## Translations

The interface is translated into English, French, German, Spanish and Italian. To add a language or finish one, see
[docs/TRANSLATING.md](docs/TRANSLATING.md); a partial translation is welcome, missing texts are shown in English.
For reference, here is how the interface texts work:

Every text shown to users goes through `t("key")` (from `@nootion/shared`), never a literal string.
The catalogues live in `packages/shared/src/i18n/`:

- `en.ts` is the reference: add new keys there first.
- `fr.ts` must have exactly the same keys (TypeScript and a test check it). The other languages may lack keys:
  `pnpm i18n:check` lists, per language, what is missing and what must be fixed.
- `{name}` placeholders are filled from the second argument of `t()`; a message with plural forms (`{ one, other }`,
  plus `few`, `many`… where a language has them) is chosen by the `count` parameter.

## License

Nootion is published under the [AGPL-3.0](LICENSE) license.
