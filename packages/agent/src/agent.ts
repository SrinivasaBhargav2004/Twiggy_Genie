import { GoogleGenAI, type Content, type Part } from "@google/genai";
import {
  createInitialConversationState,
  parseConversationState,
  type ConversationListedDish,
  type ConversationState,
} from "./state.js";
import {
  getAuthenticatedUserById,
  type AuthenticatedUser,
} from "@twiggy/commerce";
import type { PrismaClient } from "@twiggy/database";
import {
  isExplicitHighValueConfirmation,
  isGenuineUserConfirmation,
} from "@twiggy/guardrails";
import { TwiggyMcpClient } from "@twiggy/mcp-client";
import {
  AppError,
  redactSecrets,
  type LanguagePreference,
} from "@twiggy/shared";
import { buildSystemPrompt } from "./prompt.js";
import { mcpToolsToGeminiDeclarations } from "./schema-adapter.js";

export interface AgentConfig {
  geminiApiKey: string;
  geminiModel: string;
  fallbackModels: string[];
  mcpServerUrl: string;
  maxToolCalls: number;
  timeoutMs: number;
  inputCostPerMillionUsd: number | null;
  outputCostPerMillionUsd: number | null;
}

export interface AgentToolTrace {
  toolName: string;
  label: string;
  args: Record<string, unknown>;
  status: "ok" | "error";
  durationMs: number;
  summary: string;
  result?: Record<string, unknown>;
}

export interface AgentStreamEvent {
  type: "conversation" | "tool_start" | "tool_end" | "text_delta" | "cards" | "done" | "error";
  data: Record<string, unknown>;
}

export interface AgentRunResult {
  conversationId: string;
  message: string;
  toolTraces: AgentToolTrace[];
  cards: {
    restaurants?: Record<string, unknown>[];
    dishes?: Record<string, unknown>[];
    cart?: Record<string, unknown>;
    preview?: Record<string, unknown>;
    order?: Record<string, unknown>;
  };
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  state: ConversationState;
}

