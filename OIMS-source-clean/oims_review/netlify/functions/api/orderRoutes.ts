import type { Context } from "@netlify/functions";
import { ORDER_STATUSES, PERMISSIONS, type OrderStatus } from "../../../shared/types/index.js";
import {
  createOrderSchema,
  paginationQuerySchema,
  updateOrderStatusSchema,
  uuidSchema,
} from "../../../shared/validators/index.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import {
  createOrder,
  getOrderById,
  listOrders,
  updateOrderStatus,
} from "../services/orderService.js";
import { getQuery, parseJsonBody } from "../utils/http.js";
import { jsonSuccess } from "../utils/response.js";

export async function handleOrderRoutes(
  req: Request,
  subPath: string,
  context?: Context
): Promise<Response | null> {
  const method = req.method.toUpperCase();

  if (subPath === "/orders" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.ORDERS_READ);
    const q = getQuery(req);
    const paging = paginationQuerySchema.parse(Object.fromEntries(q.entries()));
    const statusParam = q.get("status");
    const status =
      statusParam && ORDER_STATUSES.includes(statusParam as OrderStatus)
        ? (statusParam as OrderStatus)
        : undefined;

    const result = await listOrders({
      page: paging.page,
      pageSize: paging.pageSize,
      search: paging.search,
      status,
      customerId: q.get("customerId") || undefined,
      startDate: q.get("startDate") || undefined,
      endDate: q.get("endDate") || undefined,
    });
    return jsonSuccess(result.items, 200, result.meta, undefined, req);
  }

  if (subPath === "/orders" && method === "POST") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.ORDERS_CREATE);
    const raw = (await parseJsonBody(req)) as Record<string, unknown>;
    const headerIdem = req.headers.get("idempotency-key") ?? undefined;
    const body = createOrderSchema.parse({
      ...raw,
      idempotencyKey: raw?.idempotencyKey ?? headerIdem,
    });
    const result = await createOrder(body, user.id);
    return jsonSuccess(
      result.order,
      result.idempotentReplay ? 200 : 201,
      undefined,
      undefined,
      req
    );
  }

  const orderMatch = subPath.match(/^\/orders\/([^/]+)$/);
  if (orderMatch && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.ORDERS_READ);
    const orderId = uuidSchema.parse(orderMatch[1]);
    const order = await getOrderById(orderId);
    return jsonSuccess(order, 200, undefined, undefined, req);
  }

  const statusMatch = subPath.match(/^\/orders\/([^/]+)\/status$/);
  if (statusMatch && method === "PATCH") {
    const user = await requireAuth(req, context);
    const orderId = uuidSchema.parse(statusMatch[1]);
    const body = updateOrderStatusSchema.parse(await parseJsonBody(req));
    if (body.status === "Cancelled") {
      requirePermission(user, PERMISSIONS.ORDERS_CANCEL);
    } else {
      requirePermission(user, PERMISSIONS.ORDERS_UPDATE_STATUS);
    }
    const updated = await updateOrderStatus(orderId, body.status, user.id, body.reason);
    return jsonSuccess(updated, 200, undefined, undefined, req);
  }

  const cancelMatch = subPath.match(/^\/orders\/([^/]+)\/cancel$/);
  if (cancelMatch && method === "POST") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.ORDERS_CANCEL);
    const orderId = uuidSchema.parse(cancelMatch[1]);
    let reason: string | undefined;
    try {
      const raw = (await req.json()) as { reason?: string };
      reason = raw?.reason;
    } catch {
      reason = undefined;
    }
    const updated = await updateOrderStatus(orderId, "Cancelled", user.id, reason);
    return jsonSuccess(updated, 200, undefined, undefined, req);
  }

  return null;
}
