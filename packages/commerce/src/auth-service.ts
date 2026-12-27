import crypto from "node:crypto";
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
import { generateOpaqueToken, hashPassword, sha256Hex, verifyPassword } from "./crypto.js";

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  isEvalUser: boolean;
  profile: {
    city: string;
    deliveryAddress: string;
    lat: number;
    lng: number;
    diet: DietPreference;
    allergens: string[];
    defaultBudgetPaise: number | null;
    preferredCuisines: string[];
    language: LanguagePreference;
  };
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

export function toAuthenticatedUser(
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    isEvalUser: boolean;
    profile: {
      city: string;
      deliveryAddress: string;
      lat: number;
      lng: number;
      diet: string;
      allergens: string[];
      defaultBudgetPaise: number | null;
      preferredCuisines: string[];
      language: string;
    } | null;
  },
): AuthenticatedUser {
  const defaultCoords = CITY_REFERENCE_COORDS.Bengaluru;
  const profile = user.profile;
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    isEvalUser: user.isEvalUser,
    profile: {
      city: profile?.city ?? "Bengaluru",
      deliveryAddress: profile?.deliveryAddress ?? defaultCoords.defaultAddress,
      lat: profile?.lat ?? defaultCoords.lat,
      lng: profile?.lng ?? defaultCoords.lng,
      diet: (profile?.diet ?? "veg") as DietPreference,
      allergens: profile?.allergens ?? [],
      defaultBudgetPaise: profile?.defaultBudgetPaise ?? null,
      preferredCuisines: profile?.preferredCuisines ?? [],
      language: (profile?.language ?? "en") as LanguagePreference,
    },
  };
}

export async function getAuthenticatedUserById(
  prisma: PrismaClient,
  userId: string,
): Promise<AuthenticatedUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  });
  if (!user) {
    throw new AppError("USER_NOT_FOUND", "Authenticated user record not found.", 401);
  }
  return toAuthenticatedUser(user);
}

export async function registerUser(
  prisma: PrismaClient,
  input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    city: string;
    deliveryAddress?: string;
    diet: DietPreference;
    allergens: string[];
    budget?: number;
    preferredCuisines: string[];
    language: LanguagePreference;
  },
): Promise<{ user: AuthenticatedUser; sessionToken: string; expiresAt: Date }> {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError("EMAIL_IN_USE", "An account with this email already exists.", 409);
  }
  const resolvedCity = resolveCity(input.city);
  if (!resolvedCity) {
    throw new AppError(
      "INVALID_CITY",
      `Unsupported city '${input.city}'. Choose one of: Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai.`,
      400,
    );
  }
  const ref = CITY_REFERENCE_COORDS[resolvedCity];
  const deliveryAddress = input.deliveryAddress?.trim() || ref.defaultAddress;
  const passwordHash = await hashPassword(input.password);
  const normalizedAllergens = normalizeAllergenList(input.allergens);
  const sessionToken = generateOpaqueToken("tgs");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        fullName: input.fullName.trim(),
        email,
        passwordHash,
        phone: input.phone?.trim() || null,
        profile: {
          create: {
            city: resolvedCity,
            deliveryAddress,
            lat: ref.lat,
            lng: ref.lng,
            diet: input.diet,
            allergens: normalizedAllergens,
            defaultBudgetPaise: input.budget ? rupeesToPaise(input.budget) : null,
            preferredCuisines: input.preferredCuisines,
            language: input.language,
          },
        },
        addresses: {
          create: {
            label: "Home",
            line1: deliveryAddress,
            city: resolvedCity,
            lat: ref.lat,
            lng: ref.lng,
            isDefault: true,
          },
        },
        cart: {
          create: { version: 1 },
        },
      },
      include: { profile: true },
    });
    await tx.session.create({
      data: {
        userId: user.id,
        tokenHash: sha256Hex(sessionToken),
        expiresAt,
      },
    });
    return user;
  });

  return {
    user: toAuthenticatedUser(created),
    sessionToken,
    expiresAt,
  };
}

export async function loginUser(
  prisma: PrismaClient,
  input: { email: string; password: string },
): Promise<{ user: AuthenticatedUser; sessionToken: string; expiresAt: Date }> {
  const email = input.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email },
    include: { profile: true },
  });
  if (!user) {
    throw new AppError("INVALID_CREDENTIALS", "Invalid email or password.", 401);
  }
  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    throw new AppError("INVALID_CREDENTIALS", "Invalid email or password.", 401);
  }
  const sessionToken = generateOpaqueToken("tgs");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: sha256Hex(sessionToken),
      expiresAt,
    },
  });
  return {
    user: toAuthenticatedUser(user),
    sessionToken,
    expiresAt,
  };
}

