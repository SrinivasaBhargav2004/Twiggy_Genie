import type { PrismaClient } from "@twiggy/database";
import {
  checkDishAllergens,
  checkDishDiet,
  mergeAllergens,
  resolveEffectiveDiet,
  sanitizeRestaurantName,
} from "@twiggy/guardrails";
import {
  AppError,
  calculateFinancialTotals,
  paiseToRupees,
  type DietPreference,
} from "@twiggy/shared";
import type { CommerceConfig } from "./config.js";
import { generateInviteCode } from "./crypto.js";

export async function createGroupCart(
  prisma: PrismaClient,
  userId: string,
  name: string,
) {
  const inviteCode = generateInviteCode();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 6);
  const group = await prisma.groupCart.create({
    data: {
      ownerId: userId,
      name: name.trim(),
      inviteCode,
      expiresAt,
      members: {
        create: {
          userId,
          role: "OWNER",
        },
      },
    },
    include: {
      members: {
        include: {
          user: {
            select: { id: true, fullName: true, email: true },
          },
        },
      },
      items: true,
    },
  });
  return group;
}

export async function joinGroupCart(
  prisma: PrismaClient,
  userId: string,
  inviteCode: string,
) {
  const group = await prisma.groupCart.findUnique({ where: { inviteCode } });
  if (!group) {
    throw new AppError("GROUP_NOT_FOUND", "Group cart invite code is invalid.", 404);
  }
  if (group.status !== "OPEN" || group.expiresAt.getTime() <= Date.now()) {
    throw new AppError("GROUP_CLOSED", "This group cart is no longer open for joining.", 409);
  }
  await prisma.groupCartMember.upsert({
    where: {
      groupId_userId: { groupId: group.id, userId },
    },
    create: {
      groupId: group.id,
      userId,
      role: group.ownerId === userId ? "OWNER" : "MEMBER",
    },
    update: {},
  });
  return getGroupCartView(prisma, group.id, userId);
}

export async function listUserGroupCarts(prisma: PrismaClient, userId: string) {
  const memberships = await prisma.groupCartMember.findMany({
    where: { userId },
    include: {
      group: {
        include: {
          members: true,
          items: true,
        },
      },
    },
    orderBy: { joinedAt: "desc" },
  });
  return memberships.map((membership) => ({
    id: membership.group.id,
    name: membership.group.name,
    invite_code: membership.group.inviteCode,
    role: membership.role,
    status: membership.group.status,
    member_count: membership.group.members.length,
    item_count: membership.group.items.reduce((sum, item) => sum + item.quantity, 0),
    expires_at: membership.group.expiresAt.toISOString(),
  }));
}

