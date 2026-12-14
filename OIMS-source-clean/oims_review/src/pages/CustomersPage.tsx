import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { createCustomerSchema } from "@shared/validators";
import type { z } from "zod";
import { customersApi } from "@/services/endpoints";
import { getApiErrorMessage } from "@/services/apiClient";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";
import { Badge, orderStatusTone } from "@/components/ui/Badge";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { PERMISSIONS, type CustomerDto } from "@/types";
import { formatCurrency, formatDate } from "@/utils/format";

type CustomerFormValues = z.infer<typeof createCustomerSchema>;

export function CustomersPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const canWrite = hasPermission(PERMISSIONS.CUSTOMERS_WRITE);
  const canDelete = hasPermission(PERMISSIONS.CUSTOMERS_DELETE);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerDto | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CustomerDto | null>(null);

  const customersQuery = useQuery({
    queryKey: ["customers", page, search],
    queryFn: () => customersApi.list({ page, pageSize: 15, search }),
  });

  const detailQuery = useQuery({
    queryKey: ["customer-detail", viewingId],
    queryFn: () => customersApi.getById(viewingId!),
    enabled: Boolean(viewingId),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(createCustomerSchema),
  });

  const saveMutation = useMutation({
    mutationFn: (values: CustomerFormValues) =>
      editing
        ? customersApi.update(editing.id, values)
        : customersApi.create(values),
    onSuccess: () => {
      showToast(editing ? "Customer updated" : "Customer registered", "success");
      setFormOpen(false);
      setEditing(null);
      reset();
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => customersApi.remove(id),
    onSuccess: (res) => {
      showToast(
        res.archived
          ? "Customer archived to retain historical orders"
          : "Customer deleted",
        "success"
      );
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Customer Directory</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage customer accounts, contact records, and purchase history
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              reset({ fullName: "", email: "", phone: "", address: "" });
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Plus className="w-4 h-4" />
            Add Customer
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
            placeholder="Search customers by name, email, or phone..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Customer Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3 text-right">Orders</th>
                <th className="px-4 py-3 text-right">Total Spend</th>
                <th className="px-4 py-3">Registered</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customersQuery.isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Loading customers...
                  </td>
                </tr>
              ) : !customersQuery.data?.items.length ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No customers found.
                  </td>
                </tr>
              ) : (
                customersQuery.data.items.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {c.fullName}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{c.email}</td>
                    <td className="px-4 py-3 text-slate-600">{c.phone}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {c.orderCount ?? 0}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {formatCurrency(c.totalSpent ?? "0.00")}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatDate(c.registrationDate)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingId(c.id)}
                          className="p-1.5 text-slate-500 hover:text-indigo-600 rounded hover:bg-indigo-50"
                          title="Customer profile"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(c);
                              reset({
                                fullName: c.fullName,
                                email: c.email,
                                phone: c.phone,
                                address: c.address,
                              });
                              setFormOpen(true);
                            }}
                            className="p-1.5 text-slate-500 hover:text-indigo-600 rounded hover:bg-indigo-50"
                            title="Edit customer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleting(c)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 rounded hover:bg-rose-50"
                            title="Delete customer"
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
        {customersQuery.data?.meta && (
          <Pagination
            page={customersQuery.data.meta.page}
            totalPages={customersQuery.data.meta.totalPages}
            total={customersQuery.data.meta.total}
            onPageChange={setPage}
          />
        )}
      </div>

      {/* Create/Edit Customer Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit Customer" : "Register Customer"}
      >
        <form
          onSubmit={handleSubmit((vals) => saveMutation.mutate(vals))}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Full Name / Organization
            </label>
            <input
              {...register("fullName")}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
            {errors.fullName && (
              <p className="text-rose-600 mt-1">{errors.fullName.message}</p>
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
              {saveMutation.isPending ? "Saving..." : "Save Customer"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Profile Modal */}
      <Modal
        open={Boolean(viewingId)}
        onClose={() => setViewingId(null)}
        title="Customer Profile & Purchase History"
        maxWidth="max-w-2xl"
      >
        {detailQuery.isLoading || !detailQuery.data ? (
          <p className="text-xs text-slate-500">Loading profile...</p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 grid grid-cols-2 gap-3">
              <div>
                <span className="text-slate-400">Customer</span>
                <p className="font-semibold text-slate-900">
                  {detailQuery.data.fullName}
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

            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-lg border border-slate-200">
                <p className="text-slate-400">Total Orders</p>
                <p className="text-base font-bold text-slate-900">
                  {detailQuery.data.summary.totalOrders}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-slate-200">
                <p className="text-slate-400">Total Spend</p>
                <p className="text-base font-bold text-emerald-700">
                  {formatCurrency(detailQuery.data.summary.totalSpent)}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-slate-200">
                <p className="text-slate-400">Avg Order Value</p>
                <p className="text-base font-bold text-indigo-700">
                  {formatCurrency(detailQuery.data.summary.averageOrderValue)}
                </p>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Order #</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailQuery.data.orderHistory.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-4 text-center text-slate-400">
                        No orders placed yet.
                      </td>
                    </tr>
                  ) : (
                    detailQuery.data.orderHistory.map((o) => (
                      <tr key={o.id}>
                        <td className="px-3 py-2 font-mono font-medium">
                          {o.orderNumber}
                        </td>
                        <td className="px-3 py-2">
                          <Badge tone={orderStatusTone(o.status)}>{o.status}</Badge>
                        </td>
                        <td className="px-3 py-2 text-right font-medium">
                          {formatCurrency(o.totalAmount)}
                        </td>
                        <td className="px-3 py-2 text-slate-400">
                          {formatDate(o.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
        title="Delete or Archive Customer"
        message={`Remove "${deleting?.fullName}"? Customers with existing order records will be archived instead of permanently deleted.`}
        confirmLabel="Confirm"
        danger
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
