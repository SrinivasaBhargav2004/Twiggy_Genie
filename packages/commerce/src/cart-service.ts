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
  calculateDeliveryEtaMinutes,
  calculateFinancialTotals,
  paiseToRupees,
} from "@twiggy/shared";
import { getAuthenticatedUserById } from "./auth-service.js";
import type { CommerceConfig } from "./config.js";

export interface CartItemView {
  id: string;
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  quantity: number;
  unit_price_paise: number;
  unit_price: number;
  line_total_paise: number;
  line_total: number;
}

export interface CartView {
  cart_id: string;
  cart_version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    open_hours: string;
    is_open: boolean;
    is_open_now: boolean;
    distance_km: number;
  } | null;
  items: CartItemView[];
  item_count: number;
  subtotal_paise: number;
  subtotal: number;
  delivery_fee_paise: number;
  delivery_fee: number;
  tax_paise: number;
  tax: number;
  total_paise: number;
  total: number;
  eta_minutes: number | null;
  budget_status: {
    default_budget: number | null;
    within_budget: boolean;
    requires_high_value_confirmation: boolean;
    warning?: string;
    exceeded_by: number;
  };
}

async function ensureCart(prisma: PrismaClient, userId: string) {
  const existing = await prisma.cart.findUnique({ where: { userId } });
  if (existing) {
    return existing;
  }
  return prisma.cart.create({ data: { userId, version: 1 } });
}