export async function getGroupCartView(
  prisma: PrismaClient,
  groupId: string,
  userId: string,
  config?: CommerceConfig,
) {
  const membership = await prisma.groupCartMember.findUnique({
    where: { groupId_userId: { groupId, userId } },
  });
  if (!membership) {
    throw new AppError("GROUP_FORBIDDEN", "You are not a member of this group cart.", 403);
  }
  const group = await prisma.groupCart.findUniqueOrThrow({
    where: { id: groupId },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              profile: { select: { diet: true, allergens: true } },
            },
          },
        },
      },
      items: {
        include: {
          dish: {
            include: {
              restaurant: true,
              dishAllergens: { include: { allergen: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  const memberMap = new Map(group.members.map((m) => [m.userId, m.user.fullName]));
  const itemsByMember = new Map<string, number>();
  let combinedSubtotalPaise = 0;

  const formattedItems = group.items.map((item) => {
    const linePaise = item.dish.pricePaise * item.quantity;
    combinedSubtotalPaise += linePaise;
    itemsByMember.set(item.userId, (itemsByMember.get(item.userId) ?? 0) + linePaise);
    return {
      id: item.id,
      dish_id: item.dish.id,
      dish_name: item.dish.name,
      restaurant_name: sanitizeRestaurantName(item.dish.restaurant.name),
      added_by_id: item.userId,
      added_by_name: memberMap.get(item.userId) ?? "Member",
      veg_type: item.dish.vegType,
      jain_friendly: item.dish.jainFriendly,
      allergens: item.dish.dishAllergens.map((a) => a.allergen.code).sort(),
      quantity: item.quantity,
      unit_price: paiseToRupees(item.dish.pricePaise),
      line_total: paiseToRupees(linePaise),
    };
  });

  const totals = calculateFinancialTotals(
    combinedSubtotalPaise,
    config?.deliveryFeePaise,
    config?.taxRatePercent,
  );

  return {
    id: group.id,
    name: group.name,
    owner_id: group.ownerId,
    is_owner: group.ownerId === userId,
    invite_code: group.inviteCode,
    restaurant_id: group.restaurantId,
    status: group.status,
    version: group.version,
    expires_at: group.expiresAt.toISOString(),
    members: group.members.map((member) => ({
      user_id: member.userId,
      name: member.user.fullName,
      role: member.role,
      diet: member.user.profile?.diet ?? "veg",
      allergens: member.user.profile?.allergens ?? [],
      subtotal: paiseToRupees(itemsByMember.get(member.userId) ?? 0),
    })),
    items: formattedItems,
    subtotal: paiseToRupees(totals.subtotalPaise),
    delivery_fee: paiseToRupees(totals.deliveryFeePaise),
    tax: paiseToRupees(totals.taxPaise),
    total: paiseToRupees(totals.totalPaise),
  };
}

export async function mutateGroupCartItem(
  prisma: PrismaClient,
  groupId: string,
  userId: string,
  dishId: string,
  quantity: number,
  config?: CommerceConfig,
) {
  const membership = await prisma.groupCartMember.findUnique({
    where: { groupId_userId: { groupId, userId } },
  });
  if (!membership) {
    throw new AppError("GROUP_FORBIDDEN", "You are not a member of this group cart.", 403);
  }
  const group = await prisma.groupCart.findUnique({
    where: { id: groupId },
    include: {
      members: {
        include: {
          user: { include: { profile: true } },
        },
      },
      items: true,
    },
  });
  if (!group || group.status !== "OPEN") {
    throw new AppError("GROUP_CLOSED", "Group cart is not open for edits.", 409);
  }

  if (quantity <= 0) {
    await prisma.$transaction(async (tx) => {
      await tx.groupCartItem.deleteMany({
        where: { groupId, userId, dishId },
      });
      const remaining = await tx.groupCartItem.count({ where: { groupId } });
      await tx.groupCart.update({
        where: { id: groupId },
        data: {
          version: { increment: 1 },
          restaurantId: remaining === 0 ? null : group.restaurantId,
        },
      });
      await tx.orderConfirmation.updateMany({
        where: {
          userId: group.ownerId,
          status: { in: ["PENDING", "AWAITING_HIGH_VALUE", "HIGH_VALUE_CONFIRMED"] },
        },
        data: { status: "INVALIDATED" },
      });
    });
    return getGroupCartView(prisma, groupId, userId, config);
  }

  const dish = await prisma.dish.findUnique({
    where: { id: dishId },
    include: {
      dishAllergens: { include: { allergen: true } },
    },
  });
  if (!dish || !dish.isAvailable) {
    throw new AppError("DISH_UNAVAILABLE", "Dish is not available.", 404);
  }
  if (group.restaurantId && group.restaurantId !== dish.restaurantId) {
    throw new AppError(
      "MULTIPLE_RESTAURANTS",
      "All items in a group cart must be from the same restaurant.",
      409,
    );
  }

  const dishAllergens = dish.dishAllergens.map((a) => a.allergen.code).sort();
  let combinedDiet: DietPreference = "nonveg";
  let combinedAllergens: string[] = [];
  for (const member of group.members) {
    if (member.user.profile) {
      combinedDiet = resolveEffectiveDiet(combinedDiet, member.user.profile.diet as DietPreference);
      combinedAllergens = mergeAllergens(combinedAllergens, member.user.profile.allergens);
    }
  }
  const dietResult = checkDishDiet(dish, combinedDiet);
  if (!dietResult.allowed) {
    throw new AppError(
      "GROUP_DIET_CONFLICT",
      `Dish '${dish.name}' conflicts with group dietary restriction (${combinedDiet}): ${dietResult.reason}`,
      400,
    );
  }
  const allergenResult = checkDishAllergens(dishAllergens, dish.allergenInfoKnown, combinedAllergens);
  if (!allergenResult.safe) {
    throw new AppError(
      "GROUP_ALLERGEN_CONFLICT",
      `Dish '${dish.name}' conflicts with group allergen restrictions: ${allergenResult.reason}`,
      400,
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.groupCartItem.upsert({
      where: {
        groupId_userId_dishId: { groupId, userId, dishId },
      },
      create: {
        groupId,
        userId,
        dishId,
        quantity,
        unitPricePaise: dish.pricePaise,
      },
      update: {
        quantity,
        unitPricePaise: dish.pricePaise,
      },
    });
    await tx.groupCart.update({
      where: { id: groupId },
      data: {
        restaurantId: dish.restaurantId,
        version: { increment: 1 },
      },
    });
    await tx.orderConfirmation.updateMany({
      where: {
        userId: group.ownerId,
        status: { in: ["PENDING", "AWAITING_HIGH_VALUE", "HIGH_VALUE_CONFIRMED"] },
      },
      data: { status: "INVALIDATED" },
    });
  });

  return getGroupCartView(prisma, groupId, userId, config);
}

export async function checkoutGroupCartToOwnerCart(
  prisma: PrismaClient,
  config: CommerceConfig,
  groupId: string,
  userId: string,
) {
  const group = await prisma.groupCart.findUnique({
    where: { id: groupId },
    include: {
      items: {
        include: { dish: true },
      },
    },
  });
  if (!group) {
    throw new AppError("GROUP_NOT_FOUND", "Group cart not found.", 404);
  }
  if (group.ownerId !== userId) {
    throw new AppError("GROUP_OWNER_REQUIRED", "Only the group cart owner can move items to checkout.", 403);
  }
  if (group.items.length === 0 || !group.restaurantId) {
    throw new AppError("EMPTY_GROUP_CART", "Group cart has no items to checkout.", 400);
  }

  const aggregated = new Map<string, { quantity: number; pricePaise: number }>();
  for (const item of group.items) {
    const prev = aggregated.get(item.dishId);
    aggregated.set(item.dishId, {
      quantity: (prev?.quantity ?? 0) + item.quantity,
      pricePaise: item.dish.pricePaise,
    });
  }

  await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.upsert({
      where: { userId },
      create: { userId, version: 1 },
      update: {},
    });
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    for (const [dishId, entry] of aggregated.entries()) {
      await tx.cartItem.create({
        data: {
          cartId: cart.id,
          dishId,
          quantity: entry.quantity,
          unitPricePaise: entry.pricePaise,
        },
      });
    }
    await tx.cart.update({
      where: { id: cart.id },
      data: {
        restaurantId: group.restaurantId,
        version: { increment: 1 },
      },
    });
    await tx.orderConfirmation.updateMany({
      where: {
        userId,
        status: { in: ["PENDING", "AWAITING_HIGH_VALUE", "HIGH_VALUE_CONFIRMED"] },
      },
      data: { status: "INVALIDATED" },
    });
    await tx.groupCart.update({
      where: { id: group.id },
      data: { status: "LOCKED" },
    });
  });

  return { moved_items: aggregated.size, restaurant_id: group.restaurantId, config_fee: paiseToRupees(config.deliveryFeePaise) };
}