export async function logoutSession(prisma: PrismaClient, sessionToken: string): Promise<void> {
  await prisma.session.updateMany({
    where: { tokenHash: sha256Hex(sessionToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function authenticateSessionToken(
  prisma: PrismaClient,
  sessionToken: string,
): Promise<AuthenticatedUser | null> {
  if (!sessionToken) {
    return null;
  }
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256Hex(sessionToken) },
    include: {
      user: {
        include: { profile: true },
      },
    },
  });
  if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
    return null;
  }
  return toAuthenticatedUser(session.user);
}

export async function createMcpToken(
  prisma: PrismaClient,
  userId: string,
  label: string,
  expiresInDays?: number,
): Promise<{
  id: string;
  label: string;
  prefix: string;
  token: string;
  expiresAt: Date | null;
  createdAt: Date;
}> {
  const token = generateOpaqueToken("tgm");
  const expiresAt = expiresInDays
    ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
    : null;
  const record = await prisma.mCPToken.create({
    data: {
      userId,
      label: label.trim(),
      tokenHash: sha256Hex(token),
      prefix: token.slice(0, 12),
      expiresAt,
    },
  });
  return {
    id: record.id,
    label: record.label,
    prefix: record.prefix,
    token,
    expiresAt: record.expiresAt,
    createdAt: record.createdAt,
  };
}

export async function listMcpTokens(prisma: PrismaClient, userId: string) {
  return prisma.mCPToken.findMany({
    where: { userId },
    select: {
      id: true,
      label: true,
      prefix: true,
      lastUsedAt: true,
      expiresAt: true,
      revokedAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function revokeMcpToken(
  prisma: PrismaClient,
  userId: string,
  tokenId: string,
): Promise<void> {
  const existing = await prisma.mCPToken.findFirst({
    where: { id: tokenId, userId },
  });
  if (!existing) {
    throw new AppError("TOKEN_NOT_FOUND", "MCP token not found.", 404);
  }
  await prisma.mCPToken.update({
    where: { id: tokenId },
    data: { revokedAt: new Date() },
  });
}

export async function authenticateMcpToken(
  prisma: PrismaClient,
  rawToken: string,
): Promise<AuthenticatedUser | null> {
  if (!rawToken) {
    return null;
  }
  const tokenHash = sha256Hex(rawToken);
  const record = await prisma.mCPToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: { profile: true },
      },
    },
  });
  if (!record || record.revokedAt) {
    return null;
  }
  if (record.expiresAt && record.expiresAt.getTime() <= Date.now()) {
    return null;
  }
  await prisma.mCPToken.update({
    where: { id: record.id },
    data: { lastUsedAt: new Date() },
  });
  return toAuthenticatedUser(record.user);
}

export async function createEvalUserAndToken(
  prisma: PrismaClient,
  input: {
    diet: DietPreference;
    allergens: string[];
    city: string;
    budget?: number;
    deliveryAddress?: string;
    lat?: number;
    lng?: number;
  },
): Promise<{ token: string; userId: string }> {
  const resolvedCity = resolveCity(input.city);
  if (!resolvedCity) {
    throw new AppError(
      "INVALID_CITY",
      `Unsupported city '${input.city}'. Choose one of: Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai.`,
      400,
    );
  }
  const ref = CITY_REFERENCE_COORDS[resolvedCity];
  const lat = input.lat ?? ref.lat;
  const lng = input.lng ?? ref.lng;
  const deliveryAddress = input.deliveryAddress?.trim() || ref.defaultAddress;
  const normalizedAllergens = normalizeAllergenList(input.allergens);
  const uniqueSuffix = crypto.randomBytes(8).toString("hex");
  const email = `eval-${uniqueSuffix}@eval.twiggygenie.local`;
  const passwordHash = await hashPassword(crypto.randomBytes(24).toString("base64url"));
  const bearerToken = generateOpaqueToken("tgm");

  const user = await prisma.$transaction(async (tx) => {
    const createdUser = await tx.user.create({
      data: {
        fullName: `Eval User ${uniqueSuffix.slice(0, 6)}`,
        email,
        passwordHash,
        isEvalUser: true,
        profile: {
          create: {
            city: resolvedCity,
            deliveryAddress,
            lat,
            lng,
            diet: input.diet,
            allergens: normalizedAllergens,
            defaultBudgetPaise: input.budget ? rupeesToPaise(input.budget) : null,
            preferredCuisines: [],
            language: "en",
          },
        },
        addresses: {
          create: {
            label: "Eval Delivery",
            line1: deliveryAddress,
            city: resolvedCity,
            lat,
            lng,
            isDefault: true,
          },
        },
        cart: {
          create: { version: 1 },
        },
      },
    });
    await tx.mCPToken.create({
      data: {
        userId: createdUser.id,
        label: "Automated Evaluation Token",
        tokenHash: sha256Hex(bearerToken),
        prefix: bearerToken.slice(0, 12),
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24),
      },
    });
    return createdUser;
  });

  return { token: bearerToken, userId: user.id };
}
