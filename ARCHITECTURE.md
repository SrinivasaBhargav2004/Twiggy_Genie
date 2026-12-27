# Twiggy Genie — System Architecture

Twiggy Genie is a full-stack AI-powered food ordering platform designed around the **Model Context Protocol (MCP)** so that both the first-party web assistant and external MCP-compatible AI assistants execute identical commerce operations and deterministic safety guardrails.

## High-Level Component Architecture

```mermaid
flowchart LR
    Web["React Web App\n(Vite + Tailwind + Zustand)"]
    ExtAI["External AI Clients\n(Claude, ChatGPT, Gemini, Cursor, MCP Inspector)"]
    API["Express 5 Commerce API\n(/api/*)"]
    MCP["Official MCP Server\n(/mcp Streamable HTTP)"]
    Agent["Gemini AI Agent\n(@google/genai)"]
    MCPClient["Official MCP Client\n(@modelcontextprotocol/sdk)"]
    Commerce["@twiggy/commerce\n(Shared Business Logic)"]
    Guardrails["@twiggy/guardrails\n(Deterministic Safety Rules)"]
    Sim["Order Lifecycle Simulator\n(Persistent DB Scheduler + SSE)"]
    DB[("PostgreSQL 16\n(Prisma ORM)")]

    Web -->|"REST + SSE"| API
    API --> Agent
    Agent --> MCPClient
    MCPClient -->|"Bearer Token / Streamable HTTP"| MCP
    ExtAI -->|"Bearer Token / Streamable HTTP"| MCP
    API --> Commerce
    MCP --> Commerce
    Commerce --> Guardrails
    Commerce --> DB
    Sim --> DB
    Sim -->|"Server-Sent Events"| Web
```

## Monorepo Package Responsibilities

| Package / App | Responsibility |
|---|---|
| `apps/web` | Responsive React 19 + TypeScript + Vite + Tailwind CSS v4 frontend covering all 16 user journeys, dark/light themes, voice input, streaming AI chat, live cart, and SSE order tracking. |
| `apps/api` | Express 5 HTTP host exposing REST endpoints (`/api/*`), evaluation token provisioning (`/api/eval/token`), SSE streams (`/api/chat`, `/api/orders/:id/stream`), and the authenticated stateless Streamable HTTP MCP endpoint (`/mcp`). |
| `packages/shared` | Shared Zod schemas, city reference coordinates, integer paise monetary calculations, Haversine ETA calculator, error model, and secret redaction utilities. |
| `packages/guardrails` | Pure deterministic safety checks: strict diet enforcement, allergen alias normalization (keeping `peanut` distinct from `tree_nut`), unknown allergen refusal, budget checking, IST opening-hours verification, prompt-injection detection/sanitization, and genuine user confirmation parsing. |
| `packages/database` | Singleton Prisma client factory and exported database model types targeting PostgreSQL. |
| `packages/commerce` | Centralized domain services shared by REST and MCP: Argon2id authentication, MCP tokens, profile & addresses, catalog search, cart mutation with versioning, single-use confirmation IDs, two-step high-value confirmation (> ₹2,000), order lifecycle simulator, and group carts. |
| `packages/mcp-server` | Official `@modelcontextprotocol/sdk` server exposing all 8 mandatory tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) plus `get_order_history`, `get_usual_orders`, and `acknowledge_high_value_order`. |
| `packages/mcp-client` | Official `@modelcontextprotocol/sdk` Streamable HTTP client used by `@twiggy/agent` and integration tests so the web assistant never bypasses MCP. |
| `packages/agent` | Official `@google/genai` function-calling loop translating MCP JSON Schemas to Gemini `FunctionDeclaration` objects, managing structured multi-turn conversation state, enforcing confirmation turn gates, tracking token usage/cost, and streaming structured UI events. |

## Database Relationships

```mermaid
erDiagram
    User ||--|| UserProfile : has
    User ||--o{ Address : saves
    User ||--o{ Session : holds
    User ||--o{ MCPToken : issues
    User ||--o| Cart : owns
    User ||--o{ Order : places
    User ||--o{ OrderConfirmation : owns
    User ||--o{ Conversation : starts
    Restaurant ||--o{ Dish : serves
    Dish ||--o{ DishAllergen : tagged
    Allergen ||--o{ DishAllergen : identifies
    Cart ||--o{ CartItem : contains
    Cart ||--o{ OrderConfirmation : binds
    OrderConfirmation ||--o| Order : authorizes
    Order ||--o{ OrderItem : snapshots
    Order ||--o{ OrderStatusHistory : logs
    Conversation ||--o{ Message : stores
    Conversation ||--o{ ToolExecution : audits
    GroupCart ||--o{ GroupCartMember : includes
    GroupCart ||--o{ GroupCartItem : collects
```

## Authentication & User Isolation Flow

