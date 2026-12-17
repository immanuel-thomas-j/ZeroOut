import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Loader2, Send, ThermometerSnowflake } from "lucide-react";
import { apiRequest, clearApiCache } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { RiskBadge } from "../components/RiskBadge";
import { KpiGridSkeleton, TableSkeleton } from "../components/Skeleton";
import { ServiceStatusState } from "../components/ServiceStatusState";

interface ColdBatch {
  batch_id: string;
  batch_number: string;
  facility_id: string;
  facility_name: string;
  medicine_id: string;
  medicine_name: string;
  sku_code: string;
  quantity_on_hand: number;
  expiry_date: string;
  status: string;
}

interface ColdChainStatus {
  safe_range_c: string;
  cold_chain_medicines_count: number;
  quarantined_count: number;
  batches: ColdBatch[];
  facilities: { id: string; name: string }[];
}

interface ReplacementProposal {
  source_facility_id: string;
  source_facility_name: string;
  destination_facility_id: string;
  destination_facility_name: string;
  medicine_id: string;
  medicine_name: string;
  batch_id: string;
  batch_number: string;
  quantity: number;
  distance_km: number;
  estimated_transit_hours: number;
  priority: "CRITICAL";
  justification: string;
}

interface TelemetryResponse {
  is_excursion: boolean;
  excursion_type: string;
  temperature_c: number;
  message: string;
  quarantined_batches: { batch_id: string; batch_number: string; medicine_name: string; quantity_quarantined: number }[];
  emergency_replacements: ReplacementProposal[];
}

