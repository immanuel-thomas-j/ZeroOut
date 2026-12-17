import React, { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Loader2, ScanBarcode, StopCircle } from "lucide-react";
import { supabase } from "../lib/supabase";
import { apiRequest } from "../lib/api";
import { parseGs1Barcode } from "../lib/barcode";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import type { Facility } from "../types/domain";

interface MedicineOption {
  id: string;
  sku_code: string;
  name: string;
}

const SAMPLE_BARCODES = [
  {
    label: "GS1-128 · Amoxicillin 500mg",
    code: "(01)08901234567001(17)270831(10)AMX-DOCK-2026A",
  },
  {
    label: "GS1-128 · Insulin Glargine",
    code: "(01)08901234567005(17)270515(10)INS-COLD-2026B",
  },
  {
    label: "EAN-13 · ORS Sachets",
    code: "8901234567890",
  },
];

export const ReceivingPage: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [medicines, setMedicines] = useState<MedicineOption[]>([]);
  const [facilityId, setFacilityId] = useState("");
  const [medicineId, setMedicineId] = useState("");
  const [rawBarcode, setRawBarcode] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [mfgDate, setMfgDate] = useState(new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState("2027-08-31");
  const [quantity, setQuantity] = useState(120);
  const [notes, setNotes] = useState("");
  const [scanning, setScanning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [parseMessage, setParseMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    Promise.all([
      supabase.from("facilities").select("*").eq("is_active", true).order("name"),
      supabase.from("medicines").select("id, sku_code, name").order("sku_code"),
    ]).then(([facRes, medRes]) => {
      if (facRes.data) {
        const facs = facRes.data as Facility[];
        setFacilities(facs);
        const def =
          profile?.facility_id && facs.some((f) => f.id === profile.facility_id)
            ? profile.facility_id
            : facs[0]?.id ?? "";
        setFacilityId(def);
      }
      if (medRes.data) {
        const meds = medRes.data as MedicineOption[];
        setMedicines(meds);
        if (meds[0]) setMedicineId(meds[0].id);
      }
    });

    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [profile?.facility_id]);

  const applyBarcode = (code: string) => {
    setRawBarcode(code);
    const parsed = parseGs1Barcode(code);
    if (parsed.batchNumber) setBatchNumber(parsed.batchNumber);
    if (parsed.expiryDate) setExpiryDate(parsed.expiryDate);
    if (parsed.skuHint) {
      const matched = medicines.find((m) => m.sku_code === parsed.skuHint);
      if (matched) setMedicineId(matched.id);
    }
    if (parsed.gtin || parsed.batchNumber || parsed.expiryDate) {
      setParseMessage(
        `Decoded GS1-128: ${parsed.skuHint ?? "GTIN"} · Batch ${parsed.batchNumber ?? "—"} · Exp ${parsed.expiryDate ?? "—"}`
      );
    } else if (parsed.ean13Valid) {
      setParseMessage(`Valid EAN-13 checksum (${parsed.raw}). Confirm batch & expiry below.`);
    } else {
      setParseMessage("Barcode captured. Verify or enter batch & expiry details.");
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  const startCameraScan = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast("error", "Camera API not available in this browser. Use sample or manual barcode.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setScanning(true);

      // Use native BarcodeDetector when supported (Chrome/Edge)
      const BarcodeDetectorCtor = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      if (!BarcodeDetectorCtor) {
        showToast("success", "Camera active. Use manual/sample scan if native BarcodeDetector is unsupported.");
        return;
      }

      const detector = new BarcodeDetectorCtor({
        formats: ["code_128", "ean_13", "qr_code", "data_matrix"],
      });

      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            applyBarcode(codes[0].rawValue);
            showToast("success", "Barcode detected from camera!");
            stopCamera();
            return;
          }
        } catch {
          // ignore frame decode error
        }
        if (streamRef.current) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch {
      showToast("error", "Camera permission denied or no webcam detected.");
      setScanning(false);
    }
  };

  const handleReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ batch_number: string; medicine_name: string; new_quantity_on_hand: number }>(
        "/inventory/receive-batch",
        {
          method: "POST",
          body: JSON.stringify({
            facility_id: facilityId,
            medicine_id: medicineId,
            batch_number: batchNumber,
            manufactured_date: mfgDate,
            expiry_date: expiryDate,
            quantity: Number(quantity),
            barcode_raw: rawBarcode || null,
            notes: notes || null,
          }),
        }
      );
      showToast(
        "success",
        `Received ${res.medicine_name} (${res.batch_number}) — Balance: ${res.new_quantity_on_hand} units.`
      );
      setBatchNumber("");
      setRawBarcode("");
      setParseMessage(null);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to receive batch.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Camera & GS1/EAN-13 Scanner */}
      <div className="lg:col-span-5 bg-white border border-[#DFEAE7] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-[#E7F4F1] text-[#087E78] flex items-center justify-center">
            <ScanBarcode className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#123047]">GS1-128 / EAN-13 Dock Scanner</h2>
            <p className="text-xs text-[#526B79]">
              Scan carton barcodes to auto-populate SKU, lot number, and expiry date.
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-[#F5F8F7] border border-[#DFEAE7] overflow-hidden">
          <video
            ref={videoRef}
            muted
            playsInline
            className={`w-full h-48 object-cover ${scanning ? "block" : "hidden"}`}
          />
          {!scanning && (
            <div className="h-48 flex flex-col items-center justify-center text-xs text-[#526B79] p-4 text-center gap-2">
              <Camera className="w-7 h-7 text-[#087E78]" />
              <span>Camera preview inactive. Start camera or test with a sample GS1/EAN-13 barcode below.</span>
            </div>
          )}
        </div>

        <div className="flex gap-2">
          {!scanning ? (
            <button
              type="button"
              onClick={startCameraScan}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#123047] text-white text-xs font-semibold rounded-[10px] hover:bg-[#0D2335]"
            >
              <Camera className="w-3.5 h-3.5" />
              Start Camera Scan
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#B93838] text-white text-xs font-semibold rounded-[10px]"
            >
              <StopCircle className="w-3.5 h-3.5" />
              Stop Camera
            </button>
          )}
        </div>

        <div className="pt-2 border-t border-[#DFEAE7] space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#526B79]">
            Demo Sample Barcodes
          </div>
          <div className="space-y-1.5">
            {SAMPLE_BARCODES.map((s) => (
              <button
                key={s.code}
                type="button"
                onClick={() => applyBarcode(s.code)}
                className="w-full text-left px-3 py-2 rounded-lg bg-[#F5F8F7] border border-[#DFEAE7] hover:bg-[#E7F4F1] hover:border-[#C5E4DD] text-xs transition-colors"
              >
                <div className="font-semibold text-[#123047]">{s.label}</div>
                <div className="font-mono text-[10px] text-[#526B79] truncate">{s.code}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Pre-filled Receiving Form */}
      <form
        onSubmit={handleReceive}
        className="lg:col-span-7 bg-white border border-[#DFEAE7] rounded-xl p-6 space-y-4"
      >
        <h2 className="text-sm font-bold text-[#123047]">Confirm &amp; Receive Batch Into Inventory</h2>

        {parseMessage && (
          <div className="p-3 rounded-xl bg-[#E7F4F1] border border-[#C5E4DD] text-xs text-[#087E78] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{parseMessage}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[#123047] mb-1">
            Scanned / Manual Barcode String
          </label>
          <input
            type="text"
            value={rawBarcode}
            onChange={(e) => applyBarcode(e.target.value)}
            placeholder="(01)08901234567001(17)270831(10)AMX-DOCK-2026A"
            className="w-full px-3.5 py-2 text-xs font-mono border border-[#DFEAE7] rounded-[10px]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#123047] mb-1">Receiving Facility</label>
            <select
              value={facilityId}
              onChange={(e) => setFacilityId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#DFEAE7] rounded-[10px] bg-white"
            >
              {facilities
                .filter((f) => profile?.role !== "facility_manager" || f.id === profile.facility_id)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#123047] mb-1">Essential Medicine</label>
            <select
              value={medicineId}
              onChange={(e) => setMedicineId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#DFEAE7] rounded-[10px] bg-white"
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.sku_code} — {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#123047] mb-1">Batch / Lot Number</label>
            <input
              type="text"
              required
              minLength={2}
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
              placeholder="AMX-DOCK-2026A"
              className="w-full px-3 py-2 text-xs font-mono border border-[#DFEAE7] rounded-[10px]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#123047] mb-1">Manufactured Date</label>
            <input
              type="date"
              required
              value={mfgDate}
              onChange={(e) => setMfgDate(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#DFEAE7] rounded-[10px]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#123047] mb-1">Expiry Date</label>
            <input
              type="date"
              required
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#DFEAE7] rounded-[10px]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#123047] mb-1">Quantity Received</label>
            <input
              type="number"
              required
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-[#DFEAE7] rounded-[10px]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#123047] mb-1">Dock Notes (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Verified carton seal & cold-pack"
              className="w-full px-3 py-2 text-xs border border-[#DFEAE7] rounded-[10px]"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#087E78] text-white text-xs font-semibold rounded-[10px] hover:bg-[#066863] disabled:opacity-60"
          >
            {submitting ? (
              <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Receiving Batch...</>
            ) : (
              "Confirm & Receive Stock"
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
