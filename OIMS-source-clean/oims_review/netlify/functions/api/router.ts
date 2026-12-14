import "dotenv/config";
import type { Context } from "@netlify/functions";
import { checkDatabaseConnection } from "../../../src/db/index.js";
import { NotFoundError } from "../utils/errors.js";
import { buildSecurityHeaders, handleError, jsonSuccess } from "../utils/response.js";
import { handleAdminRoutes } from "./adminRoutes.js";
import { handleAiRoutes } from "./aiRoutes.js";
import { handleAuthRoute } from "./authRoutes.js";
import { handleCustomerRoutes } from "./customerRoutes.js";
import { handleDashboardRoutes } from "./dashboardRoutes.js";
import { handleInventoryRoutes } from "./inventoryRoutes.js";
import { handleOrderRoutes } from "./orderRoutes.js";
import { handleProductRoutes } from "./productRoutes.js";
import { handleReportRoutes } from "./reportRoutes.js";
import { handleSupplierRoutes } from "./supplierRoutes.js";

function normalizeApiPath(urlString: string): string {
  const { pathname } = new URL(urlString);
  if (pathname.startsWith("/api/")) return pathname.slice(4);
  if (pathname === "/api") return "/";
  if (pathname.startsWith("/.netlify/functions/api/")) {
    return pathname.slice("/.netlify/functions/api".length);
  }
  if (pathname === "/.netlify/functions/api") return "/";
  return pathname;
}

export async function routeApiRequest(
  req: Request,
  context?: Context
): Promise<Response> {
  if (req.method.toUpperCase() === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: buildSecurityHeaders(req),
    });
  }

  try {
    const subPath = normalizeApiPath(req.url);

    if (subPath === "/health" && req.method.toUpperCase() === "GET") {
      const dbHealth = await checkDatabaseConnection();
      return jsonSuccess(
        {
          status: dbHealth.ok ? "healthy" : "degraded",
          service: "oims-api",
          timestamp: new Date().toISOString(),
          database: dbHealth,
        },
        dbHealth.ok ? 200 : 503,
        undefined,
        undefined,
        req
      );
    }

    const handlers = [
      handleAuthRoute,
      handleDashboardRoutes,
      handleProductRoutes,
      handleInventoryRoutes,
      handleCustomerRoutes,
      handleSupplierRoutes,
      handleOrderRoutes,
      handleReportRoutes,
      handleAiRoutes,
      handleAdminRoutes,
    ];

    for (const handler of handlers) {
      const res = await handler(req, subPath, context);
      if (res) return res;
    }

    throw new NotFoundError(`Endpoint '${subPath}' not found`);
  } catch (err) {
    return handleError(err, req);
  }
}
