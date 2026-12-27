import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  acknowledgeHighValueOrder,
  cancelOrder,
  getOrderById,
  getRestaurantMenu,
  getUsualOrders,
  listOrders,
  mutateCart,
  placeOrder,
  previewOrder,
  searchRestaurants,
  getCartView,
  type CommerceConfig,
  type OrderLifecycleSimulator,
} from "@twiggy/commerce";
import type { PrismaClient } from "@twiggy/database";
import {
  addToCartInputSchema,
  cancelOrderInputSchema,
  getMenuInputSchema,
  placeOrderInputSchema,
  previewOrderInputSchema,
  searchRestaurantsInputSchema,
  toErrorPayload,
  trackOrderInputSchema,
  type DietPreference,
} from "@twiggy/shared";
import { z } from "zod";

export interface McpServerContext {
  prisma: PrismaClient;
  config: CommerceConfig;
  userId: string;
  simulator?: OrderLifecycleSimulator;
}

function buildSuccessResult(payload: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

function buildErrorResult(error: unknown) {
  const payload = toErrorPayload(error);
  const body = {
    error: true,
    code: payload.code,
    message: payload.message,
    details: payload.details ?? null,
  };
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify(body) }],
    structuredContent: body,
  };
}

const dishOutputSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  name: z.string(),
  veg_type: z.string(),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  price_paise: z.number(),
  prep_minutes: z.number(),
  eta_minutes: z.number(),
  rating: z.number(),
  is_available: z.boolean(),
  allergen_info_known: z.boolean(),
});

