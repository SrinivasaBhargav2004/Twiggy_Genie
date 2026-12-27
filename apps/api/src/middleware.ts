import {
  authenticateMcpToken,
  authenticateSessionToken,
  type AuthenticatedUser,
} from "@twiggy/commerce";
import type { PrismaClient } from "@twiggy/database";
import { AppError, safeLogObject, toErrorPayload } from "@twiggy/shared";
import type { NextFunction, Request, Response } from "express";

export const SESSION_COOKIE_NAME = "twiggy_session";

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
      sessionToken?: string;
      mcpBearerToken?: string;
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.toLowerCase().startsWith("bearer ")) {
    return null;
  }
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function createAuthMiddleware(prisma: PrismaClient) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const bearer = extractBearerToken(req);
      if (bearer) {
        const mcpUser = await authenticateMcpToken(prisma, bearer);
        if (mcpUser) {
          req.authUser = mcpUser;
          req.mcpBearerToken = bearer;
          next();
          return;
        }
        const sessionUser = await authenticateSessionToken(prisma, bearer);
        if (sessionUser) {
          req.authUser = sessionUser;
          req.sessionToken = bearer;
          next();
          return;
        }
      }

      const cookieToken =
        typeof req.cookies?.[SESSION_COOKIE_NAME] === "string"
          ? req.cookies[SESSION_COOKIE_NAME]
          : null;
      if (cookieToken) {
        const sessionUser = await authenticateSessionToken(prisma, cookieToken);
        if (sessionUser) {
          req.authUser = sessionUser;
          req.sessionToken = cookieToken;
          next();
          return;
        }
      }

      next(new AppError("UNAUTHORIZED", "Authentication required.", 401));
    } catch (error) {
      next(error);
    }
  };
}

export function createMcpAuthMiddleware(prisma: PrismaClient) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const bearer = extractBearerToken(req);
      if (!bearer) {
        res.status(401).json({
          jsonrpc: "2.0",
          error: {
            code: -32001,
            message: "Missing Authorization: Bearer <token> header.",
          },
          id: null,
        });
        return;
      }
      const user = await authenticateMcpToken(prisma, bearer);
      if (!user) {
        res.status(401).json({
          jsonrpc: "2.0",
          error: {
            code: -32001,
            message: "Invalid, expired, or revoked MCP bearer token.",
          },
          id: null,
        });
        return;
      }
      req.authUser = user;
      req.mcpBearerToken = bearer;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function normalizeOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  try {
    const parsed = new URL(trimmed);
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

export function isOriginAllowed(origin: string, allowedOrigins: string[]): boolean {
  const normalized = normalizeOrigin(origin);
  if (allowedOrigins.includes("*")) {
    return true;
  }
  if (allowedOrigins.some((entry) => normalizeOrigin(entry) === normalized)) {
    return true;
  }
  if (process.env.NODE_ENV !== "production") {
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized)) {
      return true;
    }
  }
  if (/^https:\/\/twiggy[\w-]*\.vercel\.app$/i.test(normalized)) {
    return true;
  }
  return false;
}

export function csrfProtectionMiddleware(allowedOrigins: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);
    if (safeMethods.has(req.method)) {
      next();
      return;
    }
    if (req.path === "/mcp" || req.path === "/api/eval/token" || extractBearerToken(req)) {
      next();
      return;
    }
    const origin = req.headers.origin;
    if (!origin) {
      next();
      return;
    }
    if (isOriginAllowed(origin, allowedOrigins)) {
      next();
      return;
    }
    next(new AppError("CSRF_ORIGIN_REJECTED", "Cross-origin state-changing request rejected.", 403));
  };
}

export function errorHandlerMiddleware(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const payload = toErrorPayload(error);
  if (payload.statusCode >= 500) {
    console.error(
      JSON.stringify(
        safeLogObject({
          level: "error",
          method: req.method,
          path: req.path,
          code: payload.code,
          message: payload.message,
        }),
      ),
    );
  }
  if (res.headersSent) {
    res.end();
    return;
  }
  res.status(payload.statusCode).json({
    error: {
      code: payload.code,
      message: payload.message,
      details: payload.details ?? undefined,
    },
  });
}
