import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertOctagon, CheckCircle2, Download, History, Loader2, Search, SlidersHorizontal } from "lucide-react";
import { supabase } from "../lib/supabase";
import { apiRequest, clearApiCache } from "../lib/api";
import { exportToCsv } from "../lib/csv";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import type { Facility } from "../types/domain";
import { RiskBadge } from "../components/RiskBadge";
import { TableSkeleton } from "../components/Skeleton";

interface BatchRow {
  id: string;
  facility_id: string;
  medicine_id: string;
  batch_number: string;
  manufactured_date: string;
  expiry_date: string;
  quantity_on_hand: number;
  reserved_quantity: number;
  unit_cost_usd: number;
  status: string;
  bin_location?: string | null;
  medicines: { name: string; sku_code: string; category: string; unit_of_measure: string } | null;
  facilities: { name: string } | null;
  suppliers: { name: string } | null;
}

interface MovementRow {
  id: string;
  movement_type: string;
  quantity_delta: number;
  balance_after: number;
  reason: string;
  created_at: string;
  medicines?: { name: string } | null;
  facilities?: { name: string } | null;
}

export const InventoryPage: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [reconcileData, setReconcileData] = useState<{
    summary: { total_batches: number; matched_count: number; discrepancy_count: number; untracked_count: number };
    items: Array<{ batch_id: string; batch_number: string; facility_name: string; medicine_name: string; quantity_on_hand: number; movement_sum: number; discrepancy_delta: number; reconciliation_status: string }>;
  } | null>(null);
  const [showReconcile, setShowReconcile] = useState(false);
  const [selectedFacility, setSelectedFacility] = useState<string>("ALL");
  const [page, setPage] = useState<number>(1);
  const PAGE_SIZE = 20;
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [adjustBatch, setAdjustBatch] = useState<BatchRow | null>(null);
  const [recallBatchTarget, setRecallBatchTarget] = useState<BatchRow | null>(null);
  const [recallReason, setRecallReason] = useState("Quality / safety recall initiated by operator.");
  const [recalling, setRecalling] = useState(false);
  const [delta, setDelta] = useState<number>(0);
  const [movementType, setMovementType] = useState("ADJUSTMENT_IN");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [showMovements, setShowMovements] = useState(false);

  const loadInventory = async () => {
    if (!supabase) return;
    setLoading(true);
    const [facRes, batchRes, movRes] = await Promise.all([
      supabase.from("facilities").select("*").eq("is_active", true).order("name"),
      supabase
        .from("medicine_batches")
        .select("*, medicines(name, sku_code, category, unit_of_measure), facilities(name), suppliers(name)")
        .order("expiry_date", { ascending: true }),
      supabase
        .from("inventory_movements")
        .select("id, movement_type, quantity_delta, balance_after, reason, created_at, medicines(name), facilities(name)")
        .order("created_at", { ascending: false })
        .limit(40),
    ]);
    if (facRes.data) setFacilities(facRes.data as Facility[]);
    if (batchRes.data) setBatches(batchRes.data as unknown as BatchRow[]);
    if (movRes.data) setMovements(movRes.data as unknown as MovementRow[]);
    setLoading(false);
  };

  useEffect(() => {
    loadInventory();
  }, []);

  const filtered = useMemo(() => {
    return batches.filter((b) => {
      if (selectedFacility !== "ALL" && b.facility_id !== selectedFacility) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const name = b.medicines?.name?.toLowerCase() ?? "";
        const sku = b.medicines?.sku_code?.toLowerCase() ?? "";
        const batchNo = b.batch_number.toLowerCase();
        return name.includes(q) || sku.includes(q) || batchNo.includes(q);
      }
      return true;
    });
  }, [batches, selectedFacility, search]);

  useEffect(() => {
    setPage(1);
  }, [selectedFacility, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustBatch) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest("/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({
          batch_id: adjustBatch.id,
          quantity_delta: Number(delta),
          movement_type: movementType,
          reason,
        }),
      });
      const msg = `Updated batch ${adjustBatch.batch_number} atomically.`;
      setFeedback({ type: "ok", msg });
      showToast("success", msg);
      setAdjustBatch(null);
      setDelta(0);
      setReason("");
      await loadInventory();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Adjustment failed.";
      setFeedback({ type: "err", msg });
      showToast("error", msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#DFEAE7] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-[#526B79] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search medicine, SKU, or batch..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#DFEAE7] rounded-md focus:border-[#087E78] focus:outline-none"
            />
          </div>
          <select
            value={selectedFacility}
            onChange={(e) => setSelectedFacility(e.target.value)}
            aria-label="Filter by facility"
            className="px-4 py-1.5 text-sm border border-[#DFEAE7] rounded-[10px] bg-white"
          >
            <option value="ALL">All Facilities</option>
            {facilities.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => {
              exportToCsv(
                "zeroout-batch-inventory.csv",
                filtered.map((b) => ({
                  SKU: b.medicines?.sku_code ?? "",
                  Medicine: b.medicines?.name ?? "",
                  Facility: b.facilities?.name ?? "",
                  BatchNumber: b.batch_number,
                  ManufacturedDate: b.manufactured_date,
                  ExpiryDate: b.expiry_date,
                  OnHand: b.quantity_on_hand,
                  Reserved: b.reserved_quantity,
                  Status: b.status,
                }))
              );
              showToast("success", `Exported ${filtered.length} batch inventory rows to CSV.`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold border border-[#DFEAE7] rounded-[10px] bg-white hover:bg-[#F5F8F7] transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!showReconcile) {
                try {
                  const res = await apiRequest<typeof reconcileData>("/inventory/reconcile");
                  setReconcileData(res);
                } catch (err) {
                  showToast("error", err instanceof Error ? err.message : "Reconciliation failed.");
                  return;
                }
              }
              setShowReconcile(!showReconcile);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold border border-[#DFEAE7] rounded-[10px] bg-white hover:bg-[#F5F8F7] transition-colors"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[#087E78]" />
            {showReconcile ? "Hide Reconciliation" : "Reconcile Ledger"}
          </button>
          <button
            type="button"
            onClick={() => setShowMovements(!showMovements)}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold border border-[#DFEAE7] rounded-[10px] bg-white hover:bg-[#F5F8F7] transition-colors"
          >
            <History className="w-3.5 h-3.5" />
            {showMovements ? "Hide Movement Log" : "Stock Movement History"}
          </button>
        </div>
      </div>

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

      {showReconcile && reconcileData && (
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#123047]">
              Batch-to-Movement Ledger Reconciliation
            </h2>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-2 py-0.5 rounded bg-[#E7F4F1] text-[#087E78] font-semibold">
                Matched: {reconcileData.summary.matched_count}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#FBECEC] text-[#B93838] font-semibold">
                Discrepancies: {reconcileData.summary.discrepancy_count}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#F5F8F7] text-[#526B79] font-semibold">
                No Movements: {reconcileData.summary.untracked_count}
              </span>
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F8F7] text-[#526B79]">
                <tr>
                  <th className="px-3 py-2">Batch</th>
                  <th className="px-3 py-2">Facility</th>
                  <th className="px-3 py-2">Medicine</th>
                  <th className="px-3 py-2 text-right">On Hand</th>
                  <th className="px-3 py-2 text-right">Movement Sum</th>
                  <th className="px-3 py-2 text-right">Delta</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFEAE7]">
                {reconcileData.items.slice(0, 25).map((r) => (
                  <tr key={r.batch_id}>
                    <td className="px-3 py-2 font-mono font-semibold">{r.batch_number}</td>
                    <td className="px-3 py-2">{r.facility_name}</td>
                    <td className="px-3 py-2">{r.medicine_name}</td>
                    <td className="px-3 py-2 text-right">{r.quantity_on_hand}</td>
                    <td className="px-3 py-2 text-right">{r.movement_sum}</td>
                    <td className="px-3 py-2 text-right font-semibold">{r.discrepancy_delta}</td>
                    <td className="px-3 py-2">{r.reconciliation_status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showMovements && (
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[#123047] mb-3">Recent Inventory Movements (Immutable Audit Trail)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DFEAE7] text-[#526B79]">
                  <th className="py-2 font-medium">Timestamp</th>
                  <th className="py-2 font-medium">Facility</th>
                  <th className="py-2 font-medium">Medicine</th>
                  <th className="py-2 font-medium">Type</th>
                  <th className="py-2 font-medium text-right">Delta</th>
                  <th className="py-2 font-medium text-right">Balance</th>
                  <th className="py-2 font-medium pl-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFEAE7]">
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 text-[#526B79]">{new Date(m.created_at).toLocaleString()}</td>
                    <td className="py-2">{m.facilities?.name ?? "—"}</td>
                    <td className="py-2 font-medium">{m.medicines?.name ?? "—"}</td>
                    <td className="py-2">{m.movement_type}</td>
                    <td className={`py-2 text-right font-semibold ${m.quantity_delta >= 0 ? "text-[#087E78]" : "text-[#B93838]"}`}>
                      {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                    </td>
                    <td className="py-2 text-right">{m.balance_after}</td>
                    <td className="py-2 pl-3 text-[#526B79]">{m.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={8} cols={7} />
      ) : (
      <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F8F7] border-b border-[#DFEAE7] text-[#526B79]">
              <tr>
                <th className="px-4 py-3 font-medium">Medicine & SKU</th>
                <th className="px-4 py-3 font-medium">Facility</th>
                <th className="px-4 py-3 font-medium">Batch / Supplier</th>
                <th className="px-4 py-3 font-medium">Mfg / Expiry</th>
                <th className="px-4 py-3 font-medium text-right">On Hand</th>
                <th className="px-4 py-3 font-medium text-right">Reserved</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFEAE7]">
              {paginated.map((b) => (
                  <tr key={b.id} className="hover:bg-[#F5F8F7]/60">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#123047]">{b.medicines?.name}</div>
                      <div className="text-[11px] text-[#526B79]">
                        {b.medicines?.sku_code} · {b.medicines?.category}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#123047]">{b.facilities?.name}</td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-medium">{b.batch_number}</div>
                      <div className="text-[11px] text-[#526B79]">
                        {b.suppliers?.name ?? "—"}
                        {b.bin_location ? ` · Bin: ${b.bin_location}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div>Exp: {b.expiry_date}</div>
                      <div className="text-[11px] text-[#526B79]">Mfg: {b.manufactured_date}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">{b.quantity_on_hand}</td>
                    <td className="px-4 py-3 text-right text-[#526B79]">{b.reserved_quantity}</td>
                    <td className="px-4 py-3">
                      <RiskBadge level={b.status === "ACTIVE" ? "HEALTHY" : b.status} label={b.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {profile?.role === "facility_manager" &&
                      profile.facility_id !== b.facility_id ? (
                        <span className="text-[11px] text-[#526B79]">Read-only</span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustBatch(b);
                              setDelta(0);
                              setReason("");
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#DFEAE7] rounded-[10px] text-xs font-medium hover:bg-[#E7F4F1] hover:text-[#087E78] transition-colors"
                          >
                            <SlidersHorizontal className="w-3 h-3" />
                            Adjust
                          </button>
                          {b.status === "ACTIVE" && (
                            <button
                              type="button"
                              onClick={() => {
                                setRecallBatchTarget(b);
                                setRecallReason("Quality / safety recall initiated by operator.");
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#F2CACA] rounded-[10px] text-xs font-medium text-[#B93838] hover:bg-[#FBECEC] transition-colors"
                            >
                              <AlertOctagon className="w-3 h-3" />
                              Recall
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {filtered.length > PAGE_SIZE && (
          <div className="px-4 py-3 border-t border-[#DFEAE7] bg-[#F5F8F7]/60 flex flex-wrap items-center justify-between gap-2 text-xs text-[#526B79]">
            <span>
              Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of{" "}
              {filtered.length} batches
            </span>
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-[#DFEAE7] bg-white font-semibold text-[#123047] hover:bg-[#F5F8F7] disabled:opacity-50"
              >
                Previous
              </button>
              <span className="font-medium text-[#123047]">
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-[#DFEAE7] bg-white font-semibold text-[#123047] hover:bg-[#F5F8F7] disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Adjustment Modal (portaled to body so CSS transforms never trap position:fixed) */}
      {adjustBatch &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="adjust-modal-title"
            onKeyDown={(e) => {
              if (e.key === "Escape") setAdjustBatch(null);
            }}
            className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] flex items-center justify-center p-4"
          >
            <div className="bg-white border border-[#DFEAE7] rounded-xl max-w-md w-full p-6 shadow-xl">
            <h3 id="adjust-modal-title" className="text-base font-semibold text-[#123047]">
              Adjust Batch {adjustBatch.batch_number}
            </h3>
            <p className="text-xs text-[#526B79] mt-1">
              {adjustBatch.medicines?.name} at {adjustBatch.facilities?.name} (Current: {adjustBatch.quantity_on_hand})
            </p>
            <form onSubmit={handleAdjustSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Movement Type</label>
                <select
                  value={movementType}
                  onChange={(e) => setMovementType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#DFEAE7] rounded-md bg-white"
                >
                  <option value="RECEIPT">RECEIPT (+)</option>
                  <option value="ADJUSTMENT_IN">ADJUSTMENT_IN (+)</option>
                  <option value="DISPENSE">DISPENSE (-)</option>
                  <option value="ADJUSTMENT_OUT">ADJUSTMENT_OUT (-)</option>
                  <option value="DISPOSAL">DISPOSAL (-)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Quantity Delta (e.g. +50 or -20)</label>
                <input
                  type="number"
                  required
                  value={delta}
                  onChange={(e) => setDelta(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-[#DFEAE7] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Audit Reason</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Cycle count reconciliation / outpatient dispensing"
                  className="w-full px-3 py-2 text-sm border border-[#DFEAE7] rounded-md"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustBatch(null)}
                  className="px-4 py-1.5 text-xs font-medium border border-[#DFEAE7] rounded-[10px] hover:bg-[#F5F8F7] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-5 py-1.5 text-xs font-semibold bg-[#087E78] text-white rounded-[10px] hover:bg-[#066863] transition-colors disabled:opacity-60"
                >
                  {submitting ? (
                    <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Applying...</>
                  ) : (
                    "Apply Atomic Adjustment"
                  )}
                </button>
              </div>
            </form>
            </div>
          </div>,
          document.body
        )}

      {/* Recall Confirmation Modal (portaled to body) */}
      {recallBatchTarget &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="recall-modal-title"
            onKeyDown={(e) => {
              if (e.key === "Escape") setRecallBatchTarget(null);
            }}
            className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] flex items-center justify-center p-4"
          >
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setRecalling(true);
                try {
                  const res = await apiRequest<{ status: string }>(
                    `/inventory/batches/${recallBatchTarget.id}/recall`,
                    {
                      method: "POST",
                      body: JSON.stringify({ reason: recallReason }),
                    }
                  );
                  clearApiCache();
                  showToast("success", `Batch ${recallBatchTarget.batch_number} marked ${res.status}.`);
                  setRecallBatchTarget(null);
                  await loadInventory();
                } catch (err) {
                  showToast("error", err instanceof Error ? err.message : "Recall failed.");
                } finally {
                  setRecalling(false);
                }
              }}
              className="bg-white border border-[#F2CACA] rounded-xl max-w-md w-full p-6 shadow-xl space-y-4"
            >
              <div>
                <h3 id="recall-modal-title" className="text-base font-semibold text-[#B93838]">
                  Recall Batch {recallBatchTarget.batch_number}
                </h3>
                <p className="text-xs text-[#526B79] mt-1">
                  {recallBatchTarget.medicines?.name} at {recallBatchTarget.facilities?.name}. Recalled batches are immediately excluded from FEFO allocation and inter-facility redistribution.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#123047] mb-1">Recall Reason</label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={recallReason}
                  onChange={(e) => setRecallReason(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#DFEAE7] rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRecallBatchTarget(null)}
                  className="px-4 py-1.5 text-xs font-medium border border-[#DFEAE7] rounded-[10px] hover:bg-[#F5F8F7]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recalling}
                  className="px-4 py-1.5 text-xs font-semibold bg-[#B93838] text-white rounded-[10px] hover:bg-[#992C2C] disabled:opacity-60"
                >
                  {recalling ? "Recalling..." : "Confirm Batch Recall"}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
