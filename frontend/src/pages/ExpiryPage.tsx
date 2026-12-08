import React, { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";
import type { ExpiryAnalysisItem } from "../types/domain";
import { RiskBadge } from "../components/RiskBadge";

export const ExpiryPage: React.FC = () => {
  const [items, setItems] = useState<ExpiryAnalysisItem[]>([]);
  const [windowDays, setWindowDays] = useState(90);
  const [onlyWastage, setOnlyWastage] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest<ExpiryAnalysisItem[]>(`/expiry-intelligence?near_expiry_days=${windowDays}`)
      .then(setItems)
      .finally(() => setLoading(false));
  }, [windowDays]);

  const filtered = onlyWastage ? items.filter((i) => i.potential_wastage_units > 0) : items;
  const totalWastageValue = items.reduce((s, i) => s + i.potential_wastage_value_usd, 0);
  const totalRedistributable = items.reduce((s, i) => s + i.redistributable_units, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E5EAE8] rounded-lg p-4">
          <div className="text-xs text-[#667781]">Batches Analysed (FEFO)</div>
          <div className="text-2xl font-bold text-[#172B36] mt-1">{items.length}</div>
        </div>
        <div className="bg-white border border-[#E5EAE8] rounded-lg p-4">
          <div className="text-xs text-[#667781]">Projected Wastage Value</div>
          <div className="text-2xl font-bold text-[#C64C4C] mt-1">${totalWastageValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
        </div>
        <div className="bg-white border border-[#E5EAE8] rounded-lg p-4">
          <div className="text-xs text-[#667781]">Safely Redistributable Units</div>
          <div className="text-2xl font-bold text-[#126B68] mt-1">{totalRedistributable.toLocaleString()}</div>
        </div>
      </div>

      <div className="bg-white border border-[#E5EAE8] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#667781]">
          FEFO logic allocates expected local consumption to earliest-expiring batches first before flagging excess stock as potential wastage.
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#172B36]">
            <input
              type="checkbox"
              checked={onlyWastage}
              onChange={(e) => setOnlyWastage(e.target.checked)}
              className="rounded border-[#E5EAE8]"
            />
            Wastage risk only
          </label>
          <select
            value={windowDays}
            onChange={(e) => setWindowDays(Number(e.target.value))}
            aria-label="Near expiry window"
            className="px-4 py-1.5 text-xs border border-[#E5EAE8] rounded-full bg-white"
          >
            <option value={30}>30-Day Window</option>
            <option value={60}>60-Day Window</option>
            <option value={90}>90-Day Window</option>
            <option value={180}>180-Day Window</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-[#E5EAE8] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F6] border-b border-[#E5EAE8] text-[#667781]">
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
            <tbody className="divide-y divide-[#E5EAE8]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-[#667781]">
                    Analysing batch expiry trajectories...
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.batch_id} className="hover:bg-[#F7F8F6]/60">
                    <td className="px-4 py-3 font-mono font-semibold text-[#126B68]">#{item.fefo_rank}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172B36]">{item.medicine_name}</div>
                      <div className="text-[11px] text-[#667781] font-mono">{item.batch_number} · Exp {item.expiry_date}</div>
                    </td>
                    <td className="px-4 py-3">{item.facility_name}</td>
                    <td className="px-4 py-3 text-right font-semibold">{item.days_until_expiry}d</td>
                    <td className="px-4 py-3 text-right">{item.usable_quantity}</td>
                    <td className="px-4 py-3 text-right text-[#667781]">{item.expected_consumption_before_expiry}</td>
                    <td className="px-4 py-3 text-right font-semibold text-[#C64C4C]">
                      {item.potential_wastage_units > 0
                        ? `${item.potential_wastage_units} ($${item.potential_wastage_value_usd.toFixed(0)})`
                        : "0"}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#126B68]">
                      {item.redistributable_units}
                    </td>
                    <td className="px-4 py-3">
                      <RiskBadge level={item.expiry_status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
