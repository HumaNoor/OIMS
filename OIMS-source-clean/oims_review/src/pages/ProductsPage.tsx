import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Eye,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { createProductSchema } from "@shared/validators";
import type { z } from "zod";
import { productsApi, suppliersApi } from "@/services/endpoints";
import { getApiErrorMessage } from "@/services/apiClient";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { PERMISSIONS, type ProductDto } from "@/types";
import { formatCurrency, formatDateTime } from "@/utils/format";

type ProductFormValues = z.input<typeof createProductSchema>;

export function ProductsPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const canWrite = hasPermission(PERMISSIONS.PRODUCTS_WRITE);
  const canDelete = hasPermission(PERMISSIONS.PRODUCTS_DELETE);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProductDto | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<ProductDto | null>(null);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");

  const productsQuery = useQuery({
    queryKey: [
      "products",
      page,
      search,
      categoryId,
      lowStockOnly,
      sortBy,
      sortOrder,
    ],
    queryFn: () =>
      productsApi.list({
        page,
        pageSize: 15,
        search,
        categoryId: categoryId || undefined,
        lowStockOnly: lowStockOnly || undefined,
        sortBy,
        sortOrder,
      }),
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    queryFn: productsApi.listCategories,
  });

  const suppliersQuery = useQuery({
    queryKey: ["suppliers", "all"],
    queryFn: () => suppliersApi.list({ page: 1, pageSize: 100 }),
    enabled: canWrite,
  });

  const detailQuery = useQuery({
    queryKey: ["product-detail", viewingId],
    queryFn: () => productsApi.getById(viewingId!),
    enabled: Boolean(viewingId),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(createProductSchema),
    defaultValues: {
      initialStock: 0,
      minimumStockLevel: 10,
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (values: ProductFormValues) => {
      const parsed = createProductSchema.parse(values);
      if (editing) {
        return productsApi.update(editing.id, {
          name: parsed.name,
          sku: parsed.sku,
          categoryId: parsed.categoryId,
          supplierId: parsed.supplierId,
          description: parsed.description,
          unitPrice: parsed.unitPrice,
          minimumStockLevel: parsed.minimumStockLevel,
        });
      }
      return productsApi.create(parsed);
    },
    onSuccess: () => {
      showToast(editing ? "Product updated" : "Product created", "success");
      setFormOpen(false);
      setEditing(null);
      reset();
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => productsApi.remove(id),
    onSuccess: (res) => {
      showToast(
        res.archived
          ? "Product archived to preserve order/stock history"
          : "Product deleted",
        "success"
      );
      setDeletingProduct(null);
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  const categoryMutation = useMutation({
    mutationFn: (name: string) => productsApi.createCategory({ name }),
    onSuccess: () => {
      showToast("Category created", "success");
      setNewCategoryName("");
      setCategoryModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  const openCreateModal = () => {
    setEditing(null);
    reset({
      name: "",
      sku: "",
      categoryId: categoriesQuery.data?.[0]?.id ?? "",
      supplierId: suppliersQuery.data?.items?.[0]?.id ?? "",
      description: "",
      unitPrice: 0,
      initialStock: 0,
      minimumStockLevel: 10,
    });
    setFormOpen(true);
  };

  const openEditModal = (p: ProductDto) => {
    setEditing(p);
    reset({
      name: p.name,
      sku: p.sku,
      categoryId: p.categoryId,
      supplierId: p.supplierId,
      description: p.description,
      unitPrice: Number(p.unitPrice),
      initialStock: p.quantityAvailable,
      minimumStockLevel: p.minimumStockLevel,
    });
    setFormOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Product Catalog</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage SKUs, pricing, category assignments, suppliers, and thresholds
          </p>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCategoryModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
            >
              <FolderPlus className="w-4 h-4" />
              New Category
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Add Product
            </button>
          </div>
        )}
      </div>

      {/* Filter Bar */}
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
            placeholder="Search by product name or SKU..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select
          value={categoryId}
          onChange={(e) => {
            setCategoryId(e.target.value);
            setPage(1);
          }}
          className="text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Categories</option>
          {categoriesQuery.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={`${sortBy}:${sortOrder}`}
          onChange={(e) => {
            const [b, o] = e.target.value.split(":");
            setSortBy(b);
            setSortOrder(o as "asc" | "desc");
          }}
          className="text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white"
        >
          <option value="createdAt:desc">Newest First</option>
          <option value="name:asc">Name (A-Z)</option>
          <option value="unitPrice:desc">Price (High-Low)</option>
          <option value="unitPrice:asc">Price (Low-High)</option>
          <option value="quantityAvailable:asc">Stock (Low-High)</option>
        </select>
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
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3 text-right">Unit Price</th>
                <th className="px-4 py-3 text-right">Available</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {productsQuery.isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    Loading products...
                  </td>
                </tr>
              ) : !productsQuery.data?.items.length ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    No products match your criteria.
                  </td>
                </tr>
              ) : (
                productsQuery.data.items.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {p.name}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">{p.sku}</td>
                    <td className="px-4 py-3 text-slate-600">{p.categoryName}</td>
                    <td className="px-4 py-3 text-slate-600">{p.supplierName}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {formatCurrency(p.unitPrice)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {p.quantityAvailable}{" "}
                      <span className="text-slate-400">/ {p.minimumStockLevel}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          p.stockStatus === "OUT_OF_STOCK"
                            ? "rose"
                            : p.stockStatus === "LOW_STOCK"
                              ? "amber"
                              : "emerald"
                        }
                      >
                        {p.stockStatus.replace(/_/g, " ")}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingId(p.id)}
                          className="p-1.5 text-slate-500 hover:text-indigo-600 rounded hover:bg-indigo-50"
                          title="View details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="p-1.5 text-slate-500 hover:text-indigo-600 rounded hover:bg-indigo-50"
                            title="Edit product"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeletingProduct(p)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 rounded hover:bg-rose-50"
                            title="Delete product"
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
        {productsQuery.data?.meta && (
          <Pagination
            page={productsQuery.data.meta.page}
            totalPages={productsQuery.data.meta.totalPages}
            total={productsQuery.data.meta.total}
            onPageChange={setPage}
          />
        )}
      </div>

      {/* Create/Edit Product Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit Product" : "Create Product"}
      >
        <form
          onSubmit={handleSubmit((vals) => saveMutation.mutate(vals))}
          className="space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Product Name
              </label>
              <input
                {...register("name")}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              {errors.name && (
                <p className="text-rose-600 mt-1">{errors.name.message}</p>
              )}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">SKU</label>
              <input
                {...register("sku")}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase"
              />
              {errors.sku && (
                <p className="text-rose-600 mt-1">{errors.sku.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Category
              </label>
              <select
                {...register("categoryId")}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select category</option>
                {categoriesQuery.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {errors.categoryId && (
                <p className="text-rose-600 mt-1">{errors.categoryId.message}</p>
              )}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Supplier
              </label>
              <select
                {...register("supplierId")}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select supplier</option>
                {suppliersQuery.data?.items.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {errors.supplierId && (
                <p className="text-rose-600 mt-1">{errors.supplierId.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Unit Price ($)
              </label>
              <input
                type="number"
                step="0.01"
                {...register("unitPrice")}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              {errors.unitPrice && (
                <p className="text-rose-600 mt-1">{errors.unitPrice.message}</p>
              )}
            </div>
            {!editing && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Initial Stock
                </label>
                <input
                  type="number"
                  {...register("initialStock")}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Min Stock Level
              </label>
              <input
                type="number"
                {...register("minimumStockLevel")}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Description
            </label>
            <textarea
              rows={3}
              {...register("description")}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {saveMutation.isPending
                ? "Saving..."
                : editing
                  ? "Save Changes"
                  : "Create Product"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Product Details Modal */}
      <Modal
        open={Boolean(viewingId)}
        onClose={() => setViewingId(null)}
        title="Product Details"
        maxWidth="max-w-2xl"
      >
        {detailQuery.isLoading || !detailQuery.data ? (
          <p className="text-xs text-slate-500">Loading details...</p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div>
                <span className="text-slate-400">Name</span>
                <p className="font-semibold text-slate-900">
                  {detailQuery.data.name}
                </p>
              </div>
              <div>
                <span className="text-slate-400">SKU</span>
                <p className="font-mono font-semibold">{detailQuery.data.sku}</p>
              </div>
              <div>
                <span className="text-slate-400">Category</span>
                <p>{detailQuery.data.categoryName}</p>
              </div>
              <div>
                <span className="text-slate-400">Supplier</span>
                <p>{detailQuery.data.supplierName}</p>
              </div>
              <div>
                <span className="text-slate-400">Unit Price</span>
                <p className="font-semibold">
                  {formatCurrency(detailQuery.data.unitPrice)}
                </p>
              </div>
              <div>
                <span className="text-slate-400">Available / Min Threshold</span>
                <p className="font-semibold">
                  {detailQuery.data.quantityAvailable} /{" "}
                  {detailQuery.data.minimumStockLevel}
                </p>
              </div>
            </div>

            {detailQuery.data.description && (
              <p className="text-slate-600">{detailQuery.data.description}</p>
            )}

            <div>
              <h4 className="font-semibold text-slate-800 mb-2">
                Recent Stock Movements
              </h4>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Qty</th>
                      <th className="px-3 py-2">Change</th>
                      <th className="px-3 py-2">Reason</th>
                      <th className="px-3 py-2">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailQuery.data.recentMovements.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-center text-slate-400">
                          No stock movements recorded.
                        </td>
                      </tr>
                    ) : (
                      detailQuery.data.recentMovements.map((m) => (
                        <tr key={m.id}>
                          <td className="px-3 py-2 font-medium">{m.movementType}</td>
                          <td className="px-3 py-2">{m.quantity}</td>
                          <td className="px-3 py-2">
                            {m.previousQuantity} → {m.newQuantity}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{m.reason}</td>
                          <td className="px-3 py-2 text-slate-400">
                            {formatDateTime(m.createdAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* New Category Modal */}
      <Modal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        title="Create Category"
        maxWidth="max-w-sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newCategoryName.trim().length >= 2) {
              categoryMutation.mutate(newCategoryName.trim());
            }
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Category Name
            </label>
            <input
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="e.g., Networking Gear"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCategoryModalOpen(false)}
              className="px-3 py-2 rounded-lg border border-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={categoryMutation.isPending}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold"
            >
              Create
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingProduct)}
        onClose={() => setDeletingProduct(null)}
        onConfirm={() => deletingProduct && deleteMutation.mutate(deletingProduct.id)}
        title="Delete or Archive Product"
        message={`Are you sure you want to delete "${deletingProduct?.name}"? Products referenced by historical orders or movements are safely archived to preserve audit integrity.`}
        confirmLabel="Confirm"
        danger
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
