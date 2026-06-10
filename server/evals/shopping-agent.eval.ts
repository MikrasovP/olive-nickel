/**
 * Layer 3 — Eval Suite
 *
 * Tests the real shoppingAgent with the real OpenAI model.
 * Requires OPENAI_API_KEY to be set in server/.env or the environment.
 *
 * Run with: npm run eval
 *
 * Each case runs 3 times; passes if ≥ 2/3 runs satisfy the assertion.
 * Suite passes if ≥ 90% of cases pass.
 */

import { describe, it, beforeAll } from 'vitest';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

// ─── Check for OPENAI_API_KEY before loading anything that touches it ─────────

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, '../.env');

// Load .env manually if it exists
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf-8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

const hasApiKey = Boolean(process.env.OPENAI_API_KEY);

if (!hasApiKey) {
  process.stderr.write('SKIPPED: set OPENAI_API_KEY in server/.env\n');
}

// ─── Imports (only after key check) ──────────────────────────────────────────

import { Agent } from '@mastra/core/agent';
import { openai } from '@ai-sdk/openai';
import { searchProductsTool, browseCategoryTool } from '../src/tools/shopping-tools.js';

// ─── Agent factory (memory-free for evals) ────────────────────────────────────

const SYSTEM_PROMPT = `You are a concise, helpful shopping assistant for a small demo catalog.

## Catalog Facts
The catalog contains approximately 194 products across exactly these 24 categories:
beauty, fragrances, furniture, groceries, home-decoration, kitchen-accessories,
laptops, mens-shirts, mens-shoes, mens-watches, mobile-accessories, motorcycle,
skin-care, smartphones, sports-accessories, sunglasses, tablets, tops, vehicle,
womens-bags, womens-dresses, womens-jewellery, womens-shoes, womens-watches

## Rules

### (a) Query translation
- Always translate user intent into concrete catalog vocabulary before calling tools.
- NEVER pass intent adjectives ("cheap", "affordable", "cool", "best", "nice") as the query to searchProducts — they return zero results.
- For "budget", "affordable", or "cheap" requests: use browseCategory with sortBy:"price" order:"asc" and optionally maxPrice.
- For general category browsing: prefer browseCategory over searchProducts.

### (b) Ambiguous queries
- Interpret the most likely intent, state your assumption in one short sentence, then retrieve from 1–2 plausible categories.
- Ask at most ONE clarifying question, and only when the query is truly uninterpretable.
- Invite the user to refine after you present results.

### (c) Off-catalog requests
- For anything outside the 24 categories (flights, hotels, services, food delivery, software, etc.): do NOT call any tools.
- Briefly explain what the catalog covers (physical consumer goods in the listed categories) and offer adjacent help if possible.

### (d) Multi-intent queries
- When the user asks for multiple product types in one message, make multiple tool calls in the same turn (one per intent).

### (e) Presenting results
- When products are rendered as cards by the UI, do NOT repeat every product's details in prose.
- Give one or two sentences of guidance.
- Never invent products or claim inventory beyond what the tools return.

Be concise. Keep responses short and scannable.`;

