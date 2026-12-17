import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatINR } from "../lib/currency";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Clock,
  Package,
  Play,
  RefreshCw,
  ShoppingCart,
  Sliders,
  X,
} from "lucide-react";
import { apiRequest, clearApiCache } from "../lib/api";
import { supabase } from "../lib/supabase";
import { useToast } from "../contexts/ToastContext";
import type { CommandCentreData } from "../types/domain";
import { RiskBadge } from "../components/RiskBadge";
import {
  ChartPanelSkeleton,
  ColdStartLoadingBanner,
  KpiGridSkeleton,
  TableSkeleton,
} from "../components/Skeleton";
import { ServiceStatusState } from "../components/ServiceStatusState";

interface NetworkImpactSummary {
  ranked_interventions_count: number;
  total_units_redistributable: number;
  total_wastage_avoided_usd: number;
  total_po_cost_avoided_usd: number;
  cascading_risks_detected: number;
}

export const CommandCentrePage: React.FC = () => {
  const { showToast } = useToast();
  const [data, setData] = useState<CommandCentreData | null>(null);
  const [impact, setImpact] = useState<NetworkImpactSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showWalkthrough, setShowWalkthrough] = useState(false);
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
      const ccRes = await apiRequest<CommandCentreData>("/command-centre");
      setData(ccRes);
      if (manual) showToast("success", "Command Centre metrics refreshed.");
      // Progressive background load for secondary network impact strip
      apiRequest<{ summary: NetworkImpactSummary }>("/network-intelligence")
        .then((niRes) => {
          if (niRes?.summary) setImpact(niRes.summary);
        })
        .catch(() => null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load Command Centre.";
      setError(msg);
      if (manual) showToast("error", msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
    if (!supabase) return;
    const ch = supabase
      .channel("command-centre-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "inventory" }, () => loadData(false))
      .on("postgres_changes", { event: "*", schema: "public", table: "alerts" }, () => loadData(false))
      .subscribe();
    return () => {
      supabase?.removeChannel(ch);
    };
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <ColdStartLoadingBanner label="Connecting to ZeroOut intelligence engine & loading facility KPIs..." />
        <KpiGridSkeleton count={4} />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7">
            <ChartPanelSkeleton />
          </div>
          <div className="lg:col-span-5">
            <TableSkeleton rows={4} cols={2} />
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <TableSkeleton rows={5} cols={4} />
          <TableSkeleton rows={5} cols={3} />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return <ServiceStatusState message={error} onRetry={() => loadData(true)} />;
  }

  if (!data) return null;
  const { kpis } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#526B79]">
          Live network overview across connected facilities, batch inventory, and daily consumption.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowWalkthrough((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#087E78] text-white rounded-[10px] text-xs font-semibold hover:bg-[#066863] transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            {showWalkthrough ? "Hide Shortage Walkthrough" : "Simulate Regional Shortage"}
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadData(true)}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-white border border-[#DFEAE7] rounded-[10px] text-xs font-semibold text-[#123047] hover:bg-[#F5F8F7] transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? "Refreshing..." : "Refresh Metrics"}
          </button>
        </div>
      </div>

      {showWalkthrough && (
        <div className="bg-white border-2 border-[#087E78]/40 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="px-2 py-0.5 rounded bg-[#E7F4F1] text-[#087E78] text-[10px] font-bold uppercase tracking-wider">
                15-Second Guided Walkthrough
              </span>
              <h3 className="text-sm font-bold text-[#123047] mt-1">
                Regional Shortage → Surge-Safe Redistribution → Sustainability Savings
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowWalkthrough(false)}
              aria-label="Close walkthrough"
              className="p-1.5 rounded-lg text-[#526B79] hover:bg-[#F5F8F7]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="bg-[#FBECEC]/50 border border-[#F2CACA] rounded-xl p-3.5 space-y-2">
              <div className="font-bold text-[#B93838]">1. Stockout Alert Detected</div>
              <p className="text-[#526B79]">
                <span className="font-semibold text-[#123047]">{kpis.critical_stockouts}</span> critical &amp;{" "}
                <span className="font-semibold text-[#123047]">{kpis.high_risk_stockouts}</span> high-risk SKUs
                detected via SES + 14-day MA forecasting.
              </p>
              <Link
                to="/simulator?demand_multiplier=1.6"
                className="inline-flex items-center gap-1 font-semibold text-[#B93838] hover:underline"
              >
                Stress-test +60% Demand Surge <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            <div className="bg-[#E7F4F1]/60 border border-[#C5E4DD] rounded-xl p-3.5 space-y-2">
              <div className="font-bold text-[#087E78]">2. Surge-Safe Redistribution</div>
              <p className="text-[#526B79]">
                {impact
                  ? `${impact.total_units_redistributable.toLocaleString()} units safely redistributable across ${impact.ranked_interventions_count} ranked transfers (+1.65σ donor guard).`
                  : "Computing constraint-checked FEFO donor transfers..."}
              </p>
              <Link
                to="/network-intelligence"
                className="inline-flex items-center gap-1 font-semibold text-[#087E78] hover:underline"
              >
                Inspect Donor Buffers <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            <div className="bg-[#EAF1F8]/60 border border-[#C7DAEE] rounded-xl p-3.5 space-y-2">
              <div className="font-bold text-[#2B649A]">3. Sustainability &amp; Savings</div>
              <p className="text-[#526B79]">
                {impact
                  ? `${formatINR(impact.total_wastage_avoided_usd)} expiry waste prevented & ${formatINR(impact.total_po_cost_avoided_usd)} duplicate PO spend avoided.`
                  : "Quantifying waste avoided and procurement savings..."}
              </p>
              <Link
                to="/sustainability"
                className="inline-flex items-center gap-1 font-semibold text-[#2B649A] hover:underline"
              >
                Open Sustainability Report <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#526B79]">
            <span>Connected Facilities & SKUs</span>
            <Building2 className="w-4 h-4 text-[#087E78]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#123047]">
            {kpis.connected_facilities} Facilities
          </div>
          <div className="mt-1 text-xs text-[#526B79]">
            {kpis.total_medicine_skus} essential SKUs · {kpis.total_available_inventory.toLocaleString()} usable units
          </div>
        </div>

        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#526B79]">
            <span>Critical Stockout Predictions</span>
            <AlertTriangle className="w-4 h-4 text-[#B93838]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#B93838]">
            {kpis.critical_stockouts} Critical
          </div>
          <div className="mt-1 text-xs text-[#526B79]">
            +{kpis.high_risk_stockouts} high-risk SKUs below reorder point
          </div>
        </div>

        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#526B79]">
            <span>Expiry & Potential Wastage</span>
            <Clock className="w-4 h-4 text-[#D69B43]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#123047]">
            {kpis.approaching_expiry_batches} Batches
          </div>
          <div className="mt-1 text-xs text-[#526B79]">
            {kpis.potential_wastage_units.toLocaleString()} excess units ({formatINR(kpis.potential_wastage_value_usd)} at risk)
          </div>
        </div>

        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#526B79]">
            <span>Redistribution & Procurement</span>
            <ShoppingCart className="w-4 h-4 text-[#2B649A]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#087E78]">
            {kpis.pending_redistribution_proposals} Transfers
          </div>
          <div className="mt-1 text-xs text-[#526B79]">
            {kpis.procurement_requirements_count} POs needed ({formatINR(kpis.procurement_estimated_cost_usd)})
          </div>
        </div>
      </div>

      {/* Expected Network Impact Strip */}
      {impact && (
        <div className="bg-[#E7F4F1]/75 border border-[#C5E4DD] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-bold uppercase tracking-wider text-[#123047]">
                Expected Network Impact (If Recommended Interventions Executed)
              </div>
              <div className="text-xs text-[#526B79]">
                Quantified across {impact.ranked_interventions_count} ranked transfers · {impact.cascading_risks_detected} cascading risks monitored
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/sustainability"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[#087E78] text-[#087E78] bg-white text-xs font-semibold hover:bg-[#F5F8F7]"
              >
                Sustainability Report
              </Link>
              <Link
                to="/network-intelligence"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[#087E78] text-white text-xs font-semibold hover:bg-[#066863]"
              >
                Review Interventions <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-white/90 border border-[#C5E4DD] rounded-lg px-4 py-3">
              <div className="text-[#526B79]">Units Redistributable</div>
              <div className="text-lg font-bold text-[#123047] mt-0.5">
                {impact.total_units_redistributable.toLocaleString()}
              </div>
            </div>
            <div className="bg-white/90 border border-[#C5E4DD] rounded-lg px-4 py-3">
              <div className="text-[#526B79]">PO Spend Avoided</div>
              <div className="text-lg font-bold text-[#087E78] mt-0.5">
                {formatINR(impact.total_po_cost_avoided_usd)}
              </div>
            </div>
            <div className="bg-white/90 border border-[#C5E4DD] rounded-lg px-4 py-3">
              <div className="text-[#526B79]">Wastage Prevented</div>
              <div className="text-lg font-bold text-[#2B649A] mt-0.5">
                {formatINR(impact.total_wastage_avoided_usd)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Facility Comparison Chart + Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-[#DFEAE7] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#123047]">Facility Inventory & Risk Comparison</h2>
              <p className="text-xs text-[#526B79]">Usable stock volume vs critical/high-risk SKUs per facility</p>
            </div>
            <Link to="/map" className="text-xs font-semibold text-[#087E78] hover:underline inline-flex items-center gap-1">
              Open Network Map <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.facility_comparison} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DFEAE7" />
                <XAxis dataKey="code" tick={{ fontSize: 11, fill: "#526B79" }} />
                <YAxis tick={{ fontSize: 11, fill: "#526B79" }} />
                <Tooltip />
                <Bar dataKey="total_usable_stock" name="Usable Units" fill="#087E78" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#DFEAE7] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#123047]">Facility Health Status</h2>
            <Link to="/facilities" className="text-xs font-semibold text-[#087E78] hover:underline">
              Manage
            </Link>
          </div>
          <div className="divide-y divide-[#DFEAE7] flex-1">
            {data.facility_comparison.map((fac) => (
              <div key={fac.facility_id} className="py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#123047] truncate">{fac.name}</div>
                  <div className="text-[11px] text-[#526B79]">
                    {fac.district} · {fac.critical_skus} critical, {fac.approaching_expiry_batches} expiring
                  </div>
                </div>
                <RiskBadge level={fac.health_status} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Actionable Priority Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#123047]">Top Stockout Risks</h2>
            <Link to="/predictions" className="text-xs font-semibold text-[#087E78] hover:underline">
              View All Predictions
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DFEAE7] text-[#526B79]">
                  <th className="py-2.5 pr-4 font-medium">Medicine</th>
                  <th className="py-2.5 pr-4 font-medium">Facility</th>
                  <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Days Left</th>
                  <th className="py-2.5 px-3 font-medium text-right">Risk</th>
                  <th className="py-2.5 pl-2 font-medium text-right">Simulate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFEAE7]">
                {data.top_risks.slice(0, 6).map((r) => (
                  <tr key={`${r.facility_id}-${r.medicine_id}`}>
                    <td className="py-3 pr-4 font-medium text-[#123047]">{r.medicine_name}</td>
                    <td className="py-3 pr-4 text-[#526B79]">
                      {r.facility_name.replace(" (Simulated)", "")}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold whitespace-nowrap text-[#123047]">
                      {r.days_of_stock !== null ? `${r.days_of_stock}d` : "—"}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <RiskBadge level={r.risk_level} />
                    </td>
                    <td className="py-3 pl-2 text-right whitespace-nowrap">
                      <Link
                        to={`/simulator?facility=${r.facility_id}&medicine=${r.medicine_id}&name=${encodeURIComponent(r.medicine_name)}`}
                        title="Stress-test this SKU in What-If Simulator"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFEAE7] text-[11px] font-semibold text-[#123047] hover:bg-[#E7F4F1] hover:text-[#087E78]"
                      >
                        <Sliders className="w-3 h-3" />
                        Test
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-[#DFEAE7] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#123047]">Recommended Redistributions</h2>
            <Link to="/redistribution" className="text-xs font-semibold text-[#087E78] hover:underline">
              Review Proposals
            </Link>
          </div>
          {data.top_proposals.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#526B79]">
              <Package className="w-6 h-6 mx-auto mb-2 text-[#526B79]" />
              No urgent redistribution proposals required.
            </div>
          ) : (
            <div className="divide-y divide-[#DFEAE7]">
              {data.top_proposals.slice(0, 5).map((p) => (
                <div key={p.proposal_key} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#123047] truncate">
                      {p.medicine_name} · {p.quantity} units
                    </div>
                    <div className="text-[11px] text-[#526B79] truncate">
                      {p.source_facility_name} → {p.destination_facility_name} ({p.estimated_transit_hours}h)
                    </div>
                  </div>
                  <RiskBadge level={p.priority} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
