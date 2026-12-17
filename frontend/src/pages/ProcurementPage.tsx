import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Loader2, PackageCheck, ShoppingCart } from "lucide-react";
import { apiRequest, clearApiCache } from "../lib/api";
import { exportToCsv } from "../lib/csv";
import { formatINR } from "../lib/currency";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import type { ProcurementRecommendation } from "../types/domain";
import { TableSkeleton } from "../components/Skeleton";
import { ServiceStatusState } from "../components/ServiceStatusState";

interface PurchaseOrderRow {
  id: string;
  po_number: string;
  facility_id: string;
  facility_name: string;
  medicine_name: string;
  sku_code: string;
  supplier_name: string;
  quantity_ordered: number;
  quantity_received: number;
  remaining_qty: number;
  status: string;
  expected_delivery_date: string | null;
}

export const ProcurementPage: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [plan, setPlan] = useState<ProcurementRecommendation[]>([]);
  const [orders, setOrders] = useState<PurchaseOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyPoKey, setBusyPoKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const [receivePo, setReceivePo] = useState<PurchaseOrderRow | null>(null);
  const [recvQty, setRecvQty] = useState<number>(0);
  const [recvBatch, setRecvBatch] = useState<string>("");
  const [recvMfg, setRecvMfg] = useState<string>("2026-01-15");
  const [recvExp, setRecvExp] = useState<string>("2027-12-31");
  const [recvBin, setRecvBin] = useState<string>("");
  const [recvNotes, setRecvNotes] = useState<string>("");
  const [receiving, setReceiving] = useState(false);

  const loadPlan = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      apiRequest<ProcurementRecommendation[]>("/procurement/plan"),
      apiRequest<PurchaseOrderRow[]>("/purchase-orders").catch(() => []),
    ])
      .then(([planRows, poRows]) => {
        setPlan(planRows);
        setOrders(Array.isArray(poRows) ? poRows : []);
      })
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
          <div className="text-2xl font-bold text-[#2B649A] mt-1">{formatINR(totalCost, 2)}</div>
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
                EstimatedCostINR: r.estimated_cost_usd,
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
                    <td className="px-4 py-3 text-right">{formatINR(r.estimated_cost_usd)}</td>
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

      {/* Active Purchase Orders & Partial Receiving */}
      <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DFEAE7] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#123047]">Purchase Orders &amp; Partial Receiving</h3>
            <p className="text-xs text-[#526B79]">
              Track ordered vs. received quantities, backorders, and log partial or discrepant deliveries.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#526B79]">{orders.length} POs</span>
        </div>
        {orders.length === 0 ? (
          <div className="p-5 text-xs text-[#526B79]">
            No purchase orders found. Raise a PO from the recommendations above to track deliveries.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F8F7] text-[#526B79]">
                <tr>
                  <th className="px-4 py-2.5">PO #</th>
                  <th className="px-4 py-2.5">Facility</th>
                  <th className="px-4 py-2.5">Medicine</th>
                  <th className="px-4 py-2.5 text-right">Ordered</th>
                  <th className="px-4 py-2.5 text-right">Received</th>
                  <th className="px-4 py-2.5 text-right">Remaining</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFEAE7]">
                {orders.map((po) => (
                  <tr key={po.id} className="hover:bg-[#F5F8F7]/60">
                    <td className="px-4 py-2.5 font-mono font-semibold text-[#123047]">{po.po_number}</td>
                    <td className="px-4 py-2.5">{po.facility_name}</td>
                    <td className="px-4 py-2.5 font-medium">{po.medicine_name}</td>
                    <td className="px-4 py-2.5 text-right">{po.quantity_ordered}</td>
                    <td className="px-4 py-2.5 text-right">{po.quantity_received}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">{po.remaining_qty}</td>
                    <td className="px-4 py-2.5">{po.status}</td>
                    <td className="px-4 py-2.5 text-right">
                      {po.status !== "RECEIVED" && po.status !== "CANCELLED" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setReceivePo(po);
                            setRecvQty(po.remaining_qty || 1);
                            setRecvBatch(`PO-${po.po_number.slice(-6)}`);
                            setRecvNotes("");
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#087E78] text-white text-[11px] font-semibold hover:bg-[#066863]"
                        >
                          <PackageCheck className="w-3 h-3" />
                          Receive
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#526B79]">Closed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {receivePo &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] flex items-center justify-center p-4"
          >
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setReceiving(true);
                try {
                  const res = await apiRequest<{ status: string; remaining_qty: number }>(
                    `/purchase-orders/${receivePo.id}/receive`,
                    {
                      method: "POST",
                      body: JSON.stringify({
                        quantity_received: recvQty,
                        batch_number: recvBatch,
                        manufactured_date: recvMfg,
                        expiry_date: recvExp,
                        bin_location: recvBin || null,
                        discrepancy_notes: recvNotes || null,
                        idempotency_key: crypto.randomUUID(),
                      }),
                    }
                  );
                clearApiCache();
                showToast("success", `PO ${receivePo.po_number} updated (${res.status}).`);
                setReceivePo(null);
                loadPlan();
              } catch (err) {
                showToast("error", err instanceof Error ? err.message : "Failed to receive PO.");
              } finally {
                setReceiving(false);
              }
            }}
            className="bg-white border border-[#DFEAE7] rounded-xl max-w-md w-full p-5 space-y-3"
          >
            <h3 className="text-sm font-bold text-[#123047]">
              Receive Delivery — {receivePo.po_number}
            </h3>
            <p className="text-xs text-[#526B79]">
              {receivePo.medicine_name} · Remaining: {receivePo.remaining_qty} units
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Qty Received Now</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={recvQty}
                  onChange={(e) => setRecvQty(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border border-[#DFEAE7] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Batch Number</label>
                <input
                  type="text"
                  required
                  value={recvBatch}
                  onChange={(e) => setRecvBatch(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-[#DFEAE7] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Manufactured Date</label>
                <input
                  type="date"
                  required
                  value={recvMfg}
                  onChange={(e) => setRecvMfg(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-[#DFEAE7] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Expiry Date</label>
                <input
                  type="date"
                  required
                  value={recvExp}
                  onChange={(e) => setRecvExp(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-[#DFEAE7] rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Bin / Shelf (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. RACK-A2"
                  value={recvBin}
                  onChange={(e) => setRecvBin(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-[#DFEAE7] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Discrepancy Notes</label>
                <input
                  type="text"
                  placeholder="Shortage / damage note"
                  value={recvNotes}
                  onChange={(e) => setRecvNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-[#DFEAE7] rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReceivePo(null)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DFEAE7]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={receiving}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#087E78] text-white disabled:opacity-60"
              >
                {receiving ? "Saving..." : "Confirm Receipt"}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
};