export async function getCartView(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
): Promise<CartView> {
  const user = await getAuthenticatedUserById(prisma, userId);
  await ensureCart(prisma, userId);
  const cart = await prisma.cart.findUniqueOrThrow({
    where: { userId },
    include: {
      restaurant: true,
      items: {
        include: {
          dish: {
            include: {
              dishAllergens: {
                include: { allergen: true },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  const items: CartItemView[] = cart.items.map((item) => ({
    id: item.id,
    dish_id: item.dish.id,
    name: item.dish.name,
    veg_type: item.dish.vegType,
    jain_friendly: item.dish.jainFriendly,
    spice_level: item.dish.spiceLevel,
    allergens: item.dish.dishAllergens.map((a) => a.allergen.code).sort(),
    prep_minutes: item.dish.prepMinutes,
    quantity: item.quantity,
    unit_price_paise: item.dish.pricePaise,
    unit_price: paiseToRupees(item.dish.pricePaise),
    line_total_paise: item.dish.pricePaise * item.quantity,
    line_total: paiseToRupees(item.dish.pricePaise * item.quantity),
  }));

  const subtotalPaise = items.reduce((sum, item) => sum + item.line_total_paise, 0);
  const totals = calculateFinancialTotals(
    subtotalPaise,
    config.deliveryFeePaise,
    config.taxRatePercent,
  );
  const budgetResult = checkBudget(
    totals.totalPaise,
    user.profile.defaultBudgetPaise,
    null,
    config.highValueThresholdPaise,
  );

  let restaurantView: CartView["restaurant"] = null;
  let etaMinutes: number | null = null;
  if (cart.restaurant && items.length > 0) {
    const maxPrep = Math.max(...items.map((item) => item.prep_minutes));
    const eta = calculateDeliveryEtaMinutes(
      maxPrep,
      cart.restaurant.lat,
      cart.restaurant.lng,
      user.profile.lat,
      user.profile.lng,
      config.deliverySpeedKmph,
    );
    const availability = checkRestaurantAvailability(
      cart.restaurant.isOpen,
      cart.restaurant.openHours,
      { enforceHours: config.enforceOpenHours },
    );
    restaurantView = {
      id: cart.restaurant.id,
      name: sanitizeRestaurantName(cart.restaurant.name),
      city: cart.restaurant.city,
      cuisine: cart.restaurant.cuisine,
      open_hours: cart.restaurant.openHours,
      is_open: cart.restaurant.isOpen,
      is_open_now: availability.open,
      distance_km: eta.distanceKm,
    };
    etaMinutes = eta.etaMinutes;
  }

  return {
    cart_id: cart.id,
    cart_version: cart.version,
    restaurant: restaurantView,
    items,
    item_count: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal_paise: totals.subtotalPaise,
    subtotal: paiseToRupees(totals.subtotalPaise),
    delivery_fee_paise: totals.deliveryFeePaise,
    delivery_fee: paiseToRupees(totals.deliveryFeePaise),
    tax_paise: totals.taxPaise,
    tax: paiseToRupees(totals.taxPaise),
    total_paise: totals.totalPaise,
    total: paiseToRupees(totals.totalPaise),
    eta_minutes: etaMinutes,
    budget_status: {
      default_budget:
        user.profile.defaultBudgetPaise !== null
          ? paiseToRupees(user.profile.defaultBudgetPaise)
          : null,
      within_budget: budgetResult.withinBudget,
      requires_high_value_confirmation: budgetResult.requiresHighValueConfirmation,
      warning: budgetResult.warning,
      exceeded_by: paiseToRupees(budgetResult.exceededByPaise),
    },
  };
}

export async function mutateCart(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
  input: {
    dish_id: string;
    quantity: number;
    operation: "add" | "set" | "replace" | "remove";
    replace_dish_id?: string;
  },
): Promise<CartView> {
  const user = await getAuthenticatedUserById(prisma, userId);

  if (input.operation === "remove" || (input.operation === "set" && input.quantity === 0)) {
    await prisma.$transaction(async (tx) => {
      const cart = await tx.cart.upsert({
        where: { userId },
        create: { userId, version: 1 },
        update: {},
      });
      await tx.cartItem.deleteMany({
        where: { cartId: cart.id, dishId: input.dish_id },
      });
      const remaining = await tx.cartItem.count({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: {
          version: { increment: 1 },
          restaurantId: remaining === 0 ? null : cart.restaurantId,
        },
      });
      await tx.orderConfirmation.updateMany({
        where: {
          cartId: cart.id,
          status: { in: ["PENDING", "AWAITING_HIGH_VALUE", "HIGH_VALUE_CONFIRMED"] },
        },
        data: { status: "INVALIDATED" },
      });
    });
    return getCartView(prisma, config, userId);
  }

  if (input.quantity <= 0) {
    throw new AppError("INVALID_QUANTITY", "Quantity must be at least 1.", 400);
  }

  const dish = await prisma.dish.findUnique({
    where: { id: input.dish_id },
    include: {
      restaurant: true,
      dishAllergens: { include: { allergen: true } },
    },
  });
  if (!dish) {
    throw new AppError("DISH_NOT_FOUND", `Dish '${input.dish_id}' not found.`, 404);
  }
  if (!dish.isAvailable) {
    throw new AppError("DISH_UNAVAILABLE", `Dish '${dish.name}' is currently unavailable.`, 400);
  }

  const availability = checkRestaurantAvailability(
    dish.restaurant.isOpen,
    dish.restaurant.openHours,
    { enforceHours: config.enforceOpenHours },
  );
  if (!availability.open) {
    throw new AppError(
      "RESTAURANT_CLOSED",
      availability.reason ?? "Restaurant is closed.",
      400,
    );
  }

  const dietCheck = checkDishDiet(dish, user.profile.diet);
  if (!dietCheck.allowed) {
    throw new AppError(
      "DIET_VIOLATION",
      `Cannot add '${dish.name}': ${dietCheck.reason}`,
      400,
      { dish_id: dish.id, user_diet: user.profile.diet, dish_veg_type: dish.vegType },
    );
  }

  const dishAllergens = dish.dishAllergens.map((entry) => entry.allergen.code).sort();
  const allergenCheck = checkDishAllergens(
    dishAllergens,
    dish.allergenInfoKnown,
    user.profile.allergens,
  );
  if (!allergenCheck.safe) {
    throw new AppError(
      "ALLERGEN_VIOLATION",
      `Cannot add '${dish.name}': ${allergenCheck.reason}`,
      400,
      {
        dish_id: dish.id,
        conflicting_allergens: allergenCheck.conflictingAllergens,
      },
    );
  }

  await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.upsert({
      where: { userId },
      create: { userId, version: 1 },
      update: {},
    });

    if (input.operation === "replace" && input.replace_dish_id) {
      await tx.cartItem.deleteMany({
        where: { cartId: cart.id, dishId: input.replace_dish_id },
      });
    } else if (input.operation === "replace" && !input.replace_dish_id) {
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    }

    const currentItems = await tx.cartItem.findMany({
      where: { cartId: cart.id },
      include: { dish: true },
    });

    if (
      currentItems.length > 0 &&
      currentItems.some((item) => item.dish.restaurantId !== dish.restaurantId)
    ) {
      throw new AppError(
        "MULTIPLE_RESTAURANTS",
        "Your cart already contains items from another restaurant. Clear the cart or use operation 'replace' to switch restaurants.",
        409,
        {
          current_restaurant_id: currentItems[0].dish.restaurantId,
          requested_restaurant_id: dish.restaurantId,
        },
      );
    }

    const existingItem = currentItems.find((item) => item.dishId === dish.id);
    if (existingItem) {
      const nextQty =
        input.operation === "add" ? existingItem.quantity + input.quantity : input.quantity;
      if (nextQty > 50) {
        throw new AppError("QUANTITY_LIMIT", "Maximum quantity per dish is 50.", 400);
      }
      await tx.cartItem.update({
        where: { id: existingItem.id },
        data: {
          quantity: nextQty,
          unitPricePaise: dish.pricePaise,
        },
      });
    } else {
      await tx.cartItem.create({
        data: {
          cartId: cart.id,
          dishId: dish.id,
          quantity: input.quantity,
          unitPricePaise: dish.pricePaise,
        },
      });
    }

    await tx.cart.update({
      where: { id: cart.id },
      data: {
        restaurantId: dish.restaurantId,
        version: { increment: 1 },
      },
    });

    await tx.orderConfirmation.updateMany({
      where: {
        cartId: cart.id,
        status: { in: ["PENDING", "AWAITING_HIGH_VALUE", "HIGH_VALUE_CONFIRMED"] },
      },
      data: { status: "INVALIDATED" },
    });
  });

  return getCartView(prisma, config, userId);
}

export async function updateCartItemQuantityById(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
  cartItemId: string,
  quantity: number,
): Promise<CartView> {
  const item = await prisma.cartItem.findFirst({
    where: {
      id: cartItemId,
      cart: { userId },
    },
  });
  if (!item) {
    throw new AppError("CART_ITEM_NOT_FOUND", "Cart item not found.", 404);
  }
  return mutateCart(prisma, config, userId, {
    dish_id: item.dishId,
    quantity,
    operation: quantity <= 0 ? "remove" : "set",
  });
}

export async function removeCartItemById(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
  cartItemId: string,
): Promise<CartView> {
  const item = await prisma.cartItem.findFirst({
    where: {
      id: cartItemId,
      cart: { userId },
    },
  });
  if (!item) {
    throw new AppError("CART_ITEM_NOT_FOUND", "Cart item not found.", 404);
  }
  return mutateCart(prisma, config, userId, {
    dish_id: item.dishId,
    quantity: 0,
    operation: "remove",
  });
}

export async function clearCart(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
): Promise<CartView> {
  await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.upsert({
      where: { userId },
      create: { userId, version: 1 },
      update: {},
    });
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({
      where: { id: cart.id },
      data: {
        restaurantId: null,
        version: { increment: 1 },
      },
    });
    await tx.orderConfirmation.updateMany({
      where: {
        cartId: cart.id,
        status: { in: ["PENDING", "AWAITING_HIGH_VALUE", "HIGH_VALUE_CONFIRMED"] },
      },
      data: { status: "INVALIDATED" },
    });
  });
  return getCartView(prisma, config, userId);
}
