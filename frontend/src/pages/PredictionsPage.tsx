import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { apiRequest } from "../lib/api";
import { exportToCsv } from "../lib/csv";
import { useToast } from "../contexts/ToastContext";
import type { StockoutPrediction } from "../types/domain";
import { RiskBadge } from "../components/RiskBadge";
import { ChartPanelSkeleton, TableSkeleton } from "../components/Skeleton";
import { ServiceStatusState } from "../components/ServiceStatusState";

export const PredictionsPage: React.FC = () => {
  const { showToast } = useToast();
  const [predictions, setPredictions] = useState<StockoutPrediction[]>([]);
  const [selected, setSelected] = useState<StockoutPrediction | null>(null);
  const [riskFilter, setRiskFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPredictions = () => {
    setLoading(true);
    setError(null);
    apiRequest<StockoutPrediction[]>("/predictions")
      .then((res) => {
        setPredictions(res);
        if (res.length > 0) setSelected(res[0]);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load predictions."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPredictions();
  }, []);

  if (error && predictions.length === 0) {
    return <ServiceStatusState message={error} onRetry={loadPredictions} />;
  }

  const visible = predictions.filter((p) => riskFilter === "ALL" || p.risk_level === riskFilter);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#DFEAE7] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#526B79]">
          Forecasting model: Blended Exponential Smoothing (α=0.30) + 14-day Moving Average with demand variability safety buffer.
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={visible.length === 0}
            onClick={() => {
              exportToCsv(
                "zeroout-stockout-predictions.csv",
                visible.map((p) => ({
                  SKU: p.sku_code,
                  Medicine: p.medicine_name,
                  Facility: p.facility_name,
                  UsableStock: p.usable_stock,
                  SafetyStock: p.safety_stock,
                  ForecastDailyDemand: p.forecast_daily_demand,
                  ReorderPoint: p.reorder_point,
                  DaysOfStock: p.days_of_stock ?? "N/A",
                  PredictedStockoutDate: p.predicted_stockout_date ?? "None",
                  RiskLevel: p.risk_level,
                }))
              );
              showToast("success", `Exported ${visible.length} stockout predictions to CSV.`);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#DFEAE7] rounded-[10px] bg-white hover:bg-[#F5F8F7] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            aria-label="Filter predictions by risk"
            className="px-4 py-1.5 text-xs font-medium border border-[#DFEAE7] rounded-[10px] bg-white"
          >
            <option value="ALL">All Risk Tiers ({predictions.length})</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
            <option value="OVERSTOCK">OVERSTOCK</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <ChartPanelSkeleton heightClass="h-52" />
            <ChartPanelSkeleton heightClass="h-52" />
          </div>
          <TableSkeleton rows={7} cols={8} />
        </div>
      ) : (
      <>
      {selected && (
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-[#123047]">
                  {selected.medicine_name} — {selected.facility_name}
                </h2>
                <RiskBadge level={selected.risk_level} />
              </div>
              <p className="text-xs text-[#526B79] mt-1">{selected.explanation}</p>
            </div>
            <div className="flex gap-5 text-xs">
              <div>
                <div className="text-[#526B79]">Forecast Daily</div>
                <div className="font-bold text-[#123047]">{selected.forecast_daily_demand} /day</div>
              </div>
              <div>
                <div className="text-[#526B79]">Reorder Point</div>
                <div className="font-bold text-[#123047]">{selected.reorder_point} units</div>
              </div>
              <div>
                <div className="text-[#526B79]">Stockout Date</div>
                <div className="font-bold text-[#B93838]">{selected.predicted_stockout_date ?? "No depletion"}</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div>
              <div className="text-xs font-semibold text-[#123047] mb-2">30-Day Historical Consumption</div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={selected.historical_series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DFEAE7" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#526B79" }} />
                    <YAxis tick={{ fontSize: 10, fill: "#526B79" }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="consumption" stroke="#2B649A" fill="#EAF0F8" name="Daily Units" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-[#123047] mb-2">14-Day Projected Stock Trajectory</div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={selected.projected_series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DFEAE7" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#526B79" }} />
                    <YAxis tick={{ fontSize: 10, fill: "#526B79" }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="projected_stock" stroke="#087E78" fill="#E7F4F1" name="Projected Stock" />
                    <Area type="monotone" dataKey="safety_stock" stroke="#B93838" fill="none" strokeDasharray="4 4" name="Safety Stock" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F8F7] border-b border-[#DFEAE7] text-[#526B79]">
              <tr>
                <th className="px-4 py-3 font-medium">Medicine</th>
                <th className="px-4 py-3 font-medium">Facility</th>
                <th className="px-4 py-3 font-medium text-right">Usable</th>
                <th className="px-4 py-3 font-medium text-right">Daily Forecast</th>
                <th className="px-4 py-3 font-medium text-right">ROP</th>
                <th className="px-4 py-3 font-medium text-right">Days Left</th>
                <th className="px-4 py-3 font-medium">Stockout Date</th>
                <th className="px-4 py-3 font-medium">Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFEAE7]">
              {visible.map((p) => (
                  <tr
                    key={`${p.facility_id}-${p.medicine_id}`}
                    onClick={() => setSelected(p)}
                    className={`cursor-pointer hover:bg-[#F5F8F7] ${
                      selected?.facility_id === p.facility_id && selected?.medicine_id === p.medicine_id
                        ? "bg-[#E7F4F1]/50"
                        : ""
                    }`}
                  >
                    <td className="px-4 py-3 font-semibold text-[#123047]">{p.medicine_name}</td>
                    <td className="px-4 py-3 text-[#526B79]">{p.facility_name}</td>
                    <td className="px-4 py-3 text-right font-medium">{p.usable_stock}</td>
                    <td className="px-4 py-3 text-right">{p.forecast_daily_demand}</td>
                    <td className="px-4 py-3 text-right">{p.reorder_point}</td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {p.days_of_stock !== null ? `${p.days_of_stock}d` : "—"}
                    </td>
                    <td className="px-4 py-3">{p.predicted_stockout_date ?? "—"}</td>
                    <td className="px-4 py-3">
                      <RiskBadge level={p.risk_level} />
                    </td>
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
