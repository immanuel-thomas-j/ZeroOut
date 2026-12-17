import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatINR } from "../lib/currency";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Info,
  Loader2,
  Send,
  ShieldAlert,
  Sliders,
} from "lucide-react";
import { apiRequest } from "../lib/api";
import { useToast } from "../contexts/ToastContext";
import { RiskBadge } from "../components/RiskBadge";
import { ColdStartLoadingBanner, KpiGridSkeleton, TableSkeleton } from "../components/Skeleton";
import { ServiceStatusState } from "../components/ServiceStatusState";

interface CounterfactualScenario {
  label: string;
  outcome: string;
  days_until_stockout?: number;
  recipient_days_after?: number | null;
  donor_days_after?: number | null;
  transit_hours?: number;
  procurement_cost_usd?: number;
  wastage_avoided_usd?: number;
  stockout_gap_days?: number;
  estimated_cost_usd?: number;
}

interface Intervention {
  rank: number;
  rank_score: number;
  priority: string;
  medicine_id: string;
  medicine_name: string;
  sku_code: string;
  source_facility_id: string;
  source_facility_name: string;
  destination_facility_id: string;
  destination_facility_name: string;
  batch_id: string;
  batch_number: string;
  batch_expiry_date: string;
  recommended_quantity: number;
  distance_km: number;
  estimated_transit_hours: number;
  wastage_units_avoided: number;
  wastage_value_avoided_usd: number;
  counterfactuals: {
    do_nothing: CounterfactualScenario;
    redistribute: CounterfactualScenario;
    procure_only: CounterfactualScenario;
  };
  explainability: {
    why_action_necessary: string;
    why_facility_selected: string;
    why_quantity_recommended: string;
    rejected_alternatives: { facility_name: string; reason: string }[];
    uncertainty_note: string;
  };
}

interface CascadingRisk {
  facility_id: string;
  facility_name: string;
  medicine_name: string;
  sku_code: string;
  baseline_days: number;
  surge_days: number;
  lead_time_days: number;
  trigger: string;
}

interface NetworkIntelligenceData {
  summary: {
    ranked_interventions_count: number;
    total_units_redistributable: number;
    total_wastage_avoided_usd: number;
    total_po_cost_avoided_usd: number;
    cascading_risks_detected: number;
  };
  interventions: Intervention[];
  cascading_risks: CascadingRisk[];
}

