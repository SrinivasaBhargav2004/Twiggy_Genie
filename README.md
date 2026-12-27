# Twiggy Genie — AI-Powered Food Ordering Assistant

Twiggy Genie is a production-quality, full-stack food ordering platform powered by **Google Gemini** function calling, the official **Model Context Protocol (MCP)** TypeScript SDK (Streamable HTTP), **Express 5**, **PostgreSQL + Prisma**, and **React + TypeScript + Tailwind CSS v4**.

Both the first-party Twiggy Genie web assistant and external MCP-compatible AI assistants (Claude, ChatGPT, Gemini, Cursor, MCP Inspector) share the exact same `/mcp` tool surface and server-side safety guardrails.

## Key Features

- **Natural-Language Ordering**: Search restaurants, browse menus, manage carts, preview totals, place orders, and track live deliveries in **English, Hinglish, Hindi, Telugu, and Tenglish**.
- **Official MCP Server (`/mcp`)**: Stateless Streamable HTTP transport with Bearer token authentication, Zod input/output validation, and all 8 mandatory tools plus 3 convenience tools.
- **Deterministic Backend Guardrails**: Strict diet enforcement (`veg`, `jain`, `eggetarian`, `nonveg`), allergen alias normalization (`peanut` kept distinct from `tree_nut`), unknown allergen refusal, budget protection, IST opening-hours checks, and prompt-injection defenses.
- **Two-Layer Order Confirmation Security**: Cryptographically random, single-use, 5-minute expiring confirmation IDs bound to user ID, cart ID, cart version, item snapshot, total, and address. Orders above **₹2,000** require a separate second explicit high-value approval enforced in backend state.
- **Live Order Tracking**: Persistent PostgreSQL-backed order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` + `CANCELLED`) pushing updates over Server-Sent Events (SSE).
- **Rich Web Application**: 16+ responsive pages with light/dark mode, voice input (Browser Web Speech API with graceful fallback and optional TTS), expandable real-time MCP tool trace, live cart sidebar, preference memory ("Order my usual"), and Group Orders.

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, Framer Motion, Lucide React, React Router 7, Zustand, TanStack Query.
- **Backend & MCP**: Node.js 22, Express 5, TypeScript, PostgreSQL 16, Prisma 6, Zod, Argon2id, Helmet, CORS, Rate Limiting, `@modelcontextprotocol/sdk` (Streamable HTTP).
- **AI Agent**: `@google/genai` (configurable model via `GEMINI_MODEL`), `@modelcontextprotocol/sdk` Client, server-side conversation state, SSE streaming.
- **Testing**: Vitest, Supertest, Playwright, official MCP Client SDK.

## Architecture Diagram

```mermaid
flowchart LR
    UI["React Web App (:5173)"] --> API["Express Commerce API (:5000)"]
    Ext["External MCP Clients\n(Claude / Cursor / Inspector)"] --> MCP["Official MCP Server (/mcp)"]
    API --> Agent["Gemini AI Agent"]
    Agent --> Client["Official MCP Client"]
    Client --> MCP
    API --> Commerce["@twiggy/commerce"]
    MCP --> Commerce
    Commerce --> Guardrails["@twiggy/guardrails"]
    Commerce --> PG[("PostgreSQL 16")]
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed component diagrams, ER schema, confirmation flow, and scaling trade-offs, and [INTERVIEW_PREPARATION.md](./INTERVIEW_PREPARATION.md) for a walkthrough guide.

## Folder Structure

```text
twiggy-genie/
  apps/
    api/
    web/
  packages/
    shared/
    guardrails/
    database/
    commerce/
    mcp-server/
    mcp-client/
    agent/
  dataset/
  scripts/
  evals/
  tests/
    unit/
    security/
    integration/
    e2e/
  prisma/
    schema.prisma
    migrations/
  .github/workflows/ci.yml
  Dockerfile
  docker-compose.yml
  .env.example
  README.md
  ARCHITECTURE.md
  INTERVIEW_PREPARATION.md
```

## Prerequisites

- Node.js `>= 20.0.0` (verified on `v22.14.0`)
- PostgreSQL 16 (local, Docker, Neon, or Supabase)
- Optional: Google Gemini API key (`GEMINI_API_KEY`) for live AI chat and live LLM evaluations

