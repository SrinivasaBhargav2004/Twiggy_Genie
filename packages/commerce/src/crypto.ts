import crypto from "node:crypto";
import argon2 from "argon2";

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function generateOpaqueToken(prefix = "tg"): string {
  return `${prefix}_${crypto.randomBytes(32).toString("base64url")}`;
}

export function generateConfirmationToken(): string {
  return `cfm_${crypto.randomBytes(24).toString("base64url")}`;
}

export function generateHighValueAckToken(): string {
  return `hv_${crypto.randomBytes(24).toString("base64url")}`;
}

export function generateOrderNumber(): string {
  const randomDigits = crypto.randomInt(100000, 999999);
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  return `TWG-${stamp}-${randomDigits}`;
}

export function generateInviteCode(): string {
  return crypto.randomBytes(6).toString("base64url");
}