function readOptionalNumber(value: string | undefined): number | null {
  if (!value || !value.trim()) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function loadAgentConfig(): AgentConfig {
  const primaryModel = process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite";
  const rawFallbacks = process.env.GEMINI_FALLBACK_MODELS?.trim() || "gemini-3-flash-preview,gemini-3.5-flash";
  const fallbackModels = rawFallbacks
    .split(",")
    .map((m) => m.trim())
    .filter((m) => m.length > 0 && m !== primaryModel);
  return {
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? "",
    geminiModel: primaryModel,
    fallbackModels,
    mcpServerUrl: process.env.MCP_SERVER_URL?.trim() || "http://localhost:5000/mcp",
    maxToolCalls: Number(process.env.AGENT_MAX_TOOL_CALLS ?? 10) || 10,
    timeoutMs: Number(process.env.AGENT_TIMEOUT_MS ?? 120000) || 120000,
    inputCostPerMillionUsd: readOptionalNumber(process.env.MODEL_INPUT_COST_PER_MILLION),
    outputCostPerMillionUsd: readOptionalNumber(process.env.MODEL_OUTPUT_COST_PER_MILLION),
  };
}

function humanizeToolLabel(toolName: string): string {
  const labels: Record<string, string> = {
    search_restaurants: "Searching matching restaurants",
    get_menu: "Checking menu & dietary safety",
    add_to_cart: "Updating your cart",
    view_cart: "Reviewing your cart total",
    preview_order: "Generating order preview",
    acknowledge_high_value_order: "Recording high-value confirmation",
    place_order: "Placing your order",
    track_order: "Checking live order status",
    cancel_order: "Cancelling your order",
    get_order_history: "Checking order history",
    get_usual_orders: "Finding your usual orders",
  };
  return labels[toolName] ?? `Running ${toolName}`;
}

function summarizeToolOutcome(
  toolName: string,
  isError: boolean,
  data: Record<string, unknown>,
): string {
  if (isError) {
    return typeof data.message === "string" ? data.message : "Tool returned an error.";
  }
  if (toolName === "search_restaurants") {
    const count = typeof data.total === "number" ? data.total : 0;
    return `Found ${count} matching safe restaurant${count === 1 ? "" : "s"}.`;
  }
  if (toolName === "get_menu") {
    const dishes = Array.isArray(data.dishes) ? data.dishes.length : 0;
    return `Returned ${dishes} safe dish${dishes === 1 ? "" : "es"}.`;
  }
  if (toolName === "add_to_cart" || toolName === "view_cart") {
    const count = typeof data.item_count === "number" ? data.item_count : 0;
    const total = typeof data.total === "number" ? data.total : 0;
    return `Cart has ${count} item${count === 1 ? "" : "s"} (₹${total}).`;
  }
  if (toolName === "preview_order") {
    const total = typeof data.total === "number" ? data.total : 0;
    return `Preview ready for ₹${total}. Waiting for explicit confirmation.`;
  }
  if (toolName === "acknowledge_high_value_order") {
    return "High-value approval recorded.";
  }
  if (toolName === "place_order") {
    const num = typeof data.order_number === "string" ? data.order_number : "placed";
    return `Order ${num} placed successfully.`;
  }
  if (toolName === "track_order") {
    const status = typeof data.status === "string" ? data.status : "unknown";
    return `Current order status: ${status}.`;
  }
  if (toolName === "cancel_order") {
    return "Order cancelled.";
  }
  return "Completed.";
}

function parseExplicitBudgetFromMessage(text: string): number | undefined {
  const match = /\b(?:under|below|within|less\s+than|max(?:imum)?|lopu|andar)\s*₹?\s*(\d{2,5})\b/i.exec(text)
    ?? /₹\s*(\d{2,5})\s*(?:ke\s+andar|lopu)/i.exec(text);
  if (!match) {
    return undefined;
  }
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function isTransientGeminiError(error: unknown): {
  retryable: boolean;
  dailyQuotaExhausted: boolean;
  waitMs: number;
} {
  const message = error instanceof Error ? error.message : String(error);
  const dailyQuotaExhausted = /GenerateRequestsPerDay|per day limit|requests per day/i.test(message);
  if (dailyQuotaExhausted) {
    return { retryable: false, dailyQuotaExhausted: true, waitMs: 0 };
  }
  const isRateLimit = /\b429\b|RESOURCE_EXHAUSTED|rate[- ]limit/i.test(message);
  const isUnavailable = /\b503\b|UNAVAILABLE|high demand|overloaded/i.test(message);
  if (!isRateLimit && !isUnavailable) {
    return { retryable: false, dailyQuotaExhausted: false, waitMs: 0 };
  }
  const retryMatch = /retry\s+in\s+(\d+(?:\.\d+)?)s/i.exec(message);
  const seconds = retryMatch
    ? Math.min(65, Math.ceil(Number(retryMatch[1])) + 2)
    : isUnavailable
      ? 6
      : 15;
  return { retryable: true, dailyQuotaExhausted: false, waitMs: seconds * 1000 };
}

async function generateWithRetry(
  genai: GoogleGenAI,
  request: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
  fallbackModels: string[],
  maxRetries = 2,
  deadline?: number,
) {
  const modelsToTry = [request.model, ...fallbackModels];
  let lastError: unknown = null;

  for (let modelIdx = 0; modelIdx < modelsToTry.length; modelIdx++) {
    const activeModel = modelsToTry[modelIdx];
    const hasMoreFallbacks = modelIdx < modelsToTry.length - 1;
    const perModelConfig =
      /gemini-3-flash-preview|gemini-2\.5-flash/i.test(activeModel) && request.config
        ? { ...request.config, thinkingConfig: { thinkingBudget: 0 } }
        : request.config;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await genai.models.generateContent({
          ...request,
          model: activeModel,
          config: perModelConfig,
        });
      } catch (error) {
        lastError = error;
        const transient = isTransientGeminiError(error);
        if (transient.dailyQuotaExhausted) {
          break;
        }
        const message = error instanceof Error ? error.message : String(error);
        const isUnavailable = /\b503\b|UNAVAILABLE|high demand|overloaded/i.test(message);
        if (isUnavailable && hasMoreFallbacks) {
          break;
        }
        if (transient.retryable && attempt < maxRetries) {
          if (deadline && Date.now() + transient.waitMs > deadline) {
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, transient.waitMs));
          continue;
        }
        if (!transient.retryable) {
          break;
        }
      }
    }
  }

  const message = lastError instanceof Error ? lastError.message : String(lastError);
  if (/GenerateRequestsPerDay|RESOURCE_EXHAUSTED|429/i.test(message)) {
    throw new AppError(
      "GEMINI_QUOTA_EXCEEDED",
      "The AI model is temporarily rate-limited or reached its quota. Please try again shortly.",
      429,
    );
  }
  if (/503|UNAVAILABLE|high demand/i.test(message)) {
    throw new AppError(
      "GEMINI_UNAVAILABLE",
      "The AI model is experiencing high demand right now. Please try again in a moment.",
      503,
    );
  }
  throw lastError ?? new AppError("AGENT_RETRY_EXHAUSTED", "AI model request failed after retries.", 502);
}