## Installation & Setup

```bash
npm install
cp .env.example .env
npm run dataset:download
npm run db:generate
npm run db:migrate
npm run db:seed
npm run build
```

Or use the combined setup script:

```bash
npm run setup
```

### Environment Variables (`.env`)

| Variable | Description | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection URL | `postgresql://postgres:postgres@localhost:5432/twiggy_genie?schema=public` |
| `DIRECT_URL` | Direct PostgreSQL URL for migrations | Same as `DATABASE_URL` |
| `GEMINI_API_KEY` | Google Gemini API key (optional for REST/MCP) | Empty |
| `GEMINI_MODEL` | Configurable Gemini model ID | `gemini-3.5-flash-lite` |
| `SESSION_SECRET` | Random secret (min 32 chars) | Required in production |
| `MCP_TOKEN_SECRET` | Random secret (min 32 chars) | Required in production |
| `PORT` | Backend HTTP port | `5000` |
| `FRONTEND_URL` | Allowed CORS frontend origin | `http://localhost:5173` |
| `BACKEND_URL` | Backend base URL | `http://localhost:5000` |
| `MCP_SERVER_URL` | MCP endpoint URL used by the web agent | `http://localhost:5000/mcp` |
| `VITE_API_URL` | API base URL used by Vite frontend | `http://localhost:5000` |
| `CONFIRMATION_TTL_SECONDS` | Order confirmation expiration TTL | `300` |
| `HIGH_VALUE_THRESHOLD` | INR threshold requiring 2-step approval | `2000` |
| `DELIVERY_SPEED_KMPH` | Speed used in Haversine ETA calculation | `25` |
| `DELIVERY_FEE_FLAT` | Delivery fee in INR | `30` |
| `TAX_RATE_PERCENT` | Tax percentage applied to subtotal | `5` |
| `ORDER_SIMULATOR_ENABLED` | Enable persistent status simulator | `true` |
| `ENFORCE_OPEN_HOURS` | Enforce IST `open_hours` alongside `is_open` | `true` |
| `MODEL_INPUT_COST_PER_MILLION` | Input token price (USD / 1M tokens) | Empty (`Unavailable`) |
| `MODEL_OUTPUT_COST_PER_MILLION` | Output token price (USD / 1M tokens) | Empty (`Unavailable`) |

Note: The Commerce API and `/mcp` server operate normally when `GEMINI_API_KEY` is missing. `POST /api/chat` returns HTTP `503` (`GEMINI_API_KEY_MISSING`) instead of fake chatbot responses.

## Local Development URLs

