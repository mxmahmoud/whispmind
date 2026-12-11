# ADR 0001: Extend native MCP registration

Status: proposed for review in #2.

## Context

At upstream v4.3.1 and the initial develop revision, apps/server/src/mcp.ts registers 17 tools
(7 read, 10 write) with Zod and the MCP SDK. Its API caller forwards the original bearer token via Fastify
inject; read-only tokens omit write tools. Native API token route allowlists, workspace/page roles, rate limits,
audit logs and OAuth remain authoritative. Existing MCP integration tests use Vitest and the actual SDK client.

The native plugin API (apps/server/src/plugins.ts; docs/PLUGINS.md) exposes routes, tasks, formula functions,
attachment helpers and UI/property extension hooks, but no MCP registration hook. Its user-ID based request
helper is not a substitute for forwarding the original scoped token.

## Decision

Prefer minimal typed tool additions in the existing MCP server, delegating to existing validated REST contracts.
Extract a narrow registration module only when complexity justifies it. Do not use trusted plugins to bypass
token scopes, add a second server/identity system, expose a generic REST proxy or access the database directly.
An expansion of API token allowlists or other authorization boundaries requires explicit security review and
negative tests. No feature implementation is part of #2.

## Consequences

Future issues own typed schemas, error behavior, authorization and regression tests; reuse native calculations
and storage. Keep downstream patches identifiable and remove them when equivalent upstream behavior passes tests.
