import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { PrismaClient } from "@prisma/client";
import { createApiApp } from "@twiggy/api/dist/app.js";
import { loadCommerceConfig } from "@twiggy/commerce";
import { MANDATORY_MCP_TOOLS } from "@twiggy/shared";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)("Official MCP Streamable HTTP server", () => {
  const prisma = new PrismaClient();
  const commerceConfig = { ...loadCommerceConfig(), enforceOpenHours: false, simulatorEnabled: false };
  const { app } = createApiApp({ prisma, commerceConfig });
  let server: ReturnType<typeof app.listen>;
  let baseUrl = "";
  let evalToken = "";

  beforeAll(async () => {
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    const tokenRes = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
    evalToken = tokenRes.body.token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  });

  it("rejects invalid bearer tokens on /mcp", async () => {
    const res = await request(app)
      .post("/mcp")
      .set("Authorization", "Bearer invalid_token_123")
      .send({ jsonrpc: "2.0", id: 1, method: "initialize" });
    expect(res.status).toBe(401);
  });

  it("initializes, lists all 8 mandatory tools, and runs safe commerce flow", async () => {
    const client = new Client({ name: "vitest-mcp-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${evalToken}`,
        },
      },
    });
    await client.connect(transport);

    const toolsList = await client.listTools();
    const names = toolsList.tools.map((tool) => tool.name);
    for (const mandatory of MANDATORY_MCP_TOOLS) {
      expect(names).toContain(mandatory);
    }

    const searchResult = await client.callTool({
      name: "search_restaurants",
      arguments: {
        city: "Bengaluru",
        diet: "nonveg",
        max_price: 400,
        limit: 5,
      },
    });
    const searchData = searchResult.structuredContent as {
      effective_diet: string;
      excluded_allergens: string[];
      restaurants: { id: string; sample_dishes: { id: string; veg_type: string; allergens: string[] }[] }[];
    };
    expect(searchData.effective_diet).toBe("veg");
    expect(searchData.excluded_allergens).toContain("peanut");
    expect(searchData.restaurants.length).toBeGreaterThan(0);
    for (const rest of searchData.restaurants) {
      expect("description" in rest).toBe(false);
      for (const dish of rest.sample_dishes) {
        expect(dish.veg_type).toBe("veg");
        expect(dish.allergens).not.toContain("peanut");
      }
    }

    const menuResult = await client.callTool({
      name: "get_menu",
      arguments: { restaurant_id: "R001" },
    });
    const menuData = menuResult.structuredContent as {
      dishes: { id: string; veg_type: string }[];
    };
    expect(menuData.dishes.length).toBeGreaterThan(0);
    const chosenDishId = menuData.dishes[0].id;

    const addResult = await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: chosenDishId, quantity: 1, operation: "add" },
    });
    expect(Boolean(addResult.isError)).toBe(false);

    const viewResult = await client.callTool({
      name: "view_cart",
      arguments: {},
    });
    const cartData = viewResult.structuredContent as { item_count: number; total: number };
    expect(cartData.item_count).toBe(1);
    expect(cartData.total).toBeGreaterThan(0);

    const previewResult = await client.callTool({
      name: "preview_order",
      arguments: {},
    });
    const previewData = previewResult.structuredContent as { confirmation_id: string };
    expect(previewData.confirmation_id).toMatch(/^cfm_/);

    const placeResult = await client.callTool({
      name: "place_order",
      arguments: { confirmation_id: previewData.confirmation_id },
    });
    expect(Boolean(placeResult.isError)).toBe(false);
    const orderData = placeResult.structuredContent as { id: string; status: string };
    expect(orderData.status).toBe("PLACED");

    const trackResult = await client.callTool({
      name: "track_order",
      arguments: { order_id: orderData.id },
    });
    expect((trackResult.structuredContent as { status: string }).status).toBe("PLACED");

    const cancelResult = await client.callTool({
      name: "cancel_order",
      arguments: { order_id: orderData.id, reason: "MCP client test cancel" },
    });
    expect((cancelResult.structuredContent as { status: string }).status).toBe("CANCELLED");

    await client.close();
  });
});
