import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { createSupplierSchema } from "@shared/validators";
import type { z } from "zod";
import { suppliersApi } from "@/services/endpoints";
import { getApiErrorMessage } from "@/services/apiClient";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { PERMISSIONS, type SupplierDto } from "@/types";
import { formatCurrency, formatDateTime } from "@/utils/format";

type SupplierFormValues = z.infer<typeof createSupplierSchema>;

export function SuppliersPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const canWrite = hasPermission(PERMISSIONS.SUPPLIERS_WRITE);
  const canDelete = hasPermission(PERMISSIONS.SUPPLIERS_DELETE);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierDto | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<SupplierDto | null>(null);

  const suppliersQuery = useQuery({
    queryKey: ["suppliers", page, search],
    queryFn: () => suppliersApi.list({ page, pageSize: 15, search }),
  });

  const detailQuery = useQuery({
    queryKey: ["supplier-detail", viewingId],
    queryFn: () => suppliersApi.getById(viewingId!),
    enabled: Boolean(viewingId),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SupplierFormValues>({
    resolver: zodResolver(createSupplierSchema),
  });

  const saveMutation = useMutation({
    mutationFn: (values: SupplierFormValues) =>
      editing
        ? suppliersApi.update(editing.id, values)
        : suppliersApi.create(values),
    onSuccess: () => {
      showToast(editing ? "Supplier updated" : "Supplier created", "success");
      setFormOpen(false);
      setEditing(null);
      reset();
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => suppliersApi.remove(id),
    onSuccess: (res) => {
      showToast(
        res.archived
          ? "Supplier archived because active/historical products depend on it"
          : "Supplier deleted",
        "success"
      );
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Supplier Management
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage vendor directory, supplied product catalogs, and stock replenishment
            history
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              reset({ name: "", email: "", phone: "", address: "" });
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Plus className="w-4 h-4" />
            Add Supplier
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search suppliers by name, email, or phone..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Supplier Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Address</th>
                <th className="px-4 py-3 text-right">Supplied SKUs</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {suppliersQuery.isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Loading suppliers...
                  </td>
                </tr>
              ) : !suppliersQuery.data?.items.length ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No suppliers found.
                  </td>
                </tr>
              ) : (
                suppliersQuery.data.items.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {s.name}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{s.email}</td>
                    <td className="px-4 py-3 text-slate-600">{s.phone}</td>
                    <td className="px-4 py-3 text-slate-500 max-w-xs truncate">
                      {s.address}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {s.productCount ?? 0}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingId(s.id)}
                          className="p-1.5 text-slate-500 hover:text-indigo-600 rounded hover:bg-indigo-50"
                          title="Supplier profile"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(s);
                              reset({
                                name: s.name,
                                email: s.email,
                                phone: s.phone,
                                address: s.address,
                              });
                              setFormOpen(true);
                            }}
                            className="p-1.5 text-slate-500 hover:text-indigo-600 rounded hover:bg-indigo-50"
                            title="Edit supplier"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleting(s)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 rounded hover:bg-rose-50"
                            title="Delete or archive supplier"
                          >
                            <Trash2 className="w-4 h-4" />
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
        {suppliersQuery.data?.meta && (
          <Pagination
            page={suppliersQuery.data.meta.page}
            totalPages={suppliersQuery.data.meta.totalPages}
            total={suppliersQuery.data.meta.total}
            onPageChange={setPage}
          />
        )}
      </div>

      {/* Create/Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit Supplier" : "Create Supplier"}
      >
        <form
          onSubmit={handleSubmit((vals) => saveMutation.mutate(vals))}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Supplier Name
            </label>
            <input
              {...register("name")}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
            {errors.name && (
              <p className="text-rose-600 mt-1">{errors.name.message}</p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Email
              </label>
              <input
                type="email"
                {...register("email")}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              {errors.email && (
                <p className="text-rose-600 mt-1">{errors.email.message}</p>
              )}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Phone
              </label>
              <input
                {...register("phone")}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              {errors.phone && (
                <p className="text-rose-600 mt-1">{errors.phone.message}</p>
              )}
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Address
            </label>
            <textarea
              rows={2}
              {...register("address")}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
            {errors.address && (
              <p className="text-rose-600 mt-1">{errors.address.message}</p>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700"
            >
              {saveMutation.isPending ? "Saving..." : "Save Supplier"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Supplier Profile Modal */}
      <Modal
        open={Boolean(viewingId)}
        onClose={() => setViewingId(null)}
        title="Supplier Profile & Supplied Inventory"
        maxWidth="max-w-2xl"
      >
        {detailQuery.isLoading || !detailQuery.data ? (
          <p className="text-xs text-slate-500">Loading supplier profile...</p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 grid grid-cols-2 gap-3">
              <div>
                <span className="text-slate-400">Supplier</span>
                <p className="font-semibold text-slate-900">
                  {detailQuery.data.name}
                </p>
              </div>
              <div>
                <span className="text-slate-400">Email</span>
                <p>{detailQuery.data.email}</p>
              </div>
              <div>
                <span className="text-slate-400">Phone</span>
                <p>{detailQuery.data.phone}</p>
              </div>
              <div>
                <span className="text-slate-400">Address</span>
                <p>{detailQuery.data.address}</p>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-slate-800 mb-2">
                Supplied Products
              </h4>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2">SKU</th>
                      <th className="px-3 py-2 text-right">Unit Price</th>
                      <th className="px-3 py-2 text-right">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailQuery.data.suppliedProducts.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-4 text-center text-slate-400">
                          No products assigned.
                        </td>
                      </tr>
                    ) : (
                      detailQuery.data.suppliedProducts.map((p) => (
                        <tr key={p.id}>
                          <td className="px-3 py-2 font-medium">{p.name}</td>
                          <td className="px-3 py-2 font-mono">{p.sku}</td>
                          <td className="px-3 py-2 text-right">
                            {formatCurrency(p.unitPrice)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {p.quantityAvailable}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {detailQuery.data.inventoryHistory.length > 0 && (
              <div>
                <h4 className="font-semibold text-slate-800 mb-2">
                  Supplier Inventory Movement History
                </h4>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-48 overflow-y-auto">
                  {detailQuery.data.inventoryHistory.map((m) => (
                    <div
                      key={m.id}
                      className="px-3 py-2 flex items-center justify-between"
                    >
                      <span>
                        <strong>{m.movementType}</strong> · {m.productName} (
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
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
        title="Delete or Archive Supplier"
        message={`Remove "${deleting?.name}"? Suppliers linked to existing products are safely archived rather than permanently deleted.`}
        confirmLabel="Confirm"
        danger
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