export function createTwiggyMcpServer(context: McpServerContext): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  const { prisma, config, userId, simulator } = context;

  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants",
      description:
        "Search restaurants and matching safe dishes using city, cuisine, diet, price, rating, delivery ETA, spice level, and excluded allergens. Saved user diet and allergen restrictions are always enforced server-side and cannot be weakened. Raw untrusted restaurant descriptions are intentionally omitted.",
      inputSchema: searchRestaurantsInputSchema.shape,
      outputSchema: {
        city: z.string(),
        effective_diet: z.string(),
        excluded_allergens: z.array(z.string()),
        total: z.number(),
        restaurants: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            city: z.string(),
            cuisine: z.string(),
            rating: z.number(),
            open_hours: z.string(),
            is_open: z.boolean(),
            is_open_now: z.boolean(),
            price_band: z.number(),
            distance_km: z.number(),
            eta_minutes: z.number(),
            min_dish_price: z.number().nullable(),
            matched_dish_count: z.number(),
            sample_dishes: z.array(dishOutputSchema),
          }),
        ),
      },
    },
    async (args) => {
      try {
        const result = await searchRestaurants(prisma, config, userId, {
          ...args,
          diet: args.diet as DietPreference | undefined,
        });
        return buildSuccessResult(result as unknown as Record<string, unknown>);
      } catch (error) {
        return buildErrorResult(error);
      }
    },
  );

  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Fetch the filtered menu for a specific restaurant_id (for example R001). Always enforces the authenticated user's diet and allergen restrictions server-side.",
      inputSchema: getMenuInputSchema.shape,
      outputSchema: {
        restaurant: z.object({
          id: z.string(),
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
          lat: z.number(),
          lng: z.number(),
          rating: z.number(),
          open_hours: z.string(),
          is_open: z.boolean(),
          is_open_now: z.boolean(),
          price_band: z.number(),
          distance_km: z.number(),
          eta_minutes: z.number(),
          availability_reason: z.string().optional(),
        }),
        effective_diet: z.string(),
        excluded_allergens: z.array(z.string()),
        dishes: z.array(dishOutputSchema),
        filtered_out_count: z.number(),
      },
    },
    async (args) => {
      try {
        const result = await getRestaurantMenu(prisma, config, userId, {
          ...args,
          diet: args.diet as DietPreference | undefined,
        });
        return buildSuccessResult(result as unknown as Record<string, unknown>);
      } catch (error) {
        return buildErrorResult(error);
      }
    },
  );

  server.registerTool(
    "add_to_cart",
    {
      title: "Add or Update Cart Item",
      description:
        "Add, update quantity ('set'), replace ('replace'), or remove ('remove') a dish in the authenticated user's cart. Strictly enforces diet, allergens, availability, restaurant open status, and single-restaurant cart rules.",
      inputSchema: addToCartInputSchema.shape,
    },
    async (args) => {
      try {
        const parsed = addToCartInputSchema.parse(args);
        const result = await mutateCart(prisma, config, userId, parsed);
        return buildSuccessResult(result as unknown as Record<string, unknown>);
      } catch (error) {
        return buildErrorResult(error);
      }
    },
  );

  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description:
        "Return the authenticated user's current cart with items, quantities, subtotal, delivery fee, tax, final total, ETA, and budget status.",
      inputSchema: {},
    },
    async () => {
      try {
        const result = await getCartView(prisma, config, userId);
        return buildSuccessResult(result as unknown as Record<string, unknown>);
      } catch (error) {
        return buildErrorResult(error);
      }
    },
  );

  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Validate the cart and generate a single-use, 5-minute expiring confirmation_id bound to the exact cart contents, version, user, total, and address. Must be called and shown to the user before place_order.",
      inputSchema: {
        delivery_address: previewOrderInputSchema.shape.delivery_address,
      },
    },
    async (args) => {
      try {
        const result = await previewOrder(prisma, config, userId, {
          delivery_address: args.delivery_address,
        });
        return buildSuccessResult(result as unknown as Record<string, unknown>);
      } catch (error) {
        return buildErrorResult(error);
      }
    },
  );

  server.registerTool(
    "acknowledge_high_value_order",
    {
      title: "Acknowledge High-Value Order",
      description:
        "Second explicit approval step required for orders exceeding ₹2,000. Only invoke after the user has explicitly confirmed the exact total in a separate message following preview_order.",
      inputSchema: {
        confirmation_id: z.string().trim().min(8).max(200),
      },
    },
    async (args) => {
      try {
        const result = await acknowledgeHighValueOrder(prisma, userId, args.confirmation_id);
        return buildSuccessResult(result as unknown as Record<string, unknown>);
      } catch (error) {
        return buildErrorResult(error);
      }
    },
  );

  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Finalize and place the order using a valid confirmation_id returned by preview_order. Orders above ₹2,000 also require high_value_confirmation_id from the separate second approval step. Never call without explicit user confirmation.",
      inputSchema: placeOrderInputSchema.shape,
    },
    async (args) => {
      try {
        const parsed = placeOrderInputSchema.parse(args);
        const order = await placeOrder(prisma, config, userId, parsed);
        simulator?.emitOrderUpdate({
          orderId: order.id,
          userId,
          status: order.status,
          note: "Order placed and sent to restaurant.",
          timestamp: order.created_at,
        });
        return buildSuccessResult(order as unknown as Record<string, unknown>);
      } catch (error) {
        return buildErrorResult(error);
      }
    },
  );

  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Retrieve the live status, estimated delivery time, items, and status history for an order owned by the authenticated user.",
      inputSchema: trackOrderInputSchema.shape,
    },
    async (args) => {
      try {
        const parsed = trackOrderInputSchema.parse(args);
        const order = await getOrderById(prisma, userId, parsed.order_id);
        return buildSuccessResult(order as unknown as Record<string, unknown>);
      } catch (error) {
        return buildErrorResult(error);
      }
    },
  );

  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel an eligible order owned by the authenticated user (allowed during PLACED or ACCEPTED states).",
      inputSchema: cancelOrderInputSchema.shape,
    },
    async (args) => {
      try {
        const parsed = cancelOrderInputSchema.parse(args);
        const order = await cancelOrder(prisma, userId, parsed.order_id, parsed.reason);
        simulator?.emitOrderUpdate({
          orderId: order.id,
          userId,
          status: order.status,
          note: `Order cancelled: ${parsed.reason}`,
          timestamp: order.cancelled_at ?? new Date().toISOString(),
        });
        return buildSuccessResult(order as unknown as Record<string, unknown>);
      } catch (error) {
        return buildErrorResult(error);
      }
    },
  );

  server.registerTool(
    "get_order_history",
    {
      title: "Get Order History",
      description: "List previous orders belonging to the authenticated user.",
      inputSchema: {},
    },
    async () => {
      try {
        const orders = await listOrders(prisma, userId);
        return buildSuccessResult({ orders });
      } catch (error) {
        return buildErrorResult(error);
      }
    },
  );

  server.registerTool(
    "get_usual_orders",
    {
      title: "Get Usual Orders",
      description: "Return frequently ordered dishes from the authenticated user's order history.",
      inputSchema: {},
    },
    async () => {
      try {
        const usual = await getUsualOrders(prisma, userId);
        return buildSuccessResult({ usual });
      } catch (error) {
        return buildErrorResult(error);
      }
    },
  );

  return server;
}

export async function handleStatelessMcpHttpRequest(
  context: McpServerContext,
  req: Parameters<StreamableHTTPServerTransport["handleRequest"]>[0],
  res: Parameters<StreamableHTTPServerTransport["handleRequest"]>[1],
  parsedBody?: unknown,
): Promise<void> {
  const server = createTwiggyMcpServer(context);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, parsedBody);
}