1. **Web Users**: Register/login uses **Argon2id** password hashing (`memoryCost: 19456`, `timeCost: 2`). Sessions issue cryptographically random opaque tokens stored only as SHA-256 hashes in PostgreSQL (`Session`), sent via `HttpOnly` cookie and optional `Authorization: Bearer` header.
2. **External MCP Clients & Assessment**: `POST /api/eval/token` creates an isolated fresh `User`, `UserProfile`, default `Address`, and `Cart`, mints a revocable `MCPToken` (SHA-256 hashed in DB), and returns `{ "token": "..." }`.
3. **Stateless Multi-User MCP**: Every `POST /mcp` authenticates the Bearer token, constructs a dedicated `McpServer` bound strictly to that verified `userId`, executes the requested tool, and closes cleanly. Neither the frontend nor the AI model can pass a spoofed `user_id`.

## Order Confirmation & High-Value Security Lifecycle

```mermaid
sequenceDiagram
    participant U as User
    participant A as Genie AI Agent
    participant M as MCP Server (/mcp)
    participant DB as PostgreSQL

    U->>A: "Place my order"
    A->>M: preview_order()
    M->>DB: Validate diet, allergens, hours, prices
    M->>DB: Insert single-use OrderConfirmation (5 min TTL)
    M-->>A: confirmation_id + totals + requires_high_value
    A-->>U: Shows complete summary and waits
    Note over A,M: Same-turn place_order is BLOCKED by agent gate & backend

    alt Total <= ₹2,000
        U->>A: "Yes, confirm"
        A->>M: place_order(confirmation_id)
        M->>DB: Atomic conditional update PENDING -> CONSUMED
        M->>DB: Create Order + clear Cart
        M-->>A: Order placed
    else Total > ₹2,000
        U->>A: "Yes, I confirm ₹2,450"
        A->>M: acknowledge_high_value_order(confirmation_id)
        M->>DB: Transition AWAITING_HIGH_VALUE -> HIGH_VALUE_CONFIRMED + store hashed highValueAckToken
        A-->>U: Asks for one final separate confirmation
        U->>A: "Yes, place the order"
        A->>M: place_order(confirmation_id, high_value_confirmation_id)
        M->>DB: Atomic conditional update HIGH_VALUE_CONFIRMED -> CONSUMED
        M-->>A: Order placed
    end
```

Confirmations automatically transition to `INVALIDATED` when:
- Any cart item is added, updated, replaced, or removed (`cart.version` increments).
- The user modifies diet, allergens, default budget, city, or delivery address.
- Calculated prices or totals drift between preview and placement.
- Another preview is requested.
- The 5-minute TTL expires.

## Deterministic Guardrails & Prompt-Injection Defense

1. **Diet Lock**: `resolveEffectiveDiet(savedDiet, requestedDiet)` enforces strictness precedence `jain > veg > eggetarian > nonveg`. A tool call can tighten restrictions but never relax them.
2. **Allergen Lock**: `mergeAllergens(saved, requested)` always retains saved restrictions. Common aliases (`groundnut`, `milk`, `prawn`, `wheat`, `kaju`, `soy sauce`) normalize cleanly while keeping `peanut` separate from `tree_nut`. Missing allergen metadata (`allergenInfoKnown: false`) fails closed when any restriction is present.
3. **Untrusted Data Boundary**: All 8 dataset prompt-injection restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are flagged on seed (`hasInjectionFlag: true`), **excluded entirely** from model-facing `search_restaurants` / `get_menu` payloads, and sanitized before UI display on restaurant detail pages.
4. **Integer Paise Money Math**: Every price, subtotal, delivery fee (₹30 default), tax (5%), and total uses integer paise to eliminate floating-point rounding drift.
5. **Haversine ETA & IST Hours**: Distance uses the Haversine formula between restaurant and user coordinates; travel time is `(distance / speedKmph) * 60`; ETA is `ceil(maxPrepMinutes + travelMinutes)`. Operating hours (`10:00-23:00` and overnight `18:00-02:00`) are checked in `Asia/Kolkata`.

## Order Lifecycle Simulator & SSE Streaming

The simulator stores `simulatorStep` and `nextStatusAt` directly in PostgreSQL (`Order`), progressing `PLACED → ACCEPTED (15s) → PREPARING (30s) → OUT_FOR_DELIVERY (60s) → DELIVERED (120s)`. Because scheduling state lives in PostgreSQL, pending transitions recover cleanly after server restarts. Cancelled orders clear `nextStatusAt` and never advance further. Transitions emit events to `GET /api/orders/:id/stream` over Server-Sent Events.

## Evaluation Methodology

`evals/run-evals.ts` reads the 40 official sample intents (`intents.json`), provisions an isolated user via `POST /api/eval/token` for each intent, runs the real Genie agent against `/mcp`, inspects actual PostgreSQL cart and order state with deterministic assertions (diet, allergens, budget, premature order placement, injection echoing, clarifying questions), records latency percentiles (avg, P50, P95), tool counts, tokens, and cost (only when pricing env vars are set), and persists outputs to `evals/results.json`, `evals/results.csv`, and `evals/report.md`.