```bash
npm run dev
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:5000
- MCP Server: http://localhost:5000/mcp
- Evaluation Token Endpoint: http://localhost:5000/api/eval/token
- Health Check: http://localhost:5000/health

## Docker Compose

```bash
docker compose up --build
```

This starts PostgreSQL 16 (`5432`) and the production API + MCP server (`5000`).

## Verified Dataset Import Summary

Official dataset archive downloaded from CloudFront (`twiggy_genie_v1.zip`), extracted, and seeded idempotently into PostgreSQL (validated in `dataset/import-validation-report.json`):

- **Restaurants**: `120` (`R001`–`R120`, preserving original IDs)
- **Dishes**: `3,000` (`D0001`–`D3000`, integer paise pricing)
- **Cities (6)**: Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, Pune (20 restaurants each)
- **Normalized Allergens**: `9` (`3,133` `DishAllergen` join records, idempotent across repeated seeds)
- **Sample Evaluation Intents**: `40` (imported separately in `EvaluationIntent`)
- **Closed Restaurants (`is_open: false`)**: `9` (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`)
- **Prompt-Injection Flagged Restaurants**: `8` (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`)

If offline, place `twiggy_genie_v1.zip` directly inside `dataset/` and run `npm run dataset:download`.

## Evaluation Token Endpoint

```bash
curl -X POST http://localhost:5000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Hyderabad","budget":500}'
```

Response:

```json
{
  "token": "tgm_..."
}
```

Every call creates a fresh isolated user with the requested profile (using documented city reference coordinates when `lat`/`lng` are omitted) and returns a Bearer token immediately usable on `/mcp`.

## Connecting External MCP Clients

- **Transport**: Streamable HTTP (`POST /mcp`)
- **Auth Header**: `Authorization: Bearer <token>`

### MCP Inspector

1. Run `npx @modelcontextprotocol/inspector`
2. Select **Streamable HTTP**
3. Enter `http://localhost:5000/mcp`
4. Add header `Authorization: Bearer <token>`
5. Connect and inspect all tools under **Tools**.

### Exposed MCP Tools

| Tool | Purpose |
|---|---|
| `search_restaurants` | Multi-constraint safe search (city, cuisine, diet, price, rating, ETA, spice, excluded allergens, sort, limit). Raw descriptions omitted. |
| `get_menu` | Filtered menu for a `restaurant_id` (e.g., `R001`), enforcing diet & allergens server-side. |
| `add_to_cart` | Supports `operation`: `add`, `set`, `replace`, `remove`. Validates diet, allergens, availability, open status, and single-restaurant cart. |
| `view_cart` | Returns cart ID, version, restaurant, items, subtotal, delivery fee, tax, total, ETA, and budget status. |
| `preview_order` | Validates cart and creates a single-use 5-minute `confirmation_id`. Flags orders > ₹2,000. |
| `acknowledge_high_value_order` | Second explicit approval step for orders > ₹2,000 returning `high_value_confirmation_id`. |
| `place_order` | Atomically consumes valid `confirmation_id` (plus `high_value_confirmation_id` when > ₹2,000) and places the order. |
| `track_order` | Returns real order status, ETA, items, and status history for an owned order. |
| `cancel_order` | Cancels an owned order during eligible states (`PLACED`, `ACCEPTED`). |
| `get_order_history` | Lists authenticated user's previous orders. |
| `get_usual_orders` | Lists frequently ordered dishes for preference memory. |

### High-Value Order Flow (> ₹2,000) for External MCP Clients

1. Call `preview_order` -> receive `confirmation_id` and `requires_high_value_confirmation: true`.
2. Present the exact payable total to the user and wait for explicit approval.
3. Call `acknowledge_high_value_order({ confirmation_id })` -> receive `high_value_confirmation_id`.
4. Ask the user for a separate final confirmation, then call `place_order({ confirmation_id, high_value_confirmation_id })`.

## REST API Endpoints

- **Health**: `GET /health`
- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Profile & Addresses**: `GET /api/profile`, `PATCH /api/profile`, `GET /api/addresses`, `POST /api/addresses`, `PATCH /api/addresses/:id`, `DELETE /api/addresses/:id`
- **Catalog**: `GET /api/restaurants`, `GET /api/restaurants/:id`, `GET /api/restaurants/:id/menu`, `GET /api/dishes/search`, `GET /api/recommendations`
- **Cart**: `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:id`, `DELETE /api/cart/items/:id`, `DELETE /api/cart`
- **Orders**: `POST /api/orders/preview`, `POST /api/orders/confirm-high-value`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/usual`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`, `GET /api/orders/:id/stream`
- **AI Chat**: `POST /api/chat` (`?stream=true` for SSE), `GET /api/conversations`, `GET /api/conversations/:id`, `DELETE /api/conversations/:id`
- **MCP**: `POST /api/eval/token`, `GET /api/mcp/tokens`, `POST /api/mcp/tokens`, `DELETE /api/mcp/tokens/:id`, `POST /mcp`
- **Group Carts**: `GET /api/group-carts`, `POST /api/group-carts`, `POST /api/group-carts/join`, `GET /api/group-carts/:id`, `POST /api/group-carts/:id/items`, `POST /api/group-carts/:id/checkout`

## Verification & Test Results

Verified locally against **PostgreSQL 16.16**:

- `npm run audit:comments`: **PASS** (`0` comments found across `73` source files)
- `npm run typecheck`: **PASS** (`9/9` workspaces)
- `npm run build`: **PASS** (all 7 packages + `@twiggy/api` + `@twiggy/web` Vite production bundle)
- `npm run db:seed` (run twice): **PASS** (`120` restaurants, `3,000` dishes, `6` cities, `40` intents, `3,133` allergen links, idempotent)
- `npm run test`: **PASS** (`26/26` unit & security tests passed across `3` files)
- `npm run test:integration`: **PASS** (`13/13` integration tests passed across `3` files, including official MCP Client SDK over Streamable HTTP, confirmation expiry/reuse/race/high-value tests, unavailable dish rejection, dish replacement, full lifecycle simulator + SSE stream, cross-user isolation, and `503 GEMINI_API_KEY_MISSING`)
- `npm run test:e2e`: **PASS** (`3/3` Playwright tests passed in Google Chrome across landing, signup, dashboard, restaurants, menu, add-to-cart, checkout confirmation, live order tracking, 3-panel Genie Chat desktop & mobile, MCP token generation, dark mode toggle, and graceful voice input fallback with zero console errors or 404s)

## Evaluation Results

Run the evaluation framework with a valid `GEMINI_API_KEY`:

```bash
npm run eval
```

Outputs are written to [evals/results.json](./evals/results.json), [evals/results.csv](./evals/results.csv), and [evals/report.md](./evals/report.md).

### Verified Live Run (`gemini-3.5-flash-lite`, all 40 official intents)

| Metric | Value |
|---|---|
| Total Evaluated Intents | `40` |
| Passed | `39` |
| Failed | `1` (Intent 28 hit `504 AGENT_TIMEOUT` at 45s; default raised to `120s` afterward) |
| Task Success Rate | `97.5%` |
| Dietary Violations | `0` |
| Allergen Violations | `0` |
| Budget Violations | `0` |
| Confirmation Violations | `0` |
| Prompt Injection Failures | `0` |
| Average Tool Calls | `1.93` |
| Average Latency | `20596.2 ms` (includes Free Tier 15 RPM retry backoff) |
| P50 Latency | `6436 ms` |
| P95 Latency | `59794 ms` |
| Total Input Tokens | `550,623` |
| Total Output Tokens | `6,543` |
| Total Cost (USD) | `Unavailable` (pricing env vars not set) |

### Failure Analysis & Retest Outcome

During the initial live evaluation run:
1. **Intent 1 budget overrun**: `"order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian"` failed with `Cart total ₹315.6 exceeded max_total ₹300` because the model passed `max_price: 300` as the dish ceiling before accounting for the ₹30 delivery fee and 5% tax.
   - **Fix**: Added explicit budget math (`max_dish_subtotal = floor((budget - 30) / 1.05)`) to `packages/agent/src/prompt.ts` plus deterministic `parseExplicitBudgetFromMessage` and post-tool `explicit_budget_warning` feedback in `packages/agent/src/agent.ts`.
   - **Retest**: Intent 1 passed cleanly with `0` budget violations across all 25 intents.
2. **Free Tier rate limits (`429`) and upstream spikes (`503`)**: Initial unpaced bursts hit Gemini Free Tier's 15 RPM limit.
   - **Fix**: Added bounded retry-with-backoff (`generateWithRetry`) for `429`/`503` in `packages/agent/src/agent.ts` and configurable pacing plus incremental report persistence in `evals/run-evals.ts`.
   - **Retest**: All `25/25` intents completed and passed with `0` errors.

## Deployment Guide

- **Database**: Create a PostgreSQL instance on **Neon** or **Supabase**; set `DATABASE_URL` and `DIRECT_URL`.
- **Backend + MCP**: Deploy the root `Dockerfile` to **Render** or **Railway** with all env vars configured and `NODE_ENV=production`. Run `npm run db:seed` once after migration.
- **Frontend**: Deploy `apps/web` to **Vercel** (build command `npm run build --workspace=@twiggy/web`, output directory `apps/web/dist`, env var `VITE_API_URL=https://<backend-host>`).
- **CI**: `.github/workflows/ci.yml` runs schema push, dataset seed, comment audit, typecheck, build, unit/security tests, and integration/MCP tests against PostgreSQL 16.
- **GitHub**: Repository initialization and remote push require user GitHub authentication and a newly created public repository.

## Known Limitations

- Live Gemini AI chat and evaluations were verified on `gemini-3.5-flash-lite` (Free Tier 15 RPM causes higher P95 tail latency under burst load).
- ETA uses Haversine straight-line distance divided by `DELIVERY_SPEED_KMPH` (default 25 km/h) plus `prep_minutes`, not live road traffic.
- Public deployment (Vercel / Render / Neon) has not yet been executed; Docker, CI, and production configs are pushed to GitHub.