function compactToolResponseForModel(
  toolName: string,
  data: Record<string, unknown>,
): Record<string, unknown> {
  if (toolName === "search_restaurants" && Array.isArray(data.restaurants)) {
    const restaurants = (data.restaurants as Record<string, unknown>[]).slice(0, 6).map((rest) => ({
      id: rest.id,
      name: rest.name,
      cuisine: rest.cuisine,
      rating: rest.rating,
      is_open_now: rest.is_open_now,
      eta_minutes: rest.eta_minutes,
      min_dish_price: rest.min_dish_price,
      sample_dishes: (Array.isArray(rest.sample_dishes)
        ? (rest.sample_dishes as Record<string, unknown>[])
        : []
      )
        .slice(0, 3)
        .map((dish) => ({
          id: dish.id,
          name: dish.name,
          price: dish.price,
          veg_type: dish.veg_type,
          jain_friendly: dish.jain_friendly,
          spice_level: dish.spice_level,
          allergens: dish.allergens,
          eta_minutes: dish.eta_minutes,
          rating: dish.rating,
        })),
    }));
    return {
      city: data.city,
      effective_diet: data.effective_diet,
      excluded_allergens: data.excluded_allergens,
      total: data.total,
      restaurants,
    };
  }
  if (toolName === "get_menu" && Array.isArray(data.dishes)) {
    return {
      restaurant: data.restaurant,
      effective_diet: data.effective_diet,
      excluded_allergens: data.excluded_allergens,
      filtered_out_count: data.filtered_out_count,
      dishes: (data.dishes as Record<string, unknown>[]).slice(0, 12).map((dish) => ({
        id: dish.id,
        name: dish.name,
        price: dish.price,
        veg_type: dish.veg_type,
        jain_friendly: dish.jain_friendly,
        spice_level: dish.spice_level,
        allergens: dish.allergens,
        eta_minutes: dish.eta_minutes,
        rating: dish.rating,
      })),
    };
  }
  return data;
}

function sanitizeArgsForLog(args: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (/token|secret|password|high_value_confirmation_id/i.test(key)) {
      safe[key] = "[REDACTED]";
      continue;
    }
    safe[key] = value;
  }
  return safe;
}

