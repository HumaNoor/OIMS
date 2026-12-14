import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Bell, Check, CheckCheck } from "lucide-react";
import { notificationsApi } from "@/services/endpoints";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/Toast";
import { Badge } from "@/components/ui/Badge";
import { Pagination } from "@/components/ui/Pagination";
import { PERMISSIONS } from "@/types";
import { formatDateTime } from "@/utils/format";

export function NotificationsPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const canAudit = hasPermission(PERMISSIONS.AUDIT_VIEW);

  const [tab, setTab] = useState<"alerts" | "audit">("alerts");
  const [filterUnread, setFilterUnread] = useState(false);
  const [auditPage, setAuditPage] = useState(1);

  const notificationsQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: notificationsApi.list,
  });

  const auditQuery = useQuery({
    queryKey: ["activity-logs", auditPage],
    queryFn: () => notificationsApi.activityLogs({ page: auditPage, pageSize: 20 }),
    enabled: tab === "audit" && canAudit,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: notificationsApi.markAllRead,
    onSuccess: () => {
      showToast("All notifications marked as read", "success");
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const items = (notificationsQuery.data?.items ?? []).filter((n) =>
    filterUnread ? !n.isRead : true
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Notifications &amp; Activity Monitoring
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time low stock alerts, order updates, and audit logs
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setTab("alerts")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                tab === "alerts"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              Notifications
            </button>
            {canAudit && (
              <button
                type="button"
                onClick={() => setTab("audit")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  tab === "audit"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                Audit Trail
              </button>
            )}
          </div>
        </div>
      </div>

      {tab === "alerts" ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={filterUnread}
                onChange={(e) => setFilterUnread(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Show unread only ({notificationsQuery.data?.unreadCount ?? 0})
            </label>
            <button
              type="button"
              onClick={() => markAllMutation.mutate()}
              disabled={
                markAllMutation.isPending ||
                (notificationsQuery.data?.unreadCount ?? 0) === 0
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium disabled:opacity-40"
            >
              <CheckCheck className="w-3.5 h-3.5 text-indigo-600" />
              Mark All Read
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {notificationsQuery.isLoading ? (
              <p className="p-8 text-center text-xs text-slate-400">
                Loading notifications...
              </p>
            ) : items.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-400">
                No notifications to display.
              </p>
            ) : (
              items.map((n) => (
                <div
                  key={n.id}
                  className={`px-5 py-4 flex items-start justify-between gap-4 text-xs ${
                    n.isRead ? "bg-white" : "bg-indigo-50/35"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge
                        tone={
                          n.severity === "critical"
                            ? "rose"
                            : n.severity === "warning"
                              ? "amber"
                              : n.severity === "success"
                                ? "emerald"
                                : "indigo"
                        }
                      >
                        {n.type}
                      </Badge>
                      <span className="font-semibold text-slate-900">
                        {n.title}
                      </span>
                      {!n.isRead && (
                        <span className="w-2 h-2 rounded-full bg-indigo-600" />
                      )}
                    </div>
                    <p className="text-slate-600">{n.message}</p>
                    <p className="text-[11px] text-slate-400">
                      {formatDateTime(n.createdAt)}
                    </p>
                  </div>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => markReadMutation.mutate(n.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 shrink-0"
                    >
                      <Check className="w-3 h-3" />
                      Read
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditQuery.isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Loading audit logs...
                    </td>
                  </tr>
                ) : !auditQuery.data?.items.length ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      No activity records logged.
                    </td>
                  </tr>
                ) : (
                  auditQuery.data.items.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {log.action}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {log.entityType}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {log.userName ?? "System"}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 max-w-md truncate">
                        {log.details ? JSON.stringify(log.details) : "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {auditQuery.data?.meta && (
            <Pagination
              page={auditQuery.data.meta.page}
              totalPages={auditQuery.data.meta.totalPages}
              total={auditQuery.data.meta.total}
              onPageChange={setAuditPage}
            />
          )}
        </div>
      )}
    </div>
  );
}
