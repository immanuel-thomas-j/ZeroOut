import React, { useEffect, useState } from "react";

export const ColdStartLoadingBanner: React.FC<{ label?: string }> = ({
  label = "Loading live facility snapshots & forecasts...",
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isSlow = elapsedSec >= 4;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
        isSlow
          ? "bg-amber-50 border-amber-200 text-amber-900"
          : "bg-[#E7F4F1]/80 border-[#C5E4DD] text-[#123047]"
      }`}
    >
      <div className="flex items-center gap-2.5">
        <span
          className={`w-2 h-2 rounded-full animate-ping ${
            isSlow ? "bg-amber-500" : "bg-[#087E78]"
          }`}
        />
        <span className="font-semibold">
          {isSlow
            ? "Cold-starting server or slow network detected — fetching live data (auto-timeout at 15s)..."
            : label}
        </span>
      </div>
      <span className="font-mono text-[11px] opacity-80">{elapsedSec}s elapsed</span>
    </div>
  );
};

export const Skeleton: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-lg bg-[#DFEAE7]/75 ${className}`}
  />
);

export const KpiGridSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="bg-white border border-[#DFEAE7] rounded-xl p-4 space-y-3 shadow-[0_1px_2px_rgba(18,48,71,0.04)]"
      >
        <div className="flex items-center justify-between">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-5 w-5 rounded-md" />
        </div>
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-3 w-40" />
      </div>
    ))}
  </div>
);

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 6,
  cols = 6,
}) => (
  <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(18,48,71,0.04)]">
    <div className="bg-[#F5F8F7] border-b border-[#DFEAE7] px-4 py-3 flex gap-4">
      {Array.from({ length: cols }).map((_, c) => (
        <Skeleton key={c} className="h-3 flex-1" />
      ))}
    </div>
    <div className="divide-y divide-[#DFEAE7]">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="px-4 py-3.5 flex items-center gap-4">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={`h-3.5 flex-1 ${c === 0 ? "max-w-[180px]" : ""}`} />
          ))}
        </div>
      ))}
    </div>
  </div>
);

export const ChartPanelSkeleton: React.FC<{ heightClass?: string }> = ({
  heightClass = "h-64",
}) => (
  <div className="bg-white border border-[#DFEAE7] rounded-xl p-5 space-y-4 shadow-[0_1px_2px_rgba(18,48,71,0.04)]">
    <div className="flex items-center justify-between">
      <div className="space-y-2">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-3 w-64" />
      </div>
      <Skeleton className="h-6 w-24 rounded-md" />
    </div>
    <Skeleton className={`w-full ${heightClass}`} />
  </div>
);