function updateStateFromToolResult(
  state: ConversationState,
  toolName: string,
  data: Record<string, unknown>,
  cards: AgentRunResult["cards"],
): void {
  if (toolName === "search_restaurants" && Array.isArray(data.restaurants)) {
    const restaurants = data.restaurants as Record<string, unknown>[];
    cards.restaurants = restaurants.slice(0, 6);
    const listed: ConversationListedDish[] = [];
    for (const restaurant of restaurants) {
      const sampleDishes = Array.isArray(restaurant.sample_dishes)
        ? (restaurant.sample_dishes as Record<string, unknown>[])
        : [];
      for (const dish of sampleDishes) {
        if (listed.length >= 15) break;
        listed.push({
          index: listed.length + 1,
          dish_id: String(dish.id ?? ""),
          name: String(dish.name ?? ""),
          restaurant_id: String(dish.restaurant_id ?? restaurant.id ?? ""),
          restaurant_name: String(dish.restaurant_name ?? restaurant.name ?? ""),
          price: Number(dish.price ?? 0),
          veg_type: String(dish.veg_type ?? "veg"),
          jain_friendly: Boolean(dish.jain_friendly),
          spice_level: Number(dish.spice_level ?? 0),
          allergens: Array.isArray(dish.allergens) ? dish.allergens.map(String) : [],
          eta_minutes: Number(dish.eta_minutes ?? 0),
        });
      }
    }
    if (listed.length > 0) {
      state.lastListedDishes = listed;
      state.lastReferencedDish = listed[0];
    }
    if (listed.length > 0) {
      cards.dishes = restaurants
        .flatMap((r) => (Array.isArray(r.sample_dishes) ? (r.sample_dishes as Record<string, unknown>[]) : []))
        .slice(0, 6);
    }
  }

  if (toolName === "get_menu" && Array.isArray(data.dishes)) {
    const restaurant = (data.restaurant ?? {}) as Record<string, unknown>;
    if (restaurant.id) {
      state.activeRestaurant = {
        id: String(restaurant.id),
        name: String(restaurant.name ?? ""),
      };
    }
    const dishes = data.dishes as Record<string, unknown>[];
    cards.dishes = dishes.slice(0, 12);
    state.lastListedDishes = dishes.slice(0, 15).map((dish, idx) => ({
      index: idx + 1,
      dish_id: String(dish.id ?? ""),
      name: String(dish.name ?? ""),
      restaurant_id: String(dish.restaurant_id ?? restaurant.id ?? ""),
      restaurant_name: String(dish.restaurant_name ?? restaurant.name ?? ""),
      price: Number(dish.price ?? 0),
      veg_type: String(dish.veg_type ?? "veg"),
      jain_friendly: Boolean(dish.jain_friendly),
      spice_level: Number(dish.spice_level ?? 0),
      allergens: Array.isArray(dish.allergens) ? dish.allergens.map(String) : [],
      eta_minutes: Number(dish.eta_minutes ?? 0),
    }));
    if (state.lastListedDishes.length > 0) {
      state.lastReferencedDish = state.lastListedDishes[0];
    }
  }

  if (toolName === "add_to_cart" || toolName === "view_cart") {
    cards.cart = data;
    const restaurant = data.restaurant as Record<string, unknown> | null | undefined;
    if (restaurant && restaurant.id) {
      state.activeRestaurant = {
        id: String(restaurant.id),
        name: String(restaurant.name ?? ""),
      };
    } else if (data.item_count === 0) {
      state.activeRestaurant = undefined;
    }
    if (Array.isArray(data.items) && data.items.length > 0) {
      const lastItem = data.items[data.items.length - 1] as Record<string, unknown>;
      state.lastReferencedDish = {
        index: 1,
        dish_id: String(lastItem.dish_id ?? ""),
        name: String(lastItem.name ?? ""),
        restaurant_id: String(restaurant?.id ?? ""),
        restaurant_name: String(restaurant?.name ?? ""),
        price: Number(lastItem.unit_price ?? 0),
        veg_type: String(lastItem.veg_type ?? "veg"),
        jain_friendly: Boolean(lastItem.jain_friendly),
        spice_level: Number(lastItem.spice_level ?? 0),
        allergens: Array.isArray(lastItem.allergens) ? lastItem.allergens.map(String) : [],
        eta_minutes: Number(data.eta_minutes ?? 0),
      };
    }
    if (toolName === "add_to_cart") {
      state.pendingConfirmation = undefined;
    }
  }

  if (toolName === "preview_order" && typeof data.confirmation_id === "string") {
    cards.preview = data;
    const requiresHighValue = Boolean(data.requires_high_value_confirmation);
    state.pendingConfirmation = {
      confirmationId: data.confirmation_id,
      totalInr: Number(data.total ?? 0),
      totalPaise: Number(data.total_paise ?? 0),
      requiresHighValue,
      stage: requiresHighValue ? "AWAITING_HIGH_VALUE" : "AWAITING_CONFIRMATION",
      createdAtTurn: state.turnIndex,
      expiresAt: String(data.expires_at ?? ""),
    };
  }

  if (
    toolName === "acknowledge_high_value_order" &&
    typeof data.high_value_confirmation_id === "string" &&
    state.pendingConfirmation
  ) {
    state.pendingConfirmation.highValueConfirmationId = data.high_value_confirmation_id;
    state.pendingConfirmation.stage = "HIGH_VALUE_READY";
    state.pendingConfirmation.highValueAckAtTurn = state.turnIndex;
  }

  if (toolName === "place_order" && typeof data.id === "string") {
    cards.order = data;
    state.lastOrderId = data.id;
    state.pendingConfirmation = undefined;
    state.activeRestaurant = undefined;
  }

  if (toolName === "track_order" && typeof data.id === "string") {
    cards.order = data;
    state.lastOrderId = data.id;
  }

  if (toolName === "cancel_order" && typeof data.id === "string") {
    cards.order = data;
  }
}

