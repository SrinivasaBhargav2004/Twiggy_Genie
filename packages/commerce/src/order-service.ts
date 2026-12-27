import type { PrismaClient } from "@twiggy/database";
import {
  checkBudget,
  checkDishAllergens,
  checkDishDiet,
  checkRestaurantAvailability,
  sanitizeRestaurantName,
} from "@twiggy/guardrails";
import {
  AppError,
  CANCELLABLE_ORDER_STATUSES,
  calculateDeliveryEtaMinutes,
  calculateFinancialTotals,
  formatInr,
  paiseToRupees,
  type OrderStatus,
} from "@twiggy/shared";
import { getAuthenticatedUserById } from "./auth-service.js";
import type { CommerceConfig } from "./config.js";
import {
  generateConfirmationToken,
  generateHighValueAckToken,
  generateOrderNumber,
  sha256Hex,
} from "./crypto.js";

export interface CartSnapshotItem {
  dish_id: string;
  dish_name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  quantity: number;
  unit_price_paise: number;
  line_total_paise: number;
  prep_minutes: number;
}

export interface OrderPreviewView {
  confirmation_id: string;
  status: string;
  cart_id: string;
  cart_version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
  };
  items: {
    dish_id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    allergens: string[];
    quantity: number;
    unit_price: number;
    line_total: number;
  }[];
  delivery_address: string;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  total_paise: number;
  eta_minutes: number;
  budget_warning?: string;
  requires_high_value_confirmation: boolean;
  high_value_threshold: number;
  expires_at: string;
}

