import React from "react";

export function getPageList(current: number, total: number): (number | string)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  const range: (number | string)[] = [1];
  if (left > 2) range.push("…");
  for (let i = left; i <= right; i++) range.push(i);
  if (right < total - 1) range.push("…");
  range.push(total);
  return range;
}

export interface WindowedPaginationProps {
  page: number;
  pages: number;
  onChange: (page: number) => void;
  accent?: "blue" | "purple" | "green";
}

export function WindowedPagination({
  page,
  pages,
  onChange,
  accent = "blue",
}: WindowedPaginationProps): React.ReactElement | null {
  if (pages <= 1) return null;
  const list = getPageList(page, pages);
  const btn =
    "px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer tabular-nums";
  const accentMap: Record<string, string> = {
    blue: "bg-blue-600 text-white",
    purple: "bg-slate-900 dark:bg-blue-600 text-white",
    green: "bg-emerald-600 text-white",
  };
  const accentBg = accentMap[accent] || accentMap.blue;
  const idleBg =
    "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800";

  return (
    <div className="mt-6 flex justify-center items-center gap-1.5 flex-wrap">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        className={`${btn} ${idleBg}`}
      >
        Prev
      </button>
      {list.map((p, idx) =>
        p === "…" ? (
          <span key={`ellipsis-${idx}`} className="px-2 text-slate-400">
            …
          </span>
        ) : (
          <button
            type="button"
            key={p}
            onClick={() => onChange(Number(p))}
            className={`${btn} ${p === page ? accentBg : idleBg}`}
          >
            {p}
          </button>
        )
      )}
      <button
        type="button"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
        className={`${btn} ${idleBg}`}
      >
        Next
      </button>
    </div>
  );
}
