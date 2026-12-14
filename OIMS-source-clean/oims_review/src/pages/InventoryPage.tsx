import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, History, Search, SlidersHorizontal } from "lucide-react";
import { inventoryApi } from "@/services/endpoints";
import { getApiErrorMessage } from "@/services/apiClient";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { PERMISSIONS, type InventoryItemDto } from "@/types";
import { formatCurrency, formatDateTime } from "@/utils/format";

export function InventoryPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const canAdjust = hasPermission(PERMISSIONS.INVENTORY_ADJUST);

  const [tab, setTab] = useState<"levels" | "movements">("levels");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState<InventoryItemDto | null>(null);
  const [movementType, setMovementType] = useState<
    "RESTOCK" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT" | "RETURN"
  >("RESTOCK");
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");
  const [minThreshold, setMinThreshold] = useState<string>("");

  const inventoryQuery = useQuery({
    queryKey: ["inventory", page, search, lowStockOnly],
    queryFn: () =>
      inventoryApi.list({
        page,
        pageSize: 15,
        search,
        lowStockOnly: lowStockOnly || undefined,
      }),
    enabled: tab === "levels",
  });

  const movementsQuery = useQuery({
    queryKey: ["inventory-movements", page, search],
    queryFn: () =>
      inventoryApi.movements({
        page,
        pageSize: 20,
        search,
      }),
    enabled: tab === "movements",
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      inventoryApi.adjust({
        productId: adjustTarget!.productId,
        movementType,
        quantity,
        reason,
        minimumStockLevel:
          minThreshold !== "" ? Number(minThreshold) : undefined,
      }),
    onSuccess: () => {
      showToast("Inventory adjusted and stock movement logged", "success");
      setAdjustTarget(null);
      setReason("");
      setQuantity(1);
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  const openAdjust = (item: InventoryItemDto) => {
    setAdjustTarget(item);
    setMovementType("RESTOCK");
    setQuantity(10);
    setReason("");
    setMinThreshold(String(item.minimumStockLevel));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Inventory &amp; Stock Movements
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Monitor stock availability, enforce minimum levels, and audit every unit change
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => {
              setTab("levels");
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
              tab === "levels"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Stock Levels
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("movements");
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
              tab === "movements"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Movement History
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={
              tab === "levels"
                ? "Search inventory by product or SKU..."
                : "Search movements by product, SKU, or reason..."
            }
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {tab === "levels" && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => {
                setLowStockOnly(e.target.checked);
                setPage(1);
              }}
              className="rounded border-slate-300 text-indigo-600"
            />
            Low stock only
          </label>
        )}
      </div>

      {tab === "levels" ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Available</th>
                  <th className="px-4 py-3 text-right">Min Level</th>
                  <th className="px-4 py-3 text-right">Valuation</th>
                  <th className="px-4 py-3">Status</th>
                  {canAdjust && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inventoryQuery.isLoading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                      Loading inventory...
                    </td>
                  </tr>
                ) : !inventoryQuery.data?.items.length ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                      No inventory records found.
                    </td>
                  </tr>
                ) : (
                  inventoryQuery.data.items.map((item) => (
                    <tr key={item.inventoryId} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {item.productName}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {item.sku}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.categoryName}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {item.quantityAvailable}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500 tabular-nums">
                        {item.minimumStockLevel}
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums">
                        {formatCurrency(item.totalValue)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            item.quantityAvailable === 0
                              ? "rose"
                              : item.isLowStock
                                ? "amber"
                                : "emerald"
                          }
                        >
                          {item.quantityAvailable === 0
                            ? "OUT OF STOCK"
                            : item.isLowStock
                              ? "LOW STOCK"
                              : "HEALTHY"}
                        </Badge>
                      </td>
                      {canAdjust && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openAdjust(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-medium"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                            Adjust Stock
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {inventoryQuery.data?.meta && (
            <Pagination
              page={inventoryQuery.data.meta.page}
              totalPages={inventoryQuery.data.meta.totalPages}
              total={inventoryQuery.data.meta.total}
              onPageChange={setPage}
            />
          )}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Before → After</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">User</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movementsQuery.isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      Loading movement history...
                    </td>
                  </tr>
                ) : !movementsQuery.data?.items.length ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      No stock movements found.
                    </td>
                  </tr>
                ) : (
                  movementsQuery.data.items.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                        {formatDateTime(m.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {m.productName}{" "}
                        <span className="text-slate-400 font-mono">({m.sku})</span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            m.movementType.includes("OUT") ||
                            m.movementType === "ORDER_DEDUCTION"
                              ? "amber"
                              : "indigo"
                          }
                        >
                          {m.movementType}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {m.quantity}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                        {m.previousQuantity} → {m.newQuantity}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{m.reason}</td>
                      <td className="px-4 py-3 text-slate-600">{m.userName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {movementsQuery.data?.meta && (
            <Pagination
              page={movementsQuery.data.meta.page}
              totalPages={movementsQuery.data.meta.totalPages}
              total={movementsQuery.data.meta.total}
              onPageChange={setPage}
            />
          )}
        </div>
      )}

      {/* Adjust Stock Modal */}
      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`Adjust Stock — ${adjustTarget?.productName ?? ""}`}
        subtitle={`Current available: ${adjustTarget?.quantityAvailable ?? 0} units`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            adjustMutation.mutate();
          }}
          className="space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Movement Type
              </label>
              <select
                value={movementType}
                onChange={(e) =>
                  setMovementType(
                    e.target.value as
                      | "RESTOCK"
                      | "ADJUSTMENT_IN"
                      | "ADJUSTMENT_OUT"
                      | "RETURN"
                  )
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="RESTOCK">RESTOCK (+)</option>
                <option value="ADJUSTMENT_IN">ADJUSTMENT IN (+)</option>
                <option value="RETURN">CUSTOMER RETURN (+)</option>
                <option value="ADJUSTMENT_OUT">ADJUSTMENT OUT (-)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Quantity
              </label>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                required
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Minimum Stock Threshold (Optional Update)
            </label>
            <input
              type="number"
              min={0}
              value={minThreshold}
              onChange={(e) => setMinThreshold(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Audit Reason
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., PO-2026-441 supplier delivery received"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              required
              minLength={3}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjustTarget(null)}
              className="px-4 py-2 rounded-lg border border-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adjustMutation.isPending}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {adjustMutation.isPending ? "Applying..." : "Apply Adjustment"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
