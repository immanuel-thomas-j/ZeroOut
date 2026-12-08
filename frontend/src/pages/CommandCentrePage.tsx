import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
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
  RefreshCw,
  ShoppingCart,
} from "lucide-react";
import { apiRequest } from "../lib/api";
import { supabase } from "../lib/supabase";
import type { CommandCentreData } from "../types/domain";
import { RiskBadge } from "../components/RiskBadge";
import { ChartPanelSkeleton, KpiGridSkeleton, TableSkeleton } from "../components/Skeleton";

export const CommandCentrePage: React.FC = () => {
  const [data, setData] = useState<CommandCentreData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<CommandCentreData>("/command-centre");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Command Centre.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    if (!supabase) return;
    const ch = supabase
      .channel("command-centre-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "inventory" }, loadData)
      .on("postgres_changes", { event: "*", schema: "public", table: "alerts" }, loadData)
      .subscribe();
    return () => {
      supabase?.removeChannel(ch);
    };
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6">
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

  if (error) {
    return (
      <div className="p-6 bg-[#FBEAEA] border border-[#F0CACA] rounded-lg text-sm text-[#C64C4C] flex items-center justify-between">
        <span>{error}</span>
        <button
          type="button"
          onClick={loadData}
          className="px-4 py-1.5 bg-white border border-[#F0CACA] rounded-full text-xs font-semibold hover:bg-[#FBEAEA] transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;
  const { kpis } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#667781]">
          Live network overview calculated from Supabase PostgreSQL inventory, batches, and consumption records.
        </p>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-white border border-[#E5EAE8] rounded-full text-xs font-semibold text-[#172B36] hover:bg-[#F7F8F6] transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Metrics
        </button>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5EAE8] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#667781]">
            <span>Connected Facilities & SKUs</span>
            <Building2 className="w-4 h-4 text-[#126B68]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#172B36]">
            {kpis.connected_facilities} Facilities
          </div>
          <div className="mt-1 text-xs text-[#667781]">
            {kpis.total_medicine_skus} essential SKUs · {kpis.total_available_inventory.toLocaleString()} usable units
          </div>
        </div>

        <div className="bg-white border border-[#E5EAE8] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#667781]">
            <span>Critical Stockout Predictions</span>
            <AlertTriangle className="w-4 h-4 text-[#C64C4C]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#C64C4C]">
            {kpis.critical_stockouts} Critical
          </div>
          <div className="mt-1 text-xs text-[#667781]">
            +{kpis.high_risk_stockouts} high-risk SKUs below reorder point
          </div>
        </div>

        <div className="bg-white border border-[#E5EAE8] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#667781]">
            <span>Expiry & Potential Wastage</span>
            <Clock className="w-4 h-4 text-[#D89A32]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#172B36]">
            {kpis.approaching_expiry_batches} Batches
          </div>
          <div className="mt-1 text-xs text-[#667781]">
            {kpis.potential_wastage_units.toLocaleString()} excess units (${kpis.potential_wastage_value_usd.toLocaleString()} at risk)
          </div>
        </div>

        <div className="bg-white border border-[#E5EAE8] rounded-lg p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#667781]">
            <span>Redistribution & Procurement</span>
            <ShoppingCart className="w-4 h-4 text-[#3569A8]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#126B68]">
            {kpis.pending_redistribution_proposals} Transfers
          </div>
          <div className="mt-1 text-xs text-[#667781]">
            {kpis.procurement_requirements_count} POs needed (${kpis.procurement_estimated_cost_usd.toLocaleString()})
          </div>
        </div>
      </div>

      {/* Facility Comparison Chart + Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-[#E5EAE8] rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#172B36]">Facility Inventory & Risk Comparison</h2>
              <p className="text-xs text-[#667781]">Usable stock volume vs critical/high-risk SKUs per facility</p>
            </div>
            <Link to="/map" className="text-xs font-semibold text-[#126B68] hover:underline inline-flex items-center gap-1">
              Open Network Map <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.facility_comparison} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EAE8" />
                <XAxis dataKey="code" tick={{ fontSize: 11, fill: "#667781" }} />
                <YAxis tick={{ fontSize: 11, fill: "#667781" }} />
                <Tooltip />
                <Bar dataKey="total_usable_stock" name="Usable Units" fill="#126B68" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E5EAE8] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#172B36]">Facility Health Status</h2>
            <Link to="/facilities" className="text-xs font-semibold text-[#126B68] hover:underline">
              Manage
            </Link>
          </div>
          <div className="divide-y divide-[#E5EAE8] flex-1">
            {data.facility_comparison.map((fac) => (
              <div key={fac.facility_id} className="py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#172B36] truncate">{fac.name}</div>
                  <div className="text-[11px] text-[#667781]">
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
        <div className="bg-white border border-[#E5EAE8] rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#172B36]">Top Stockout Risks</h2>
            <Link to="/predictions" className="text-xs font-semibold text-[#126B68] hover:underline">
              View All Predictions
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAE8] text-[#667781]">
                  <th className="py-2 font-medium">Medicine</th>
                  <th className="py-2 font-medium">Facility</th>
                  <th className="py-2 font-medium text-right">Days Left</th>
                  <th className="py-2 font-medium text-right">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE8]">
                {data.top_risks.slice(0, 6).map((r) => (
                  <tr key={`${r.facility_id}-${r.medicine_id}`}>
                    <td className="py-2.5 font-medium text-[#172B36]">{r.medicine_name}</td>
                    <td className="py-2.5 text-[#667781]">{r.facility_name}</td>
                    <td className="py-2.5 text-right font-semibold">
                      {r.days_of_stock !== null ? `${r.days_of_stock}d` : "—"}
                    </td>
                    <td className="py-2.5 text-right">
                      <RiskBadge level={r.risk_level} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-[#E5EAE8] rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#172B36]">Recommended Redistributions</h2>
            <Link to="/redistribution" className="text-xs font-semibold text-[#126B68] hover:underline">
              Review Proposals
            </Link>
          </div>
          {data.top_proposals.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#667781]">
              <Package className="w-6 h-6 mx-auto mb-2 text-[#667781]" />
              No urgent redistribution proposals required.
            </div>
          ) : (
            <div className="divide-y divide-[#E5EAE8]">
              {data.top_proposals.slice(0, 5).map((p) => (
                <div key={p.proposal_key} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#172B36] truncate">
                      {p.medicine_name} · {p.quantity} units
                    </div>
                    <div className="text-[11px] text-[#667781] truncate">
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
