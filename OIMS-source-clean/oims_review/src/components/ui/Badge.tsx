import type { ReactNode } from "react";

type BadgeTone = "slate" | "indigo" | "emerald" | "amber" | "rose" | "sky";

const TONE_CLASSES: Record<BadgeTone, string> = {
  slate: "bg-slate-100 text-slate-700 border-slate-200",
  indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  rose: "bg-rose-50 text-rose-700 border-rose-200",
  sky: "bg-sky-50 text-sky-700 border-sky-200",
};

export function Badge({
  children,
  tone = "slate",
}: {
  children: ReactNode;
  tone?: BadgeTone;
}) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}

export function orderStatusTone(status: string): BadgeTone {
  switch (status) {
    case "Pending":
      return "amber";
    case "Processing":
      return "indigo";
    case "Shipped":
      return "sky";
    case "Delivered":
      return "emerald";
    case "Cancelled":
      return "rose";
    default:
      return "slate";
  }
}
