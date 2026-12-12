import React from "react";
import { bookingStatusColors, paymentStatusColors } from "../utils/constants";

export interface StatusBadgeProps {
  status?: string;
  kind?: "booking" | "payment" | "kyc" | "neutral";
  className?: string;
}

const KYC_COLORS: Record<string, string> = {
  approved:
    "bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60",
  pending:
    "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60",
  rejected:
    "bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60",
};

const EXTRA_COLORS: Record<string, string> = {
  triggered:
    "bg-red-100 text-red-800 border border-red-200 dark:bg-red-950/70 dark:text-red-300 dark:border-red-800/70",
  acknowledged:
    "bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60",
  dispatched:
    "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60",
  resolved:
    "bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60",
  processing:
    "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60",
  processed:
    "bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60",
  failed:
    "bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60",
};

export default function StatusBadge({
  status = "",
  kind = "booking",
  className = "",
}: StatusBadgeProps): React.ReactElement {
  const key = status.toLowerCase();
  const bookingMap = bookingStatusColors as Record<string, string>;
  const paymentMap = paymentStatusColors as Record<string, string>;

  let palette =
    "bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";

  if (kind === "booking" && bookingMap[key]) {
    palette = bookingMap[key];
  } else if (kind === "payment" && paymentMap[key]) {
    palette = paymentMap[key];
  } else if (kind === "kyc" && KYC_COLORS[key]) {
    palette = KYC_COLORS[key];
  } else if (EXTRA_COLORS[key]) {
    palette = EXTRA_COLORS[key];
  }

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold capitalize whitespace-nowrap ${palette} ${className}`}
    >
      {status || "unknown"}
    </span>
  );
}
