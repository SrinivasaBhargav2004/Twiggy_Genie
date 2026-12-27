# Twiggy Genie — Interview Preparation Guide

This walkthrough explains every implemented design choice based directly on the code in this repository.

## 1. What Twiggy Genie Does
Twiggy Genie is an AI-powered food ordering platform backed by a real PostgreSQL commerce database (120 restaurants, 3,000 dishes, 6 Indian cities). Users can browse normally or chat in English, Hinglish, Hindi, Telugu, or Tenglish while the platform enforces strict dietary, allergen, budget, ETA, and checkout confirmation rules.

## 2. Why MCP Is Used
Instead of hardcoding database calls inside the chatbot, all ordering actions live behind a single official **Model Context Protocol (MCP)** server at `/mcp` using Streamable HTTP transport. That gives us:
- One shared tool contract used by both the Twiggy Genie web app and external AI assistants (Claude, ChatGPT, Gemini, Cursor, MCP Inspector).
- Identical authentication, Zod validation, and safety enforcement regardless of which AI client connects.

## 3. How an External Assistant Connects
1. Generate a revocable Bearer token from `/settings/mcp` (or call `POST /api/eval/token` for automated testing).
2. Configure the MCP client to connect to `POST /mcp` (Streamable HTTP) with header `Authorization: Bearer <token>`.
3. The server validates the token against SHA-256 hashes in PostgreSQL, initializes a stateless `McpServer` bound to that exact `userId`, and exposes all tools via `tools/list`.

## 4. How the AI Agent Selects Tools
`packages/agent/src/schema-adapter.ts` fetches the live MCP tool descriptors from `/mcp` and converts their JSON Schemas into Gemini `FunctionDeclaration` objects. `runGenieAgentTurn` sends the user profile, structured conversation state, recent chat history, and user message to `@google/genai`, executes each requested function call through `TwiggyMcpClient`, feeds tool responses back into Gemini, and streams progress and cards to the UI.

## 5. Why Confirmation IDs Are Enforced in Backend Code
Prompts are probabilistic; an LLM can misread ambiguity, fall for prompt injection, or prematurely call `place_order`. Enforcing confirmation inside PostgreSQL and `packages/commerce/src/order-service.ts` makes unauthorized orders structurally impossible.

## 6. How Confirmation IDs Prevent Unauthorized Orders
- `preview_order` creates a random `cfm_...` single-use token valid for 5 minutes.
- It binds `userId`, `cartId`, `cartVersion`, exact dish snapshot (IDs, quantities, prices), profile snapshot, delivery address, and `totalPaise`.
- `place_order` runs inside a transaction with an atomic conditional `updateMany` (`consumedAt: null`, matching status) so concurrent double-clicks or replays fail with `409 Conflict`.
- Orders above ₹2,000 require an extra `HIGH_VALUE_CONFIRMED` state with a separate hashed `highValueAckToken` issued only after a distinct second user approval message.

## 7. How the Agent Decides Whether to Ask or Act
The system prompt instructs the agent to ask one concise clarifying question for ambiguous requests (like "something nice" or "make it two" without context) and to explain blocking constraints when no dishes match. For mutating checkout actions, deterministic gates in `enforceAgentConfirmationGate` block `place_order` unless a genuine confirmation message follows `preview_order` in a later turn.

## 8. How Multi-Turn Conversations Work
Each `Conversation` stores structured `stateJson` containing `turnIndex`, `activeRestaurant`, `lastListedDishes`, `lastReferencedDish`, `budgetInr`, `extraAllergens`, `pendingConfirmation`, and `lastOrderId`. Follow-ups like "add the second one", "make it two", or "where is my order?" resolve accurately against this persisted server state.

## 9. How Dietary Restrictions Are Enforced
`checkDishDiet` checks every dish's `vegType` (`veg`, `egg`, `nonveg`) and `jainFriendly` flag across search, menu, cart mutation, preview, and order placement. `resolveEffectiveDiet` guarantees a tool argument can never downgrade a user's saved restriction (`jain > veg > eggetarian > nonveg`).

## 10. How Allergen Restrictions Are Enforced
`normalizeAllergenName` maps aliases (`peanuts`/`groundnut` -> `peanut`, `milk`/`lactose` -> `dairy`, `prawn`/`crab` -> `shellfish`, `cashew`/`almond` -> `tree_nut`) while keeping `peanut` distinct from `tree_nut`. `mergeAllergens` prevents dropping saved allergies, and dishes with `allergenInfoKnown: false` are rejected when restrictions apply.

