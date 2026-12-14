import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Plus, Search, Trash2, XCircle } from "lucide-react";
import {
  customersApi,
  ordersApi,
  productsApi,
  settingsApi,
} from "@/services/endpoints";
import { getApiErrorMessage } from "@/services/apiClient";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";
import { Badge, orderStatusTone } from "@/components/ui/Badge";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import {
  ALLOWED_ORDER_TRANSITIONS,
  ORDER_STATUSES,
  PERMISSIONS,
  type OrderStatus,
} from "@/types";
import { formatCurrency, formatDateTime } from "@/utils/format";

interface DraftOrderItem {
  productId: string;
  quantity: number;
}

export function OrdersPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const canCreate = hasPermission(PERMISSIONS.ORDERS_CREATE);
  const canUpdateStatus = hasPermission(PERMISSIONS.ORDERS_UPDATE_STATUS);
  const canCancel = hasPermission(PERMISSIONS.ORDERS_CANCEL);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [items, setItems] = useState<DraftOrderItem[]>([
    { productId: "", quantity: 1 },
  ]);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [taxRate, setTaxRate] = useState(0.08);
  const [notes, setNotes] = useState("");

  const [viewingOrderId, setViewingOrderId] = useState<string | null>(null);
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ["orders", page, search, statusFilter],
    queryFn: () =>
      ordersApi.list({
        page,
        pageSize: 15,
        search,
        status: statusFilter || undefined,
      }),
  });

  const customersQuery = useQuery({
    queryKey: ["customers", "order-select"],
    queryFn: () => customersApi.list({ page: 1, pageSize: 100 }),
    enabled: canCreate,
  });

  const productsQuery = useQuery({
    queryKey: ["products", "order-select"],
    queryFn: () => productsApi.list({ page: 1, pageSize: 100 }),
    enabled: canCreate,
  });

  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: settingsApi.get,
    enabled: canCreate,
  });

  const orderDetailQuery = useQuery({
    queryKey: ["order-detail", viewingOrderId],
    queryFn: () => ordersApi.getById(viewingOrderId!),
    enabled: Boolean(viewingOrderId),
  });

  const productMap = useMemo(() => {
    const m = new Map<string, { name: string; sku: string; unitPrice: number; qty: number }>();
    for (const p of productsQuery.data?.items ?? []) {
      m.set(p.id, {
        name: p.name,
        sku: p.sku,
        unitPrice: Number(p.unitPrice),
        qty: p.quantityAvailable,
      });
    }
    return m;
  }, [productsQuery.data]);

  const previewTotals = useMemo(() => {
    const subtotal = items.reduce((sum, item) => {
      const p = productMap.get(item.productId);
      if (!p) return sum;
      return sum + p.unitPrice * (item.quantity || 0);
    }, 0);
    const taxable = Math.max(0, subtotal - (discountAmount || 0));
    const tax = taxable * (taxRate || 0);
    const total = taxable + tax;
    return { subtotal, tax, total };
  }, [items, productMap, discountAmount, taxRate]);

  const createMutation = useMutation({
    mutationFn: () =>
      ordersApi.create({
        customerId,
        items: items.filter((i) => i.productId && i.quantity > 0),
        discountAmount,
        taxRate,
        notes,
        idempotencyKey,
      }),
    onSuccess: (order) => {
      showToast(`Order ${order.orderNumber} created and stock deducted`, "success");
      setCreateOpen(false);
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrderStatus }) =>
      ordersApi.updateStatus(id, status),
    onSuccess: (updated) => {
      showToast(`Order ${updated.orderNumber} updated to ${updated.status}`, "success");
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-detail", updated.id] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) =>
      ordersApi.cancel(id, "Cancelled via Order Management Console"),
    onSuccess: (updated) => {
      showToast(
        `Order ${updated.orderNumber} cancelled and stock restored`,
        "success"
      );
      setCancelTargetId(null);
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-detail", updated.id] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  const openCreateModal = () => {
    setIdempotencyKey(crypto.randomUUID());
    setCustomerId(customersQuery.data?.items?.[0]?.id ?? "");
    const firstProd = productsQuery.data?.items?.find((p) => p.quantityAvailable > 0);
    setItems([{ productId: firstProd?.id ?? "", quantity: 1 }]);
    setDiscountAmount(0);
    setTaxRate(Number(settingsQuery.data?.defaultTaxRate ?? 0.08));
    setNotes("");
    setCreateOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Order Processing &amp; Fulfillment
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Transactional order creation with row-locked inventory deduction and
            auditable cancellations
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Create Order
          </button>
        )}
      </div>

      {/* Filters */}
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
            placeholder="Search by order #, customer name, or email..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Orders Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Order #</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Subtotal</th>
                <th className="px-4 py-3 text-right">Discount</th>
                <th className="px-4 py-3 text-right">Tax</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ordersQuery.isLoading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Loading orders...
                  </td>
                </tr>
              ) : !ordersQuery.data?.items.length ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No orders found.
                  </td>
                </tr>
              ) : (
                ordersQuery.data.items.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono font-semibold text-indigo-700">
                      {o.orderNumber}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{o.customerName}</p>
                      <p className="text-slate-400 text-[11px]">{o.customerEmail}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={orderStatusTone(o.status)}>{o.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatCurrency(o.subtotal)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-500">
                      {formatCurrency(o.discountAmount)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-500">
                      {formatCurrency(o.taxAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatCurrency(o.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatDateTime(o.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingOrderId(o.id)}
                          className="p-1.5 text-slate-500 hover:text-indigo-600 rounded hover:bg-indigo-50"
                          title="Inspect order"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canCancel &&
                          (o.status === "Pending" || o.status === "Processing") && (
                            <button
                              type="button"
                              onClick={() => setCancelTargetId(o.id)}
                              className="p-1.5 text-slate-500 hover:text-rose-600 rounded hover:bg-rose-50"
                              title="Cancel order"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {ordersQuery.data?.meta && (
          <Pagination
            page={ordersQuery.data.meta.page}
            totalPages={ordersQuery.data.meta.totalPages}
            total={ordersQuery.data.meta.total}
            onPageChange={setPage}
          />
        )}
      </div>

      {/* Create Order Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Order"
        subtitle="Server-side validation, pricing, and atomic stock deduction"
        maxWidth="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Customer
            </label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              required
            >
              <option value="">Select customer...</option>
              {customersQuery.data?.items.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} ({c.email})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-medium text-slate-700">Order Items</label>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [...prev, { productId: "", quantity: 1 }])
                }
                className="text-indigo-600 hover:text-indigo-700 font-medium"
              >
                + Add Line Item
              </button>
            </div>
            {items.map((item, idx) => {
              const selectedProd = productMap.get(item.productId);
              return (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200"
                >
                  <div className="col-span-7">
                    <select
                      value={item.productId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, productId: val } : row
                          )
                        );
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      required
                    >
                      <option value="">Select product...</option>
                      {productsQuery.data?.items.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.sku}) — ${p.unitPrice} [Stock:{" "}
                          {p.quantityAvailable}]
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      min={1}
                      max={selectedProd?.qty ?? 99999}
                      value={item.quantity}
                      onChange={(e) => {
                        const qty = Number(e.target.value);
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, quantity: qty } : row
                          )
                        );
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      required
                    />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 text-rose-500 hover:bg-rose-50 rounded"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Discount Amount ($)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Tax Rate (e.g. 0.08 = 8%)
              </label>
              <input
                type="number"
                min={0}
                max={1}
                step="0.005"
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Order Notes
            </label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery instructions or PO reference..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="bg-slate-900 text-white rounded-xl p-4 space-y-1">
            <div className="flex justify-between text-slate-300">
              <span>Estimated Subtotal</span>
              <span className="tabular-nums">
                {formatCurrency(previewTotals.subtotal)}
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Discount</span>
              <span className="tabular-nums">
                -{formatCurrency(discountAmount)}
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Estimated Tax</span>
              <span className="tabular-nums">{formatCurrency(previewTotals.tax)}</span>
            </div>
            <div className="flex justify-between font-bold text-sm pt-1 border-t border-white/10">
              <span>Estimated Total</span>
              <span className="tabular-nums">
                {formatCurrency(previewTotals.total)}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {createMutation.isPending ? "Submitting Order..." : "Submit Order"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Order Details Modal */}
      <Modal
        open={Boolean(viewingOrderId)}
        onClose={() => setViewingOrderId(null)}
        title={`Order ${orderDetailQuery.data?.orderNumber ?? ""}`}
        maxWidth="max-w-2xl"
      >
        {orderDetailQuery.isLoading || !orderDetailQuery.data ? (
          <p className="text-xs text-slate-500">Loading order details...</p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div>
                <p className="font-semibold text-slate-900">
                  {orderDetailQuery.data.customerName}
                </p>
                <p className="text-slate-500">
                  {orderDetailQuery.data.customerEmail} ·{" "}
                  {orderDetailQuery.data.customerPhone}
                </p>
                <p className="text-slate-500 mt-0.5">
                  {orderDetailQuery.data.customerAddress}
                </p>
              </div>
              <div className="text-right space-y-1">
                <Badge tone={orderStatusTone(orderDetailQuery.data.status)}>
                  {orderDetailQuery.data.status}
                </Badge>
                <p className="text-[11px] text-slate-400">
                  Created by {orderDetailQuery.data.createdByName}
                </p>
              </div>
            </div>

            {/* Status Transitions */}
            {canUpdateStatus &&
              ALLOWED_ORDER_TRANSITIONS[orderDetailQuery.data.status].length > 0 && (
                <div className="flex flex-wrap items-center gap-2 bg-indigo-50/70 border border-indigo-200 rounded-lg p-3">
                  <span className="font-medium text-indigo-900 mr-1">
                    Transition Status:
                  </span>
                  {ALLOWED_ORDER_TRANSITIONS[orderDetailQuery.data.status].map(
                    (nextStatus) =>
                      nextStatus === "Cancelled" ? (
                        canCancel && (
                          <button
                            key={nextStatus}
                            type="button"
                            onClick={() => setCancelTargetId(orderDetailQuery.data!.id)}
                            className="px-3 py-1.5 rounded-md bg-rose-600 text-white font-medium hover:bg-rose-700"
                          >
                            Cancel &amp; Restore Stock
                          </button>
                        )
                      ) : (
                        <button
                          key={nextStatus}
                          type="button"
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({
                              id: orderDetailQuery.data!.id,
                              status: nextStatus,
                            })
                          }
                          className="px-3 py-1.5 rounded-md bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50"
                        >
                          Mark as {nextStatus}
                        </button>
                      )
                  )}
                </div>
              )}

            {/* Line Items */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">SKU</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Unit Price</th>
                    <th className="px-3 py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orderDetailQuery.data.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-medium">{item.productName}</td>
                      <td className="px-3 py-2 font-mono text-slate-500">
                        {item.sku}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatCurrency(item.unitPrice)}
                      </td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums">
                        {formatCurrency(item.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <div className="w-64 space-y-1 text-right">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal</span>
                  <span>{formatCurrency(orderDetailQuery.data.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Discount</span>
                  <span>
                    -{formatCurrency(orderDetailQuery.data.discountAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Tax</span>
                  <span>{formatCurrency(orderDetailQuery.data.taxAmount)}</span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 text-sm pt-1 border-t border-slate-200">
                  <span>Total</span>
                  <span>{formatCurrency(orderDetailQuery.data.totalAmount)}</span>
                </div>
              </div>
            </div>

            {/* Stock Movement Audit */}
            {orderDetailQuery.data.movements.length > 0 && (
              <div>
                <h4 className="font-semibold text-slate-800 mb-1.5">
                  Inventory Transaction Audit
                </h4>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {orderDetailQuery.data.movements.map((m) => (
                    <div
                      key={m.id}
                      className="px-3 py-2 flex items-center justify-between"
                    >
                      <span>
                        <strong>{m.movementType}</strong> — {m.productName} (
                        {m.previousQuantity} → {m.newQuantity})
                      </span>
                      <span className="text-slate-400">
                        {formatDateTime(m.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTargetId)}
        onClose={() => setCancelTargetId(null)}
        onConfirm={() => cancelTargetId && cancelMutation.mutate(cancelTargetId)}
        title="Cancel Order & Restore Inventory"
        message="Cancelling this order will mark it as Cancelled and atomically restore deducted product quantities back to inventory. This action cannot be undone."
        confirmLabel="Cancel Order"
        danger
        loading={cancelMutation.isPending}
      />
    </div>
  );
}
