import { loadAgentConfig, runGenieAgentTurn, type AgentConfig } from "@twiggy/agent";
import {
  OrderLifecycleSimulator,
  acknowledgeHighValueOrder,
  authenticateMcpToken,
  authenticateSessionToken,
  cancelOrder,
  checkoutGroupCartToOwnerCart,
  clearCart,
  createAddress,
  createEvalUserAndToken,
  createGroupCart,
  createMcpToken,
  deleteAddress,
  getAuthenticatedUserById,
  getCartView,
  getGroupCartView,
  getOrderById,
  getRestaurantById,
  getRestaurantMenu,
  getSmartRecommendations,
  getUsualOrders,
  joinGroupCart,
  listAddresses,
  listMcpTokens,
  listOrders,
  listUserGroupCarts,
  loadCommerceConfig,
  loginUser,
  logoutSession,
  mutateCart,
  mutateGroupCartItem,
  placeOrder,
  previewOrder,
  registerUser,
  removeCartItemById,
  revokeMcpToken,
  searchDishes,
  searchRestaurants,
  updateAddress,
  updateCartItemQuantityById,
  updateUserProfile,
  type CommerceConfig,
} from "@twiggy/commerce";
import { getPrismaClient, type PrismaClient } from "@twiggy/database";
import { handleStatelessMcpHttpRequest } from "@twiggy/mcp-server";
import {
  AppError,
  CANCELLABLE_ORDER_STATUSES,
  addToCartInputSchema,
  addressSchema,
  cancelOrderInputSchema,
  chatRequestSchema,
  createGroupCartSchema,
  createMcpTokenSchema,
  evalTokenRequestSchema,
  groupCartItemSchema,
  loginSchema,
  placeOrderInputSchema,
  previewOrderInputSchema,
  registerSchema,
  updateProfileSchema,
  type DietPreference,
} from "@twiggy/shared";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";
import {
  SESSION_COOKIE_NAME,
  createAuthMiddleware,
  createMcpAuthMiddleware,
  csrfProtectionMiddleware,
  errorHandlerMiddleware,
  extractBearerToken,
  isOriginAllowed,
  normalizeOrigin,
} from "./middleware.js";

export interface ApiAppDependencies {
  prisma?: PrismaClient;
  commerceConfig?: CommerceConfig;
  agentConfig?: AgentConfig;
  simulator?: OrderLifecycleSimulator;
}

function parseOptionalNumber(raw: unknown): number | undefined {
  if (typeof raw !== "string" || raw.trim() === "") {
    return undefined;
  }
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

function parseStringList(raw: unknown): string[] | undefined {
  if (typeof raw === "string" && raw.trim() !== "") {
    return raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (Array.isArray(raw)) {
    return raw.map(String).map((s) => s.trim()).filter(Boolean);
  }
  return undefined;
}

function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  const isProd = process.env.NODE_ENV === "production";
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: isProd ? "none" : "lax",
    secure: isProd,
    expires: expiresAt,
    path: "/",
  });
}

function clearSessionCookie(res: Response): void {
  const isProd = process.env.NODE_ENV === "production";
  res.clearCookie(SESSION_COOKIE_NAME, {
    path: "/",
    httpOnly: true,
    sameSite: isProd ? "none" : "lax",
    secure: isProd,
  });
}

function collectAllowedOrigins(): string[] {
  const isProd = process.env.NODE_ENV === "production";
  const rawSources = [
    process.env.FRONTEND_URL ?? "",
    process.env.ALLOWED_ORIGINS ?? "",
    process.env.BACKEND_URL ?? "",
    ...(isProd
      ? []
      : [
          "http://localhost:5173",
          "http://127.0.0.1:5173",
          "http://localhost:4173",
          "http://127.0.0.1:4173",
          "http://localhost:5000",
          "http://127.0.0.1:5000",
        ]),
  ];
  const unique = new Set<string>();
  for (const source of rawSources) {
    for (const part of source.split(",")) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      unique.add(cleaned === "*" ? "*" : normalizeOrigin(cleaned));
    }
  }
  return [...unique];
}

