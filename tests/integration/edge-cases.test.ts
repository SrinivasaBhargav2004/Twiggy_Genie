import type { AddressInfo } from "node:net";
import { PrismaClient } from "@prisma/client";
import { createApiApp } from "@twiggy/api/dist/app.js";
import { loadCommerceConfig } from "@twiggy/commerce";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)("Standalone integration edge cases", () => {
  const prisma = new PrismaClient();
  const commerceConfig = {
    ...loadCommerceConfig(),
    enforceOpenHours: false,
    simulatorEnabled: true,
    simulatorAcceptedSeconds: 10,
    simulatorPreparingSeconds: 20,
    simulatorOutForDeliverySeconds: 30,
    simulatorDeliveredSeconds: 40,
  };
  const { app, simulator } = createApiApp({
    prisma,
    commerceConfig,
    agentConfig: {
      geminiApiKey: "",
      geminiModel: "gemini-3.5-flash",
      fallbackModels: [],
      mcpServerUrl: "http://127.0.0.1:5000/mcp",
      maxToolCalls: 5,
      timeoutMs: 5000,
      inputCostPerMillionUsd: null,
      outputCostPerMillionUsd: null,
    },
  });

  let server: ReturnType<typeof app.listen>;
  let baseUrl = "";
  let tokenA = "";
  let tokenB = "";
  let userAId = "";
  let dishOneId = "";
  let dishTwoId = "";
  let unavailableDishId = "";

  beforeAll(async () => {
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const resA = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 300,
    });
    tokenA = resA.body.token;
    const meA = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${tokenA}`);
    userAId = meA.body.user.id;

    const resB = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });
    tokenB = resB.body.token;

    const restaurant = await prisma.restaurant.findFirstOrThrow({
      where: {
        isOpen: true,
        city: "Bengaluru",
        dishes: { some: { vegType: "veg" } },
      },
      include: {
        dishes: { where: { vegType: "veg" }, take: 3 },
      },
    });
    dishOneId = restaurant.dishes[0].id;
    dishTwoId = restaurant.dishes[1].id;
    unavailableDishId = restaurant.dishes[2].id;
  });

  afterAll(async () => {
    simulator.stop();
    if (unavailableDishId) {
      await prisma.dish.update({ where: { id: unavailableDishId }, data: { isAvailable: true } });
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  });

  it("returns 503 GEMINI_API_KEY_MISSING on /api/chat when Gemini key is absent", async () => {
    const res = await request(app)
      .post("/api/chat")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ message: "Show veg biryani" });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("GEMINI_API_KEY_MISSING");
  });

  it("rejects expired and reused confirmation IDs", async () => {
    await request(app).delete("/api/cart").set("Authorization", `Bearer ${tokenA}`);
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ dish_id: dishOneId, quantity: 1 });

    const preview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({});
    const expiredToken = preview.body.confirmation_id;

    await prisma.orderConfirmation.update({
      where: { token: expiredToken },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const expiredPlace = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ confirmation_id: expiredToken });
    expect(expiredPlace.status).toBe(409);
    expect(expiredPlace.body.error.code).toBe("CONFIRMATION_EXPIRED");

    const freshPreview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({});
    const placed = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ confirmation_id: freshPreview.body.confirmation_id });
    expect(placed.status).toBe(201);

    const reused = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ confirmation_id: freshPreview.body.confirmation_id });
    expect(reused.status).toBe(409);
    expect(reused.body.error.code).toBe("CONFIRMATION_REUSED");
  });

  it("rejects unavailable dishes on add and on preview after becoming unavailable", async () => {
    await request(app).delete("/api/cart").set("Authorization", `Bearer ${tokenA}`);
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ dish_id: unavailableDishId, quantity: 1 });

    await prisma.dish.update({ where: { id: unavailableDishId }, data: { isAvailable: false } });
    try {
      const previewBlocked = await request(app)
        .post("/api/orders/preview")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({});
      expect(previewBlocked.status).toBe(400);
      expect(previewBlocked.body.error.code).toBe("DISH_UNAVAILABLE");

      await request(app).delete("/api/cart").set("Authorization", `Bearer ${tokenA}`);
      const addBlocked = await request(app)
        .post("/api/cart/items")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ dish_id: unavailableDishId, quantity: 1 });
      expect(addBlocked.status).toBe(400);
      expect(addBlocked.body.error.code).toBe("DISH_UNAVAILABLE");
    } finally {
      await prisma.dish.update({ where: { id: unavailableDishId }, data: { isAvailable: true } });
    }
  });

  it("supports dish replacement and invalidates previous confirmation", async () => {
    await request(app).delete("/api/cart").set("Authorization", `Bearer ${tokenA}`);
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ dish_id: dishOneId, quantity: 1 });

    const preview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({});

    const replaced = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        dish_id: dishTwoId,
        quantity: 2,
        operation: "replace",
        replace_dish_id: dishOneId,
      });
    expect(replaced.status).toBe(200);
    expect(replaced.body.items).toHaveLength(1);
    expect(replaced.body.items[0].dish_id).toBe(dishTwoId);
    expect(replaced.body.items[0].quantity).toBe(2);

    const stale = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ confirmation_id: preview.body.confirmation_id });
    expect(stale.status).toBe(409);
  });

  it("advances order lifecycle persistently, blocks late cancel, and streams SSE updates", async () => {
    await request(app).delete("/api/cart").set("Authorization", `Bearer ${tokenA}`);
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ dish_id: dishOneId, quantity: 1 });
    const preview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({});
    const placed = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ confirmation_id: preview.body.confirmation_id });
    const orderId = placed.body.order.id;

    const controller = new AbortController();
    const sseRes = await fetch(`${baseUrl}/api/orders/${orderId}/stream`, {
      headers: {
        Authorization: `Bearer ${tokenA}`,
        Accept: "text/event-stream",
      },
      signal: controller.signal,
    });
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get("content-type")).toContain("text/event-stream");
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    const firstChunk = decoder.decode((await reader.read()).value);
    expect(firstChunk).toContain("event: snapshot");

    const nowPlus = (seconds: number) => new Date(Date.now() + seconds * 1000);
    await simulator.tick(nowPlus(15));
    const statusChunk = decoder.decode((await reader.read()).value);
    expect(statusChunk).toContain("event: status");
    expect(statusChunk).toContain("ACCEPTED");
    controller.abort();

    await simulator.tick(nowPlus(40));
    await simulator.tick(nowPlus(70));
    await simulator.tick(nowPlus(110));

    const tracked = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect(tracked.body.order.status).toBe("DELIVERED");
    expect(tracked.body.order.status_history.length).toBeGreaterThanOrEqual(5);

    const lateCancel = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ reason: "too late" });
    expect(lateCancel.status).toBe(409);
  });

  it("prevents cancelled orders from progressing and isolates conversations across users", async () => {
    await request(app).delete("/api/cart").set("Authorization", `Bearer ${tokenA}`);
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ dish_id: dishOneId, quantity: 1 });
    const preview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({});
    const placed = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ confirmation_id: preview.body.confirmation_id });
    const orderId = placed.body.order.id;

    await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ reason: "stop" });
    await simulator.tick(new Date(Date.now() + 600_000));
    const afterTick = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect(afterTick.body.order.status).toBe("CANCELLED");

    const conv = await prisma.conversation.create({
      data: { userId: userAId, title: "Private Chat" },
    });
    const crossRead = await request(app)
      .get(`/api/conversations/${conv.id}`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect(crossRead.status).toBe(404);
    const crossDelete = await request(app)
      .delete(`/api/conversations/${conv.id}`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect(crossDelete.status).toBe(404);
  });
});
