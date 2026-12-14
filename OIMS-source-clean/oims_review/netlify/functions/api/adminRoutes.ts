import type { Context } from "@netlify/functions";
import { desc, eq, or, isNull, sql } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import { activityLogs, notifications, users } from "../../../src/db/schema/index.js";
import { PERMISSIONS } from "../../../shared/types/index.js";
import {
  createUserSchema,
  paginationQuerySchema,
  updateSettingsSchema,
  updateUserSchema,
  uuidSchema,
} from "../../../shared/validators/index.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import {
  createUser,
  getSystemSettings,
  listRoles,
  listUsers,
  updateSystemSettings,
  updateUser,
} from "../services/userService.js";
import { getQuery, parseJsonBody } from "../utils/http.js";
import { jsonSuccess } from "../utils/response.js";

export async function handleAdminRoutes(
  req: Request,
  subPath: string,
  context?: Context
): Promise<Response | null> {
  const method = req.method.toUpperCase();
  const db = getDb();

  // Notifications
  if (subPath === "/notifications" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.NOTIFICATIONS_READ);

    const items = await db
      .select()
      .from(notifications)
      .where(or(isNull(notifications.userId), eq(notifications.userId, user.id)))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    const unreadCount = items.filter((n) => !n.isRead).length;
    return jsonSuccess({ items, unreadCount }, 200, undefined, undefined, req);
  }

  const readMatch = subPath.match(/^\/notifications\/([^/]+)\/read$/);
  if (readMatch && method === "PATCH") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.NOTIFICATIONS_READ);
    const id = uuidSchema.parse(readMatch[1]);

    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.id, id))
      .returning();

    return jsonSuccess(updated ?? { id, isRead: true }, 200, undefined, undefined, req);
  }

  if (subPath === "/notifications/read-all" && method === "POST") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.NOTIFICATIONS_READ);

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(or(isNull(notifications.userId), eq(notifications.userId, user.id)));

    return jsonSuccess({ markedAllRead: true }, 200, undefined, undefined, req);
  }

  // Activity / Audit logs
  if (subPath === "/activity" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.AUDIT_VIEW);
    const q = getQuery(req);
    const paging = paginationQuerySchema.parse(Object.fromEntries(q.entries()));

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(activityLogs);

    const items = await db
      .select({
        id: activityLogs.id,
        action: activityLogs.action,
        entityType: activityLogs.entityType,
        entityId: activityLogs.entityId,
        details: activityLogs.details,
        ipAddress: activityLogs.ipAddress,
        userId: activityLogs.userId,
        userName: users.fullName,
        userEmail: users.email,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .leftJoin(users, eq(activityLogs.userId, users.id))
      .orderBy(desc(activityLogs.createdAt))
      .limit(paging.pageSize)
      .offset((paging.page - 1) * paging.pageSize);

    return jsonSuccess(
      items,
      200,
      {
        page: paging.page,
        pageSize: paging.pageSize,
        total: count,
        totalPages: Math.max(1, Math.ceil(count / paging.pageSize)),
      },
      undefined,
      req
    );
  }

  // User management
  if (subPath === "/roles" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.USERS_MANAGE);
    const items = await listRoles();
    return jsonSuccess(items, 200, undefined, undefined, req);
  }

  if (subPath === "/users" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.USERS_MANAGE);
    const items = await listUsers();
    return jsonSuccess(items, 200, undefined, undefined, req);
  }

  if (subPath === "/users" && method === "POST") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.USERS_MANAGE);
    const body = createUserSchema.parse(await parseJsonBody(req));
    const created = await createUser(body, user.id);
    return jsonSuccess(created, 201, undefined, undefined, req);
  }

  const userMatch = subPath.match(/^\/users\/([^/]+)$/);
  if (userMatch && method === "PATCH") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.USERS_MANAGE);
    const targetId = uuidSchema.parse(userMatch[1]);
    const body = updateUserSchema.parse(await parseJsonBody(req));
    const updated = await updateUser(targetId, body, user.id);
    return jsonSuccess(updated, 200, undefined, undefined, req);
  }

  // Settings
  if (subPath === "/settings" && method === "GET") {
    await requireAuth(req, context);
    const settings = await getSystemSettings();
    return jsonSuccess(settings, 200, undefined, undefined, req);
  }

  if (subPath === "/settings" && method === "PATCH") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.SETTINGS_MANAGE);
    const body = updateSettingsSchema.parse(await parseJsonBody(req));
    const updated = await updateSystemSettings(body, user.id);
    return jsonSuccess(updated, 200, undefined, undefined, req);
  }

  return null;
}
