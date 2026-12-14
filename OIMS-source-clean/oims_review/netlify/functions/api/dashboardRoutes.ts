import type { Context } from "@netlify/functions";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import { customers, orders, products, suppliers } from "../../../src/db/schema/index.js";
import { PERMISSIONS } from "../../../shared/types/index.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import { getDashboardMetrics } from "../services/dashboardService.js";
import { getQuery } from "../utils/http.js";
import { jsonSuccess } from "../utils/response.js";

export async function handleDashboardRoutes(
  req: Request,
  subPath: string,
  context?: Context
): Promise<Response | null> {
  const method = req.method.toUpperCase();

  if (subPath === "/dashboard" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.DASHBOARD_VIEW);
    const q = getQuery(req);
    const metrics = await getDashboardMetrics({
      startDate: q.get("startDate") || undefined,
      endDate: q.get("endDate") || undefined,
    });
    return jsonSuccess(metrics, 200, undefined, undefined, req);
  }

  if (subPath === "/search" && method === "GET") {
    const user = await requireAuth(req, context);
    const q = getQuery(req);
    const term = (q.get("q") ?? "").trim();
    if (term.length < 2) {
      return jsonSuccess(
        { products: [], orders: [], customers: [], suppliers: [] },
        200,
        undefined,
        undefined,
        req
      );
    }

    const db = getDb();
    const pattern = `%${term}%`;

    const [foundProducts, foundOrders, foundCustomers, foundSuppliers] =
      await Promise.all([
        user.permissions.includes(PERMISSIONS.PRODUCTS_READ)
          ? db
              .select({
                id: products.id,
                name: products.name,
                sku: products.sku,
                unitPrice: products.unitPrice,
              })
              .from(products)
              .where(
                and(
                  eq(products.isActive, true),
                  or(ilike(products.name, pattern), ilike(products.sku, pattern))!
                )
              )
              .limit(6)
          : Promise.resolve([]),
        user.permissions.includes(PERMISSIONS.ORDERS_READ)
          ? db
              .select({
                id: orders.id,
                orderNumber: orders.orderNumber,
                status: orders.status,
                totalAmount: orders.totalAmount,
              })
              .from(orders)
              .where(ilike(orders.orderNumber, pattern))
              .orderBy(desc(orders.createdAt))
              .limit(6)
          : Promise.resolve([]),
        user.permissions.includes(PERMISSIONS.CUSTOMERS_READ)
          ? db
              .select({
                id: customers.id,
                fullName: customers.fullName,
                email: customers.email,
              })
              .from(customers)
              .where(
                and(
                  eq(customers.isArchived, false),
                  or(
                    ilike(customers.fullName, pattern),
                    ilike(customers.email, pattern)
                  )!
                )
              )
              .limit(6)
          : Promise.resolve([]),
        user.permissions.includes(PERMISSIONS.SUPPLIERS_READ)
          ? db
              .select({
                id: suppliers.id,
                name: suppliers.name,
                email: suppliers.email,
              })
              .from(suppliers)
              .where(
                and(
                  eq(suppliers.isArchived, false),
                  or(ilike(suppliers.name, pattern), ilike(suppliers.email, pattern))!
                )
              )
              .limit(6)
          : Promise.resolve([]),
      ]);

    return jsonSuccess(
      {
        products: foundProducts,
        orders: foundOrders,
        customers: foundCustomers,
        suppliers: foundSuppliers,
      },
      200,
      undefined,
      undefined,
      req
    );
  }

  return null;
}
