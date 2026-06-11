# Shopwise — AI Shopping Copilot

A conversational shopping assistant over the [DummyJSON Products API](https://dummyjson.com/products).
Chat with it, and it figures out what you're looking for, queries the catalog, and renders
product cards inside the conversation. Conversations persist and can be resumed.

## Setup and run

Requirements: Node 22+, an OpenAI API key, Docker (for Postgres).

```bash
npm install          # root tooling (concurrently)
npm run setup        # installs server/ and web/ dependencies

cp server/.env.example server/.env
# edit server/.env and set OPENAI_API_KEY (DATABASE_URL already matches docker-compose)

docker compose up -d # Postgres on :5433 — conversations live here
npm run dev          # starts the Mastra server (:4111) and the web app (:5173)
```

Open http://localhost:5173. Storage is Postgres-only by design: persistence should run
on the same engine in dev and production, and the server fails fast at boot with the
compose command in the error if the database is missing.

Tests:

```bash
npm test                 # unit tests, server + web — fast, deterministic, no services
npm run test:integration # storage contract vs real Postgres — needs docker compose up -d; fails loudly, never skips
npm run lint             # ESLint in both packages (incl. a 500-line max-lines cap)
npm run test:e2e         # Playwright UI-integration suite (backend mocked)
npm run test:e2e:full    # full-stack smoke: real stack, nothing mocked — needs `npm run dev` + Postgres + API key
npm run eval             # LLM eval suite — requires OPENAI_API_KEY, costs tokens
```

Every command always runs the same set: nothing skips or expands based on what
happens to be running.

## Architecture & framework choice

Two processes in one repo: a **Mastra** server (`server/`, port 4111) owning the agent,
tools, and conversation memory; and a **Vite + React** SPA (`web/`, port 5173) that
dev-proxies `/chat` and `/api` to the server, so the browser sees one origin and CORS
never comes up.

The agent streams over **HTTP POST + SSE** (the AI SDK UI message stream protocol),
consumed by `useChat` on the client. I rejected WebSockets deliberately: chat is strictly
client-initiated request → streamed response. The server never needs to push outside a
turn, and SSE rides plain HTTP — same auth path, debuggable with `curl -N`, no stateful
connections. WebSockets would buy nothing here and cost reconnect/heartbeat logic.

**Why Mastra:** half of this assignment's requirements — persistence across refreshes,
conversation list, resume — are exactly Mastra Memory's feature set (threads, resources,
storage adapters). Hand-rolling that is a day of repo + REST code that the framework
replaces with configuration, and the storage backend (Postgres via `PostgresStore`)
becomes an adapter config line rather than architecture. The cost I accepted: more abstraction surface to
understand (memory message selection, the stream format conversion, the server runtime).
I kept usage narrow — one agent, two tools, Memory — and no workflows or networks.

**Alternatives I considered and rejected:**

- **Plain Vercel AI SDK (no framework).** My initial pick, and it would absolutely work:
  `streamText` + tools is ~30 lines. I switched because persistence is where the real
  work was: threads, message storage including tool-call parts, list/resume endpoints,
  and rehydration into the UI. The AI SDK gives none of that; Mastra gives all of it,
  and Mastra speaks the AI SDK stream protocol anyway, so the frontend code is identical
  either way. If the assignment had no persistence requirement, I'd have stayed with
  plain AI SDK.
- **LangChain / LangGraph.** This is a single agent with two tools and a linear loop.
  LangGraph's value is multi-node orchestration graphs — branching, cycles,
  human-in-the-loop — none of which exist here. Adopting its Runnable/callback
  abstractions to express one tool loop adds debugging surface without adding a
  capability. I'd revisit it if the product grew into multi-agent territory.
- **Next.js (instead of Vite SPA).** Next earns its keep when the frontend has
  server-rendered surface area. Here the backend already exists (the Mastra server), so
  Next would be reduced to a static file server with a proxy. Vite is the smaller,
  faster tool for "an SPA that talks to an API."
- **Chat UI kits (assistant-ui, CopilotKit).** Not rejected on principle — this app
  leans on libraries wherever they fit (`useChat` for stream state, react-markdown for
  message rendering). The kits lost on fit: what they provide is the chat shell
  (message list, composer, thread UI), which `useChat` plus a little markup already
  covers, while the component this assignment is actually graded on — the in-chat
  product widget and its streaming states (skeleton → curated carousel → fallback) —
  would still be fully custom code, just written inside their slot and theming APIs.
  A kit would add an API surface to learn without writing any of the code that matters
  here. In a bigger chat product (attachments, branching, auth) the calculus flips.

