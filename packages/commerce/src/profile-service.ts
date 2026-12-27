import type { PrismaClient } from "@twiggy/database";
import { normalizeAllergenList } from "@twiggy/guardrails";
import {
  AppError,
  CITY_REFERENCE_COORDS,
  resolveCity,
  rupeesToPaise,
  type DietPreference,
  type LanguagePreference,
} from "@twiggy/shared";
import { getAuthenticatedUserById, type AuthenticatedUser } from "./auth-service.js";

export async function invalidateUserConfirmations(
  prisma: PrismaClient,
  userId: string,
): Promise<void> {
  await prisma.orderConfirmation.updateMany({
    where: {
      userId,
      status: { in: ["PENDING", "AWAITING_HIGH_VALUE", "HIGH_VALUE_CONFIRMED"] },
    },
    data: { status: "INVALIDATED" },
  });
}

export async function updateUserProfile(
  prisma: PrismaClient,
  userId: string,
  input: {
    fullName?: string;
    phone?: string | null;
    city?: string;
    deliveryAddress?: string;
    lat?: number;
    lng?: number;
    diet?: DietPreference;
    allergens?: string[];
    budget?: number | null;
    preferredCuisines?: string[];
    language?: LanguagePreference;
  },
): Promise<AuthenticatedUser> {
  const current = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  });
  if (!current || !current.profile) {
    throw new AppError("USER_NOT_FOUND", "User profile not found.", 404);
  }

  let city = current.profile.city;
  let lat = input.lat ?? current.profile.lat;
  let lng = input.lng ?? current.profile.lng;
  let deliveryAddress = input.deliveryAddress ?? current.profile.deliveryAddress;

  if (input.city) {
    const resolved = resolveCity(input.city);
    if (!resolved) {
      throw new AppError(
        "INVALID_CITY",
        `Unsupported city '${input.city}'. Choose one of: Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai.`,
        400,
      );
    }
    city = resolved;
    if (input.lat === undefined || input.lng === undefined) {
      const ref = CITY_REFERENCE_COORDS[resolved];
      lat = input.lat ?? ref.lat;
      lng = input.lng ?? ref.lng;
      if (!input.deliveryAddress && current.profile.city !== resolved) {
        deliveryAddress = ref.defaultAddress;
      }
    }
  }

  const nextDiet = input.diet ?? (current.profile.diet as DietPreference);
  const nextAllergens = input.allergens
    ? normalizeAllergenList(input.allergens)
    : current.profile.allergens;
  const nextBudgetPaise =
    input.budget === undefined
      ? current.profile.defaultBudgetPaise
      : input.budget === null
        ? null
        : rupeesToPaise(input.budget);

  const shouldInvalidateConfirmations =
    nextDiet !== current.profile.diet ||
    JSON.stringify(nextAllergens) !== JSON.stringify(current.profile.allergens) ||
    nextBudgetPaise !== current.profile.defaultBudgetPaise ||
    city !== current.profile.city ||
    deliveryAddress !== current.profile.deliveryAddress ||
    lat !== current.profile.lat ||
    lng !== current.profile.lng;

  await prisma.$transaction(async (tx) => {
    if (input.fullName !== undefined || input.phone !== undefined) {
      await tx.user.update({
        where: { id: userId },
        data: {
          fullName: input.fullName ?? current.fullName,
          phone: input.phone === undefined ? current.phone : input.phone,
        },
      });
    }
    await tx.userProfile.update({
      where: { userId },
      data: {
        city,
        deliveryAddress,
        lat,
        lng,
        diet: nextDiet,
        allergens: nextAllergens,
        defaultBudgetPaise: nextBudgetPaise,
        preferredCuisines: input.preferredCuisines ?? current.profile!.preferredCuisines,
        language: input.language ?? (current.profile!.language as LanguagePreference),
      },
    });
    if (shouldInvalidateConfirmations) {
      await tx.orderConfirmation.updateMany({
        where: {
          userId,
          status: { in: ["PENDING", "AWAITING_HIGH_VALUE", "HIGH_VALUE_CONFIRMED"] },
        },
        data: { status: "INVALIDATED" },
      });
    }
  });

  return getAuthenticatedUserById(prisma, userId);
}

