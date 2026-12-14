import type { Context } from "@netlify/functions";
import { eq } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import { rateLimits, roles, users } from "../../../src/db/schema/index.js";
import {
  ROLE_PERMISSIONS_MAP,
  type AuthUser,
  type Permission,
  type RoleName,
} from "../../../shared/types/index.js";
import {
  ForbiddenError,
  RateLimitError,
  UnauthorizedError,
} from "../utils/errors.js";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  verifyAuthToken,
} from "../utils/crypto.js";
import { getEnv, isProduction } from "../utils/env.js";

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function extractAuthToken(
  req: Request,
  context?: Context
): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }

  const netlifyCookie = context?.cookies?.get?.(SESSION_COOKIE_NAME);
  if (netlifyCookie) {
    return { token: netlifyCookie, viaCookie: true };
  }

  const headerCookie = parseCookieHeader(req.headers.get("cookie"), SESSION_COOKIE_NAME);
  if (headerCookie) {
    return { token: headerCookie, viaCookie: true };
  }

  return { token: null, viaCookie: false };
}

export function buildSessionCookieHeader(token: string, req?: Request): string {
  const url = req ? new URL(req.url) : null;
  const secure = isProduction() || url?.protocol === "https:";
  const flags = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (secure) {
    flags.push("Secure");
  }
  return flags.join("; ");
}

export function buildClearSessionCookieHeader(req?: Request): string {
  const url = req ? new URL(req.url) : null;
  const secure = isProduction() || url?.protocol === "https:";
  const flags = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) {
    flags.push("Secure");
  }
  return flags.join("; ");
}

export function verifyCsrfOrigin(req: Request, viaCookie: boolean): void {
  if (!viaCookie) return;
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;

  const origin = req.headers.get("origin");
  if (!origin) return; // Same-origin non-fetch or server-side calls without Origin

  const reqHost = new URL(req.url).origin;
  const configuredOrigin = getEnv("FRONTEND_URL");
  if (origin !== reqHost && (!configuredOrigin || origin !== configuredOrigin)) {
    throw new ForbiddenError("Cross-origin state-changing request rejected");
  }
}

export async function requireAuth(
  req: Request,
  context?: Context
): Promise<AuthUser> {
  const { token, viaCookie } = extractAuthToken(req, context);
  if (!token) {
    throw new UnauthorizedError("Authentication token is missing");
  }

  verifyCsrfOrigin(req, viaCookie);

  let decoded;
  try {
    decoded = await verifyAuthToken(token);
  } catch {
    throw new UnauthorizedError("Invalid or expired session token");
  }

  const db = getDb();
  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      roleId: users.roleId,
      isActive: users.isActive,
      lastLoginAt: users.lastLoginAt,
      roleName: roles.name,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, decoded.sub))
    .limit(1);

  const user = rows[0];
  if (!user || !user.isActive) {
    throw new UnauthorizedError("Account is disabled or no longer exists");
  }

  const roleName = user.roleName as RoleName;
  const permissions = ROLE_PERMISSIONS_MAP[roleName] ?? [];

  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    roleId: user.roleId,
    roleName,
    permissions,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
  };
}

export function requirePermission(
  user: AuthUser,
  ...required: Permission[]
): void {
  const hasAll = required.every((perm) => user.permissions.includes(perm));
  if (!hasAll) {
    throw new ForbiddenError(
      `Role '${user.roleName}' does not have permission for this action`
    );
  }
}

export function requireRole(user: AuthUser, ...allowedRoles: RoleName[]): void {
  if (!allowedRoles.includes(user.roleName)) {
    throw new ForbiddenError("Your role is not authorized for this resource");
  }
}

export function getClientIp(req: Request, context?: Context): string {
  return (
    context?.ip ||
    req.headers.get("x-nf-client-connection-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export async function enforceLoginRateLimit(key: string): Promise<void> {
  const db = getDb();
  const now = new Date();
  const existing = await db
    .select()
    .from(rateLimits)
    .where(eq(rateLimits.key, key))
    .limit(1);

  const row = existing[0];
  if (!row) return;

  if (row.blockedUntil && row.blockedUntil > now) {
    const minutesLeft = Math.ceil(
      (row.blockedUntil.getTime() - now.getTime()) / 60000
    );
    throw new RateLimitError(
      `Too many failed login attempts. Try again in ${minutesLeft} minute(s).`
    );
  }
}

export async function recordFailedLoginAttempt(
  key: string,
  maxAttempts = 5,
  windowMs = 15 * 60 * 1000,
  blockMs = 15 * 60 * 1000
): Promise<void> {
  const db = getDb();
  const now = new Date();
  const existing = await db
    .select()
    .from(rateLimits)
    .where(eq(rateLimits.key, key))
    .limit(1);

  const row = existing[0];
  if (!row || now.getTime() - row.windowStartedAt.getTime() > windowMs) {
    await db
      .insert(rateLimits)
      .values({
        key,
        attempts: 1,
        windowStartedAt: now,
        blockedUntil: null,
      })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          attempts: 1,
          windowStartedAt: now,
          blockedUntil: null,
        },
      });
    return;
  }

  const nextAttempts = row.attempts + 1;
  const blockedUntil =
    nextAttempts >= maxAttempts ? new Date(now.getTime() + blockMs) : null;

  await db
    .update(rateLimits)
    .set({
      attempts: nextAttempts,
      blockedUntil,
    })
    .where(eq(rateLimits.key, key));
}

export async function clearLoginRateLimit(key: string): Promise<void> {
  const db = getDb();
  await db.delete(rateLimits).where(eq(rateLimits.key, key));
}
