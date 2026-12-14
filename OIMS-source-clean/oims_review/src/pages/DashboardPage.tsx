import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Building2,
  ClipboardList,
  Clock,
  DollarSign,
  Package,
  TrendingUp,
  Users,
  Warehouse,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { dashboardApi } from "@/services/endpoints";
import { StatCard } from "@/components/ui/StatCard";
import { Badge, orderStatusTone } from "@/components/ui/Badge";
import { formatCurrency, formatDateTime } from "@/utils/format";

const PIE_COLORS = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444"];

export function DashboardPage() {
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const { data, isLoading, isError } = useQuery({
    queryKey: ["dashboard", startDate, endDate],
    queryFn: () =>
      dashboardApi.getMetrics({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      }),
  });

  return (
    <div className="space-y-6">
      {/* Header & Date Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Executive Operations Dashboard
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time order pipeline, inventory valuation, and revenue analytics
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Start date"
            className="text-xs px-3 py-1.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="End date"
            className="text-xs px-3 py-1.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setStartDate("");
                setEndDate("");
              }}
              className="text-xs px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse"
            />
          ))}
        </div>
      ) : isError || !data ? (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-sm text-rose-800">
          Failed to load live dashboard metrics from PostgreSQL.
        </div>
      ) : (
        <>
          {/* 8 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Total Revenue"
              value={formatCurrency(data.totalRevenue)}
              subtext="Non-cancelled orders"
              icon={DollarSign}
              tone="emerald"
            />
            <StatCard
              label="Inventory Value"
              value={formatCurrency(data.totalInventoryValue)}
              subtext="Active on-hand stock"
              icon={Warehouse}
              tone="indigo"
            />
            <StatCard
              label="Total Orders"
              value={data.totalOrders}
              subtext={`${data.pendingOrdersCount} pending`}
              icon={ClipboardList}
              tone="indigo"
            />
            <StatCard
              label="Pending Orders"
              value={data.pendingOrdersCount}
              subtext="Awaiting fulfillment"
              icon={Clock}
              tone="amber"
            />
            <StatCard
              label="Total Products"
              value={data.totalProducts}
              subtext="Active catalog SKUs"
              icon={Package}
              tone="slate"
            />
            <StatCard
              label="Low Stock Products"
              value={data.lowStockProductsCount}
              subtext="At or below min level"
              icon={AlertTriangle}
              tone={data.lowStockProductsCount > 0 ? "rose" : "emerald"}
            />
            <StatCard
              label="Total Customers"
              value={data.totalCustomers}
              subtext="Active accounts"
              icon={Users}
              tone="slate"
            />
            <StatCard
              label="Total Suppliers"
              value={data.totalSuppliers}
              subtext="Active vendors"
              icon={Building2}
              tone="slate"
            />
          </div>

          {/* Primary Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. Monthly Sales Analytics */}
            <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Monthly Sales Analytics
                  </h2>
                  <p className="text-xs text-slate-500">
                    Monthly revenue &amp; order volume
                  </p>
                </div>
                <TrendingUp className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="h-64">
                {data.monthlySales.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    No monthly sales data for selected range.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.monthlySales}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        dataKey="revenue"
                        name="Revenue ($)"
                        fill="#4f46e5"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="orders"
                        name="Orders"
                        fill="#0ea5e9"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* 2. Revenue Trends */}
            <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-xs">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Revenue Trends
                </h2>
                <p className="text-xs text-slate-500">
                  Daily recognized revenue progression
                </p>
              </div>
              <div className="h-64">
                {data.revenueTrends.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    No revenue trend data for selected range.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.revenueTrends}>
                      <defs>
                        <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        name="Revenue ($)"
                        stroke="#4f46e5"
                        strokeWidth={2}
                        fill="url(#revFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Secondary Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 3. Order Status Distribution */}
            <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-xs">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Order Status Distribution
                </h2>
                <p className="text-xs text-slate-500">
                  Breakdown of order lifecycle states
                </p>
              </div>
              <div className="h-64">
                {data.orderStatusDistribution.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    No orders recorded yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.orderStatusDistribution}
                        dataKey="count"
                        nameKey="status"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={84}
                        paddingAngle={3}
                      >
                        {data.orderStatusDistribution.map((_, idx) => (
                          <Cell
                            key={idx}
                            fill={PIE_COLORS[idx % PIE_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* 4. Inventory Distribution */}
            <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-xs">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Inventory Distribution by Category
                </h2>
                <p className="text-xs text-slate-500">
                  Stock valuation ($) across categories
                </p>
              </div>
              <div className="h-64">
                {data.inventoryDistribution.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    No inventory data available.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.inventoryDistribution}
                      layout="vertical"
                      margin={{ left: 20 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={120}
                        tick={{ fontSize: 11 }}
                      />
                      <Tooltip />
                      <Bar
                        dataKey="totalValue"
                        name="Valuation ($)"
                        fill="#10b981"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Operational Tables Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 5. Top-Selling Products */}
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">
                  Top-Selling Products
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Product</th>
                      <th className="px-4 py-2.5">SKU</th>
                      <th className="px-4 py-2.5 text-right">Units Sold</th>
                      <th className="px-4 py-2.5 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.topSellingProducts.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                          No sales recorded yet.
                        </td>
                      </tr>
                    ) : (
                      data.topSellingProducts.map((p) => (
                        <tr key={p.productId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {p.name}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500">{p.sku}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {p.unitsSold}
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                            {formatCurrency(p.revenue)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 6. Recent Orders */}
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">
                  Recent Orders
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Order #</th>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recentOrders.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                          No orders found.
                        </td>
                      </tr>
                    ) : (
                      data.recentOrders.map((o) => (
                        <tr key={o.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-medium text-indigo-700">
                            {o.orderNumber}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">
                            {o.customerName}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge tone={orderStatusTone(o.status)}>
                              {o.status}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                            {formatCurrency(o.totalAmount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Alerts & Activity Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 7. Low Stock Alerts */}
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Low Stock Alerts
                </h2>
                <Badge tone={data.lowStockAlerts.length > 0 ? "amber" : "emerald"}>
                  {data.lowStockAlerts.length} item(s)
                </Badge>
              </div>
              <div className="divide-y divide-slate-100">
                {data.lowStockAlerts.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-400">
                    All products are above minimum stock levels.
                  </p>
                ) : (
                  data.lowStockAlerts.map((item) => (
                    <div
                      key={item.productId}
                      className="px-5 py-3 flex items-center justify-between gap-4 text-xs"
                    >
                      <div>
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="text-slate-500">
                          {item.sku} · Supplier: {item.supplierName}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <Badge
                          tone={item.quantityAvailable === 0 ? "rose" : "amber"}
                        >
                          {item.quantityAvailable} / {item.minimumStockLevel} min
                        </Badge>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 8. Recent Activities */}
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">
                  Recent Audit Activities
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {data.recentActivities.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-400">
                    No activity events logged yet.
                  </p>
                ) : (
                  data.recentActivities.map((act) => (
                    <div
                      key={act.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">
                          {act.action.replace(/_/g, " ")}
                        </p>
                        <p className="text-slate-500 truncate">
                          {act.entityType} · {act.userName ?? "System"}
                        </p>
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {formatDateTime(act.createdAt)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
