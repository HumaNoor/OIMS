import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save, Settings as SettingsIcon, User } from "lucide-react";
import { authApi, settingsApi } from "@/services/endpoints";
import { getApiErrorMessage } from "@/services/apiClient";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";
import { PERMISSIONS } from "@/types";

export function SettingsPage() {
  const { user, refreshUser, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const canManageSystem = hasPermission(PERMISSIONS.SETTINGS_MANAGE);

  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [companyName, setCompanyName] = useState("");
  const [currencyCode, setCurrencyCode] = useState("USD");
  const [defaultTaxRate, setDefaultTaxRate] = useState("0.0800");
  const [defaultLowStockThreshold, setDefaultLowStockThreshold] = useState(10);

  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: settingsApi.get,
  });

  useEffect(() => {
    if (user?.fullName) setFullName(user.fullName);
  }, [user?.fullName]);

  useEffect(() => {
    if (settingsQuery.data) {
      setCompanyName(settingsQuery.data.companyName);
      setCurrencyCode(settingsQuery.data.currencyCode);
      setDefaultTaxRate(settingsQuery.data.defaultTaxRate);
      setDefaultLowStockThreshold(settingsQuery.data.defaultLowStockThreshold);
    }
  }, [settingsQuery.data]);

  const profileMutation = useMutation({
    mutationFn: () =>
      authApi.updateProfile({
        fullName,
        ...(newPassword.trim()
          ? { currentPassword, newPassword: newPassword.trim() }
          : {}),
      }),
    onSuccess: async () => {
      showToast("Profile updated successfully", "success");
      setCurrentPassword("");
      setNewPassword("");
      await refreshUser();
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  const sysMutation = useMutation({
    mutationFn: () =>
      settingsApi.update({
        companyName,
        currencyCode,
        defaultTaxRate: Number(defaultTaxRate),
        defaultLowStockThreshold: Number(defaultLowStockThreshold),
      }),
    onSuccess: () => {
      showToast("System configuration saved", "success");
      queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (err) => showToast(getApiErrorMessage(err), "error"),
  });

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Profile &amp; System Settings
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage your personal credentials and enterprise defaults
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Profile Card */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            profileMutation.mutate();
          }}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xs text-xs"
        >
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <User className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Account Profile
            </h2>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Full Name
            </label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              required
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Email (Read-Only)
            </label>
            <input
              value={user?.email ?? ""}
              disabled
              className="w-full px-3 py-2 border border-slate-200 bg-slate-50 text-slate-500 rounded-lg"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Current Password (Required to change password)
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              New Password (Min 8 characters)
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={profileMutation.isPending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {profileMutation.isPending ? "Saving..." : "Save Profile"}
          </button>
        </form>

        {/* System Configuration Card */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sysMutation.mutate();
          }}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xs text-xs"
        >
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <SettingsIcon className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Enterprise Configuration
            </h2>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Organization Name
            </label>
            <input
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              disabled={!canManageSystem}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-50"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Currency Code
              </label>
              <input
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                disabled={!canManageSystem}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase disabled:bg-slate-50"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Default Tax Rate
              </label>
              <input
                type="number"
                step="0.001"
                min={0}
                max={1}
                value={defaultTaxRate}
                onChange={(e) => setDefaultTaxRate(e.target.value)}
                disabled={!canManageSystem}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-50"
                required
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Default Low Stock Threshold
            </label>
            <input
              type="number"
              min={0}
              value={defaultLowStockThreshold}
              onChange={(e) => setDefaultLowStockThreshold(Number(e.target.value))}
              disabled={!canManageSystem}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-50"
              required
            />
          </div>

          {canManageSystem ? (
            <button
              type="submit"
              disabled={sysMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {sysMutation.isPending ? "Saving..." : "Update Configuration"}
            </button>
          ) : (
            <p className="text-[11px] text-slate-400">
              Only Administrators can modify global enterprise settings.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
