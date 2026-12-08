import React from "react";

export const Skeleton: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-md bg-[#E5EAE8]/75 ${className}`}
  />
);

export const KpiGridSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-${count} gap-4`}>
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} className="bg-white border border-[#E5EAE8] rounded-lg p-4 space-y-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-4 w-4 rounded-full" />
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
  <div className="bg-white border border-[#E5EAE8] rounded-lg overflow-hidden">
    <div className="bg-[#F7F8F6] border-b border-[#E5EAE8] px-4 py-3 flex gap-4">
      {Array.from({ length: cols }).map((_, c) => (
        <Skeleton key={c} className="h-3 flex-1" />
      ))}
    </div>
    <div className="divide-y divide-[#E5EAE8]">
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
  <div className="bg-white border border-[#E5EAE8] rounded-lg p-5 space-y-4">
    <div className="flex items-center justify-between">
      <div className="space-y-2">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-3 w-64" />
      </div>
      <Skeleton className="h-6 w-24 rounded-full" />
    </div>
    <Skeleton className={`w-full ${heightClass}`} />
  </div>
);