export async function runGenieAgentTurn(params: {
  prisma: PrismaClient;
  agentConfig: AgentConfig;
  userId: string;
  mcpBearerToken: string;
  conversationId?: string;
  userMessage: string;
  language?: LanguagePreference;
  onEvent?: (event: AgentStreamEvent) => void;
}): Promise<AgentRunResult> {
  const { prisma, agentConfig, userId, mcpBearerToken, userMessage, language, onEvent } = params;

  if (!agentConfig.geminiApiKey) {
    throw new AppError(
      "GEMINI_API_KEY_MISSING",
      "AI chat requires a valid GEMINI_API_KEY configured on the server. The Commerce API and MCP server remain fully available.",
      503,
    );
  }

  const user: AuthenticatedUser = await getAuthenticatedUserById(prisma, userId);

  let conversation = params.conversationId
    ? await prisma.conversation.findFirst({
        where: { id: params.conversationId, userId },
      })
    : null;

  if (params.conversationId && !conversation) {
    throw new AppError("CONVERSATION_NOT_FOUND", "Conversation not found.", 404);
  }

  if (!conversation) {
    conversation = await prisma.conversation.create({
      data: {
        userId,
        title: userMessage.trim().slice(0, 60) || "New Genie Chat",
        stateJson: createInitialConversationState() as unknown as object,
      },
    });
  }

  onEvent?.({
    type: "conversation",
    data: { conversationId: conversation.id, title: conversation.title },
  });

  const state = parseConversationState(conversation.stateJson);
  state.turnIndex += 1;
  const extractedBudget = parseExplicitBudgetFromMessage(userMessage);
  if (extractedBudget !== undefined) {
    state.budgetInr = extractedBudget;
  }
  if (language) {
    state.language = language;
  }

  const historyMessages = await prisma.message.findMany({
    where: {
      conversationId: conversation.id,
      role: { in: ["user", "assistant"] },
    },
    orderBy: { createdAt: "desc" },
    take: 16,
  });
  historyMessages.reverse();

  await prisma.message.create({
    data: {
      conversationId: conversation.id,
      role: "user",
      content: userMessage,
    },
  });

  const mcpClient = new TwiggyMcpClient(agentConfig.mcpServerUrl, mcpBearerToken);
  const toolTraces: AgentToolTrace[] = [];
  const cards: AgentRunResult["cards"] = {};
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let finalText = "";
  let previewCalledThisTurn = false;
  let highValueAckCalledThisTurn = false;

  const deadline = Date.now() + agentConfig.timeoutMs;

  try {
    await mcpClient.connect();
    const mcpTools = await mcpClient.listTools();
    const functionDeclarations = mcpToolsToGeminiDeclarations(mcpTools);

    const genai = new GoogleGenAI({ apiKey: agentConfig.geminiApiKey });
    const contents: Content[] = historyMessages.map((msg) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    }));
    contents.push({
      role: "user",
      parts: [{ text: userMessage }],
    });

    const systemInstruction = buildSystemPrompt(user, state, language ?? state.language);

    let toolCallsUsed = 0;
    for (let step = 0; step <= agentConfig.maxToolCalls; step++) {
      if (Date.now() > deadline) {
        throw new AppError("AGENT_TIMEOUT", "AI assistant request timed out. Please try again.", 504);
      }

      const response = await generateWithRetry(
        genai,
        {
          model: agentConfig.geminiModel,
          contents,
          config: {
            systemInstruction,
            temperature: 0.2,
            tools: [{ functionDeclarations }],
          },
        },
        agentConfig.fallbackModels,
        2,
        deadline,
      );

      totalInputTokens += response.usageMetadata?.promptTokenCount ?? 0;
      totalOutputTokens += response.usageMetadata?.candidatesTokenCount ?? 0;

      const candidateContent = response.candidates?.[0]?.content;
      const functionCalls = response.functionCalls ?? [];

      if (functionCalls.length === 0) {
        finalText = response.text?.trim() || "";
        if (!finalText && candidateContent?.parts) {
          finalText = candidateContent.parts
            .map((part) => ("text" in part && typeof part.text === "string" ? part.text : ""))
            .join("")
            .trim();
        }
        break;
      }

      if (toolCallsUsed >= agentConfig.maxToolCalls) {
        finalText =
          "I reached the maximum number of tool calls for this step. Please narrow your request and try again.";
        break;
      }

      if (candidateContent) {
        contents.push(candidateContent);
      }

      const responseParts: Part[] = [];
      for (const call of functionCalls) {
        if (toolCallsUsed >= agentConfig.maxToolCalls) {
          break;
        }
        toolCallsUsed += 1;
        const toolName = call.name ?? "";
        const rawArgs =
          call.args && typeof call.args === "object"
            ? { ...(call.args as Record<string, unknown>) }
            : {};
        delete rawArgs.user_id;
        delete rawArgs.userId;

        const label = humanizeToolLabel(toolName);
        onEvent?.({
          type: "tool_start",
          data: { toolName, label },
        });

        const startedAt = Date.now();
        let outcomeIsError = false;
        let outcomeData: Record<string, unknown> = {};

        const confirmationBlock = enforceAgentConfirmationGate({
          toolName,
          rawArgs,
          userMessage,
          state,
          previewCalledThisTurn,
          highValueAckCalledThisTurn,
        });

        if (confirmationBlock) {
          outcomeIsError = true;
          outcomeData = {
            error: true,
            code: confirmationBlock.code,
            message: confirmationBlock.message,
          };
        } else {
          if (toolName === "place_order" && state.pendingConfirmation) {
            rawArgs.confirmation_id = state.pendingConfirmation.confirmationId;
            if (state.pendingConfirmation.requiresHighValue && state.pendingConfirmation.highValueConfirmationId) {
              rawArgs.high_value_confirmation_id = state.pendingConfirmation.highValueConfirmationId;
            }
          }
          if (toolName === "acknowledge_high_value_order" && state.pendingConfirmation) {
            rawArgs.confirmation_id = state.pendingConfirmation.confirmationId;
          }

          const outcome = await mcpClient.callTool(toolName, rawArgs);
          outcomeIsError = outcome.isError;
          outcomeData = outcome.data;

          if (
            !outcomeIsError &&
            (toolName === "add_to_cart" || toolName === "view_cart") &&
            state.budgetInr !== undefined
          ) {
            const totalRupees = Number(outcomeData.total ?? 0);
            if (totalRupees > state.budgetInr) {
              const maxDishSubtotal = Math.max(0, Math.floor((state.budgetInr - 30) / 1.05));
              outcomeData = {
                ...outcomeData,
                explicit_budget_warning: `EXPLICIT BUDGET EXCEEDED: Final payable total ₹${totalRupees} (including delivery fee and 5% tax) exceeds the user's explicit limit of ₹${state.budgetInr}. Remove this item and choose a dish priced at ₹${maxDishSubtotal} or less.`,
              };
            }
          }

          if (!outcomeIsError) {
            if (toolName === "preview_order") {
              previewCalledThisTurn = true;
            }
            if (toolName === "acknowledge_high_value_order") {
              highValueAckCalledThisTurn = true;
            }
            updateStateFromToolResult(state, toolName, outcomeData, cards);
          }
        }

        const durationMs = Date.now() - startedAt;
        const summary = summarizeToolOutcome(toolName, outcomeIsError, outcomeData);

        await prisma.toolExecution.create({
          data: {
            conversationId: conversation.id,
            toolName,
            argsJson: sanitizeArgsForLog(rawArgs) as object,
            resultJson: outcomeData as object,
            errorText: outcomeIsError ? summary : null,
            status: outcomeIsError ? "error" : "ok",
            durationMs,
          },
        });

        const trace: AgentToolTrace = {
          toolName,
          label,
          args: sanitizeArgsForLog(rawArgs),
          status: outcomeIsError ? "error" : "ok",
          durationMs,
          summary,
          result: toolName === "acknowledge_high_value_order" ? undefined : outcomeData,
        };
        toolTraces.push(trace);

        onEvent?.({
          type: "tool_end",
          data: {
            toolName,
            label,
            status: trace.status,
            durationMs,
            summary,
          },
        });

        responseParts.push({
          functionResponse: {
            name: toolName,
            response: compactToolResponseForModel(toolName, outcomeData),
          },
        });
      }

      contents.push({
        role: "user",
        parts: responseParts,
      });
    }

    if (!finalText) {
      finalText = "I completed your request. Please let me know what you would like to do next.";
    }

    finalText = redactSecrets(finalText);

    const chunkSize = 48;
    for (let index = 0; index < finalText.length; index += chunkSize) {
      onEvent?.({
        type: "text_delta",
        data: { delta: finalText.slice(index, index + chunkSize) },
      });
    }

    if (
      cards.restaurants?.length ||
      cards.dishes?.length ||
      cards.cart ||
      cards.preview ||
      cards.order
    ) {
      onEvent?.({
        type: "cards",
        data: cards as unknown as Record<string, unknown>,
      });
    }

    const costUsd =
      agentConfig.inputCostPerMillionUsd !== null &&
      agentConfig.outputCostPerMillionUsd !== null
        ? Number(
            (
              (totalInputTokens / 1_000_000) * agentConfig.inputCostPerMillionUsd +
              (totalOutputTokens / 1_000_000) * agentConfig.outputCostPerMillionUsd
            ).toFixed(8),
          )
        : null;

    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        role: "assistant",
        content: finalText,
        metadataJson: {
          toolTraces: toolTraces.map((trace) => ({
            toolName: trace.toolName,
            label: trace.label,
            status: trace.status,
            durationMs: trace.durationMs,
            summary: trace.summary,
          })),
          cards,
        } as object,
        promptTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
      },
    });

    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        stateJson: state as unknown as object,
      },
    });

    onEvent?.({
      type: "done",
      data: {
        conversationId: conversation.id,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        costUsd,
      },
    });

    return {
      conversationId: conversation.id,
      message: finalText,
      toolTraces,
      cards,
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      costUsd,
      state,
    };
  } finally {
    await mcpClient.close();
  }
}

