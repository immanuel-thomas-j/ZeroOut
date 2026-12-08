import React, { useEffect, useMemo, useState } from "react";
import { Search, SlidersHorizontal, History } from "lucide-react";
import { supabase } from "../lib/supabase";
import { apiRequest } from "../lib/api";
import type { Facility } from "../types/domain";
import { RiskBadge } from "../components/RiskBadge";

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
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [selectedFacility, setSelectedFacility] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [adjustBatch, setAdjustBatch] = useState<BatchRow | null>(null);
  const [delta, setDelta] = useState<number>(0);
  const [movementType, setMovementType] = useState("ADJUSTMENT_IN");
  const [reason, setReason] = useState("");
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

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustBatch) return;
    setFeedback(null);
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
      setFeedback({ type: "ok", msg: `Updated batch ${adjustBatch.batch_number} atomically.` });
      setAdjustBatch(null);
      setDelta(0);
      setReason("");
      await loadInventory();
    } catch (err) {
      setFeedback({ type: "err", msg: err instanceof Error ? err.message : "Adjustment failed." });
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E5EAE8] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-[#667781] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search medicine, SKU, or batch..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#E5EAE8] rounded-md focus:border-[#126B68] focus:outline-none"
            />
          </div>
          <select
            value={selectedFacility}
            onChange={(e) => setSelectedFacility(e.target.value)}
            aria-label="Filter by facility"
            className="px-4 py-1.5 text-sm border border-[#E5EAE8] rounded-full bg-white"
          >
            <option value="ALL">All Facilities</option>
            {facilities.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowMovements(!showMovements)}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold border border-[#E5EAE8] rounded-full bg-white hover:bg-[#F7F8F6] transition-colors"
        >
          <History className="w-3.5 h-3.5" />
          {showMovements ? "Hide Movement Log" : "Stock Movement History"}
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-md text-xs border ${
            feedback.type === "ok"
              ? "bg-[#E5F2EF] border-[#C4E1DA] text-[#126B68]"
              : "bg-[#FBEAEA] border-[#F0CACA] text-[#C64C4C]"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {showMovements && (
        <div className="bg-white border border-[#E5EAE8] rounded-lg p-5">
          <h2 className="text-sm font-semibold text-[#172B36] mb-3">Recent Inventory Movements (Immutable Audit Trail)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAE8] text-[#667781]">
                  <th className="py-2 font-medium">Timestamp</th>
                  <th className="py-2 font-medium">Facility</th>
                  <th className="py-2 font-medium">Medicine</th>
                  <th className="py-2 font-medium">Type</th>
                  <th className="py-2 font-medium text-right">Delta</th>
                  <th className="py-2 font-medium text-right">Balance</th>
                  <th className="py-2 font-medium pl-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE8]">
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 text-[#667781]">{new Date(m.created_at).toLocaleString()}</td>
                    <td className="py-2">{m.facilities?.name ?? "—"}</td>
                    <td className="py-2 font-medium">{m.medicines?.name ?? "—"}</td>
                    <td className="py-2">{m.movement_type}</td>
                    <td className={`py-2 text-right font-semibold ${m.quantity_delta >= 0 ? "text-[#126B68]" : "text-[#C64C4C]"}`}>
                      {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                    </td>
                    <td className="py-2 text-right">{m.balance_after}</td>
                    <td className="py-2 pl-3 text-[#667781]">{m.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white border border-[#E5EAE8] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F6] border-b border-[#E5EAE8] text-[#667781]">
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
            <tbody className="divide-y divide-[#E5EAE8]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#667781]">
                    Loading batch inventory...
                  </td>
                </tr>
              ) : (
                filtered.map((b) => (
                  <tr key={b.id} className="hover:bg-[#F7F8F6]/60">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172B36]">{b.medicines?.name}</div>
                      <div className="text-[11px] text-[#667781]">
                        {b.medicines?.sku_code} · {b.medicines?.category}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#172B36]">{b.facilities?.name}</td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-medium">{b.batch_number}</div>
                      <div className="text-[11px] text-[#667781]">{b.suppliers?.name ?? "—"}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>Exp: {b.expiry_date}</div>
                      <div className="text-[11px] text-[#667781]">Mfg: {b.manufactured_date}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">{b.quantity_on_hand}</td>
                    <td className="px-4 py-3 text-right text-[#667781]">{b.reserved_quantity}</td>
                    <td className="px-4 py-3">
                      <RiskBadge level={b.status === "ACTIVE" ? "HEALTHY" : b.status} label={b.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustBatch(b);
                          setDelta(0);
                          setReason("");
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1 border border-[#E5EAE8] rounded-full text-xs font-medium hover:bg-[#E5F2EF] hover:text-[#126B68] transition-colors"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        Adjust
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjustment Modal */}
      {adjustBatch && (
        <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5EAE8] rounded-lg max-w-md w-full p-6">
            <h3 className="text-base font-semibold text-[#172B36]">
              Adjust Batch {adjustBatch.batch_number}
            </h3>
            <p className="text-xs text-[#667781] mt-1">
              {adjustBatch.medicines?.name} at {adjustBatch.facilities?.name} (Current: {adjustBatch.quantity_on_hand})
            </p>
            <form onSubmit={handleAdjustSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Movement Type</label>
                <select
                  value={movementType}
                  onChange={(e) => setMovementType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5EAE8] rounded-md bg-white"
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
                  className="w-full px-3 py-2 text-sm border border-[#E5EAE8] rounded-md"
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
                  className="w-full px-3 py-2 text-sm border border-[#E5EAE8] rounded-md"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustBatch(null)}
                  className="px-4 py-1.5 text-xs font-medium border border-[#E5EAE8] rounded-full hover:bg-[#F7F8F6] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-1.5 text-xs font-semibold bg-[#126B68] text-white rounded-full hover:bg-[#0E5754] transition-colors"
                >
                  Apply Atomic Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