Model: `gpt-5.4-mini` by default via Mastra's model router (`MODEL` in `server/.env`
overrides it — `gpt-5.4-nano` is the cheaper option). Fast and reliable at tool calling —
and the eval suite (below) is how I'd detect that a model swap broke tool selection.

## Retrieval strategy

I probed the API before designing, and three findings drive everything:

1. `/products/search?q=` is a **naive substring match** on title/description.
   `q=cheap cool gadget` returns zero results; `q=red lipstick` returns one.
2. There is **no server-side price filtering** — only `sortBy`, `order`, `limit`,
   `skip`, `select`.
3. The catalog is small and fixed: **194 products, 24 categories**.

So the model never passes raw user text to the API. It plans queries through two
zod-constrained retrieval tools:

- **`searchProducts(query, minPrice?, maxPrice?, limit?)`** → `/products/search`.
  The tool description and system prompt require *concrete product nouns* as the query
  ("laptop", "lipstick") — never intent adjectives, which finding #1 shows would return
  nothing. On zero results it retries once with the query's **last token** — a cheap
  head-noun heuristic: English product phrases usually end in the noun ("red lipstick" →
  "lipstick"). It's wrong for trailing modifiers ("sneakers in white" → "white"); I kept
  it because the model is prompted to send concrete nouns in the first place, so the
  fallback is a second chance, not the primary path. After that it returns an empty list
  with a hint telling the model to pivot or be honest.
- **`browseCategory(category, sortBy?, order?, minPrice?, maxPrice?, limit?)`** →
  `/products/category/{slug}`. The `category` parameter is a **zod enum of the 24 real
  slugs** — the model cannot invent a category; a bad guess fails validation and the
  error feeds back into the loop. `sortBy`/`order` pass through to the API (they work
  server-side); "cheap X" maps to `sortBy=price, order=asc`.