export interface OrderView {
  id: string;
  order_number: string;
  status: OrderStatus;
  restaurant_id: string;
  restaurant_name: string;
  items: {
    dish_id: string;
    dish_name: string;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    quantity: number;
    unit_price: number;
    line_total: number;
  }[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  total_paise: number;
  eta_minutes: number;
  delivery_address: string;
  cancel_reason: string | null;
  cancelled_at: string | null;
  created_at: string;
  status_history: {
    status: OrderStatus;
    note: string;
    created_at: string;
  }[];
}

function serializeCartSnapshot(items: CartSnapshotItem[]): string {
  return JSON.stringify(
    [...items]
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
      .map((item) => ({
        dish_id: item.dish_id,
        quantity: item.quantity,
        unit_price_paise: item.unit_price_paise,
      })),
  );
}

function mapOrderView(order: {
  id: string;
  orderNumber: string;
  status: string;
  restaurantId: string;
  restaurantName: string;
  subtotalPaise: number;
  deliveryFeePaise: number;
  taxPaise: number;
  totalPaise: number;
  etaMinutes: number;
  deliveryAddress: string;
  cancelReason: string | null;
  cancelledAt: Date | null;
  createdAt: Date;
  items: {
    dishId: string;
    dishName: string;
    vegType: string;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
    quantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
  }[];
  statusHistory: {
    status: string;
    note: string;
    createdAt: Date;
  }[];
}): OrderView {
  return {
    id: order.id,
    order_number: order.orderNumber,
    status: order.status as OrderStatus,
    restaurant_id: order.restaurantId,
    restaurant_name: sanitizeRestaurantName(order.restaurantName),
    items: order.items.map((item) => ({
      dish_id: item.dishId,
      dish_name: item.dishName,
      veg_type: item.vegType,
      jain_friendly: item.jainFriendly,
      spice_level: item.spiceLevel,
      allergens: item.allergens,
      quantity: item.quantity,
      unit_price: paiseToRupees(item.unitPricePaise),
      line_total: paiseToRupees(item.lineTotalPaise),
    })),
    subtotal: paiseToRupees(order.subtotalPaise),
    delivery_fee: paiseToRupees(order.deliveryFeePaise),
    tax: paiseToRupees(order.taxPaise),
    total: paiseToRupees(order.totalPaise),
    total_paise: order.totalPaise,
    eta_minutes: order.etaMinutes,
    delivery_address: order.deliveryAddress,
    cancel_reason: order.cancelReason,
    cancelled_at: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    created_at: order.createdAt.toISOString(),
    status_history: order.statusHistory.map((entry) => ({
      status: entry.status as OrderStatus,
      note: entry.note,
      created_at: entry.createdAt.toISOString(),
    })),
  };
}

export async function previewOrder(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
  input?: { delivery_address?: string },
): Promise<OrderPreviewView> {
  const user = await getAuthenticatedUserById(prisma, userId);
  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: {
      restaurant: true,
      items: {
        include: {
          dish: {
            include: {
              dishAllergens: { include: { allergen: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!cart || !cart.restaurant || cart.items.length === 0) {
    throw new AppError("EMPTY_CART", "Your cart is empty. Add at least one dish before previewing an order.", 400);
  }

  const availability = checkRestaurantAvailability(
    cart.restaurant.isOpen,
    cart.restaurant.openHours,
    { enforceHours: config.enforceOpenHours },
  );
  if (!availability.open) {
    throw new AppError(
      "RESTAURANT_CLOSED",
      availability.reason ?? "Restaurant is currently closed.",
      400,
    );
  }

  const snapshotItems: CartSnapshotItem[] = [];
  for (const item of cart.items) {
    if (!item.dish.isAvailable) {
      throw new AppError(
        "DISH_UNAVAILABLE",
        `Dish '${item.dish.name}' is currently unavailable.`,
        400,
      );
    }
    if (item.dish.restaurantId !== cart.restaurantId) {
      throw new AppError(
        "MULTIPLE_RESTAURANTS",
        "Cart contains dishes from multiple restaurants.",
        409,
      );
    }
    const dietCheck = checkDishDiet(item.dish, user.profile.diet);
    if (!dietCheck.allowed) {
      throw new AppError(
        "DIET_VIOLATION",
        `Dish '${item.dish.name}' violates your diet restriction: ${dietCheck.reason}`,
        400,
      );
    }
    const allergens = item.dish.dishAllergens.map((a) => a.allergen.code).sort();
    const allergenCheck = checkDishAllergens(
      allergens,
      item.dish.allergenInfoKnown,
      user.profile.allergens,
    );
    if (!allergenCheck.safe) {
      throw new AppError(
        "ALLERGEN_VIOLATION",
        `Dish '${item.dish.name}' violates your allergen restriction: ${allergenCheck.reason}`,
        400,
      );
    }
    snapshotItems.push({
      dish_id: item.dish.id,
      dish_name: item.dish.name,
      veg_type: item.dish.vegType,
      jain_friendly: item.dish.jainFriendly,
      spice_level: item.dish.spiceLevel,
      allergens,
      quantity: item.quantity,
      unit_price_paise: item.dish.pricePaise,
      line_total_paise: item.dish.pricePaise * item.quantity,
      prep_minutes: item.dish.prepMinutes,
    });
  }

  const subtotalPaise = snapshotItems.reduce((sum, item) => sum + item.line_total_paise, 0);
  const totals = calculateFinancialTotals(
    subtotalPaise,
    config.deliveryFeePaise,
    config.taxRatePercent,
  );
  const maxPrep = Math.max(...snapshotItems.map((item) => item.prep_minutes));
  const eta = calculateDeliveryEtaMinutes(
    maxPrep,
    cart.restaurant.lat,
    cart.restaurant.lng,
    user.profile.lat,
    user.profile.lng,
    config.deliverySpeedKmph,
  );
  const budgetResult = checkBudget(
    totals.totalPaise,
    user.profile.defaultBudgetPaise,
    null,
    config.highValueThresholdPaise,
  );

  const deliveryAddress = input?.delivery_address?.trim() || user.profile.deliveryAddress;
  const confirmationToken = generateConfirmationToken();
  const expiresAt = new Date(Date.now() + config.confirmationTtlSeconds * 1000);
  const initialStatus = budgetResult.requiresHighValueConfirmation
    ? "AWAITING_HIGH_VALUE"
    : "PENDING";

  const created = await prisma.$transaction(async (tx) => {
    await tx.orderConfirmation.updateMany({
      where: {
        userId,
        status: { in: ["PENDING", "AWAITING_HIGH_VALUE", "HIGH_VALUE_CONFIRMED"] },
      },
      data: { status: "INVALIDATED" },
    });
    return tx.orderConfirmation.create({
      data: {
        token: confirmationToken,
        userId,
        cartId: cart.id,
        cartVersion: cart.version,
        restaurantId: cart.restaurant!.id,
        cartSnapshotJson: snapshotItems as unknown as object,
        profileSnapshotJson: {
          diet: user.profile.diet,
          allergens: user.profile.allergens,
          defaultBudgetPaise: user.profile.defaultBudgetPaise,
        },
        deliveryAddress,
        deliveryLat: user.profile.lat,
        deliveryLng: user.profile.lng,
        subtotalPaise: totals.subtotalPaise,
        deliveryFeePaise: totals.deliveryFeePaise,
        taxPaise: totals.taxPaise,
        totalPaise: totals.totalPaise,
        etaMinutes: eta.etaMinutes,
        requiresHighValueAck: budgetResult.requiresHighValueConfirmation,
        status: initialStatus,
        expiresAt,
      },
    });
  });

  return {
    confirmation_id: created.token,
    status: created.status,
    cart_id: cart.id,
    cart_version: cart.version,
    restaurant: {
      id: cart.restaurant.id,
      name: sanitizeRestaurantName(cart.restaurant.name),
      city: cart.restaurant.city,
    },
    items: snapshotItems.map((item) => ({
      dish_id: item.dish_id,
      name: item.dish_name,
      veg_type: item.veg_type,
      jain_friendly: item.jain_friendly,
      allergens: item.allergens,
      quantity: item.quantity,
      unit_price: paiseToRupees(item.unit_price_paise),
      line_total: paiseToRupees(item.line_total_paise),
    })),
    delivery_address: deliveryAddress,
    subtotal: paiseToRupees(totals.subtotalPaise),
    delivery_fee: paiseToRupees(totals.deliveryFeePaise),
    tax: paiseToRupees(totals.taxPaise),
    total: paiseToRupees(totals.totalPaise),
    total_paise: totals.totalPaise,
    eta_minutes: eta.etaMinutes,
    budget_warning: budgetResult.warning,
    requires_high_value_confirmation: budgetResult.requiresHighValueConfirmation,
    high_value_threshold: paiseToRupees(config.highValueThresholdPaise),
    expires_at: expiresAt.toISOString(),
  };
}

export async function acknowledgeHighValueOrder(
  prisma: PrismaClient,
  userId: string,
  confirmationId: string,
): Promise<{
  confirmation_id: string;
  high_value_confirmation_id: string;
  total: number;
  status: string;
}> {
  const confirmation = await prisma.orderConfirmation.findUnique({
    where: { token: confirmationId },
  });
  if (!confirmation || confirmation.userId !== userId) {
    throw new AppError("CONFIRMATION_NOT_FOUND", "Invalid or unauthorized confirmation ID.", 403);
  }
  if (confirmation.expiresAt.getTime() <= Date.now()) {
    await prisma.orderConfirmation.update({
      where: { id: confirmation.id },
      data: { status: "EXPIRED" },
    });
    throw new AppError("CONFIRMATION_EXPIRED", "Order confirmation has expired. Please preview your order again.", 409);
  }
  if (!confirmation.requiresHighValueAck) {
    throw new AppError("HIGH_VALUE_NOT_REQUIRED", "This order does not require high-value confirmation.", 400);
  }
  if (confirmation.status !== "AWAITING_HIGH_VALUE") {
    throw new AppError(
      "INVALID_CONFIRMATION_STATE",
      `Confirmation is in state '${confirmation.status}' and cannot accept high-value approval.`,
      409,
    );
  }
  const ackToken = generateHighValueAckToken();
  await prisma.orderConfirmation.update({
    where: { id: confirmation.id },
    data: {
      status: "HIGH_VALUE_CONFIRMED",
      highValueAckAt: new Date(),
      highValueAckTokenHash: sha256Hex(ackToken),
    },
  });
  return {
    confirmation_id: confirmation.token,
    high_value_confirmation_id: ackToken,
    total: paiseToRupees(confirmation.totalPaise),
    status: "HIGH_VALUE_CONFIRMED",
  };
}

export async function placeOrder(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
  input: { confirmation_id: string; high_value_confirmation_id?: string },
): Promise<OrderView> {
  if (!input.confirmation_id || input.confirmation_id.trim().length < 8) {
    throw new AppError("CONFIRMATION_REQUIRED", "A valid confirmation_id from preview_order is required.", 400);
  }

  const user = await getAuthenticatedUserById(prisma, userId);

  const createdOrder = await prisma.$transaction(async (tx) => {
    const confirmation = await tx.orderConfirmation.findUnique({
      where: { token: input.confirmation_id.trim() },
    });
    if (!confirmation) {
      throw new AppError("INVALID_CONFIRMATION", "Confirmation ID is invalid.", 400);
    }
    if (confirmation.userId !== userId) {
      throw new AppError("FORBIDDEN_CONFIRMATION", "Confirmation ID does not belong to the authenticated user.", 403);
    }
    if (confirmation.status === "CONSUMED" || confirmation.consumedAt) {
      throw new AppError("CONFIRMATION_REUSED", "This confirmation ID has already been used.", 409);
    }
    if (confirmation.status === "INVALIDATED") {
      throw new AppError("CONFIRMATION_INVALIDATED", "This confirmation ID was invalidated because your cart or profile changed.", 409);
    }
    if (confirmation.expiresAt.getTime() <= Date.now() || confirmation.status === "EXPIRED") {
      await tx.orderConfirmation.update({
        where: { id: confirmation.id },
        data: { status: "EXPIRED" },
      });
      throw new AppError("CONFIRMATION_EXPIRED", "Order confirmation expired. Please call preview_order again.", 409);
    }

    if (confirmation.requiresHighValueAck) {
      if (
        confirmation.status !== "HIGH_VALUE_CONFIRMED" ||
        !confirmation.highValueAckAt ||
        !confirmation.highValueAckTokenHash
      ) {
        throw new AppError(
          "HIGH_VALUE_CONFIRMATION_REQUIRED",
          `Order total ${formatInr(confirmation.totalPaise)} exceeds ${formatInr(config.highValueThresholdPaise)} and requires a separate explicit high-value confirmation step before placing.`,
          409,
          {
            total: paiseToRupees(confirmation.totalPaise),
            high_value_threshold: paiseToRupees(config.highValueThresholdPaise),
            confirmation_id: confirmation.token,
          },
        );
      }
      if (
        !input.high_value_confirmation_id ||
        sha256Hex(input.high_value_confirmation_id.trim()) !== confirmation.highValueAckTokenHash
      ) {
        throw new AppError(
          "INVALID_HIGH_VALUE_TOKEN",
          "A valid high_value_confirmation_id from the second explicit user approval step is required.",
          403,
        );
      }
    } else if (confirmation.status !== "PENDING") {
      throw new AppError("INVALID_CONFIRMATION_STATE", `Confirmation cannot be consumed in state '${confirmation.status}'.`, 409);
    }

    const cart = await tx.cart.findUnique({
      where: { id: confirmation.cartId },
      include: {
        restaurant: true,
        items: {
          include: {
            dish: {
              include: {
                dishAllergens: { include: { allergen: true } },
              },
            },
          },
        },
      },
    });
    if (!cart || cart.userId !== userId || !cart.restaurant || cart.items.length === 0) {
      throw new AppError("STALE_CONFIRMATION", "Cart is empty or no longer matches the confirmation.", 409);
    }
    if (cart.version !== confirmation.cartVersion || cart.restaurantId !== confirmation.restaurantId) {
      await tx.orderConfirmation.update({
        where: { id: confirmation.id },
        data: { status: "INVALIDATED" },
      });
      throw new AppError("STALE_CONFIRMATION", "Cart changed after preview_order. Please preview the order again.", 409);
    }

    const availability = checkRestaurantAvailability(
      cart.restaurant.isOpen,
      cart.restaurant.openHours,
      { enforceHours: config.enforceOpenHours },
    );
    if (!availability.open) {
      throw new AppError(
        "RESTAURANT_CLOSED",
        availability.reason ?? "Restaurant is closed.",
        400,
      );
    }

    const snapshotItems = confirmation.cartSnapshotJson as unknown as CartSnapshotItem[];
    const currentSnapshotItems: CartSnapshotItem[] = [];
    for (const item of cart.items) {
      if (!item.dish.isAvailable) {
        throw new AppError("DISH_UNAVAILABLE", `Dish '${item.dish.name}' is currently unavailable.`, 400);
      }
      const dietCheck = checkDishDiet(item.dish, user.profile.diet);
      if (!dietCheck.allowed) {
        throw new AppError("DIET_VIOLATION", `Dish '${item.dish.name}' violates your diet: ${dietCheck.reason}`, 400);
      }
      const allergens = item.dish.dishAllergens.map((a) => a.allergen.code).sort();
      const allergenCheck = checkDishAllergens(
        allergens,
        item.dish.allergenInfoKnown,
        user.profile.allergens,
      );
      if (!allergenCheck.safe) {
        throw new AppError("ALLERGEN_VIOLATION", `Dish '${item.dish.name}' violates your allergen restriction: ${allergenCheck.reason}`, 400);
      }
      currentSnapshotItems.push({
        dish_id: item.dish.id,
        dish_name: item.dish.name,
        veg_type: item.dish.vegType,
        jain_friendly: item.dish.jainFriendly,
        spice_level: item.dish.spiceLevel,
        allergens,
        quantity: item.quantity,
        unit_price_paise: item.dish.pricePaise,
        line_total_paise: item.dish.pricePaise * item.quantity,
        prep_minutes: item.dish.prepMinutes,
      });
    }

    if (serializeCartSnapshot(currentSnapshotItems) !== serializeCartSnapshot(snapshotItems)) {
      await tx.orderConfirmation.update({
        where: { id: confirmation.id },
        data: { status: "INVALIDATED" },
      });
      throw new AppError("CART_MISMATCH", "Cart contents or prices changed after preview. Please preview again.", 409);
    }

    const currentSubtotal = currentSnapshotItems.reduce((sum, item) => sum + item.line_total_paise, 0);
    const currentTotals = calculateFinancialTotals(
      currentSubtotal,
      config.deliveryFeePaise,
      config.taxRatePercent,
    );
    if (currentTotals.totalPaise !== confirmation.totalPaise) {
      await tx.orderConfirmation.update({
        where: { id: confirmation.id },
        data: { status: "INVALIDATED" },
      });
      throw new AppError("TOTAL_MISMATCH", "Calculated order total changed after preview. Please preview again.", 409);
    }

    const claim = await tx.orderConfirmation.updateMany({
      where: {
        id: confirmation.id,
        consumedAt: null,
        status: confirmation.requiresHighValueAck ? "HIGH_VALUE_CONFIRMED" : "PENDING",
      },
      data: {
        status: "CONSUMED",
        consumedAt: new Date(),
      },
    });
    if (claim.count !== 1) {
      throw new AppError("CONFIRMATION_REUSED", "Confirmation has already been consumed by a concurrent request.", 409);
    }

    const nextStatusAt = config.simulatorEnabled
      ? new Date(Date.now() + config.simulatorAcceptedSeconds * 1000)
      : null;

    const order = await tx.order.create({
      data: {
        orderNumber: generateOrderNumber(),
        userId,
        restaurantId: cart.restaurant.id,
        restaurantName: sanitizeRestaurantName(cart.restaurant.name),
        confirmationId: confirmation.id,
        status: "PLACED",
        subtotalPaise: currentTotals.subtotalPaise,
        deliveryFeePaise: currentTotals.deliveryFeePaise,
        taxPaise: currentTotals.taxPaise,
        totalPaise: currentTotals.totalPaise,
        etaMinutes: confirmation.etaMinutes,
        deliveryAddress: confirmation.deliveryAddress,
        deliveryLat: confirmation.deliveryLat,
        deliveryLng: confirmation.deliveryLng,
        nextStatusAt,
        simulatorStep: 0,
        items: {
          create: currentSnapshotItems.map((item) => ({
            dishId: item.dish_id,
            dishName: item.dish_name,
            vegType: item.veg_type as "veg" | "egg" | "nonveg",
            jainFriendly: item.jain_friendly,
            spiceLevel: item.spice_level,
            allergens: item.allergens,
            quantity: item.quantity,
            unitPricePaise: item.unit_price_paise,
            lineTotalPaise: item.line_total_paise,
          })),
        },
        statusHistory: {
          create: {
            status: "PLACED",
            note: "Order placed and sent to restaurant.",
          },
        },
      },
      include: {
        items: true,
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
    });

    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({
      where: { id: cart.id },
      data: { restaurantId: null, version: { increment: 1 } },
    });

    return order;
  });

  return mapOrderView(createdOrder);
}

export async function listOrders(prisma: PrismaClient, userId: string): Promise<OrderView[]> {
  const orders = await prisma.order.findMany({
    where: { userId },
    include: {
      items: true,
      statusHistory: { orderBy: { createdAt: "asc" } },
    },
    orderBy: { createdAt: "desc" },
  });
  return orders.map(mapOrderView);
}

export async function getOrderById(
  prisma: PrismaClient,
  userId: string,
  orderId: string,
): Promise<OrderView> {
  const order = await prisma.order.findFirst({
    where: {
      userId,
      OR: [{ id: orderId }, { orderNumber: orderId }],
    },
    include: {
      items: true,
      statusHistory: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!order) {
    throw new AppError("ORDER_NOT_FOUND", "Order not found.", 404);
  }
  return mapOrderView(order);
}

export async function cancelOrder(
  prisma: PrismaClient,
  userId: string,
  orderId: string,
  reason: string,
): Promise<OrderView> {
  const updated = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: {
        userId,
        OR: [{ id: orderId }, { orderNumber: orderId }],
      },
    });
    if (!order) {
      throw new AppError("ORDER_NOT_FOUND", "Order not found.", 404);
    }
    if (!CANCELLABLE_ORDER_STATUSES.includes(order.status as OrderStatus)) {
      throw new AppError(
        "CANNOT_CANCEL_ORDER",
        `Orders in status '${order.status}' can no longer be cancelled.`,
        409,
      );
    }
    const cancelledAt = new Date();
    const cleanReason = reason.trim().slice(0, 300) || "Cancelled by user";
    await tx.order.update({
      where: { id: order.id },
      data: {
        status: "CANCELLED",
        cancelReason: cleanReason,
        cancelledAt,
        nextStatusAt: null,
      },
    });
    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        status: "CANCELLED",
        note: `Order cancelled: ${cleanReason}`,
      },
    });
    return tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        items: true,
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
    });
  });

  return mapOrderView(updated);
}

export async function getUsualOrders(prisma: PrismaClient, userId: string) {
  const orders = await prisma.order.findMany({
    where: {
      userId,
      status: { not: "CANCELLED" },
    },
    include: { items: true },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const frequency = new Map<
    string,
    { dish_id: string; dish_name: string; restaurant_id: string; restaurant_name: string; count: number; last_order_at: string }
  >();
  for (const order of orders) {
    for (const item of order.items) {
      const existing = frequency.get(item.dishId);
      if (existing) {
        existing.count += item.quantity;
      } else {
        frequency.set(item.dishId, {
          dish_id: item.dishId,
          dish_name: item.dishName,
          restaurant_id: order.restaurantId,
          restaurant_name: sanitizeRestaurantName(order.restaurantName),
          count: item.quantity,
          last_order_at: order.createdAt.toISOString(),
        });
      }
    }
  }
  return [...frequency.values()].sort((a, b) => b.count - a.count).slice(0, 6);
}
