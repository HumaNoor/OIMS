import type { Context } from "@netlify/functions";
import { PERMISSIONS } from "../../../shared/types/index.js";
import {
  createCategorySchema,
  createProductSchema,
  paginationQuerySchema,
  updateProductSchema,
  uuidSchema,
} from "../../../shared/validators/index.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import {
  createCategory,
  createProduct,
  deleteProduct,
  getProductById,
  listCategories,
  listProducts,
  updateProduct,
} from "../services/productService.js";
import { getBooleanParam, getQuery, parseJsonBody } from "../utils/http.js";
import { jsonSuccess } from "../utils/response.js";

export async function handleProductRoutes(
  req: Request,
  subPath: string,
  context?: Context
): Promise<Response | null> {
  const method = req.method.toUpperCase();

  if (subPath === "/categories" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.PRODUCTS_READ);
    const items = await listCategories();
    return jsonSuccess(items, 200, undefined, undefined, req);
  }

  if (subPath === "/categories" && method === "POST") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.PRODUCTS_WRITE);
    const body = createCategorySchema.parse(await parseJsonBody(req));
    const created = await createCategory(body, user.id);
    return jsonSuccess(created, 201, undefined, undefined, req);
  }

  if (subPath === "/products" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.PRODUCTS_READ);
    const q = getQuery(req);
    const paging = paginationQuerySchema.parse(Object.fromEntries(q.entries()));
    const result = await listProducts({
      ...paging,
      categoryId: q.get("categoryId") || undefined,
      supplierId: q.get("supplierId") || undefined,
      lowStockOnly: getBooleanParam(q, "lowStockOnly"),
      includeInactive: getBooleanParam(q, "includeInactive"),
    });
    return jsonSuccess(result.items, 200, result.meta, undefined, req);
  }

  if (subPath === "/products" && method === "POST") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.PRODUCTS_WRITE);
    const body = createProductSchema.parse(await parseJsonBody(req));
    const created = await createProduct(body, user.id);
    return jsonSuccess(created, 201, undefined, undefined, req);
  }

  const productMatch = subPath.match(/^\/products\/([^/]+)$/);
  if (productMatch) {
    const productId = uuidSchema.parse(productMatch[1]);

    if (method === "GET") {
      const user = await requireAuth(req, context);
      requirePermission(user, PERMISSIONS.PRODUCTS_READ);
      const item = await getProductById(productId);
      return jsonSuccess(item, 200, undefined, undefined, req);
    }

    if (method === "PATCH") {
      const user = await requireAuth(req, context);
      requirePermission(user, PERMISSIONS.PRODUCTS_WRITE);
      const body = updateProductSchema.parse(await parseJsonBody(req));
      const updated = await updateProduct(productId, body, user.id);
      return jsonSuccess(updated, 200, undefined, undefined, req);
    }

    if (method === "DELETE") {
      const user = await requireAuth(req, context);
      requirePermission(user, PERMISSIONS.PRODUCTS_DELETE);
      const result = await deleteProduct(productId, user.id);
      return jsonSuccess(result, 200, undefined, undefined, req);
    }
  }

  return null;
}