export async function listAddresses(prisma: PrismaClient, userId: string) {
  return prisma.address.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
}

export async function createAddress(
  prisma: PrismaClient,
  userId: string,
  input: {
    label: string;
    line1: string;
    city: string;
    lat?: number;
    lng?: number;
    isDefault?: boolean;
  },
) {
  const resolvedCity = resolveCity(input.city);
  if (!resolvedCity) {
    throw new AppError("INVALID_CITY", `Unsupported city '${input.city}'.`, 400);
  }
  const ref = CITY_REFERENCE_COORDS[resolvedCity];
  const lat = input.lat ?? ref.lat;
  const lng = input.lng ?? ref.lng;
  const isDefault = input.isDefault ?? false;

  return prisma.$transaction(async (tx) => {
    if (isDefault) {
      await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
      await tx.userProfile.update({
        where: { userId },
        data: {
          city: resolvedCity,
          deliveryAddress: input.line1,
          lat,
          lng,
        },
      });
      await tx.orderConfirmation.updateMany({
        where: {
          userId,
          status: { in: ["PENDING", "AWAITING_HIGH_VALUE", "HIGH_VALUE_CONFIRMED"] },
        },
        data: { status: "INVALIDATED" },
      });
    }
    return tx.address.create({
      data: {
        userId,
        label: input.label,
        line1: input.line1,
        city: resolvedCity,
        lat,
        lng,
        isDefault,
      },
    });
  });
}

export async function updateAddress(
  prisma: PrismaClient,
  userId: string,
  addressId: string,
  input: {
    label?: string;
    line1?: string;
    city?: string;
    lat?: number;
    lng?: number;
    isDefault?: boolean;
  },
) {
  const existing = await prisma.address.findFirst({
    where: { id: addressId, userId },
  });
  if (!existing) {
    throw new AppError("ADDRESS_NOT_FOUND", "Address not found.", 404);
  }
  let city = existing.city;
  let lat = input.lat ?? existing.lat;
  let lng = input.lng ?? existing.lng;
  if (input.city) {
    const resolved = resolveCity(input.city);
    if (!resolved) {
      throw new AppError("INVALID_CITY", `Unsupported city '${input.city}'.`, 400);
    }
    city = resolved;
    if (input.lat === undefined || input.lng === undefined) {
      const ref = CITY_REFERENCE_COORDS[resolved];
      lat = input.lat ?? ref.lat;
      lng = input.lng ?? ref.lng;
    }
  }
  const line1 = input.line1 ?? existing.line1;
  const makeDefault = input.isDefault ?? existing.isDefault;

  return prisma.$transaction(async (tx) => {
    if (makeDefault) {
      await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
      await tx.userProfile.update({
        where: { userId },
        data: { city, deliveryAddress: line1, lat, lng },
      });
      await tx.orderConfirmation.updateMany({
        where: {
          userId,
          status: { in: ["PENDING", "AWAITING_HIGH_VALUE", "HIGH_VALUE_CONFIRMED"] },
        },
        data: { status: "INVALIDATED" },
      });
    }
    return tx.address.update({
      where: { id: addressId },
      data: {
        label: input.label ?? existing.label,
        line1,
        city,
        lat,
        lng,
        isDefault: makeDefault,
      },
    });
  });
}

export async function deleteAddress(
  prisma: PrismaClient,
  userId: string,
  addressId: string,
): Promise<void> {
  const existing = await prisma.address.findFirst({
    where: { id: addressId, userId },
  });
  if (!existing) {
    throw new AppError("ADDRESS_NOT_FOUND", "Address not found.", 404);
  }
  await prisma.address.delete({ where: { id: addressId } });
}
