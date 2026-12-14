import type { Context } from "@netlify/functions";
import { PERMISSIONS } from "../../../shared/types/index.js";
import {
  createCustomerSchema,
  paginationQuerySchema,
  updateCustomerSchema,
  uuidSchema,
} from "../../../shared/validators/index.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import {
  createCustomer,
  deleteCustomer,
  getCustomerById,
  listCustomers,
  updateCustomer,
} from "../services/customerService.js";
import { getBooleanParam, getQuery, parseJsonBody } from "../utils/http.js";
import { jsonSuccess } from "../utils/response.js";

export async function handleCustomerRoutes(
  req: Request,
  subPath: string,
  context?: Context
): Promise<Response | null> {
  const method = req.method.toUpperCase();

  if (subPath === "/customers" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.CUSTOMERS_READ);
    const q = getQuery(req);
    const paging = paginationQuerySchema.parse(Object.fromEntries(q.entries()));
    const result = await listCustomers({
      page: paging.page,
      pageSize: paging.pageSize,
      search: paging.search,
      includeArchived: getBooleanParam(q, "includeArchived"),
    });
    return jsonSuccess(result.items, 200, result.meta, undefined, req);
  }

  if (subPath === "/customers" && method === "POST") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.CUSTOMERS_WRITE);
    const body = createCustomerSchema.parse(await parseJsonBody(req));
    const created = await createCustomer(body, user.id);
    return jsonSuccess(created, 201, undefined, undefined, req);
  }

  const customerMatch = subPath.match(/^\/customers\/([^/]+)$/);
  if (customerMatch) {
    const customerId = uuidSchema.parse(customerMatch[1]);

    if (method === "GET") {
      const user = await requireAuth(req, context);
      requirePermission(user, PERMISSIONS.CUSTOMERS_READ);
      const item = await getCustomerById(customerId);
      return jsonSuccess(item, 200, undefined, undefined, req);
    }

    if (method === "PATCH") {
      const user = await requireAuth(req, context);
      requirePermission(user, PERMISSIONS.CUSTOMERS_WRITE);
      const body = updateCustomerSchema.parse(await parseJsonBody(req));
      const updated = await updateCustomer(customerId, body, user.id);
      return jsonSuccess(updated, 200, undefined, undefined, req);
    }

    if (method === "DELETE") {
      const user = await requireAuth(req, context);
      requirePermission(user, PERMISSIONS.CUSTOMERS_DELETE);
      const result = await deleteCustomer(customerId, user.id);
      return jsonSuccess(result, 200, undefined, undefined, req);
    }
  }

  return null;
}