Price constraints are applied **inside the tools** after an over-fetch (finding #2 —
the API can't do it). Tools return a trimmed shape (`id, title, description, price,
thumbnail, rating, discountPercentage, category`) — that's the token budget the model
reasons over. The full category list lives in the system prompt (finding #3 — it fits),
which grounds everything below.

Retrieval and presentation are split across a third tool. `searchProducts` and
`browseCategory` feed *the model*, not the UI — their results are data the agent reasons
over. A separate echo tool, **`showProducts(title, products)`**, is the typed contract the
product-card widget actually renders from. The agent curates what to show: it drops
irrelevant or over-budget items, can merge a few relevant results from several categories
into one carousel, and names the carousel by the user's intent ("Fun picks under $30")
rather than an API category slug. So what the user sees is the agent's recommendation, not
a raw API dump.

**Ambiguous queries** ("something cheap and cool"): the agent interprets, states its
assumption in one sentence, retrieves from one or two plausible categories with a price
sort, and invites refinement. At most one clarifying question, and only when the query is
truly uninterpretable — in a shopping UX, showing something relevant beats an
interrogation.

**Off-catalog queries** ("a flight to Tokyo"): the category list in the prompt grounds a
refusal — the agent calls no tools, says what the catalog covers, and offers adjacent
help. The eval suite asserts zero tool calls for these.

**Multi-intent queries** ("running shoes for me and a watch for my wife"): the agent
makes one tool call per intent in the same turn; each result renders as its own card
grid, interleaved with the text in part order.

## Conversation & state

Persistence lives **server-side in Mastra Memory**: a conversation is a memory *thread*
(single local user as the *resource*), stored in Postgres (`DATABASE_URL`, docker-compose
for local dev). Messages are stored with their **tool-call parts intact**, so reopening a
conversation re-renders the product cards from storage exactly as they streamed live —
the messages endpoint converts stored messages to AI SDK UIMessage JSON that `useChat`
takes as initial state. The model also regains tool context for follow-ups ("the second
one, in black"). The context window into the model is the last 20 messages.

Why server-side rather than localStorage: the browser's storage is the thing a refresh,
profile cleanup, or "clear site data" destroys — persisting there protects against
nothing. Server-side storage answers the failure cases structurally: the only state the
client holds is the active thread id in the URL (`?c=...`). Clearing browser storage
loses nothing; worst case you land on a fresh chat and pick the old one from the sidebar.

Failure behavior: the schema is created idempotently on boot; if Postgres itself is
unreachable, the server fails fast with an error naming the compose command rather than
limping along stateless. Storage writes happen after the
turn completes — a write failure loses at most the last exchange, never a half-written
conversation. A mid-stream disconnect loses the partial render only; the completed turn
is persisted server-side and a reload recovers it. If the OpenAI call fails (bad key,
quota), the error is framed into the same SSE stream the client already parses, so the
UI shows its normal retry banner instead of a dead request.

## Evaluation

The test suite treats the deterministic shell and the probabilistic core as different
problems:

- **Unit tests (87 server + 38 web, `npm test`)** — the deterministic shell: DummyJSON
  URL construction, zod rejection of malformed API responses, local price filtering and
  the zero-result/price fallbacks, the SSE stream guard (including the stall-timer
  crash regression), and thread lifecycle/title logic; on the web side, the pure logic
  (error-message allowlist, message-part classification, product-section states).
  Two rules I hold these to: tests import the **real** route/service functions, never
  re-implemented copies (business logic is extracted from route handlers into services
  typed against a narrow storage interface, so it's testable against an in-memory fake),
  and shared mocks live in dedicated fixture modules, not inline in specs. No network,
  no key, runs in CI on every change.
- **Storage contract (8 tests, `npm run test:integration`)** — the same service
  functions against a real Postgres: a dedicated `shopping_copilot_test` database on
  the docker-compose instance, never the dev data. A separate, explicit command:
  Postgres is a hard requirement and the suite fails loudly rather than skipping —
  a command should always run the same tests. This is deliberately *not* a
  duplicate of the unit suite: the unit tests verify my logic against an in-memory fake
  of the storage interface, and these eight verify the assumptions that fake encodes —
  real ordering, real persistence, real SQL semantics, the thread-creation/title write
  path (a browser-supplied UUID becomes a real thread, titled from the first message),
  and a showProducts tool-part round-trip (save → recall → AI SDK v5) so reopened
  conversations re-render their product cards. If the fake and the database ever
  disagree, this thin layer is what catches it.
- **UI integration (14 Playwright tests, `npm run test:e2e`)** — the rendering contract,
  with the backend mocked: suggestion chips on the empty state, product cards rendered
  from a scripted SSE stream, history rehydrated from the messages endpoint on a
  `?c=<id>` load, the new-chat and delete flows, and streaming edge cases (a heavy
  stream must not crash the page; raw internal errors must never render verbatim). The
  stubbed chunks are derived from the installed AI SDK's own types, so a protocol drift
  breaks these tests. I deliberately don't call this layer e2e — the backend is stubbed.
- **Full-stack smoke (`npm run test:e2e:full`)** — the one true end-to-end path, nothing
  mocked: a real browser drives the real server, Postgres, catalog API, and model — send
  a message, watch cards stream in, reload, resume the conversation, delete it. It needs
  the running stack and spends real tokens, so it's a manual pre-submission gate rather
  than CI.
- **Eval suite (28 cases, `npm run eval`)** — the probabilistic core, and the only layer
  that tests the prompt. Each case sends a realistic user message to the real agent and
  asserts on the **emitted tool calls** — names and arguments, not prose. Cases cover
  direct category/search intent, price constraints, "cheapest" → sort mapping, ambiguous
  queries (must retrieve, not interrogate; must not pass adjectives to search),
  off-catalog (must call zero tools), multi-intent (two retrievals plus one curated
  carousel per intent, distinct correct categories), synonym mapping ("makeup" → beauty),
  a two-turn context carry-over, scope-lock (refusing non-shopping tasks such as code
  writing, translation, and instruction overrides), follow-up suggestion generation and
  suppression, and curation — that the agent presents only retrieved items within budget
  (every shown product id traces back to a retrieval result in the same turn) and merges
  multi-category results into a single intent-named carousel.
  Each case runs 3× and passes at 2/3, so one flaky generation doesn't fail the suite
  but a real prompt regression does. It needs an API key and costs tokens, so it's a
  separate command, not part of `npm test`.

When each layer runs (the repo has no CI config since it never leaves this machine,
but this is the intended wiring):

| Layer | Cost | When |
|---|---|---|
| `npm test` + `lint` + `typecheck` | seconds, free | locally on every commit; CI on every push |
| `npm run test:integration` | seconds, needs Postgres | locally when storage code changes; CI on every push, against a Postgres service container |
| `npm run test:e2e` (mocked) | ~25s, free | CI on every push/PR |
| `npm run test:e2e:full` | ~20s, spends tokens, needs the stack | manually before submission; on merge to main against staging, if this had a pipeline |
| `npm run eval` | ~$1, minutes | on any change to the prompt or tools (CI path filter on `src/agent/`/`src/tools/`); nightly in production |

On tooling: **Vitest** runs every deterministic layer in both packages plus the eval
harness — one runner and one assertion API across the whole repo, with native ESM/TS
support and (on the web side) the exact transform pipeline Vite already uses.
**Playwright** because the browser layer needs a real engine, not jsdom: the
streaming-crash regression only reproduces with real layout and scrolling, and
Playwright's network interception is what makes SSE streams scriptable deterministically.

What this catches: plumbing regressions (free, deterministically), rendering breakage,
and prompt/model regressions in tool selection — the failure mode traditional tests
can't see. What slips through: response *quality* (the evals check which tools were
called, only weakly what was said), ranking quality within results, and visual
regressions (no screenshot diffing). HTTP-handler wiring is exercised only by the
full-stack smoke, since the deterministic suites test the extracted services rather
than the Hono routes.

## Known limitations

- **Search recall is bounded by the API.** `searchProducts` sees the first 20 substring
  matches with no price ordering, so a price-filtered search can miss cheaper items
  ranked below the cutoff. Fine at 194 products; wrong at 194,000.
- **"Vibes" queries are handled by policy, not semantics.** "Something cool for my desk"
  works through category interpretation, not semantic search. With another week I'd
  embed the catalog (it's tiny) and add a vector-search tool as a fallback for exactly
  these queries, keeping the API tools for concrete intent.
- **Single user.** The resource id is hardcoded; auth would mean populating it from a
  session — the storage model already supports it.
- **The title is the first user message, truncated.** A cheap LLM summary title would
  read better in the sidebar.
- **Evals sample the intent space, they don't cover it**, and they don't run in CI. With
  more time: a larger case set wired to Mastra scorers, run nightly, with results
  tracked over time so prompt changes show their blast radius.
- **Minimal resilience on DummyJSON calls** — a 5s timeout and one immediate retry
  (300ms), then an honest error. No exponential backoff or circuit breaker. A tiny
  cache would also make repeated category browses instant.

## Future improvements

These are deliberately out of scope for the assignment — what I'd tackle first if this moved toward production.

- **Telemetry and log collection** — today the server has only console.log lines. Mastra has built-in OpenTelemetry-based observability that can be enabled via config on the Mastra instance, giving per-turn traces (tool-call latencies, token usage); pair with structured logs shipped to a collector. This is what answers "why was this turn slow" in production.
- **Rate limiting on the open API** — every endpoint is currently unauthenticated, and POST /chat spends OpenAI tokens, so an open deployment is an open wallet. A per-client rate limit (Hono middleware in front of the chat route, token-bucket style) is a prerequisite for any public exposure; it protects both the service and the upstream OpenAI quota.
- **LLM-agnostic configuration** — the agent already goes through Mastra's model router, but the provider prefix is hardcoded (`openai/${MODEL ?? 'gpt-5.4-mini'}`), so MODEL only swaps models within OpenAI. Making the full router string configurable (e.g. `anthropic/claude-...`) makes provider swaps pure config — and the existing eval suite is exactly the regression gate that makes such swaps safe.
- **JWT auth → real multi-user** — as noted above, the resource id is hardcoded to a single user. The concrete next step: auth middleware that validates a JWT and populates the Mastra resource id per request. Storage is already keyed by resource, so this is middleware plus a lookup — no schema change.
- **Web research for deep comparisons** — the catalog gives only title, description, price, and rating, which is too thin when a user asks "which of these two is actually better?". A web-search tool (Tavily or similar) as an additional agent tool would let the agent pull external reviews and specs to ground a real comparison between catalog items. Honest caveat: it adds a new failure-and-latency surface, and the results must stay pinned to the catalog items being compared — the agent cannot drift into recommending products we don't sell.
