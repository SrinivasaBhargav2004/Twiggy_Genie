import { PrismaClient } from "@prisma/client";
import { createApiApp } from "@twiggy/api/dist/app.js";
import { loadCommerceConfig } from "@twiggy/commerce";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)("Twiggy Commerce API integration & security", () => {
  const prisma = new PrismaClient();
  const commerceConfig = {
    ...loadCommerceConfig(),
    enforceOpenHours: false,
    simulatorEnabled: true,
    simulatorAcceptedSeconds: 1,
    simulatorPreparingSeconds: 2,
    simulatorOutForDeliverySeconds: 3,
    simulatorDeliveredSeconds: 4,
  };
  const { app, simulator } = createApiApp({ prisma, commerceConfig });

  let userAToken = "";
  let userBToken = "";
  let vegDishId = "";
  let nonvegDishId = "";
  let peanutDishId = "";
  let jainDishId = "";
  let nonJainDishId = "";
  let closedDishId = "";
  let expensiveVegDishId = "";

  beforeAll(async () => {
    const [vegDish, nonvegDish, peanutDish, jainDish, nonJainDish, closedDish, expensiveDish] =
      await Promise.all([
        prisma.dish.findFirstOrThrow({
          where: { vegType: "veg", restaurant: { isOpen: true }, dishAllergens: { none: {} } },
        }),
        prisma.dish.findFirstOrThrow({
          where: { vegType: "nonveg", restaurant: { isOpen: true } },
        }),
        prisma.dish.findFirstOrThrow({
          where: {
            vegType: "veg",
            restaurant: { isOpen: true },
            dishAllergens: { some: { allergen: { code: "peanut" } } },
          },
        }),
        prisma.dish.findFirstOrThrow({
          where: { vegType: "veg", jainFriendly: true, restaurant: { isOpen: true } },
        }),
        prisma.dish.findFirstOrThrow({
          where: { vegType: "veg", jainFriendly: false, restaurant: { isOpen: true } },
        }),
        prisma.dish.findFirstOrThrow({
          where: { vegType: "veg", restaurant: { isOpen: false } },
        }),
        prisma.dish.findFirstOrThrow({
          where: {
            vegType: "veg",
            pricePaise: { gte: 25000 },
            restaurant: { isOpen: true },
            dishAllergens: { none: {} },
          },
        }),
      ]);
    vegDishId = vegDish.id;
    nonvegDishId = nonvegDish.id;
    peanutDishId = peanutDish.id;
    jainDishId = jainDish.id;
    nonJainDishId = nonJainDish.id;
    closedDishId = closedDish.id;
    expensiveVegDishId = expensiveDish.id;
  });

  afterAll(async () => {
    simulator.stop();
    await prisma.$disconnect();
  });

  it("registers, logs in, and rejects invalid credentials", async () => {
    const email = `test-${Date.now()}@example.com`;
    const reg = await request(app).post("/api/auth/register").send({
      fullName: "Test User A",
      email,
      password: "StrongPassword123!",
      city: "Bengaluru",
      diet: "veg",
      allergens: ["peanuts"],
      budget: 500,
    });
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTruthy();
    userAToken = reg.body.token;

    const badLogin = await request(app).post("/api/auth/login").send({
      email,
      password: "WrongPassword!",
    });
    expect(badLogin.status).toBe(401);

    const login = await request(app).post("/api/auth/login").send({
      email,
      password: "StrongPassword123!",
    });
    expect(login.status).toBe(200);
    userAToken = login.body.token;

    const evalRes = await request(app).post("/api/eval/token").send({
      diet: "jain",
      allergens: [],
      city: "Hyderabad",
      budget: 400,
    });
    expect(evalRes.status).toBe(201);
    expect(evalRes.body.token).toBeTruthy();
    userBToken = evalRes.body.token;
  });

  it("blocks dietary, allergen, and closed-restaurant additions", async () => {
    const nonvegAttempt = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({ dish_id: nonvegDishId, quantity: 1 });
    expect(nonvegAttempt.status).toBe(400);

    const peanutAttempt = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({ dish_id: peanutDishId, quantity: 1 });
    expect(peanutAttempt.status).toBe(400);

    const nonJainAttempt = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${userBToken}`)
      .send({ dish_id: nonJainDishId, quantity: 1 });
    expect(nonJainAttempt.status).toBe(400);

    const closedAttempt = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({ dish_id: closedDishId, quantity: 1 });
    expect(closedAttempt.status).toBe(400);

    const jainOk = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${userBToken}`)
      .send({ dish_id: jainDishId, quantity: 1 });
    expect(jainOk.status).toBe(200);
  });

  it("enforces single-use, user-bound, cart-versioned, and concurrent confirmation security", async () => {
    await request(app).delete("/api/cart").set("Authorization", `Bearer ${userAToken}`);
    const add = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({ dish_id: vegDishId, quantity: 1 });
    expect(add.status).toBe(200);

    const noConfirm = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({});
    expect(noConfirm.status).toBe(400);

    const preview1 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({});
    expect(preview1.status).toBe(200);
    const confirmationId = preview1.body.confirmation_id;

    const crossUserPlace = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userBToken}`)
      .send({ confirmation_id: confirmationId });
    expect(crossUserPlace.status).toBe(403);

    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({ dish_id: vegDishId, quantity: 2, operation: "set" });

    const staleAttempt = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({ confirmation_id: confirmationId });
    expect(staleAttempt.status).toBe(409);

    const preview2 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({});
    const validId = preview2.body.confirmation_id;

    const [first, second] = await Promise.all([
      request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${userAToken}`)
        .send({ confirmation_id: validId }),
      request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${userAToken}`)
        .send({ confirmation_id: validId }),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);

    const placedOrder = first.status === 201 ? first.body.order : second.body.order;

    const crossTrack = await request(app)
      .get(`/api/orders/${placedOrder.id}`)
      .set("Authorization", `Bearer ${userBToken}`);
    expect(crossTrack.status).toBe(404);

    const crossCancel = await request(app)
      .post(`/api/orders/${placedOrder.id}/cancel`)
      .set("Authorization", `Bearer ${userBToken}`)
      .send({ reason: "hijack" });
    expect(crossCancel.status).toBe(404);

    const cancelRes = await request(app)
      .post(`/api/orders/${placedOrder.id}/cancel`)
      .set("Authorization", `Bearer ${userAToken}`)
      .send({ reason: "Changed mind" });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.order.status).toBe("CANCELLED");
  });

  it("enforces two-step confirmation for high-value orders above ₹2,000", async () => {
    await request(app).delete("/api/cart").set("Authorization", `Bearer ${userAToken}`);
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({ dish_id: expensiveVegDishId, quantity: 10, operation: "set" });

    const preview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({});
    expect(preview.status).toBe(200);
    expect(preview.body.requires_high_value_confirmation).toBe(true);

    const bypass = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({ confirmation_id: preview.body.confirmation_id });
    expect(bypass.status).toBe(409);

    const ack = await request(app)
      .post("/api/orders/confirm-high-value")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({ confirmation_id: preview.body.confirmation_id });
    expect(ack.status).toBe(200);
    expect(ack.body.high_value_confirmation_id).toBeTruthy();

    const finalPlace = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({
        confirmation_id: preview.body.confirmation_id,
        high_value_confirmation_id: ack.body.high_value_confirmation_id,
      });
    expect(finalPlace.status).toBe(201);
  });

  it("invalidates confirmation on profile restriction change and enforces group cart permissions", async () => {
    const evalRes = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });
    const tok = evalRes.body.token;
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${tok}`)
      .send({ dish_id: vegDishId, quantity: 1 });
    const preview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${tok}`)
      .send({});
    await request(app)
      .patch("/api/profile")
      .set("Authorization", `Bearer ${tok}`)
      .send({ allergens: ["soy"] });
    const afterProfileChange = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${tok}`)
      .send({ confirmation_id: preview.body.confirmation_id });
    expect(afterProfileChange.status).toBe(409);

    const groupCreate = await request(app)
      .post("/api/group-carts")
      .set("Authorization", `Bearer ${userAToken}`)
      .send({ name: "Team Lunch" });
    expect(groupCreate.status).toBe(201);
    const groupId = groupCreate.body.group.id;
    const inviteCode = groupCreate.body.group.inviteCode;

    await request(app)
      .post("/api/group-carts/join")
      .set("Authorization", `Bearer ${userBToken}`)
      .send({ inviteCode });

    const nonOwnerCheckout = await request(app)
      .post(`/api/group-carts/${groupId}/checkout`)
      .set("Authorization", `Bearer ${userBToken}`);
    expect(nonOwnerCheckout.status).toBe(403);
  });
});