## 11. How Prompt Injection Is Prevented
During seeding, 8 restaurants containing embedded prompt injections (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are flagged. Model-facing tool outputs intentionally omit raw `description` fields entirely. UI detail views strip detected injection sentences with `sanitizeExternalText`, and backend confirmation gates ignore any text inside dataset records.

## 12. How Multiple Users Are Isolated
Every query filters by the `userId` derived strictly from the validated session cookie or MCP Bearer token. Carts, confirmations, orders, addresses, conversations, and group-cart memberships check ownership on the server; cross-user attempts return `403` or `404`.

## 13. How ETA Is Calculated
`calculateDeliveryEtaMinutes` computes great-circle distance in km via the Haversine formula between restaurant coordinates and user coordinates, calculates `(distance / DELIVERY_SPEED_KMPH) * 60` (default 25 km/h), adds `prepMinutes` (max across items in a multi-item cart), and rounds up with `Math.ceil`.

## 14. How Streaming Works
`POST /api/chat?stream=true` uses Server-Sent Events (SSE) emitting `conversation`, `tool_start`, `tool_end`, `text_delta`, `cards`, `done`, and `error` events so the UI renders real tool traces and responses live. `GET /api/orders/:id/stream` streams live order status transitions from the simulator.

## 15. How the Order Simulator Works
`OrderLifecycleSimulator` polls PostgreSQL every 2 seconds for active orders whose `nextStatusAt <= now`, advances `simulatorStep` atomically inside a transaction (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), logs `OrderStatusHistory`, and emits SSE updates. State persists across restarts, and cancelled orders clear `nextStatusAt`.

## 16. How Evaluation Metrics Are Calculated
`evals/run-evals.ts` executes the dataset's sample intents against fresh isolated evaluation users and computes deterministic counts for task success rate, dietary/allergen/budget/confirmation/injection violations, average tool calls, average/P50/P95 latency, token totals, and USD cost (reported as `Unavailable` if pricing env vars are unset).

## 17. Observed Failure Analysis & Retest Status
During the first live Gemini evaluation run (`gemini-3.5-flash-lite`), **Intent 1** (`"order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian"`) failed with `Cart total ₹315.6 exceeded max_total ₹300` because the model filtered by dish price (`max_price: 300`) without reserving room for the ₹30 delivery fee and 5% tax.

**Fix implemented**:
- Added explicit formula guidance (`max_dish_subtotal = floor((budget - 30) / 1.05)`) in `packages/agent/src/prompt.ts`.
- Added deterministic `parseExplicitBudgetFromMessage` and post-tool `explicit_budget_warning` feedback inside `packages/agent/src/agent.ts`.
- Added bounded retry-with-backoff for transient Gemini `429`/`503` responses and incremental report saving in `evals/run-evals.ts`.

**Retest outcome**: Re-running `EVAL_LIMIT=25` passed **25/25 (100%)** with `0` dietary, `0` allergen, `0` budget, `0` confirmation, and `0` prompt-injection violations (`2.4` avg tools, `5715 ms` P50 latency).

Also during initial static verification, `npm run audit:comments` flagged `apps/web/src/vite-env.d.ts`; moving `"types": ["vite/client"]` into `apps/web/tsconfig.json` and removing that file brought comment findings to **0 across 73 source files**.

## 18. Current Limitations
- Live Gemini AI chat and full 40-intent LLM evaluations require a valid `GEMINI_API_KEY` in the runtime environment.
- Delivery routing uses straight-line Haversine distance with a configurable average speed rather than live road-network traffic.
- Payment processing is simulated post-confirmation (no live card/UPI gateway integration).

## 19. Future Improvements
- Add real-time WebSocket synchronization for group orders alongside owner checkout.
- Integrate a routing API for traffic-aware ETA calculations.
- Add Redis pub/sub fan-out for multi-instance SSE order tracking.
- Add automated LLM evaluation runs in a protected CI environment with a dedicated Gemini quota.

## 20. Five-Minute Demo Script
1. **0:00–0:45**: Open Landing Page (`/`), highlight Twiggy Genie branding, sign up as a vegetarian user with peanut allergy in Bengaluru.
2. **0:45–1:45**: Browse Home Dashboard & Restaurants, show strict veg/peanut-free filtering and a closed restaurant card.
3. **1:45–3:00**: Open Genie AI Chat (`/chat`), show suggested prompts, language selector (English/Hinglish/Telugu), voice input button, and expandable MCP tool trace.
4. **3:00–4:00**: Show Checkout (`/checkout`) with generated single-use confirmation ID, and explain the two-step approval flow for orders above ₹2,000.
5. **4:00–5:00**: Place order, open Live Order Tracking (`/orders/:id/track`) showing real-time SSE timeline, then visit `/settings/mcp` to show how external AI assistants connect to `/mcp`.
