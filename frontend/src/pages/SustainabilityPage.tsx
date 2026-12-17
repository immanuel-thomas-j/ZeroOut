import React, { useEffect, useState } from "react";
import { formatINR } from "../lib/currency";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import {
  ArrowLeftRight,
  CheckCircle2,
  DollarSign,
  Download,
  IndianRupee,
  Info,
  Leaf,
  Printer,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { apiRequest, clearApiCache } from "../lib/api";
import { exportToCsv } from "../lib/csv";
import {
  ChartPanelSkeleton,
  ColdStartLoadingBanner,
  KpiGridSkeleton,
  TableSkeleton,
} from "../components/Skeleton";
import { ServiceStatusState } from "../components/ServiceStatusState";

export interface SustainabilityFacilityImpact {
  facility_id: string;
  name: string;
  code: string;
  district: string;
  is_simulated_coords: boolean;
  units_donated: number;
  units_received: number;
  expiry_waste_units_at_risk: number;
  expiry_waste_value_at_risk_usd: number;
  expiry_waste_units_avoided: number;
  expiry_waste_value_avoided_usd: number;
  procurement_savings_usd: number;
  critical_skus_mitigated: number;
}

export interface SustainabilityResponse {
  summary: {
    expiry_waste_units_avoided: number;
    expiry_waste_value_avoided_usd: number;
    total_expiry_waste_units_at_risk: number;
    total_expiry_waste_value_at_risk_usd: number;
    expiry_waste_reduction_pct: number;
    critical_stockouts_total: number;
    critical_stockouts_mitigated: number;
    high_risk_stockouts_total: number;
    high_risk_stockouts_mitigated: number;
    stockout_risk_reduction_pct: number;
    recommended_redistribution_units: number;
    recommended_redistribution_value_usd: number;
    completed_transfers_count: number;
    active_transfers_count: number;
    gross_procurement_cost_usd: number;
    net_procurement_cost_usd: number;
    procurement_savings_usd: number;
    avoided_purchase_units: number;
  };
  facility_impacts: SustainabilityFacilityImpact[];
  transparency: {
    is_simulated_data: boolean;
    data_basis: string;
    assumptions: string[];
  };
}

export const SustainabilityPage: React.FC = () => {
  const [data, setData] = useState<SustainabilityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async (manual = false) => {
    if (manual) {
      clearApiCache();
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await apiRequest<SustainabilityResponse>("/sustainability");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sustainability metrics.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="space-y-5">
        <ColdStartLoadingBanner label="Calculating expiry waste avoided, stockout reduction & PO savings..." />
        <KpiGridSkeleton count={4} />
        <ChartPanelSkeleton />
        <TableSkeleton rows={4} cols={6} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ServiceStatusState
        title="Sustainability Intelligence Unavailable"
        message={error ?? "Unable to load sustainability calculations."}
        onRetry={() => loadData(true)}
      />
    );
  }

  const { summary, facility_impacts, transparency } = data;

  const handleExportCsv = () => {
    const rows = facility_impacts.map((f) => ({
      Facility: f.name,
      Code: f.code,
      District: f.district,
      Units_Donated: f.units_donated,
      Units_Received: f.units_received,
      At_Risk_Expiry_Units: f.expiry_waste_units_at_risk,
      Expiry_Waste_Avoided_Units: f.expiry_waste_units_avoided,
      Expiry_Waste_Avoided_INR: f.expiry_waste_value_avoided_usd,
      Procurement_Savings_INR: f.procurement_savings_usd,
      Critical_SKUs_Mitigated: f.critical_skus_mitigated,
    }));
    exportToCsv("zeroout_sustainability_report.csv", rows);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-[#102A28]">Sustainability & Waste Prevention</h2>
            {transparency.is_simulated_data && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E6F4F1] text-[#087E78] border border-[#C5E4DD]">
                Live + Imported Dataset
              </span>
            )}
          </div>
          <p className="text-xs text-[#5B7471] mt-0.5">{transparency.data_basis}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DFEAE7] bg-white text-[#102A28] hover:bg-[#F5F8F7]"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DFEAE7] bg-white text-[#102A28] hover:bg-[#F5F8F7]"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Report
          </button>
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DFEAE7] bg-white text-[#102A28] hover:bg-[#F5F8F7] disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh Calculations
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#5B7471]">
            <span>Projected Expiry Waste Avoided</span>
            <Leaf className="w-4 h-4 text-[#087E78]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#102A28]">
            {summary.expiry_waste_units_avoided.toLocaleString()} units
          </p>
          <p className="mt-1 text-xs text-[#5B7471]">
            {formatINR(summary.expiry_waste_value_avoided_usd)} saved ({summary.expiry_waste_reduction_pct}% of at-risk value)
          </p>
        </div>

        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#5B7471]">
            <span>Stockout Risk Reduction</span>
            <ShieldCheck className="w-4 h-4 text-[#087E78]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#102A28]">
            {summary.stockout_risk_reduction_pct}%
          </p>
          <p className="mt-1 text-xs text-[#5B7471]">
            {summary.critical_stockouts_mitigated}/{summary.critical_stockouts_total} critical &{" "}
            {summary.high_risk_stockouts_mitigated}/{summary.high_risk_stockouts_total} high-risk SKUs covered
          </p>
        </div>

        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#5B7471]">
            <span>Inventory Redistributed</span>
            <ArrowLeftRight className="w-4 h-4 text-[#087E78]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#102A28]">
            {summary.recommended_redistribution_units.toLocaleString()} units
          </p>
          <p className="mt-1 text-xs text-[#5B7471]">
            {formatINR(summary.recommended_redistribution_value_usd)} value •{" "}
            {summary.completed_transfers_count} completed / {summary.active_transfers_count} active
          </p>
        </div>

        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#5B7471]">
            <span>Potential Procurement Savings</span>
            <IndianRupee className="w-4 h-4 text-[#087E78]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#102A28]">
            {formatINR(summary.procurement_savings_usd)}
          </p>
          <p className="mt-1 text-xs text-[#5B7471]">
            {summary.avoided_purchase_units.toLocaleString()} duplicate PO units avoided (Net:{" "}
            {formatINR(summary.net_procurement_cost_usd)})
          </p>
        </div>
      </div>

      {/* Facility-level chart */}
      <div className="bg-white border border-[#DFEAE7] rounded-xl p-5">
        <h3 className="text-sm font-bold text-[#102A28] mb-1">
          Facility-Level Expiry Waste vs. Avoided Redistribution
        </h3>
        <p className="text-xs text-[#5B7471] mb-4">
          Compares pre-expiry surplus units at risk against units rescued through feasible FEFO transfers.
        </p>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={facility_impacts} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E6EFEC" />
              <XAxis dataKey="code" tick={{ fontSize: 12, fill: "#46605D" }} />
              <YAxis tick={{ fontSize: 12, fill: "#46605D" }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Bar dataKey="expiry_waste_units_at_risk" name="At-Risk Expiry Units" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expiry_waste_units_avoided" name="Expiry Waste Avoided" fill="#087E78" radius={[4, 4, 0, 0]} />
              <Bar dataKey="units_received" name="Units Received" fill="#2563EB" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Facility Impact Table */}
      <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DFEAE7]">
          <h3 className="text-sm font-bold text-[#102A28]">Facility-Level Sustainability Breakdown</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F8F7] text-[#46605D] uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 font-semibold">Facility</th>
                <th className="px-4 py-3 font-semibold text-right">Donated</th>
                <th className="px-4 py-3 font-semibold text-right">Received</th>
                <th className="px-4 py-3 font-semibold text-right">At-Risk Units</th>
                <th className="px-4 py-3 font-semibold text-right">Waste Avoided</th>
                <th className="px-4 py-3 font-semibold text-right">PO Savings</th>
                <th className="px-4 py-3 font-semibold text-right">Critical Mitigated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF4F2]">
              {facility_impacts.map((f) => (
                <tr key={f.facility_id} className="hover:bg-[#F9FCFB]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#102A28]">{f.name}</div>
                    <div className="text-[11px] text-[#5B7471]">
                      {f.code} • {f.district}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-medium">{f.units_donated.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right font-medium">{f.units_received.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right">
                    {f.expiry_waste_units_at_risk.toLocaleString()} ({formatINR(f.expiry_waste_value_at_risk_usd)})
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-[#087E78]">
                    {f.expiry_waste_units_avoided.toLocaleString()} ({formatINR(f.expiry_waste_value_avoided_usd)})
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-[#102A28]">
                    {formatINR(f.procurement_savings_usd)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E6F4F1] text-[#087E78] font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      {f.critical_skus_mitigated}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Methodology & Assumptions */}
      <div className="bg-[#F5F8F7] border border-[#DFEAE7] rounded-xl p-4">
        <div className="flex items-center gap-2 text-xs font-bold text-[#102A28] mb-2">
          <Info className="w-4 h-4 text-[#087E78]" />
          Methodology, Data Boundaries & Assumptions
        </div>
        <ul className="space-y-1.5 text-xs text-[#46605D] list-disc pl-5">
          {transparency.assumptions.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
};
