import React, { useEffect, useState } from "react";
import { ShoppingCart } from "lucide-react";
import { apiRequest } from "../lib/api";
import type { ProcurementRecommendation } from "../types/domain";

export const ProcurementPage: React.FC = () => {
  const [plan, setPlan] = useState<ProcurementRecommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<ProcurementRecommendation[]>("/procurement/plan")
      .then(setPlan)
      .finally(() => setLoading(false));
  }, []);

  const totalCost = plan.reduce((s, r) => s + r.estimated_cost_usd, 0);
  const avoidedUnits = plan.reduce((s, r) => s + r.avoided_purchase_qty, 0);

  const createPO = async (r: ProcurementRecommendation) => {
    if (!r.supplier_id || r.recommended_order_qty <= 0) return;
    setFeedback(null);
    const res = await apiRequest<{ po_number: string }>("/purchase-orders", {
      method: "POST",
      body: JSON.stringify({
        facility_id: r.facility_id,
        supplier_id: r.supplier_id,
        medicine_id: r.medicine_id,
        quantity_ordered: r.recommended_order_qty,
        unit_cost_usd: r.unit_cost_usd,
        notes: "Generated from MEDIPULSE AI Intelligent Procurement Plan",
      }),
    });
    setFeedback(`Created Purchase Order ${res.po_number} for ${r.recommended_order_qty} units of ${r.medicine_name}.`);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E5EAE8] rounded-lg p-4">
          <div className="text-xs text-[#667781]">SKUs Requiring Procurement</div>
          <div className="text-2xl font-bold text-[#172B36] mt-1">
            {plan.filter((r) => r.recommended_order_qty > 0).length}
          </div>
        </div>
        <div className="bg-white border border-[#E5EAE8] rounded-lg p-4">
          <div className="text-xs text-[#667781]">Estimated Procurement Spend</div>
          <div className="text-2xl font-bold text-[#3569A8] mt-1">${totalCost.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
        </div>
        <div className="bg-white border border-[#E5EAE8] rounded-lg p-4">
          <div className="text-xs text-[#667781]">Units Avoided via Redistribution</div>
          <div className="text-2xl font-bold text-[#126B68] mt-1">{avoidedUnits.toLocaleString()}</div>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-md bg-[#E5F2EF] border border-[#C4E1DA] text-xs text-[#126B68]">
          {feedback}
        </div>
      )}

      <div className="bg-white border border-[#E5EAE8] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F6] border-b border-[#E5EAE8] text-[#667781]">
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
            <tbody className="divide-y divide-[#E5EAE8]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#667781]">
                    Calculating net procurement requirements...
                  </td>
                </tr>
              ) : (
                plan.map((r) => (
                  <tr key={`${r.facility_id}-${r.medicine_id}`} className="hover:bg-[#F7F8F6]/60">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172B36]">{r.medicine_name}</div>
                      <div className="text-[11px] text-[#667781]">{r.facility_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{r.supplier_name}</div>
                      <div className="text-[11px] text-[#667781]">{r.supplier_lead_time_days}d lead time</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.usable_stock} / {r.open_po_quantity}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#126B68]">
                      {r.feasible_redistribution_qty}
                    </td>
                    <td className="px-4 py-3 text-right font-bold">{r.recommended_order_qty}</td>
                    <td className="px-4 py-3 text-right">${r.estimated_cost_usd.toLocaleString()}</td>
                    <td className="px-4 py-3">{r.recommended_order_date}</td>
                    <td className="px-4 py-3 text-right">
                      {r.recommended_order_qty > 0 && r.supplier_id ? (
                        <button
                          type="button"
                          onClick={() => createPO(r)}
                          className="inline-flex items-center gap-1 px-3 py-1 bg-[#3569A8] text-white rounded-full text-[11px] font-semibold hover:bg-[#2A558A] transition-colors"
                        >
                          <ShoppingCart className="w-3 h-3" /> Raise PO
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#126B68] font-medium">Covered by transfer</span>
                      )}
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
