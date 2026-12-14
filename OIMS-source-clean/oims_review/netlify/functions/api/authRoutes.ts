import type { Context } from "@netlify/functions";
import { eq } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import { roles, users } from "../../../src/db/schema/index.js";
import {
  ROLE_PERMISSIONS_MAP,
  type AuthUser,
  type RoleName,
} from "../../../shared/types/index.js";
import { loginSchema, updateProfileSchema } from "../../../shared/validators/index.js";
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  clearLoginRateLimit,
  enforceLoginRateLimit,
  getClientIp,
  recordFailedLoginAttempt,
  requireAuth,
} from "../middleware/auth.js";
import { recordActivity } from "../services/auditService.js";
import { updateOwnProfile } from "../services/userService.js";
import { signAuthToken, verifyPassword } from "../utils/crypto.js";
import { UnauthorizedError } from "../utils/errors.js";
import { parseJsonBody } from "../utils/http.js";
import { jsonSuccess } from "../utils/response.js";

export async function handleAuthRoute(
  req: Request,
  subPath: string,
  context?: Context
): Promise<Response | null> {
  const method = req.method.toUpperCase();

  if (subPath === "/auth/login" && method === "POST") {
    const raw = await parseJsonBody(req);
    const input = loginSchema.parse(raw);
    const ip = getClientIp(req, context);
    const rateKey = `login:${ip}:${input.email}`;

    await enforceLoginRateLimit(rateKey);

    const db = getDb();
    const rows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        passwordHash: users.passwordHash,
        roleId: users.roleId,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        roleName: roles.name,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.email, input.email))
      .limit(1);

    const userRow = rows[0];
    if (!userRow || !(await verifyPassword(input.password, userRow.passwordHash))) {
      await recordFailedLoginAttempt(rateKey);
      throw new UnauthorizedError("Invalid email or password");
    }

    if (!userRow.isActive) {
      throw new UnauthorizedError("Your account has been deactivated");
    }

    await clearLoginRateLimit(rateKey);

    const now = new Date();
    await db
      .update(users)
      .set({ lastLoginAt: now, updatedAt: now })
      .where(eq(users.id, userRow.id));

    await recordActivity(db, {
      userId: userRow.id,
      action: "USER_LOGIN",
      entityType: "user",
      entityId: userRow.id,
      ipAddress: ip,
    });

    const roleName = userRow.roleName as RoleName;
    const token = await signAuthToken({
      sub: userRow.id,
      email: userRow.email,
      roleId: userRow.roleId,
      roleName,
    });

    const authUser: AuthUser = {
      id: userRow.id,
      fullName: userRow.fullName,
      email: userRow.email,
      roleId: userRow.roleId,
      roleName,
      permissions: ROLE_PERMISSIONS_MAP[roleName] ?? [],
      isActive: userRow.isActive,
      lastLoginAt: now.toISOString(),
    };

    return jsonSuccess(
      { user: authUser, token },
      200,
      undefined,
      { "Set-Cookie": buildSessionCookieHeader(token, req) },
      req
    );
  }

  if (subPath === "/auth/logout" && method === "POST") {
    return jsonSuccess(
      { loggedOut: true },
      200,
      undefined,
      { "Set-Cookie": buildClearSessionCookieHeader(req) },
      req
    );
  }

  if (subPath === "/auth/me" && method === "GET") {
    const user = await requireAuth(req, context);
    return jsonSuccess({ user }, 200, undefined, undefined, req);
  }

  if (subPath === "/auth/profile" && method === "PATCH") {
    const user = await requireAuth(req, context);
    const raw = await parseJsonBody(req);
    const input = updateProfileSchema.parse(raw);
    const updated = await updateOwnProfile(user.id, input);
    return jsonSuccess({ user: updated }, 200, undefined, undefined, req);
  }

  return null;
}