export function createApiApp(deps?: ApiAppDependencies): {
  app: Express;
  prisma: PrismaClient;
  commerceConfig: CommerceConfig;
  agentConfig: AgentConfig;
  simulator: OrderLifecycleSimulator;
} {
  const prisma = deps?.prisma ?? getPrismaClient();
  const commerceConfig = deps?.commerceConfig ?? loadCommerceConfig();
  const agentConfig = deps?.agentConfig ?? {
    ...loadAgentConfig(),
    mcpServerUrl:
      process.env.MCP_SERVER_URL?.trim() ||
      (process.env.BACKEND_URL?.trim()
        ? `${process.env.BACKEND_URL.trim().replace(/\/+$/, "")}/mcp`
        : `http://127.0.0.1:${process.env.PORT ?? 5000}/mcp`),
  };
  const simulator = deps?.simulator ?? new OrderLifecycleSimulator(prisma, commerceConfig);

  const allowedOrigins = collectAllowedOrigins();

  const app = express();
  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false,
    }),
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || isOriginAllowed(origin, allowedOrigins)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      allowedHeaders: ["Content-Type", "Authorization", "Accept", "Mcp-Session-Id", "Last-Event-ID"],
      exposedHeaders: ["Mcp-Session-Id"],
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));
  app.use(csrfProtectionMiddleware(allowedOrigins));

  const generalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const evalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use("/api", generalLimiter);

  const requireAuth = createAuthMiddleware(prisma);
  const requireMcpAuth = createMcpAuthMiddleware(prisma);

  app.get("/health", async (_req, res) => {
    let dbStatus = "ok";
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = "error";
    }
    res.status(dbStatus === "ok" ? 200 : 503).json({
      status: dbStatus === "ok" ? "ok" : "degraded",
      service: "twiggy-genie-api",
      database: dbStatus,
      ai_configured: Boolean(agentConfig.geminiApiKey),
      model: agentConfig.geminiModel,
      mcp_endpoint: "/mcp",
      timestamp: new Date().toISOString(),
    });
  });

  app.post("/api/eval/token", evalLimiter, async (req, res) => {
    const parsed = evalTokenRequestSchema.parse(req.body);
    const result = await createEvalUserAndToken(prisma, parsed);
    res.status(201).json({ token: result.token });
  });

  app.post("/api/auth/register", authLimiter, async (req, res) => {
    const parsed = registerSchema.parse(req.body);
    const result = await registerUser(prisma, parsed);
    setSessionCookie(res, result.sessionToken, result.expiresAt);
    res.status(201).json({
      user: result.user,
      token: result.sessionToken,
      expiresAt: result.expiresAt.toISOString(),
    });
  });

  app.post("/api/auth/login", authLimiter, async (req, res) => {
    const parsed = loginSchema.parse(req.body);
    const result = await loginUser(prisma, parsed);
    setSessionCookie(res, result.sessionToken, result.expiresAt);
    res.status(200).json({
      user: result.user,
      token: result.sessionToken,
      expiresAt: result.expiresAt.toISOString(),
    });
  });

  app.post("/api/auth/logout", async (req, res) => {
    const cookieToken =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === "string"
        ? req.cookies[SESSION_COOKIE_NAME]
        : null;
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : null;
    const token = bearer ?? cookieToken;
    if (token) {
      await logoutSession(prisma, token);
    }
    clearSessionCookie(res);
    res.status(200).json({ ok: true });
  });

  app.get("/api/auth/session", async (req, res) => {
    const bearer = extractBearerToken(req);
    if (bearer) {
      const mcpUser = await authenticateMcpToken(prisma, bearer);
      if (mcpUser) {
        res.json({ authenticated: true, user: mcpUser });
        return;
      }
      const sessionUser = await authenticateSessionToken(prisma, bearer);
      if (sessionUser) {
        res.json({ authenticated: true, user: sessionUser });
        return;
      }
    }
    const cookieToken =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === "string"
        ? req.cookies[SESSION_COOKIE_NAME]
        : null;
    if (cookieToken) {
      const sessionUser = await authenticateSessionToken(prisma, cookieToken);
      if (sessionUser) {
        res.json({ authenticated: true, user: sessionUser });
        return;
      }
    }
    res.json({ authenticated: false, user: null });
  });

  app.get("/api/auth/me", requireAuth, async (req, res) => {
    const user = await getAuthenticatedUserById(prisma, req.authUser!.id);
    res.json({ user });
  });

  app.get("/api/profile", requireAuth, async (req, res) => {
    const user = await getAuthenticatedUserById(prisma, req.authUser!.id);
    res.json({ user });
  });

  app.patch("/api/profile", requireAuth, async (req, res) => {
    const parsed = updateProfileSchema.parse(req.body);
    const user = await updateUserProfile(prisma, req.authUser!.id, parsed);
    res.json({ user });
  });

  app.get("/api/addresses", requireAuth, async (req, res) => {
    const addresses = await listAddresses(prisma, req.authUser!.id);
    res.json({ addresses });
  });

  app.post("/api/addresses", requireAuth, async (req, res) => {
    const parsed = addressSchema.parse(req.body);
    const address = await createAddress(prisma, req.authUser!.id, parsed);
    res.status(201).json({ address });
  });

  app.patch("/api/addresses/:id", requireAuth, async (req, res) => {
    const parsed = addressSchema.partial().parse(req.body);
    const address = await updateAddress(prisma, req.authUser!.id, String(req.params.id), parsed);
    res.json({ address });
  });

  app.delete("/api/addresses/:id", requireAuth, async (req, res) => {
    await deleteAddress(prisma, req.authUser!.id, String(req.params.id));
    res.json({ ok: true });
  });

  app.get("/api/restaurants", requireAuth, async (req, res) => {
    const dietRaw = typeof req.query.diet === "string" ? req.query.diet : undefined;
    const result = await searchRestaurants(prisma, commerceConfig, req.authUser!.id, {
      query: typeof req.query.query === "string" ? req.query.query : undefined,
      city: typeof req.query.city === "string" ? req.query.city : undefined,
      cuisine: typeof req.query.cuisine === "string" ? req.query.cuisine : undefined,
      diet: dietRaw as DietPreference | undefined,
      max_price: parseOptionalNumber(req.query.max_price),
      min_price: parseOptionalNumber(req.query.min_price),
      min_rating: parseOptionalNumber(req.query.min_rating),
      max_eta_minutes: parseOptionalNumber(req.query.max_eta_minutes),
      spice_level: parseOptionalNumber(req.query.spice_level),
      exclude_allergens: parseStringList(req.query.exclude_allergens),
      open_only: req.query.open_only === "true",
      sort_by:
        typeof req.query.sort_by === "string"
          ? (req.query.sort_by as "rating" | "price" | "delivery_time" | "distance" | "relevance")
          : undefined,
      limit: parseOptionalNumber(req.query.limit) ?? 20,
      offset: parseOptionalNumber(req.query.offset) ?? 0,
    });
    res.json(result);
  });

  app.get("/api/restaurants/:id", requireAuth, async (req, res) => {
    const restaurant = await getRestaurantById(
      prisma,
      commerceConfig,
      req.authUser!.id,
      String(req.params.id),
    );
    res.json({ restaurant });
  });

  app.get("/api/restaurants/:id/menu", requireAuth, async (req, res) => {
    const dietRaw = typeof req.query.diet === "string" ? req.query.diet : undefined;
    const menu = await getRestaurantMenu(prisma, commerceConfig, req.authUser!.id, {
      restaurant_id: String(req.params.id),
      query: typeof req.query.query === "string" ? req.query.query : undefined,
      diet: dietRaw as DietPreference | undefined,
      max_price: parseOptionalNumber(req.query.max_price),
      min_price: parseOptionalNumber(req.query.min_price),
      spice_level: parseOptionalNumber(req.query.spice_level),
      max_eta_minutes: parseOptionalNumber(req.query.max_eta_minutes),
      exclude_allergens: parseStringList(req.query.exclude_allergens),
      sort_by:
        typeof req.query.sort_by === "string"
          ? (req.query.sort_by as "rating" | "price" | "delivery_time" | "relevance")
          : undefined,
    });
    res.json(menu);
  });

  app.get("/api/dishes/search", requireAuth, async (req, res) => {
    const dietRaw = typeof req.query.diet === "string" ? req.query.diet : undefined;
    const result = await searchDishes(prisma, commerceConfig, req.authUser!.id, {
      query: typeof req.query.query === "string" ? req.query.query : undefined,
      city: typeof req.query.city === "string" ? req.query.city : undefined,
      cuisine: typeof req.query.cuisine === "string" ? req.query.cuisine : undefined,
      diet: dietRaw as DietPreference | undefined,
      max_price: parseOptionalNumber(req.query.max_price),
      min_price: parseOptionalNumber(req.query.min_price),
      max_eta_minutes: parseOptionalNumber(req.query.max_eta_minutes),
      spice_level: parseOptionalNumber(req.query.spice_level),
      exclude_allergens: parseStringList(req.query.exclude_allergens),
      sort_by:
        typeof req.query.sort_by === "string"
          ? (req.query.sort_by as "rating" | "price" | "delivery_time")
          : undefined,
      limit: parseOptionalNumber(req.query.limit) ?? 24,
    });
    res.json(result);
  });

  app.get("/api/recommendations", requireAuth, async (req, res) => {
    const recommendations = await getSmartRecommendations(
      prisma,
      commerceConfig,
      req.authUser!.id,
    );
    res.json(recommendations);
  });

  app.get("/api/cart", requireAuth, async (req, res) => {
    const cart = await getCartView(prisma, commerceConfig, req.authUser!.id);
    res.json(cart);
  });

  app.post("/api/cart/items", requireAuth, async (req, res) => {
    const bodySchema = z.object({
      dish_id: z.string().optional(),
      dishId: z.string().optional(),
      quantity: z.number().int().min(0).max(50).default(1),
      operation: z.enum(["add", "set", "replace", "remove"]).default("add"),
      replace_dish_id: z.string().optional(),
    });
    const raw = bodySchema.parse(req.body);
    const parsed = addToCartInputSchema.parse({
      dish_id: raw.dish_id ?? raw.dishId,
      quantity: raw.quantity,
      operation: raw.operation,
      replace_dish_id: raw.replace_dish_id,
    });
    const cart = await mutateCart(prisma, commerceConfig, req.authUser!.id, parsed);
    res.json(cart);
  });

  app.patch("/api/cart/items/:id", requireAuth, async (req, res) => {
    const parsed = z.object({ quantity: z.number().int().min(0).max(50) }).parse(req.body);
    const cart = await updateCartItemQuantityById(
      prisma,
      commerceConfig,
      req.authUser!.id,
      String(req.params.id),
      parsed.quantity,
    );
    res.json(cart);
  });

  app.delete("/api/cart/items/:id", requireAuth, async (req, res) => {
    const cart = await removeCartItemById(
      prisma,
      commerceConfig,
      req.authUser!.id,
      String(req.params.id),
    );
    res.json(cart);
  });

  app.delete("/api/cart", requireAuth, async (req, res) => {
    const cart = await clearCart(prisma, commerceConfig, req.authUser!.id);
    res.json(cart);
  });

  app.post("/api/orders/preview", requireAuth, async (req, res) => {
    const parsed = previewOrderInputSchema.parse(req.body ?? {});
    const preview = await previewOrder(prisma, commerceConfig, req.authUser!.id, {
      delivery_address: parsed.delivery_address,
    });
    res.json(preview);
  });

  app.post("/api/orders/confirm-high-value", requireAuth, async (req, res) => {
    const parsed = z
      .object({ confirmation_id: z.string().trim().min(8).max(200) })
      .parse(req.body);
    const ack = await acknowledgeHighValueOrder(prisma, req.authUser!.id, parsed.confirmation_id);
    res.json(ack);
  });

  app.post("/api/orders", requireAuth, async (req, res) => {
    const parsed = placeOrderInputSchema.parse(req.body);
    const order = await placeOrder(prisma, commerceConfig, req.authUser!.id, parsed);
    simulator.emitOrderUpdate({
      orderId: order.id,
      userId: req.authUser!.id,
      status: order.status,
      note: "Order placed and sent to restaurant.",
      timestamp: order.created_at,
    });
    res.status(201).json({ order });
  });

  app.get("/api/orders/usual", requireAuth, async (req, res) => {
    const usual = await getUsualOrders(prisma, req.authUser!.id);
    res.json({ usual });
  });

  app.get("/api/orders", requireAuth, async (req, res) => {
    const orders = await listOrders(prisma, req.authUser!.id);
    res.json({ orders });
  });

  app.get("/api/orders/:id", requireAuth, async (req, res) => {
    const order = await getOrderById(prisma, req.authUser!.id, String(req.params.id));
    res.json({ order, cancellable: CANCELLABLE_ORDER_STATUSES.includes(order.status) });
  });

  app.post("/api/orders/:id/cancel", requireAuth, async (req, res) => {
    const reason =
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim()
        : "Cancelled by user";
    const parsed = cancelOrderInputSchema.parse({
      order_id: String(req.params.id),
      reason,
    });
    const order = await cancelOrder(prisma, req.authUser!.id, parsed.order_id, parsed.reason);
    simulator.emitOrderUpdate({
      orderId: order.id,
      userId: req.authUser!.id,
      status: order.status,
      note: `Order cancelled: ${parsed.reason}`,
      timestamp: order.cancelled_at ?? new Date().toISOString(),
    });
    res.json({ order });
  });

  app.get("/api/orders/:id/stream", requireAuth, async (req, res) => {
    const order = await getOrderById(prisma, req.authUser!.id, String(req.params.id));
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const sendEvent = (eventName: string, payload: unknown) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    sendEvent("snapshot", { order });

    const listener = (event: { orderId: string; userId: string; status: string; note: string; timestamp: string }) => {
      if (event.userId !== req.authUser!.id) {
        return;
      }
      sendEvent("status", event);
    };

    simulator.on(`order:${order.id}`, listener);
    const keepAlive = setInterval(() => {
      res.write(":\n\n");
    }, 15000);

    req.on("close", () => {
      clearInterval(keepAlive);
      simulator.off(`order:${order.id}`, listener);
      res.end();
    });
  });

  app.get("/api/conversations", requireAuth, async (req, res) => {
    const conversations = await prisma.conversation.findMany({
      where: { userId: req.authUser!.id },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    res.json({ conversations });
  });

  app.get("/api/conversations/:id", requireAuth, async (req, res) => {
    const conversation = await prisma.conversation.findFirst({
      where: { id: String(req.params.id), userId: req.authUser!.id },
      include: {
        messages: { orderBy: { createdAt: "asc" } },
        toolExecutions: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!conversation) {
      throw new AppError("CONVERSATION_NOT_FOUND", "Conversation not found.", 404);
    }
    res.json({ conversation });
  });

  app.delete("/api/conversations/:id", requireAuth, async (req, res) => {
    const existing = await prisma.conversation.findFirst({
      where: { id: String(req.params.id), userId: req.authUser!.id },
    });
    if (!existing) {
      throw new AppError("CONVERSATION_NOT_FOUND", "Conversation not found.", 404);
    }
    await prisma.conversation.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  });

  app.post("/api/chat", requireAuth, async (req: Request, res: Response) => {
    const parsed = chatRequestSchema.parse(req.body);
    const wantsStream = req.headers.accept?.includes("text/event-stream") || req.query.stream === "true";

    let ephemeralTokenId: string | null = null;
    let mcpToken = req.mcpBearerToken ?? null;
    if (!mcpToken) {
      const minted = await createMcpToken(prisma, req.authUser!.id, "Internal Web Agent Session", 1);
      mcpToken = minted.token;
      ephemeralTokenId = minted.id;
    }

    const cleanupToken = async () => {
      if (ephemeralTokenId) {
        await revokeMcpToken(prisma, req.authUser!.id, ephemeralTokenId).catch(() => undefined);
      }
    };

    if (wantsStream) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();

      const writeEvent = (eventName: string, data: Record<string, unknown>) => {
        if (!res.writableEnded) {
          res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
        }
      };

      try {
        await runGenieAgentTurn({
          prisma,
          agentConfig,
          userId: req.authUser!.id,
          mcpBearerToken: mcpToken,
          conversationId: parsed.conversationId,
          userMessage: parsed.message,
          language: parsed.language,
          onEvent: (event) => writeEvent(event.type, event.data),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Agent request failed.";
        const code = error instanceof AppError ? error.code : "AGENT_ERROR";
        writeEvent("error", { code, message });
      } finally {
        await cleanupToken();
        res.end();
      }
      return;
    }

    try {
      const result = await runGenieAgentTurn({
        prisma,
        agentConfig,
        userId: req.authUser!.id,
        mcpBearerToken: mcpToken,
        conversationId: parsed.conversationId,
        userMessage: parsed.message,
        language: parsed.language,
      });
      res.json(result);
    } finally {
      await cleanupToken();
    }
  });

  app.get("/api/mcp/tokens", requireAuth, async (req, res) => {
    const tokens = await listMcpTokens(prisma, req.authUser!.id);
    res.json({ tokens });
  });

  app.post("/api/mcp/tokens", requireAuth, async (req, res) => {
    const parsed = createMcpTokenSchema.parse(req.body);
    const token = await createMcpToken(prisma, req.authUser!.id, parsed.label, parsed.expiresInDays);
    res.status(201).json({ token });
  });

  app.delete("/api/mcp/tokens/:id", requireAuth, async (req, res) => {
    await revokeMcpToken(prisma, req.authUser!.id, String(req.params.id));
    res.json({ ok: true });
  });

  app.get("/api/group-carts", requireAuth, async (req, res) => {
    const groups = await listUserGroupCarts(prisma, req.authUser!.id);
    res.json({ groups });
  });

  app.post("/api/group-carts", requireAuth, async (req, res) => {
    const parsed = createGroupCartSchema.parse(req.body);
    const group = await createGroupCart(prisma, req.authUser!.id, parsed.name);
    res.status(201).json({ group });
  });

  app.post("/api/group-carts/join", requireAuth, async (req, res) => {
    const parsed = z.object({ inviteCode: z.string().trim().min(4).max(40) }).parse(req.body);
    const group = await joinGroupCart(prisma, req.authUser!.id, parsed.inviteCode);
    res.json({ group });
  });

  app.get("/api/group-carts/:id", requireAuth, async (req, res) => {
    const group = await getGroupCartView(prisma, String(req.params.id), req.authUser!.id, commerceConfig);
    res.json({ group });
  });

  app.post("/api/group-carts/:id/items", requireAuth, async (req, res) => {
    const parsed = groupCartItemSchema.parse(req.body);
    const group = await mutateGroupCartItem(
      prisma,
      String(req.params.id),
      req.authUser!.id,
      parsed.dishId,
      parsed.quantity,
      commerceConfig,
    );
    res.json({ group });
  });

  app.post("/api/group-carts/:id/checkout", requireAuth, async (req, res) => {
    const result = await checkoutGroupCartToOwnerCart(
      prisma,
      commerceConfig,
      String(req.params.id),
      req.authUser!.id,
    );
    res.json(result);
  });

  app.post("/mcp", requireMcpAuth, async (req, res) => {
    await handleStatelessMcpHttpRequest(
      {
        prisma,
        config: commerceConfig,
        userId: req.authUser!.id,
        simulator,
      },
      req,
      res,
      req.body,
    );
  });

  app.get("/mcp", requireMcpAuth, (_req, res) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Stateless Streamable HTTP MCP endpoint accepts POST requests.",
      },
      id: null,
    });
  });

  app.delete("/mcp", requireMcpAuth, (_req, res) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Stateless Streamable HTTP MCP endpoint does not persist server sessions.",
      },
      id: null,
    });
  });

  app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
    if (err instanceof z.ZodError) {
      res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
          details: err.flatten(),
        },
      });
      return;
    }
    errorHandlerMiddleware(err, req, res, next);
  });

  return { app, prisma, commerceConfig, agentConfig, simulator };
}
