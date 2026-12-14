import type { Context } from "@netlify/functions";
import { PERMISSIONS } from "../../../shared/types/index.js";
import { reportQuerySchema } from "../../../shared/validators/index.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import { generateReport } from "../services/reportService.js";
import { toCsv } from "../utils/csv.js";
import { getQuery } from "../utils/http.js";
import { buildSecurityHeaders, jsonSuccess } from "../utils/response.js";

export async function handleReportRoutes(
  req: Request,
  subPath: string,
  context?: Context
): Promise<Response | null> {
  const method = req.method.toUpperCase();

  if (subPath === "/reports" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.REPORTS_VIEW);

    const q = getQuery(req);
    const params = reportQuerySchema.parse(Object.fromEntries(q.entries()));
    if (
      ["inventory-valuation", "revenue-analysis", "daily-sales", "monthly-sales"].includes(
        params.type
      )
    ) {
      requirePermission(user, PERMISSIONS.REPORTS_FINANCIAL);
    }

    const report = await generateReport(params);
    return jsonSuccess(report, 200, report.meta, undefined, req);
  }

  if (subPath === "/reports/export" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.REPORTS_VIEW);

    const q = getQuery(req);
    const params = reportQuerySchema.parse({
      ...Object.fromEntries(q.entries()),
      page: 1,
      pageSize: 1000,
    });
    if (
      ["inventory-valuation", "revenue-analysis", "daily-sales", "monthly-sales"].includes(
        params.type
      )
    ) {
      requirePermission(user, PERMISSIONS.REPORTS_FINANCIAL);
    }

    const report = await generateReport(params);
    const csv = toCsv(report.columns, report.rows);
    const filename = `oims-${params.type}-${new Date().toISOString().slice(0, 10)}.csv`;

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        ...buildSecurityHeaders(req),
      },
    });
  }

  return null;
}
