import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, FileText, Search } from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { reportsApi } from "@/services/endpoints";
import { useAuth } from "@/hooks/useAuth";
import { Pagination } from "@/components/ui/Pagination";
import { PERMISSIONS } from "@/types";

const REPORT_OPTIONS = [
  { id: "daily-sales", label: "Daily Sales Report", financial: true },
  { id: "monthly-sales", label: "Monthly Sales Report", financial: true },
  { id: "inventory-valuation", label: "Inventory Valuation Report", financial: true },
  { id: "low-stock", label: "Low Stock Report", financial: false },
  { id: "customer-orders", label: "Customer Orders Report", financial: false },
  { id: "best-selling", label: "Best-Selling Products Report", financial: false },
  { id: "revenue-analysis", label: "Revenue Analysis", financial: true },
  { id: "stock-movements", label: "Stock Movement Report", financial: false },
] as const;

export function ReportsPage() {
  const { hasPermission } = useAuth();
  const canFinancial = hasPermission(PERMISSIONS.REPORTS_FINANCIAL);

  const availableReports = REPORT_OPTIONS.filter(
    (r) => !r.financial || canFinancial
  );

  const [reportType, setReportType] = useState<string>(
    availableReports[0]?.id ?? "low-stock"
  );
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const reportQuery = useQuery({
    queryKey: ["reports", reportType, startDate, endDate, search, page],
    queryFn: () =>
      reportsApi.get({
        type: reportType,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        search,
        page,
        pageSize: 25,
      }),
  });

  const handleCsvExport = () => {
    const params = new URLSearchParams({ type: reportType });
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    if (search) params.set("search", search);
    window.open(`/api/reports/export?${params.toString()}`, "_blank");
  };

  const handlePdfExport = async () => {
    const fullReport = await reportsApi.get({
      type: reportType,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      search,
      page: 1,
      pageSize: 1000,
    });

    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(15);
    doc.text(`OIMS — ${fullReport.title}`, 14, 16);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(
      `Generated: ${new Date().toLocaleString()} | Range: ${startDate || "All"} to ${endDate || "Present"}`,
      14,
      23
    );

    autoTable(doc, {
      startY: 28,
      head: [fullReport.columns.map((c) => c.label)],
      body: fullReport.rows.map((r) =>
        fullReport.columns.map((c) => String(r[c.key] ?? ""))
      ),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30, 27, 75] },
    });

    doc.save(`oims-${reportType}-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Business Reports &amp; Exports
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            PostgreSQL-backed operational, financial, and compliance reports with
            CSV &amp; PDF exports
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCsvExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handlePdfExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <FileText className="w-4 h-4" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="flex flex-wrap gap-2">
        {availableReports.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => {
              setReportType(r.id);
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              reportType === r.id
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filter report records..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <input
          type="date"
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value);
            setPage(1);
          }}
          className="text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white"
        />
        <span className="text-xs text-slate-400">to</span>
        <input
          type="date"
          value={endDate}
          onChange={(e) => {
            setEndDate(e.target.value);
            setPage(1);
          }}
          className="text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white"
        />
      </div>

      {/* Summary Strip */}
      {reportQuery.data?.summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Object.entries(reportQuery.data.summary).map(([key, val]) => (
            <div
              key={key}
              className="bg-white rounded-xl border border-slate-200 px-4 py-3"
            >
              <p className="text-[11px] uppercase tracking-wide text-slate-400">
                {key.replace(/([A-Z])/g, " $1").trim()}
              </p>
              <p className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
                {String(val)}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Report Data Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            {reportQuery.data?.title ?? "Report"}
          </h2>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
            <Download className="w-3.5 h-3.5" />
            Live PostgreSQL query
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                {reportQuery.data?.columns.map((c) => (
                  <th key={c.key} className="px-4 py-3">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reportQuery.isLoading || !reportQuery.data ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-slate-400"
                  >
                    Generating report...
                  </td>
                </tr>
              ) : reportQuery.data.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={reportQuery.data.columns.length || 4}
                    className="px-4 py-8 text-center text-slate-400"
                  >
                    No records found for this report criteria.
                  </td>
                </tr>
              ) : (
                reportQuery.data.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/80">
                    {reportQuery.data!.columns.map((c) => (
                      <td key={c.key} className="px-4 py-2.5 text-slate-700 tabular-nums">
                        {String(row[c.key] ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {reportQuery.data?.meta && (
          <Pagination
            page={reportQuery.data.meta.page}
            totalPages={reportQuery.data.meta.totalPages}
            total={reportQuery.data.meta.total}
            onPageChange={setPage}
          />
        )}
      </div>
    </div>
  );
}
