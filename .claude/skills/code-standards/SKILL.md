---
name: code-standards
description: Code standards for this repo (shopping copilot — Mastra server + React web). Apply when writing, refactoring, or reviewing any code here: file size caps, comment policy, route/service layering, testing architecture, storage, CSS, and dev-only code rules.
---

# Code standards

## Hard limits

- **No TypeScript file over 500 lines** — enforced by ESLint `max-lines` in both
  packages. A file approaching the cap is a design smell: split by responsibility
  (route vs service vs plumbing; one spec file per user-facing concern).
- `npm run lint` and `npm run typecheck` must be clean in `server/` and `web/`
  before any commit.
- **Enforced, not advisory**: a `PreToolUse` hook (`.claude/hooks/guard-commit.sh`)
  blocks every `git commit` unless unit tests, typecheck, and lint pass in both
  packages. Run them yourself first — the hook is the backstop, not the workflow.
  Slower layers (storage integration, e2e, evals) are not in the gate; run them
  per the layer matrix in the README.

## Comments

- A comment must state a **constraint the code cannot show** (protocol quirk,
  ordering requirement, cross-file coupling). Everything else — narration,
  what-the-next-line-does, where code came from — is noise; delete it.
- Keep comments to **1–2 lines**. No banner/divider art. No internal task or fix
  numbers ("Task 1 —", "Fix 4 —") — meaningless to the next reader.
- Incident war stories belong in the **regression test header** that pins the
  behavior, not in production code. Production code gets one line + a pointer.

## Layering (server)

- **Routes are thin**: parse/validate input → call a service → shape the response.
  HTTP concerns (zod schemas, size limits, status codes) stay in `src/routes/`.
- **Business logic lives in `src/services/`**, typed against narrow structural
  interfaces (e.g. `ThreadStore` = only the Memory methods actually used) so it is
  unit-testable with in-memory fakes — no DB, no framework boot.
- **Protocol plumbing lives in `src/lib/`** and must be checked against upstream
  first: before hand-rolling, look at what `@mastra/core`, `@mastra/ai-sdk`, `hono`,
  and `ai` export publicly. Write only what upstream doesn't provide (e.g. our stall
  timer + error classification — yes; SSE framing — no, `ai` ships
  `JsonToSseTransformStream`).

## Testing architecture

- **Test the real function.** Never re-implement logic inside a test file and
  assert against the copy — if the logic can't be imported, refactor (extract a
  service) until it can.
- **Mocks and fixtures live in dedicated modules** (`server/src/tests/fixtures/`,
  `web/e2e/fixtures.ts`, `web/e2e/helpers.ts`), never inline in specs.
- **Test files are small and focused**: one concern per file, ~300 lines target.
- **Name suites honestly.** Playwright against a mocked backend is *UI
  integration*, not e2e. Only the unmocked full-stack spec
  (`npm run test:e2e:full`) is end-to-end.
- The layer map for this repo:
  | Layer | Tool | Backend | When it runs |
  |---|---|---|---|
  | Unit (pure logic, both packages) | Vitest | none | every commit |
  | Storage integration | Vitest + real Postgres | `shopping_copilot_test` DB | when docker is up (skipIf-gated) |
  | UI integration | Playwright, routes mocked | mocked | every commit |
  | Full-stack smoke | Playwright, unmocked | real server + PG + model | manually, before submission/deploy |
  | Evals (model decisions) | Vitest harness, real model | real | only when prompt/tools change (costs money) |
- **A check that asserts nothing is not a test.** No console.log "smoke scripts"
  that print results and declare success.
- **Tests never touch the dev database.** Integration suites use a dedicated
  `*_test` database they create and clean themselves.

## Tooling (fixed — don't introduce alternatives)

- **Vitest**: one runner for server unit, storage integration, evals, and web unit;
  Vite-native, ESM + TS with zero transpiler config, same assertion API everywhere.
- **Playwright**: real browser engine (the streaming-crash regression cannot
  reproduce in jsdom), first-class network interception for SSE stubbing, trace
  viewer for flake debugging.

## Storage

- **Postgres only**, via `DATABASE_URL` (`docker compose up -d`). Boot fails fast
  with an actionable error when it's unset. Never reintroduce SQLite/file
  databases — persistence is config, and the config is Postgres.

## CSS

- **Tailwind-first.** Raw CSS is allowed only for: `@theme` design tokens,
  rendered-markdown styling (`.prose-chat` — utility classes can't reach
  react-markdown output), and keyframes. No per-component CSS files; delete dead
  styles on sight.

## Dev-only code

- Visual harnesses and their fixture data live in `src/dev/`, loaded lazily behind
  `import.meta.env.DEV`. Nothing in `src/dev/` may reach a production bundle —
  verify with a build + grep when touching it.

## Magic strings and identifiers

- A string that is a **cross-file or cross-system contract** must be a named
  constant with exactly one owning module, imported everywhere else: agent
  registry keys (`agentId`), resource ids, SSE protocol headers and markers,
  database/table names, route paths used in more than one place, test ids.
  A duplicated literal turns a rename into a runtime failure instead of a
  compile error.
- Repetition is the trigger: the same semantic literal in two places → extract
  it to the module that owns the concept (e.g. the agent module owns its id).
- Prefer exported `const` values and `as const` maps over TypeScript `enum`.
- Inline strings stay acceptable for single-use, locally-scoped text:
  user-facing copy, zod validation messages, log messages, one-off class names.

## Coupled strings (change in lockstep or not at all)

- Server error copy (`server/src/lib/error-messages.ts`) is mirrored by the web
  display allowlist (`web/src/lib/errorDisplay.ts`).
- Tool `hint` strings are model-facing and eval-tuned; `userNote` strings are
  user-facing and rendered verbatim. Don't soften, merge, or swap the channels.
