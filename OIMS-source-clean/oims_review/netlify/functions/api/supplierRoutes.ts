import type { Context } from "@netlify/functions";
import { PERMISSIONS } from "../../../shared/types/index.js";
import {
  createSupplierSchema,
  paginationQuerySchema,
  updateSupplierSchema,
  uuidSchema,
} from "../../../shared/validators/index.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import {
  createSupplier,
  deleteSupplier,
  getSupplierById,
  listSuppliers,
  updateSupplier,
} from "../services/supplierService.js";
import { getBooleanParam, getQuery, parseJsonBody } from "../utils/http.js";
import { jsonSuccess } from "../utils/response.js";

export async function handleSupplierRoutes(
  req: Request,
  subPath: string,
  context?: Context
): Promise<Response | null> {
  const method = req.method.toUpperCase();

  if (subPath === "/suppliers" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.SUPPLIERS_READ);
    const q = getQuery(req);
    const paging = paginationQuerySchema.parse(Object.fromEntries(q.entries()));
    const result = await listSuppliers({
      page: paging.page,
      pageSize: paging.pageSize,
      search: paging.search,
      includeArchived: getBooleanParam(q, "includeArchived"),
    });
    return jsonSuccess(result.items, 200, result.meta, undefined, req);
  }

  if (subPath === "/suppliers" && method === "POST") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.SUPPLIERS_WRITE);
    const body = createSupplierSchema.parse(await parseJsonBody(req));
    const created = await createSupplier(body, user.id);
    return jsonSuccess(created, 201, undefined, undefined, req);
  }

  const supplierMatch = subPath.match(/^\/suppliers\/([^/]+)$/);
  if (supplierMatch) {
    const supplierId = uuidSchema.parse(supplierMatch[1]);

    if (method === "GET") {
      const user = await requireAuth(req, context);
      requirePermission(user, PERMISSIONS.SUPPLIERS_READ);
      const item = await getSupplierById(supplierId);
      return jsonSuccess(item, 200, undefined, undefined, req);
    }

    if (method === "PATCH") {
      const user = await requireAuth(req, context);
      requirePermission(user, PERMISSIONS.SUPPLIERS_WRITE);
      const body = updateSupplierSchema.parse(await parseJsonBody(req));
      const updated = await updateSupplier(supplierId, body, user.id);
      return jsonSuccess(updated, 200, undefined, undefined, req);
    }

    if (method === "DELETE") {
      const user = await requireAuth(req, context);
      requirePermission(user, PERMISSIONS.SUPPLIERS_DELETE);
      const result = await deleteSupplier(supplierId, user.id);
      return jsonSuccess(result, 200, undefined, undefined, req);
    }
  }

  return null;
}
