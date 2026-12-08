import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { apiRequest } from "../lib/api";
import { exportToCsv } from "../lib/csv";
import { useToast } from "../contexts/ToastContext";
import type { ExpiryAnalysisItem } from "../types/domain";
import { RiskBadge } from "../components/RiskBadge";
import { TableSkeleton } from "../components/Skeleton";
import { ServiceStatusState } from "../components/ServiceStatusState";

export const ExpiryPage: React.FC = () => {
  const { showToast } = useToast();
  const [items, setItems] = useState<ExpiryAnalysisItem[]>([]);
  const [windowDays, setWindowDays] = useState(90);
  const [onlyWastage, setOnlyWastage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadExpiry = () => {
    setLoading(true);
    setError(null);
    apiRequest<ExpiryAnalysisItem[]>(`/expiry-intelligence?near_expiry_days=${windowDays}`)
      .then(setItems)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load expiry data."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadExpiry();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [windowDays]);

  if (error && items.length === 0) {
    return <ServiceStatusState message={error} onRetry={loadExpiry} />;
  }

  const filtered = onlyWastage ? items.filter((i) => i.potential_wastage_units > 0) : items;
  const totalWastageValue = items.reduce((s, i) => s + i.potential_wastage_value_usd, 0);
  const totalRedistributable = items.reduce((s, i) => s + i.redistributable_units, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">Batches Analysed (FEFO)</div>
          <div className="text-2xl font-bold text-[#123047] mt-1">{items.length}</div>
        </div>
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">Projected Wastage Value</div>
          <div className="text-2xl font-bold text-[#B93838] mt-1">${totalWastageValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
        </div>
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">Safely Redistributable Units</div>
          <div className="text-2xl font-bold text-[#087E78] mt-1">{totalRedistributable.toLocaleString()}</div>
        </div>
      </div>

      <div className="bg-white border border-[#DFEAE7] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#526B79]">
          FEFO logic allocates expected local consumption to earliest-expiring batches first before flagging excess stock as potential wastage.
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#123047]">
            <input
              type="checkbox"
              checked={onlyWastage}
              onChange={(e) => setOnlyWastage(e.target.checked)}
              className="rounded border-[#DFEAE7]"
            />
            Wastage risk only
          </label>
          <select
            value={windowDays}
            onChange={(e) => setWindowDays(Number(e.target.value))}
            aria-label="Near expiry window"
            className="px-4 py-1.5 text-xs border border-[#DFEAE7] rounded-[10px] bg-white"
          >
            <option value={30}>30-Day Window</option>
            <option value={60}>60-Day Window</option>
            <option value={90}>90-Day Window</option>
            <option value={180}>180-Day Window</option>
          </select>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => {
              exportToCsv(
                "zeroout-fefo-expiry-analysis.csv",
                filtered.map((i) => ({
                  FEFORank: i.fefo_rank,
                  SKU: i.sku_code,
                  Medicine: i.medicine_name,
                  Batch: i.batch_number,
                  Facility: i.facility_name,
                  ExpiryDate: i.expiry_date,
                  DaysUntilExpiry: i.days_until_expiry,
                  UsableUnits: i.usable_quantity,
                  ExpectedConsumptionBeforeExpiry: i.expected_consumption_before_expiry,
                  PotentialWastageUnits: i.potential_wastage_units,
                  PotentialWastageValueUSD: i.potential_wastage_value_usd,
                  RedistributableUnits: i.redistributable_units,
                  Status: i.expiry_status,
                }))
              );
              showToast("success", `Exported ${filtered.length} batch expiry records to CSV.`);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#DFEAE7] rounded-[10px] bg-white hover:bg-[#F5F8F7] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={7} cols={8} />
      ) : (
      <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F8F7] border-b border-[#DFEAE7] text-[#526B79]">
              <tr>
                <th className="px-4 py-3 font-medium">FEFO Rank</th>
                <th className="px-4 py-3 font-medium">Medicine & Batch</th>
                <th className="px-4 py-3 font-medium">Facility</th>
                <th className="px-4 py-3 font-medium text-right">Days Left</th>
                <th className="px-4 py-3 font-medium text-right">Usable</th>
                <th className="px-4 py-3 font-medium text-right">Expected Use</th>
                <th className="px-4 py-3 font-medium text-right">Potential Wastage</th>
                <th className="px-4 py-3 font-medium text-right">Redistributable</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFEAE7]">
              {filtered.map((item) => (
                  <tr key={item.batch_id} className="hover:bg-[#F5F8F7]/60">
                    <td className="px-4 py-3 font-mono font-semibold text-[#087E78]">#{item.fefo_rank}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#123047]">{item.medicine_name}</div>
                      <div className="text-[11px] text-[#526B79] font-mono">{item.batch_number} · Exp {item.expiry_date}</div>
                    </td>
                    <td className="px-4 py-3">{item.facility_name}</td>
                    <td className="px-4 py-3 text-right font-semibold">{item.days_until_expiry}d</td>
                    <td className="px-4 py-3 text-right">{item.usable_quantity}</td>
                    <td className="px-4 py-3 text-right text-[#526B79]">{item.expected_consumption_before_expiry}</td>
                    <td className="px-4 py-3 text-right font-semibold text-[#B93838]">
                      {item.potential_wastage_units > 0
                        ? `${item.potential_wastage_units} ($${item.potential_wastage_value_usd.toFixed(0)})`
                        : "0"}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#087E78]">
                      {item.redistributable_units}
                    </td>
                    <td className="px-4 py-3">
                      <RiskBadge level={item.expiry_status} />
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
      )}
    </div>
  );
};