function enforceAgentConfirmationGate(params: {
  toolName: string;
  rawArgs: Record<string, unknown>;
  userMessage: string;
  state: ConversationState;
  previewCalledThisTurn: boolean;
  highValueAckCalledThisTurn: boolean;
}): { code: string; message: string } | null {
  const {
    toolName,
    userMessage,
    state,
    previewCalledThisTurn,
    highValueAckCalledThisTurn,
  } = params;

  if (toolName === "acknowledge_high_value_order") {
    const pending = state.pendingConfirmation;
    if (!pending || !pending.requiresHighValue) {
      return {
        code: "NO_HIGH_VALUE_PREVIEW",
        message: "No pending high-value order preview exists. Call preview_order first and wait for user approval.",
      };
    }
    if (previewCalledThisTurn || pending.createdAtTurn >= state.turnIndex) {
      return {
        code: "CONFIRMATION_TURN_REQUIRED",
        message: "You must wait for the user's next message after showing the order preview before acknowledging high-value approval.",
      };
    }
    if (!isExplicitHighValueConfirmation(userMessage) && !isGenuineUserConfirmation(userMessage)) {
      return {
        code: "USER_HIGH_VALUE_APPROVAL_REQUIRED",
        message: "The user has not yet explicitly confirmed the high-value order total. Ask them clearly to confirm the total above ₹2,000.",
      };
    }
    return null;
  }

  if (toolName === "place_order") {
    const pending = state.pendingConfirmation;
    if (!pending) {
      return {
        code: "PREVIEW_REQUIRED",
        message: "No pending order preview exists. Call preview_order first, show the summary, and wait for explicit user confirmation.",
      };
    }
    if (previewCalledThisTurn || pending.createdAtTurn >= state.turnIndex) {
      return {
        code: "CONFIRMATION_TURN_REQUIRED",
        message: "Orders cannot be placed in the same turn as preview_order. Show the preview and wait for the user's next genuine confirmation message.",
      };
    }
    if (pending.requiresHighValue) {
      if (pending.stage !== "HIGH_VALUE_READY" || !pending.highValueConfirmationId) {
        return {
          code: "HIGH_VALUE_SECOND_CONFIRMATION_REQUIRED",
          message: `This order totals ₹${pending.totalInr}, which is above ₹2,000. First obtain the user's explicit high-value approval (via acknowledge_high_value_order) and then ask for a separate final confirmation message.`,
        };
      }
      if (highValueAckCalledThisTurn || (pending.highValueAckAtTurn ?? state.turnIndex) >= state.turnIndex) {
        return {
          code: "FINAL_CONFIRMATION_TURN_REQUIRED",
          message: `High-value approval for ₹${pending.totalInr} is recorded. Now ask the user for one separate final confirmation message before calling place_order.`,
        };
      }
    }
    if (!isGenuineUserConfirmation(userMessage) && !isExplicitHighValueConfirmation(userMessage)) {
      return {
        code: "EXPLICIT_CONFIRMATION_REQUIRED",
        message: "The current user message is not an explicit confirmation to place the order. Ask the user to confirm before calling place_order.",
      };
    }
  }

  return null;
}
