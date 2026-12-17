import React, { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, Send, Truck, XCircle } from "lucide-react";
import { apiRequest } from "../lib/api";
import { supabase } from "../lib/supabase";
import { useToast } from "../contexts/ToastContext";
import type { RedistributionProposal } from "../types/domain";
import { RiskBadge } from "../components/RiskBadge";
import { Skeleton, TableSkeleton } from "../components/Skeleton";

interface PersistedTransfer {
  id: string;
  transfer_number: string;
  status: string;
  priority: string;
  distance_km: number;
  estimated_transit_hours: number;
  justification: string;
  created_at: string;
  source?: { name: string } | null;
  destination?: { name: string } | null;
}

export const RedistributionPage: React.FC = () => {
  const { showToast } = useToast();
  const [proposals, setProposals] = useState<RedistributionProposal[]>([]);
  const [transfers, setTransfers] = useState<PersistedTransfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [propRes, trRes] = await Promise.all([
        apiRequest<RedistributionProposal[]>("/redistribution/proposals"),
        supabase
          ? supabase
              .from("stock_transfers")
              .select(
                "id, transfer_number, status, priority, distance_km, estimated_transit_hours, justification, created_at, source:facilities!source_facility_id(name), destination:facilities!destination_facility_id(name)"
              )
              .order("created_at", { ascending: false })
              .limit(30)
          : Promise.resolve({ data: [] }),
      ]);
      setProposals(propRes);
      if (trRes.data) setTransfers(trRes.data as unknown as PersistedTransfer[]);
    } catch (err) {
      setFeedback({ type: "err", msg: err instanceof Error ? err.message : "Failed to load transfers." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const createProposal = async (p: RedistributionProposal) => {
    setFeedback(null);
    setBusyId(p.proposal_key);
    try {
      const res = await apiRequest<{ transfer_number: string }>("/transfers", {
        method: "POST",
        body: JSON.stringify({
          source_facility_id: p.source_facility_id,
          destination_facility_id: p.destination_facility_id,
          medicine_id: p.medicine_id,
          batch_id: p.batch_id,
          quantity: p.quantity,
          priority: p.priority,
          distance_km: p.distance_km,
          estimated_transit_hours: p.estimated_transit_hours,
          justification: p.justification,
        }),
      });
      const msg = `Transfer proposal ${res.transfer_number} created (PROPOSED).`;
      setFeedback({ type: "ok", msg });
      showToast("success", msg);
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create proposal.";
      setFeedback({ type: "err", msg });
      showToast("error", msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleAction = async (id: string, action: "APPROVE" | "DISPATCH" | "COMPLETE" | "REJECT" | "CANCEL") => {
    setFeedback(null);
    setBusyId(`${id}:${action}`);
    try {
      await apiRequest(`/transfers/${id}/action`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      const msg = `Transfer ${action.toLowerCase()}d successfully.`;
      setFeedback({ type: "ok", msg });
      showToast("success", msg);
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Action failed.";
      setFeedback({ type: "err", msg });
      showToast("error", msg);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-3 rounded-md text-xs border ${
            feedback.type === "ok"
              ? "bg-[#E7F4F1] border-[#C4E1DA] text-[#087E78]"
              : "bg-[#FBEAEA] border-[#F0CACA] text-[#B93838]"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Engine Proposals */}
      <div className="bg-white border border-[#DFEAE7] rounded-xl p-5">
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-[#123047]">
            Recommended Inter-Facility Transfers ({proposals.length})
          </h2>
          <p className="text-xs text-[#526B79]">
            Constraint-verified proposals: donor facilities strictly remain above safety stock and batch expiry exceeds transit time + 14d buffer.
          </p>
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="border border-[#DFEAE7] rounded-md p-4 flex items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-64" />
                  <Skeleton className="h-3 w-80" />
                  <Skeleton className="h-3 w-full max-w-xl" />
                </div>
                <Skeleton className="h-8 w-32 rounded-[10px]" />
              </div>
            ))}
          </div>
        ) : proposals.length === 0 ? (
          <div className="py-6 text-xs text-[#526B79]">No feasible redistribution proposals at this time.</div>
        ) : (
          <div className="space-y-3">
            {proposals.map((p) => (
              <div
                key={p.proposal_key}
                className="border border-[#DFEAE7] rounded-md p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <RiskBadge level={p.priority} />
                    <span className="text-sm font-semibold text-[#123047]">
                      {p.medicine_name} · {p.quantity} units
                    </span>
                    <span className="text-xs font-mono text-[#526B79]">
                      Batch {p.batch_number} (Exp {p.batch_expiry_date})
                    </span>
                  </div>
                  <div className="text-xs font-medium text-[#087E78] flex items-center gap-1.5">
                    <span>{p.source_facility_name}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>{p.destination_facility_name}</span>
                    <span className="text-[#526B79]">
                      ({p.distance_km} km · ~{p.estimated_transit_hours}h)
                    </span>
                  </div>
                  <p className="text-xs text-[#526B79]">{p.justification}</p>
                </div>

                <button
                  type="button"
                  disabled={busyId === p.proposal_key}
                  onClick={() => createProposal(p)}
                  className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 bg-[#087E78] text-white text-xs font-semibold rounded-[10px] hover:bg-[#066863] transition-colors disabled:opacity-60"
                >
                  {busyId === p.proposal_key ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Creating...
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" /> Create Proposal
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Persisted Transfer Lifecycle */}
      <div className="bg-white border border-[#DFEAE7] rounded-xl p-5">
        <h2 className="text-sm font-semibold text-[#123047] mb-3">
          Transfer Orders & Approval Queue ({transfers.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F8F7] border-b border-[#DFEAE7] text-[#526B79]">
              <tr>
                <th className="px-3 py-2.5 font-medium">Transfer #</th>
                <th className="px-3 py-2.5 font-medium">Route</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Justification</th>
                <th className="px-3 py-2.5 font-medium text-right">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFEAE7]">
              {transfers.map((t) => (
                <tr key={t.id}>
                  <td className="px-3 py-3 font-mono font-semibold">{t.transfer_number}</td>
                  <td className="px-3 py-3">
                    {t.source?.name ?? "Source"} → {t.destination?.name ?? "Destination"}
                  </td>
                  <td className="px-3 py-3">
                    <RiskBadge
                      level={t.status === "COMPLETED" ? "HEALTHY" : t.status === "REJECTED" ? "CRITICAL" : "MEDIUM"}
                      label={t.status}
                    />
                  </td>
                  <td className="px-3 py-3 text-[#526B79] max-w-xs truncate">{t.justification}</td>
                  <td className="px-3 py-3 text-right space-x-1.5 whitespace-nowrap">
                    {t.status === "PROPOSED" && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === `${t.id}:APPROVE`}
                          onClick={() => handleAction(t.id, "APPROVE")}
                          className="inline-flex items-center gap-1 px-3 py-1 bg-[#087E78] text-white rounded-[10px] text-[11px] font-semibold hover:bg-[#066863] transition-colors disabled:opacity-60"
                        >
                          {busyId === `${t.id}:APPROVE` ? (
                            <><Loader2 className="w-3 h-3 animate-spin" /> Approving...</>
                          ) : (
                            <><CheckCircle2 className="w-3 h-3" /> Approve</>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === `${t.id}:REJECT`}
                          onClick={() => handleAction(t.id, "REJECT")}
                          className="inline-flex items-center gap-1 px-3 py-1 border border-[#F0CACA] text-[#B93838] rounded-[10px] text-[11px] font-semibold hover:bg-[#FBEAEA] transition-colors disabled:opacity-60"
                        >
                          {busyId === `${t.id}:REJECT` ? (
                            <><Loader2 className="w-3 h-3 animate-spin" /> Rejecting...</>
                          ) : (
                            <><XCircle className="w-3 h-3" /> Reject</>
                          )}
                        </button>
                      </>
                    )}
                    {t.status === "APPROVED" && (
                      <button
                        type="button"
                        disabled={busyId === `${t.id}:DISPATCH`}
                        onClick={() => handleAction(t.id, "DISPATCH")}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-[#2B649A] text-white rounded-[10px] text-[11px] font-semibold hover:bg-[#2A558A] transition-colors disabled:opacity-60"
                      >
                        {busyId === `${t.id}:DISPATCH` ? (
                          <><Loader2 className="w-3 h-3 animate-spin" /> Dispatching...</>
                        ) : (
                          <><Truck className="w-3 h-3" /> Dispatch</>
                        )}
                      </button>
                    )}
                    {(t.status === "APPROVED" || t.status === "IN_TRANSIT") && (
                      <button
                        type="button"
                        disabled={busyId === `${t.id}:COMPLETE`}
                        onClick={() => handleAction(t.id, "COMPLETE")}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-[#087E78] text-white rounded-[10px] text-[11px] font-semibold hover:bg-[#066863] transition-colors disabled:opacity-60"
                      >
                        {busyId === `${t.id}:COMPLETE` ? (
                          <><Loader2 className="w-3 h-3 animate-spin" /> Completing...</>
                        ) : (
                          <><CheckCircle2 className="w-3 h-3" /> Complete Transfer</>
                        )}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {transfers.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-[#526B79]">
                    No persisted transfer orders yet. Create a proposal above to begin the workflow.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
