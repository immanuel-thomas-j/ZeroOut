import React, { useState } from "react";
import { Play } from "lucide-react";
import { apiRequest } from "../lib/api";
import { RiskBadge } from "../components/RiskBadge";
import { KpiGridSkeleton, TableSkeleton } from "../components/Skeleton";

interface SimSummary {
  critical_count: number;
  high_risk_count: number;
  transfer_proposals_count: number;
  transfer_units: number;
  procurement_units: number;
  procurement_cost_usd: number;
}

interface SimResult {
  baseline_summary: SimSummary;
  simulated_summary: SimSummary;
  impacted_items: {
    facility_name: string;
    medicine_name: string;
    sku_code: string;
    baseline_days: number | null;
    simulated_days: number | null;
    baseline_risk: string;
    simulated_risk: string;
  }[];
  is_simulated: boolean;
}

export const SimulatorPage: React.FC = () => {
  const [demandMult, setDemandMult] = useState(1.5);
  const [stockPct, setStockPct] = useState(-15);
  const [leadDelta, setLeadDelta] = useState(5);
  const [transitDelay, setTransitDelay] = useState(12);
  const [result, setResult] = useState<SimResult | null>(null);
  const [running, setRunning] = useState(false);

  const runSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    try {
      const res = await apiRequest<SimResult>("/simulator/run", {
        method: "POST",
        body: JSON.stringify({
          demand_multiplier: demandMult,
          stock_adjustment_pct: stockPct,
          lead_time_delta_days: leadDelta,
          transit_delay_hours: transitDelay,
        }),
      });
      setResult(res);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={runSimulation} className="bg-white border border-[#DFEAE7] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#123047]">Scenario Stress-Test Parameters</h2>
            <p className="text-xs text-[#526B79]">
              Simulations run strictly in memory and never alter actual database inventory.
            </p>
          </div>
          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#087E78] text-white text-xs font-semibold rounded-[10px] hover:bg-[#066863] transition-colors disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? "Simulating..." : "Run What-If Scenario"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
          <div className="p-3 border border-[#DFEAE7] rounded-md">
            <div className="flex justify-between text-xs font-medium mb-2">
              <span>Demand Surge</span>
              <span className="text-[#087E78] font-bold">{demandMult.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={3.0}
              step={0.1}
              value={demandMult}
              onChange={(e) => setDemandMult(Number(e.target.value))}
              className="w-full accent-[#087E78]"
            />
          </div>

          <div className="p-3 border border-[#DFEAE7] rounded-md">
            <div className="flex justify-between text-xs font-medium mb-2">
              <span>Available Stock Shock</span>
              <span className="text-[#087E78] font-bold">{stockPct > 0 ? `+${stockPct}%` : `${stockPct}%`}</span>
            </div>
            <input
              type="range"
              min={-60}
              max={100}
              step={5}
              value={stockPct}
              onChange={(e) => setStockPct(Number(e.target.value))}
              className="w-full accent-[#087E78]"
            />
          </div>

          <div className="p-3 border border-[#DFEAE7] rounded-md">
            <div className="flex justify-between text-xs font-medium mb-2">
              <span>Supplier Lead Time Delta</span>
              <span className="text-[#087E78] font-bold">{leadDelta > 0 ? `+${leadDelta}d` : `${leadDelta}d`}</span>
            </div>
            <input
              type="range"
              min={-5}
              max={21}
              step={1}
              value={leadDelta}
              onChange={(e) => setLeadDelta(Number(e.target.value))}
              className="w-full accent-[#087E78]"
            />
          </div>

          <div className="p-3 border border-[#DFEAE7] rounded-md">
            <div className="flex justify-between text-xs font-medium mb-2">
              <span>Transport Delay</span>
              <span className="text-[#087E78] font-bold">+{transitDelay}h</span>
            </div>
            <input
              type="range"
              min={0}
              max={72}
              step={4}
              value={transitDelay}
              onChange={(e) => setTransitDelay(Number(e.target.value))}
              className="w-full accent-[#087E78]"
            />
          </div>
        </div>
      </form>

      {running ? (
        <div className="space-y-5">
          <KpiGridSkeleton count={4} />
          <TableSkeleton rows={6} cols={6} />
        </div>
      ) : result && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
              <div className="text-xs text-[#526B79]">Critical Stockouts</div>
              <div className="mt-1 text-xl font-bold text-[#B93838]">
                {result.baseline_summary.critical_count} → {result.simulated_summary.critical_count}
              </div>
            </div>
            <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
              <div className="text-xs text-[#526B79]">High-Risk SKUs</div>
              <div className="mt-1 text-xl font-bold text-[#D69B43]">
                {result.baseline_summary.high_risk_count} → {result.simulated_summary.high_risk_count}
              </div>
            </div>
            <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
              <div className="text-xs text-[#526B79]">Redistribution Units Needed</div>
              <div className="mt-1 text-xl font-bold text-[#087E78]">
                {result.baseline_summary.transfer_units} → {result.simulated_summary.transfer_units}
              </div>
            </div>
            <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
              <div className="text-xs text-[#526B79]">Procurement Spend Impact</div>
              <div className="mt-1 text-xl font-bold text-[#2B649A]">
                ${result.baseline_summary.procurement_cost_usd.toLocaleString()} → $
                {result.simulated_summary.procurement_cost_usd.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-[#DFEAE7] text-sm font-semibold">
              Impacted Facility-Medicine Pairs ({result.impacted_items.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F8F7] border-b border-[#DFEAE7] text-[#526B79]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Medicine</th>
                    <th className="px-4 py-2.5 font-medium">Facility</th>
                    <th className="px-4 py-2.5 font-medium text-right">Baseline Days</th>
                    <th className="px-4 py-2.5 font-medium text-right">Simulated Days</th>
                    <th className="px-4 py-2.5 font-medium">Baseline Risk</th>
                    <th className="px-4 py-2.5 font-medium">Simulated Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFEAE7]">
                  {result.impacted_items.map((item) => (
                    <tr key={`${item.facility_name}-${item.sku_code}`}>
                      <td className="px-4 py-2.5 font-semibold">{item.medicine_name}</td>
                      <td className="px-4 py-2.5 text-[#526B79]">{item.facility_name}</td>
                      <td className="px-4 py-2.5 text-right">{item.baseline_days ?? "—"}d</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{item.simulated_days ?? "—"}d</td>
                      <td className="px-4 py-2.5"><RiskBadge level={item.baseline_risk} /></td>
                      <td className="px-4 py-2.5"><RiskBadge level={item.simulated_risk} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
