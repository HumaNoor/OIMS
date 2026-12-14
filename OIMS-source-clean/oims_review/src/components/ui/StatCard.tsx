import type { LucideIcon } from "lucide-react";

export function StatCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = "indigo",
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: LucideIcon;
  tone?: "indigo" | "emerald" | "amber" | "rose" | "slate";
}) {
  const iconBg = {
    indigo: "bg-indigo-50 text-indigo-600",
    emerald: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
    rose: "bg-rose-50 text-rose-600",
    slate: "bg-slate-100 text-slate-700",
  }[tone];

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs hover:shadow-sm transition-shadow">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide truncate">
            {label}
          </p>
          <p className="mt-1.5 text-xl font-semibold text-slate-900 tabular-nums truncate">
            {value}
          </p>
          {subtext && (
            <p className="mt-1 text-xs text-slate-500 truncate">{subtext}</p>
          )}
        </div>
        <div
          className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${iconBg}`}
        >
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}
