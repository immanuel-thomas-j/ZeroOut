import React, { useEffect, useState } from "react";
import { Download, Loader2, ShoppingCart } from "lucide-react";
import { apiRequest } from "../lib/api";
import { exportToCsv } from "../lib/csv";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import type { ProcurementRecommendation } from "../types/domain";
import { TableSkeleton } from "../components/Skeleton";
import { ServiceStatusState } from "../components/ServiceStatusState";

export const ProcurementPage: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [plan, setPlan] = useState<ProcurementRecommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyPoKey, setBusyPoKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const loadPlan = () => {
    setLoading(true);
    setError(null);
    apiRequest<ProcurementRecommendation[]>("/procurement/plan")
      .then(setPlan)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load procurement plan."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPlan();
  }, []);

  if (error && plan.length === 0) {
    return <ServiceStatusState message={error} onRetry={loadPlan} />;
  }

  const totalCost = plan.reduce((s, r) => s + r.estimated_cost_usd, 0);
  const avoidedUnits = plan.reduce((s, r) => s + r.avoided_purchase_qty, 0);

  const createPO = async (r: ProcurementRecommendation) => {
    if (!r.supplier_id || r.recommended_order_qty <= 0) return;
    const key = `${r.facility_id}-${r.medicine_id}`;
    setFeedback(null);
    setBusyPoKey(key);
    try {
      const res = await apiRequest<{ po_number: string }>("/purchase-orders", {
        method: "POST",
        body: JSON.stringify({
          facility_id: r.facility_id,
          supplier_id: r.supplier_id,
          medicine_id: r.medicine_id,
          quantity_ordered: r.recommended_order_qty,
          unit_cost_usd: r.unit_cost_usd,
          notes: "Generated from ZeroOut Intelligent Procurement Plan",
        }),
      });
      const msg = `Created Purchase Order ${res.po_number} for ${r.recommended_order_qty} units of ${r.medicine_name}.`;
      setFeedback({ type: "ok", msg });
      showToast("success", msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create Purchase Order.";
      setFeedback({ type: "err", msg });
      showToast("error", msg);
    } finally {
      setBusyPoKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">SKUs Requiring Procurement</div>
          <div className="text-2xl font-bold text-[#123047] mt-1">
            {plan.filter((r) => r.recommended_order_qty > 0).length}
          </div>
        </div>
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">Estimated Procurement Spend</div>
          <div className="text-2xl font-bold text-[#2B649A] mt-1">${totalCost.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
        </div>
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">Units Avoided via Redistribution</div>
          <div className="text-2xl font-bold text-[#087E78] mt-1">{avoidedUnits.toLocaleString()}</div>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <p className="text-xs text-[#526B79]">
          Net supplier orders calculated after deducting open POs, incoming transfers, and feasible redistribution.
        </p>
        <button
          type="button"
          disabled={plan.length === 0}
          onClick={() => {
            exportToCsv(
              "zeroout-procurement-plan.csv",
              plan.map((r) => ({
                SKU: r.sku_code,
                Medicine: r.medicine_name,
                Facility: r.facility_name,
                Supplier: r.supplier_name,
                LeadTimeDays: r.supplier_lead_time_days,
                UsableStock: r.usable_stock,
                OpenPO: r.open_po_quantity,
                RedistributionOffset: r.feasible_redistribution_qty,
                NetOrderQty: r.recommended_order_qty,
                EstimatedCostUSD: r.estimated_cost_usd,
                RecommendedOrderDate: r.recommended_order_date,
              }))
            );
            showToast("success", `Exported ${plan.length} procurement items to CSV.`);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#DFEAE7] rounded-[10px] bg-white hover:bg-[#F5F8F7] disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs ${
            feedback.type === "ok"
              ? "bg-[#E7F4F1] border-[#C5E4DD] text-[#087E78]"
              : "bg-[#FBECEC] border-[#F2CACA] text-[#B93838]"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={7} cols={8} />
      ) : (
      <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F8F7] border-b border-[#DFEAE7] text-[#526B79]">
              <tr>
                <th className="px-4 py-3 font-medium">Medicine & Facility</th>
                <th className="px-4 py-3 font-medium">Supplier (Lead Time)</th>
                <th className="px-4 py-3 font-medium text-right">Usable / Open PO</th>
                <th className="px-4 py-3 font-medium text-right">Redistrib. Offset</th>
                <th className="px-4 py-3 font-medium text-right">Net Order Qty</th>
                <th className="px-4 py-3 font-medium text-right">Est. Cost</th>
                <th className="px-4 py-3 font-medium">Order By</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFEAE7]">
              {plan.map((r) => (
                  <tr key={`${r.facility_id}-${r.medicine_id}`} className="hover:bg-[#F5F8F7]/60">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#123047]">{r.medicine_name}</div>
                      <div className="text-[11px] text-[#526B79]">{r.facility_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{r.supplier_name}</div>
                      <div className="text-[11px] text-[#526B79]">{r.supplier_lead_time_days}d lead time</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.usable_stock} / {r.open_po_quantity}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#087E78]">
                      {r.feasible_redistribution_qty}
                    </td>
                    <td className="px-4 py-3 text-right font-bold">{r.recommended_order_qty}</td>
                    <td className="px-4 py-3 text-right">${r.estimated_cost_usd.toLocaleString()}</td>
                    <td className="px-4 py-3">{r.recommended_order_date}</td>
                    <td className="px-4 py-3 text-right">
                      {r.recommended_order_qty > 0 && r.supplier_id ? (
                        profile?.role === "facility_manager" &&
                        profile.facility_id !== r.facility_id ? (
                          <span
                            title="Facility Managers can only raise POs for their assigned facility"
                            className="text-[11px] text-[#526B79] font-medium"
                          >
                            Other facility
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busyPoKey === `${r.facility_id}-${r.medicine_id}`}
                            onClick={() => createPO(r)}
                            className="inline-flex items-center gap-1 px-3 py-1 bg-[#2B649A] text-white rounded-[10px] text-[11px] font-semibold hover:bg-[#2A558A] transition-colors disabled:opacity-60"
                          >
                            {busyPoKey === `${r.facility_id}-${r.medicine_id}` ? (
                              <><Loader2 className="w-3 h-3 animate-spin" /> Raising PO...</>
                            ) : (
                              <><ShoppingCart className="w-3 h-3" /> Raise PO</>
                            )}
                          </button>
                        )
                      ) : (
                        <span className="text-[11px] text-[#087E78] font-medium">Covered by transfer</span>
                      )}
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
