import type { Context } from "@netlify/functions";
import { PERMISSIONS } from "../../../shared/types/index.js";
import {
  adjustInventorySchema,
  paginationQuerySchema,
} from "../../../shared/validators/index.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import {
  adjustInventory,
  listInventory,
  listStockMovements,
} from "../services/inventoryService.js";
import { getBooleanParam, getQuery, parseJsonBody } from "../utils/http.js";
import { jsonSuccess } from "../utils/response.js";

export async function handleInventoryRoutes(
  req: Request,
  subPath: string,
  context?: Context
): Promise<Response | null> {
  const method = req.method.toUpperCase();

  if (subPath === "/inventory" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.INVENTORY_READ);
    const q = getQuery(req);
    const paging = paginationQuerySchema.parse(Object.fromEntries(q.entries()));
    const result = await listInventory({
      page: paging.page,
      pageSize: paging.pageSize,
      search: paging.search,
      lowStockOnly: getBooleanParam(q, "lowStockOnly"),
      categoryId: q.get("categoryId") || undefined,
    });
    return jsonSuccess(result.items, 200, result.meta, undefined, req);
  }

  if (subPath === "/inventory/adjust" && method === "POST") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.INVENTORY_ADJUST);
    const body = adjustInventorySchema.parse(await parseJsonBody(req));
    const result = await adjustInventory(body, user.id);
    return jsonSuccess(result, 200, undefined, undefined, req);
  }

  if (subPath === "/inventory/movements" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.INVENTORY_READ);
    const q = getQuery(req);
    const paging = paginationQuerySchema.parse(Object.fromEntries(q.entries()));
    const result = await listStockMovements({
      page: paging.page,
      pageSize: paging.pageSize,
      search: paging.search,
      productId: q.get("productId") || undefined,
      movementType: q.get("movementType") || undefined,
      startDate: q.get("startDate") || undefined,
      endDate: q.get("endDate") || undefined,
    });
    return jsonSuccess(result.items, 200, result.meta, undefined, req);
  }

  return null;
}