export const NetworkIntelligencePage: React.FC = () => {
  const { showToast } = useToast();
  const [data, setData] = useState<NetworkIntelligenceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [queuedKeys, setQueuedKeys] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<NetworkIntelligenceData>("/network-intelligence");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load network intelligence.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleProposeTransfer = async (iv: Intervention) => {
    const key = `${iv.rank}-${iv.batch_id}`;
    setFeedback(null);
    setBusyKey(key);
    try {
      const res = await apiRequest<{ transfer_number: string }>("/transfers", {
        method: "POST",
        body: JSON.stringify({
          source_facility_id: iv.source_facility_id,
          destination_facility_id: iv.destination_facility_id,
          medicine_id: iv.medicine_id,
          batch_id: iv.batch_id,
          quantity: iv.recommended_quantity,
          priority: iv.priority,
          distance_km: iv.distance_km,
          estimated_transit_hours: iv.estimated_transit_hours,
          justification: `${iv.explainability.why_action_necessary} ${iv.explainability.why_facility_selected}`,
        }),
      });
      const msg = `Intervention #${iv.rank} queued as Transfer ${res.transfer_number} (PROPOSED).`;
      setQueuedKeys((prev) => ({ ...prev, [key]: true }));
      setFeedback({ type: "ok", msg });
      showToast("success", msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to queue transfer.";
      setFeedback({ type: "err", msg });
      showToast("error", msg);
    } finally {
      setBusyKey(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <ColdStartLoadingBanner label="Computing surge-safe donor buffers & ranked interventions..." />
        <KpiGridSkeleton count={4} />
        <TableSkeleton rows={5} cols={4} />
      </div>
    );
  }

  if (error && !data) {
    return <ServiceStatusState message={error} onRetry={loadData} />;
  }

  if (!data) return null;
  const { summary, interventions, cascading_risks } = data;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#DFEAE7] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-[#E7F4F1] text-[#087E78] flex items-center justify-center">
            <GitBranch className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-[#123047]">
              Network-Wide Intervention &amp; Counterfactual Engine
            </div>
            <div className="text-xs text-[#526B79]">
              Answers: &ldquo;What is the best ranked action across all facilities to prevent maximum shortages without triggering cascading stockouts?&rdquo;
            </div>
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">Ranked Network Interventions</div>
          <div className="text-2xl font-bold text-[#123047] mt-1">
            {summary.ranked_interventions_count}
          </div>
          <div className="text-xs text-[#087E78] mt-1 font-medium">
            {summary.total_units_redistributable.toLocaleString()} units safely movable
          </div>
        </div>

        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">PO Spend Avoided</div>
          <div className="text-2xl font-bold text-[#087E78] mt-1">
            {formatINR(summary.total_po_cost_avoided_usd)}
          </div>
          <div className="text-xs text-[#526B79] mt-1">Covered via surplus redistribution</div>
        </div>

        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">Expiry Wastage Prevented</div>
          <div className="text-2xl font-bold text-[#2B649A] mt-1">
            {formatINR(summary.total_wastage_avoided_usd)}
          </div>
          <div className="text-xs text-[#526B79] mt-1">Near-expiry stock rescued via FEFO</div>
        </div>

        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">Cascading Shortage Risks</div>
          <div className="text-2xl font-bold text-[#D69B43] mt-1">
            {summary.cascading_risks_detected}
          </div>
          <div className="text-xs text-[#526B79] mt-1">Surge/lead-time vulnerable hubs</div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs border ${
            feedback.type === "ok"
              ? "bg-[#E7F4F1] border-[#C5E4DD] text-[#087E78]"
              : "bg-[#FBECEC] border-[#F2CACA] text-[#B93838]"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Ranked Interventions with Counterfactuals & Explainability */}
      <div className="space-y-4">
        {interventions.map((iv) => (
          <div
            key={`${iv.rank}-${iv.batch_id}-${iv.destination_facility_id}`}
            className="bg-white border border-[#DFEAE7] rounded-2xl p-5 shadow-[0_1px_4px_rgba(18,48,71,0.04)] space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md bg-[#123047] text-white text-xs font-bold">
                    #{iv.rank}
                  </span>
                  <RiskBadge level={iv.priority} />
                  <span className="px-2.5 py-0.5 rounded-md bg-[#E7F4F1] text-[#087E78] text-xs font-semibold">
                    Multi-Objective Score: {iv.rank_score}
                  </span>
                  <span className="text-sm font-bold text-[#123047]">
                    {iv.medicine_name} · {iv.recommended_quantity} units
                  </span>
                </div>
                <div className="text-xs font-semibold text-[#087E78] flex items-center gap-1.5 pt-0.5">
                  <span>{iv.source_facility_name}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>{iv.destination_facility_name}</span>
                  <span className="text-[#526B79] font-normal">
                    · Batch {iv.batch_number} (Exp {iv.batch_expiry_date}) · {iv.distance_km} km (~{iv.estimated_transit_hours}h)
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/simulator?facility=${iv.destination_facility_id}&medicine=${iv.medicine_id}&name=${encodeURIComponent(iv.medicine_name)}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#DFEAE7] bg-white text-[#123047] text-xs font-semibold rounded-[10px] hover:bg-[#F5F8F7]"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  Stress-Test
                </Link>
                <button
                  type="button"
                  disabled={busyKey === `${iv.rank}-${iv.batch_id}` || queuedKeys[`${iv.rank}-${iv.batch_id}`]}
                  onClick={() => handleProposeTransfer(iv)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#087E78] text-white text-xs font-semibold rounded-[10px] hover:bg-[#066863] disabled:opacity-60"
                >
                {busyKey === `${iv.rank}-${iv.batch_id}` ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Queuing...
                  </>
                ) : queuedKeys[`${iv.rank}-${iv.batch_id}`] ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Queued
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    Queue Transfer
                  </>
                )}
              </button>
              </div>
            </div>

            {/* Counterfactual Scenario Comparison */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-[#FBECEC]/60 border border-[#F2CACA] space-y-1">
                <div className="text-[11px] font-bold text-[#B93838] flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {iv.counterfactuals.do_nothing.label}
                </div>
                <p className="text-xs text-[#123047]">{iv.counterfactuals.do_nothing.outcome}</p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#E7F4F1]/80 border border-[#C5E4DD] space-y-1">
                <div className="text-[11px] font-bold text-[#087E78] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {iv.counterfactuals.redistribute.label}
                </div>
                <p className="text-xs text-[#123047]">{iv.counterfactuals.redistribute.outcome}</p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#FDF3E3]/70 border border-[#F2DFBE] space-y-1">
                <div className="text-[11px] font-bold text-[#9E6B1E] flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" />
                  {iv.counterfactuals.procure_only.label}
                </div>
                <p className="text-xs text-[#123047]">{iv.counterfactuals.procure_only.outcome}</p>
              </div>
            </div>

            {/* Explainability Evidence */}
            <div className="bg-[#F5F8F7] border border-[#DFEAE7] rounded-xl p-4 space-y-2 text-xs">
              <div className="font-bold text-[#123047]">Explainable Recommendation Evidence</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[#526B79]">
                <div>
                  <span className="font-semibold text-[#123047]">Why necessary: </span>
                  {iv.explainability.why_action_necessary}
                </div>
                <div>
                  <span className="font-semibold text-[#123047]">Why selected: </span>
                  {iv.explainability.why_facility_selected}
                </div>
                <div>
                  <span className="font-semibold text-[#123047]">Quantity basis: </span>
                  {iv.explainability.why_quantity_recommended}
                </div>
                <div>
                  <span className="font-semibold text-[#123047]">Uncertainty: </span>
                  {iv.explainability.uncertainty_note}
                </div>
              </div>
              {iv.explainability.rejected_alternatives.length > 0 && (
                <div className="pt-2 border-t border-[#DFEAE7] space-y-1">
                  <div className="text-[11px] font-bold text-[#123047]">
                    Rejected Alternatives (Cascading Risk &amp; Score Guards):
                  </div>
                  {iv.explainability.rejected_alternatives.map((alt, i) => (
                    <div key={i} className="text-[11px] text-[#526B79]">
                      • <span className="font-semibold text-[#123047]">{alt.facility_name}:</span>{" "}
                      {alt.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Cascading Risk Watchlist */}
      {cascading_risks.length > 0 && (
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#D69B43]" />
            <h2 className="text-sm font-bold text-[#123047]">
              Secondary / Cascading Shortage Watchlist ({cascading_risks.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F8F7] border-b border-[#DFEAE7] text-[#526B79]">
                <tr>
                  <th className="px-3 py-2 font-medium">Facility</th>
                  <th className="px-3 py-2 font-medium">Medicine</th>
                  <th className="px-3 py-2 font-medium text-right">Baseline Cover</th>
                  <th className="px-3 py-2 font-medium text-right">Surge Cover (+1.65σ)</th>
                  <th className="px-3 py-2 font-medium">Cascading Disruption Trigger</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFEAE7]">
                {cascading_risks.map((cr, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2.5 font-semibold text-[#123047]">{cr.facility_name}</td>
                    <td className="px-3 py-2.5">{cr.medicine_name}</td>
                    <td className="px-3 py-2.5 text-right">{cr.baseline_days}d</td>
                    <td className="px-3 py-2.5 text-right font-bold text-[#D69B43]">{cr.surge_days}d</td>
                    <td className="px-3 py-2.5 text-[#526B79]">{cr.trigger}</td>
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