export const ColdChainPage: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [statusData, setStatusData] = useState<ColdChainStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [facilityId, setFacilityId] = useState("");
  const [sensorId, setSensorId] = useState("FRIDGE-VAX-01");
  const [tempC, setTempC] = useState<number>(11.4);
  const [durationMin, setDurationMin] = useState<number>(45);
  const [submitting, setSubmitting] = useState(false);
  const [telemetryResult, setTelemetryResult] = useState<TelemetryResponse | null>(null);
  const [queuingId, setQueuingId] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<ColdChainStatus>("/cold-chain/status");
      setStatusData(res);
      if (res.facilities.length > 0) {
        const defaultFac =
          profile?.facility_id && res.facilities.some((f) => f.id === profile.facility_id)
            ? profile.facility_id
            : res.facilities[res.facilities.length - 1].id;
        setFacilityId((prev) => prev || defaultFac);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load cold-chain status.");
    } finally {
      setLoading(false);
    }
  }, [profile?.facility_id]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facilityId) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<TelemetryResponse>("/cold-chain/telemetry", {
        method: "POST",
        body: JSON.stringify({
          facility_id: facilityId,
          sensor_id: sensorId,
          temperature_c: Number(tempC),
          duration_minutes: Number(durationMin),
        }),
      });
      setTelemetryResult(res);
      showToast(res.is_excursion ? "error" : "success", res.message);
      await loadStatus();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to ingest telemetry.");
    } finally {
      setSubmitting(false);
    }
  };

  const queueReplacement = async (rep: ReplacementProposal) => {
    setQueuingId(rep.batch_id);
    try {
      const res = await apiRequest<{ transfer_number: string }>("/transfers", {
        method: "POST",
        body: JSON.stringify({
          source_facility_id: rep.source_facility_id,
          destination_facility_id: rep.destination_facility_id,
          medicine_id: rep.medicine_id,
          batch_id: rep.batch_id,
          quantity: rep.quantity,
          priority: rep.priority,
          distance_km: rep.distance_km,
          estimated_transit_hours: rep.estimated_transit_hours,
          justification: rep.justification,
        }),
      });
      showToast("success", `Emergency replacement ${res.transfer_number} queued (PROPOSED).`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to queue replacement.");
    } finally {
      setQueuingId(null);
    }
  };

  if (loading && !statusData) {
    if (error && !statusData) {
    return <ServiceStatusState message={error} onRetry={loadStatus} />;
  }

  return (
      <div className="space-y-5">
        <KpiGridSkeleton count={3} />
        <TableSkeleton rows={6} cols={6} />
      </div>
    );
  }

  if (error && !statusData) {
    return <ServiceStatusState message={error} onRetry={loadStatus} />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">WHO Cold-Chain Threshold</div>
          <div className="text-2xl font-bold text-[#087E78] mt-1">
            {statusData?.safe_range_c ?? "2.0–8.0°C"}
          </div>
        </div>
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">Cold-Chain SKUs Monitored</div>
          <div className="text-2xl font-bold text-[#123047] mt-1">
            {statusData?.cold_chain_medicines_count ?? 0}
          </div>
        </div>
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-4">
          <div className="text-xs text-[#526B79]">Quarantined Batches</div>
          <div className="text-2xl font-bold text-[#B93838] mt-1">
            {statusData?.quarantined_count ?? 0}
          </div>
        </div>
      </div>

      {/* IoT Telemetry Ingestion Form */}
      <form
        onSubmit={handleIngest}
        className="bg-white border border-[#DFEAE7] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-[#EAF1F8] text-[#2B649A] flex items-center justify-center">
              <ThermometerSnowflake className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#123047]">
                IoT Fridge Telemetry &amp; Excursion Ingestion
              </h2>
              <p className="text-xs text-[#526B79]">
                Readings outside 2.0–8.0°C automatically quarantine cold-chain stock and propose emergency replacements.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTempC(11.4)}
              className="px-2.5 py-1 rounded-lg bg-[#FBECEC] border border-[#F2CACA] text-[11px] font-semibold text-[#B93838]"
            >
              Heat Excursion (11.4°C)
            </button>
            <button
              type="button"
              onClick={() => setTempC(-0.5)}
              className="px-2.5 py-1 rounded-lg bg-[#EAF1F8] border border-[#CADCEE] text-[11px] font-semibold text-[#2B649A]"
            >
              Freeze Excursion (-0.5°C)
            </button>
            <button
              type="button"
              onClick={() => setTempC(4.5)}
              className="px-2.5 py-1 rounded-lg bg-[#E7F4F1] border border-[#C5E4DD] text-[11px] font-semibold text-[#087E78]"
            >
              Nominal (4.5°C)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#123047] mb-1">Facility</label>
            <select
              value={facilityId}
              onChange={(e) => setFacilityId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#DFEAE7] rounded-[10px] bg-white"
            >
              {statusData?.facilities
                .filter((f) => profile?.role !== "facility_manager" || f.id === profile.facility_id)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#123047] mb-1">Sensor ID</label>
            <input
              type="text"
              value={sensorId}
              onChange={(e) => setSensorId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#DFEAE7] rounded-[10px]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#123047] mb-1">Temperature (°C)</label>
            <input
              type="number"
              step="0.1"
              value={tempC}
              onChange={(e) => setTempC(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-[#DFEAE7] rounded-[10px]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#123047] mb-1">Duration (min)</label>
            <input
              type="number"
              min={1}
              value={durationMin}
              onChange={(e) => setDurationMin(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-[#DFEAE7] rounded-[10px]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EEF4F2]">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[#123047] font-medium cursor-pointer">
              <span>Import Logger File (.csv / .txt):</span>
              <input
                type="file"
                accept=".csv,.txt"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file || !facilityId) return;
                  const reader = new FileReader();
                  reader.onload = async () => {
                    const resStr = String(reader.result || "");
                    const b64 = resStr.includes(",") ? resStr.split(",")[1] : resStr;
                    setSubmitting(true);
                    try {
                      const out = await apiRequest<TelemetryResponse>("/cold-chain/import-logger", {
                        method: "POST",
                        body: JSON.stringify({
                          facility_id: facilityId,
                          sensor_id: sensorId,
                          filename: file.name,
                          file_content_base64: b64,
                        }),
                      });
                      setTelemetryResult(out);
                      clearApiCache();
                      showToast(
                        out.is_excursion ? "error" : "success",
                        out.message
                      );
                      loadStatus();
                    } catch (err) {
                      showToast("error", err instanceof Error ? err.message : "Logger import failed.");
                    } finally {
                      setSubmitting(false);
                    }
                  };
                  reader.readAsDataURL(file);
                }}
                className="text-xs text-[#526B79] file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border file:border-[#DFEAE7] file:text-xs file:font-semibold file:bg-[#F5F8F7]"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                const csv = "timestamp,temperature_c\n2026-12-18T08:00:00Z,4.3\n2026-12-18T08:15:00Z,4.6\n2026-12-18T08:30:00Z,4.5\n";
                const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "zeroout_sample_logger.csv";
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-[#DFEAE7] text-[#123047] hover:bg-[#F5F8F7]"
            >
              <Download className="w-3 h-3" />
              Sample Logger CSV
            </button>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#087E78] text-white text-xs font-semibold rounded-[10px] hover:bg-[#066863] disabled:opacity-60"
          >
            {submitting ? (
              <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Evaluating Telemetry...</>
            ) : (
              "Ingest Telemetry Reading"
            )}
          </button>
        </div>
      </form>

      {/* Telemetry Response & Emergency Replacements */}
      {telemetryResult && (
        <div
          className={`rounded-xl border p-5 space-y-4 ${
            telemetryResult.is_excursion
              ? "bg-[#FBECEC]/60 border-[#F2CACA]"
              : "bg-[#E7F4F1]/80 border-[#C5E4DD]"
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-bold text-[#123047]">
            {telemetryResult.is_excursion ? (
              <AlertTriangle className="w-4 h-4 text-[#B93838]" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#087E78]" />
            )}
            {telemetryResult.message}
          </div>

          {telemetryResult.emergency_replacements.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#123047]">
                Emergency Replacement Proposals
              </div>
              {telemetryResult.emergency_replacements.map((rep) => (
                <div
                  key={`${rep.batch_id}-${rep.medicine_id}`}
                  className="bg-white border border-[#DFEAE7] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-[#123047]">
                      {rep.medicine_name} · {rep.quantity} units (Batch {rep.batch_number})
                    </div>
                    <div className="text-[#526B79]">
                      {rep.source_facility_name} → {rep.destination_facility_name} ({rep.distance_km} km · ~{rep.estimated_transit_hours}h)
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={queuingId === rep.batch_id}
                    onClick={() => queueReplacement(rep)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#087E78] text-white font-semibold rounded-[10px] hover:bg-[#066863] disabled:opacity-60"
                  >
                    {queuingId === rep.batch_id ? (
                      <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Queuing...</>
                    ) : (
                      <><Send className="w-3.5 h-3.5" /> Queue Emergency Transfer</>
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Cold-Chain Batches Table */}
      <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DFEAE7] text-sm font-bold text-[#123047]">
          Cold-Chain Batch Inventory (Insulin, Oxytocin, Vaccines &amp; Antiserum)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F8F7] border-b border-[#DFEAE7] text-[#526B79]">
              <tr>
                <th className="px-4 py-3 font-medium">Medicine</th>
                <th className="px-4 py-3 font-medium">Facility</th>
                <th className="px-4 py-3 font-medium">Batch</th>
                <th className="px-4 py-3 font-medium">Expiry</th>
                <th className="px-4 py-3 font-medium text-right">Qty On Hand</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFEAE7]">
              {statusData?.batches.map((b) => (
                <tr key={b.batch_id}>
                  <td className="px-4 py-3 font-semibold text-[#123047]">{b.medicine_name}</td>
                  <td className="px-4 py-3 text-[#526B79]">{b.facility_name}</td>
                  <td className="px-4 py-3 font-mono">{b.batch_number}</td>
                  <td className="px-4 py-3">{b.expiry_date}</td>
                  <td className="px-4 py-3 text-right font-semibold">{b.quantity_on_hand}</td>
                  <td className="px-4 py-3">
                    <RiskBadge
                      level={b.status === "QUARANTINED" ? "CRITICAL" : "HEALTHY"}
                      label={b.status}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