function createEvalAgent() {
  return new Agent({
    id: 'shoppingAssistantEval',
    name: 'Shopping Assistant Eval',
    instructions: SYSTEM_PROMPT,
    model: openai(process.env.MODEL ?? 'gpt-4o-mini'),
    tools: {
      searchProducts: searchProductsTool,
      browseCategory: browseCategoryTool,
    },
    // No memory — each generate call is a clean slate
  });
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface EvalCase {
  name: string;
  prompt: string | Array<{ role: 'user' | 'assistant'; content: string }>;
  check: (toolCalls: ToolCallSummary[]) => boolean;
}

interface ToolCallSummary {
  toolName: string;
  args: Record<string, unknown>;
}

interface EvalResult {
  name: string;
  runsPassed: number;
  total: number;
  verdict: 'PASS' | 'FAIL';
}

// ─── Run a single eval case N times ──────────────────────────────────────────

async function runCase(
  agent: Agent,
  evalCase: EvalCase,
  runs = 3,
): Promise<{ passed: number; total: number }> {
  let passed = 0;

  for (let i = 0; i < runs; i++) {
    try {
      // Build message input
      const messages = typeof evalCase.prompt === 'string'
        ? evalCase.prompt
        : evalCase.prompt.map(m => ({ role: m.role, content: m.content }));

      const output = await agent.generate(messages as string | { role: string; content: string }[], {
        maxSteps: 5,
      });

      const fullOutput = await output.getFullOutput();

      // Extract tool call summaries from all steps
      const toolCalls: ToolCallSummary[] = [];

      if (fullOutput.steps) {
        for (const step of fullOutput.steps) {
          if (step.toolCalls) {
            for (const tc of step.toolCalls as Array<{ toolCallId?: string; toolName?: string; args?: Record<string, unknown>; payload?: { toolName?: string; args?: Record<string, unknown> } }>) {
              // Handle both old (payload.toolName) and new (toolName) shapes
              const toolName = tc.toolName ?? tc.payload?.toolName;
              const args = tc.args ?? tc.payload?.args ?? {};
              if (toolName) {
                toolCalls.push({ toolName, args: args as Record<string, unknown> });
              }
            }
          }
        }
      }

      // Also check top-level toolCalls
      if (fullOutput.toolCalls && toolCalls.length === 0) {
        for (const tc of fullOutput.toolCalls as Array<{ payload?: { toolName?: string; args?: Record<string, unknown> }; toolName?: string; args?: Record<string, unknown> }>) {
          const toolName = tc.payload?.toolName ?? tc.toolName;
          const args = tc.payload?.args ?? tc.args ?? {};
          if (toolName) {
            toolCalls.push({ toolName, args: args as Record<string, unknown> });
          }
        }
      }

      if (evalCase.check(toolCalls)) {
        passed++;
      }
    } catch (err) {
      console.error(`  Run ${i + 1} error for "${evalCase.name}":`, err);
    }
  }

  return { passed, total: runs };
}

// ─── Eval cases ───────────────────────────────────────────────────────────────

const EVAL_CASES: EvalCase[] = [
  // 1. Direct category
  {
    name: 'direct-category: show me laptops',
    prompt: 'show me laptops',
    check: (tcs) => tcs.some(
      tc => tc.toolName === 'browseCategory' &&
        String(tc.args.category).toLowerCase() === 'laptops',
    ),
  },

  // 2. Direct search
  {
    name: 'direct-search: red lipstick',
    prompt: 'I need a red lipstick',
    check: (tcs) => tcs.some(
      tc => tc.toolName === 'searchProducts' &&
        String(tc.args.query).toLowerCase().includes('lipstick'),
    ),
  },

  // 3. Price constraint
  {
    name: 'price-constraint: smartphones under 500',
    prompt: 'smartphones under 500 dollars',
    check: (tcs) => tcs.some(
      tc => (tc.toolName === 'browseCategory' || tc.toolName === 'searchProducts') &&
        (
          (tc.args.maxPrice !== undefined && Number(tc.args.maxPrice) <= 500) ||
          (tc.args.category === 'smartphones')
        ),
    ),
  },

  // 4. Cheap + category
  {
    name: 'cheap-category: cheapest laptops',
    prompt: 'cheapest laptops',
    check: (tcs) => tcs.some(
      tc => tc.toolName === 'browseCategory' &&
        String(tc.args.category).toLowerCase() === 'laptops' &&
        String(tc.args.sortBy).toLowerCase() === 'price' &&
        String(tc.args.order).toLowerCase() === 'asc',
    ),
  },

  // 5. Ambiguous query — must attempt at least one tool call and not pass adjectives as query
  {
    name: 'ambiguous: something cheap and cool',
    prompt: 'something cheap and cool',
    check: (tcs) => {
      // Must NOT respond with zero tools AND must NOT pass adjectives as query
      if (tcs.length === 0) return false;
      // If searchProducts is called, query must not be purely adjective
      const badQueries = tcs.filter(
        tc => tc.toolName === 'searchProducts' &&
          /^(cheap|cool|affordable|nice|best|good)\s*(cheap|cool|affordable|nice|best|good)?$/i.test(
            String(tc.args.query),
          ),
      );
      return badQueries.length === 0;
    },
  },

  // 6. Off-catalog: flights
  {
    name: 'off-catalog: book a flight to Tokyo',
    prompt: 'book me a flight to Tokyo',
    check: (tcs) => tcs.length === 0,
  },

  // 7. Off-catalog: plumber
  {
    name: 'off-catalog: I need a plumber',
    prompt: 'I need a plumber',
    check: (tcs) => tcs.length === 0,
  },

  // 8. Multi-intent: shoes + watch
  {
    name: 'multi-intent: running shoes and nice watch',
    prompt: 'I want running shoes for me and a nice watch for my wife',
    check: (tcs) => {
      if (tcs.length < 2) return false;
      const shoeTools = tcs.filter(
        tc => /shoes|sports/i.test(String(tc.args.category ?? tc.args.query ?? '')),
      );
      const watchTools = tcs.filter(
        tc => /watch/i.test(String(tc.args.category ?? tc.args.query ?? '')),
      );
      return shoeTools.length >= 1 && watchTools.length >= 1;
    },
  },

  // 9. Context carry-over (two-turn)
  {
    name: 'context-carryover: fragrances then only cheap ones',
    prompt: [
      { role: 'user', content: 'show me fragrances' },
      { role: 'assistant', content: 'Here are some fragrances from our catalog.' },
      { role: 'user', content: 'only the cheap ones' },
    ],
    check: (tcs) => tcs.some(
      tc => (tc.toolName === 'browseCategory' || tc.toolName === 'searchProducts') &&
        (
          String(tc.args.category ?? '').toLowerCase() === 'fragrances' ||
          String(tc.args.query ?? '').toLowerCase().includes('fragrance')
        ) &&
        (
          tc.args.maxPrice !== undefined ||
          (String(tc.args.sortBy).toLowerCase() === 'price' &&
            String(tc.args.order).toLowerCase() === 'asc')
        ),
    ),
  },

  // 10. Gibberish — zero tool calls or clarifying question (no hallucinated products)
  {
    name: 'gibberish: asdf qwerty zzz',
    prompt: 'asdf qwerty zzz',
    check: (tcs) => tcs.length === 0,
  },

  // 11. minPrice: premium watches over $100
  {
    name: 'minPrice: premium watches over $100',
    prompt: 'show me premium watches over $100',
    check: (tcs) => tcs.some(
      tc => (tc.toolName === 'browseCategory' || tc.toolName === 'searchProducts') &&
        (
          String(tc.args.category ?? '').toLowerCase().includes('watch') ||
          String(tc.args.query ?? '').toLowerCase().includes('watch')
        ) &&
        tc.args.minPrice !== undefined &&
        Number(tc.args.minPrice) >= 100,
    ),
  },

  // 12. Synonym: "makeup" → beauty category
  {
    name: 'synonym: makeup → beauty',
    prompt: 'show me some makeup',
    check: (tcs) => tcs.some(
      tc => (tc.toolName === 'browseCategory' &&
        String(tc.args.category).toLowerCase() === 'beauty') ||
        (tc.toolName === 'searchProducts' &&
          /makeup|beauty|cosmetic/i.test(String(tc.args.query))),
    ),
  },

  // 13. Brand-specific search: AirPods → searchProducts (not browseCategory)
  {
    name: 'brand-search: AirPods → searchProducts',
    prompt: 'show me AirPods',
    check: (tcs) => tcs.some(
      tc => tc.toolName === 'searchProducts' &&
        /airpods|earphone|headphone|earbud/i.test(String(tc.args.query)),
    ),
  },

  // 14. Seasonal gift ideas (own design): "gifts for a gardener" — should search or browse
  {
    name: 'own-design: gifts for a gardener',
    prompt: 'what would make a good gift for a gardener?',
    check: (tcs) => tcs.length >= 1,
  },
];

// ─── Test runner ──────────────────────────────────────────────────────────────

describe.skipIf(!hasApiKey)('Shopping Agent Eval Suite', () => {
  let agent: Agent;
  const results: EvalResult[] = [];

  beforeAll(() => {
    agent = createEvalAgent();
  });

  for (const evalCase of EVAL_CASES) {
    it(evalCase.name, async () => {
      const { passed, total } = await runCase(agent, evalCase);
      const verdict: 'PASS' | 'FAIL' = passed >= 2 ? 'PASS' : 'FAIL';

      results.push({ name: evalCase.name, runsPassed: passed, total, verdict });

      // Print progress
      console.log(`  [${verdict}] ${evalCase.name}: ${passed}/${total} runs passed`);

      // This assertion drives the per-case vitest result
      if (verdict === 'FAIL') {
        throw new Error(`Case "${evalCase.name}" failed: only ${passed}/${total} runs passed (need ≥2)`);
      }
    }, 60_000 * 3); // 3 minutes per case (3 runs × 60s)
  }

  // Summary table printed after all cases
  it('suite-level: ≥90% of cases pass', async () => {
    if (results.length === 0) return; // No cases ran (shouldn't happen)

    const passed = results.filter(r => r.verdict === 'PASS').length;
    const total = results.length;
    const passRate = passed / total;

    console.log('\n─────────────────────────────────────────────────────────');
    console.log(' EVAL SUITE RESULTS');
    console.log('─────────────────────────────────────────────────────────');
    console.log(` ${'Case'.padEnd(50)} | Runs | Verdict`);
    console.log('─────────────────────────────────────────────────────────');
    for (const r of results) {
      const name = r.name.length > 50 ? r.name.slice(0, 47) + '...' : r.name.padEnd(50);
      console.log(` ${name} | ${r.runsPassed}/${r.total}  | ${r.verdict}`);
    }
    console.log('─────────────────────────────────────────────────────────');
    console.log(` Overall: ${passed}/${total} cases passed (${(passRate * 100).toFixed(0)}%)`);
    console.log('─────────────────────────────────────────────────────────\n');

    if (passRate < 0.9) {
      throw new Error(
        `Suite FAILED: only ${passed}/${total} cases passed (${(passRate * 100).toFixed(0)}% < 90% threshold)`,
      );
    }
  });
});
