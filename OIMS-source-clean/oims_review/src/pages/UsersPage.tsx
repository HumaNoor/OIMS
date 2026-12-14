import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus, ShieldCheck } from "lucide-react";
import { createUserSchema } from "@shared/validators";
import type { z } from "zod";
import { usersApi } from "@/services/endpoints";
import { getApiErrorMessage } from "@/services/apiClient";
import { useToast } from "@/components/ui/Toast";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { ROLE_NAMES, type RoleName, type UserDto } from "@/types";
import { formatDateTime } from "@/utils/format";

type CreateUserValues = z.input<typeof createUserSchema>;

export function UsersPage() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserDto | null>(null);
  const [editRole, setEditRole] = useState<RoleName>(ROLE_NAMES.STAFF);
  const [editActive, setEditActive] = useState(true);
  const [editFullName, setEditFullName] = useState("");
  const [editPassword, setEditPassword] = useState("");

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: usersApi.list,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateUserValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { roleName: ROLE_NAMES.STAFF, isActive: true },
  });

  const createMutation = useMutation({
    mutationFn: (vals: CreateUserValues) =>
      usersApi.create(createUserSchema.parse(vals)),
    onSuccess: () => {
      showToast("User account created", "success");
      setCreateOpen(false);
      reset();
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      usersApi.update(editingUser!.id, {
        fullName: editFullName,
        roleName: editRole,
        isActive: editActive,
        ...(editPassword.trim() ? { password: editPassword.trim() } : {}),
      }),
    onSuccess: () => {
      showToast("User updated", "success");
      setEditingUser(null);
      setEditPassword("");
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">User Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Administrator-controlled user provisioning, role assignment, and access
            governance
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            reset({
              fullName: "",
              email: "",
              password: "",
              roleName: ROLE_NAMES.STAFF,
              isActive: true,
            });
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
        >
          <Plus className="w-4 h-4" />
          Provision User
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last Login</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {usersQuery.isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Loading users...
                  </td>
                </tr>
              ) : (
                usersQuery.data?.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {u.fullName}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          u.roleName === ROLE_NAMES.ADMIN
                            ? "indigo"
                            : u.roleName === ROLE_NAMES.INVENTORY_MANAGER
                              ? "sky"
                              : "slate"
                        }
                      >
                        <ShieldCheck className="w-3 h-3 mr-1" />
                        {u.roleName}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.isActive ? "emerald" : "rose"}>
                        {u.isActive ? "Active" : "Disabled"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUser(u);
                          setEditFullName(u.fullName);
                          setEditRole(u.roleName as RoleName);
                          setEditActive(u.isActive);
                          setEditPassword("");
                        }}
                        className="p-1.5 text-slate-500 hover:text-indigo-600 rounded hover:bg-indigo-50"
                        title="Edit user"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Provision New User"
      >
        <form
          onSubmit={handleSubmit((vals) => createMutation.mutate(vals))}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Full Name
            </label>
            <input
              {...register("fullName")}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
            {errors.fullName && (
              <p className="text-rose-600 mt-1">{errors.fullName.message}</p>
            )}
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Work Email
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
              Initial Password (min 8 chars, 1 uppercase, 1 number)
            </label>
            <input
              type="password"
              {...register("password")}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
            {errors.password && (
              <p className="text-rose-600 mt-1">{errors.password.message}</p>
            )}
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Role</label>
            <select
              {...register("roleName")}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value={ROLE_NAMES.ADMIN}>Administrator</option>
              <option value={ROLE_NAMES.INVENTORY_MANAGER}>
                Inventory Manager
              </option>
              <option value={ROLE_NAMES.STAFF}>Staff Member</option>
            </select>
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
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold"
            >
              {createMutation.isPending ? "Creating..." : "Create User"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title={`Edit User — ${editingUser?.email ?? ""}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMutation.mutate();
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Full Name
            </label>
            <input
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Role</label>
            <select
              value={editRole}
              onChange={(e) => setEditRole(e.target.value as RoleName)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value={ROLE_NAMES.ADMIN}>Administrator</option>
              <option value={ROLE_NAMES.INVENTORY_MANAGER}>
                Inventory Manager
              </option>
              <option value={ROLE_NAMES.STAFF}>Staff Member</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Reset Password (Optional)
            </label>
            <input
              type="password"
              value={editPassword}
              onChange={(e) => setEditPassword(e.target.value)}
              placeholder="Leave blank to keep current password"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={editActive}
              onChange={(e) => setEditActive(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            Account Active
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingUser(null)}
              className="px-4 py-2 rounded-lg border border-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold"
            >
              {updateMutation.isPending ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
