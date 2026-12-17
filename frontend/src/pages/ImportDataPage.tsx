import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Upload,
} from "lucide-react";
import { apiRequest, clearApiCache } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";

interface FacilityOption {
  id: string;
  name: string;
  code: string;
}

interface PreviewValidRow {
  row_number: number;
  medicine_id: string;
  medicine_name: string;
  sku_code: string;
  batch_number: string;
  quantity: number;
  unit_of_measure: string;
  manufactured_date: string | null;
  expiry_date: string;
  daily_consumption: number | null;
  nlem_code: string | null;
  data_provenance: string;
}

interface PreviewInvalidRow {
  row_number: number;
  raw: Record<string, string>;
  is_duplicate: boolean;
  errors: string[];
}

interface ImportPreviewResponse {
  filename: string;
  file_format: string;
  headers: string[];
  mapping: Record<string, string>;
  total_rows: number;
  valid_count: number;
  invalid_count: number;
  duplicate_count: number;
  valid_rows: PreviewValidRow[];
  invalid_rows: PreviewInvalidRow[];
}

interface ImportJobItem {
  id: string;
  facility_id: string;
  filename: string;
  file_format: string;
  data_provenance: string;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  duplicate_rows: number;
  imported_batches_count: number;
  imported_consumption_count: number;
  status: string;
  created_at: string;
}

interface NlemItem {
  nlem_code: string;
  generic_name: string;
  strength: string;
  dosage_form: string;
  healthcare_level: string;
  therapeutic_category: string;
  data_provenance: string;
  verification_status: string;
}

interface NlemResponse {
  source_document: string;
  source_version: string;
  stock_availability_disclaimer: string;
  count: number;
  items: NlemItem[];
}

const CANONICAL_FIELDS = [
  { key: "medicine", label: "Medicine (SKU / Name)", required: true },
  { key: "batch_number", label: "Batch Number", required: true },
  { key: "quantity", label: "Available Quantity", required: true },
  { key: "expiry_date", label: "Expiry Date", required: true },
  { key: "manufactured_date", label: "Manufactured Date", required: false },
  { key: "unit_of_measure", label: "Unit of Measure", required: false },
  { key: "daily_consumption", label: "Daily Consumption", required: false },
];

export const ImportDataPage: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<"import" | "nlem">("import");

  const [facilities, setFacilities] = useState<FacilityOption[]>([]);
  const [facilityId, setFacilityId] = useState<string>(profile?.facility_id ?? "");
  const [filename, setFilename] = useState<string>("");
  const [fileBase64, setFileBase64] = useState<string>("");
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [allowPartial, setAllowPartial] = useState(false);

  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [history, setHistory] = useState<ImportJobItem[]>([]);
  const [nlemData, setNlemData] = useState<NlemResponse | null>(null);
  const [nlemQuery, setNlemQuery] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFacilityLocked = profile?.role === "facility_manager" && Boolean(profile?.facility_id);

  useEffect(() => {
    apiRequest<{ facility_comparison: Array<{ facility_id: string; name: string; code: string }> }>(
      "/command-centre"
    )
      .then((res) => {
        const opts = res.facility_comparison.map((f) => ({
          id: f.facility_id,
          name: f.name,
          code: f.code,
        }));
        setFacilities(opts);
        if (!facilityId && opts.length > 0) {
          setFacilityId(profile?.facility_id || opts[0].id);
        }
      })
      .catch(() => null);

    loadHistory();
    loadNlem("");
  }, []);

  const loadHistory = () => {
    apiRequest<ImportJobItem[]>("/inventory/import/history")
      .then((rows) => setHistory(Array.isArray(rows) ? rows : []))
      .catch(() => null);
  };

  const loadNlem = (q: string) => {
    const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    apiRequest<NlemResponse>(`/reference/nlem${qs}`)
      .then((res) => setNlemData(res))
      .catch(() => null);
  };

  const handleDownloadSampleCsv = () => {
    const csv = [
      "medicine,batch_number,quantity,unit_of_measure,manufactured_date,expiry_date,daily_consumption",
      "Amoxicillin 500mg,IMP-AMX-2026A,450,capsules,2026-01-15,2027-11-30,28",
      "Oral Rehydration Salts (ORS),IMP-ORS-2026B,600,sachets,2026-02-01,2027-08-15,42",
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "zeroout_facility_import_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const runPreview = async (
    targetFacilityId: string,
    fname: string,
    b64: string,
    customMapping?: Record<string, string>
  ) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<ImportPreviewResponse>("/inventory/import/preview", {
        method: "POST",
        body: JSON.stringify({
          facility_id: targetFacilityId,
          filename: fname,
          file_content_base64: b64,
          column_mapping: customMapping,
        }),
      });
      setPreview(res);
      setMapping(res.mapping);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to parse uploaded file.";
      setError(msg);
      setPreview(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!facilityId) {
      setError("Select a target facility before uploading a file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const b64 = result.includes(",") ? result.split(",")[1] : result;
      setFilename(file.name);
      setFileBase64(b64);
      runPreview(facilityId, file.name, b64);
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmImport = async () => {
    if (!facilityId || !filename || !fileBase64) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        status: string;
        imported_batches_count: number;
        imported_consumption_count: number;
      }>("/inventory/import/confirm", {
        method: "POST",
        body: JSON.stringify({
          facility_id: facilityId,
          filename,
          file_content_base64: fileBase64,
          column_mapping: mapping,
          allow_partial: allowPartial,
        }),
      });
      clearApiCache();
      showToast(
        "success",
        `Imported ${res.imported_batches_count} batches (${res.status}). Forecasts and sustainability recalculated.`
      );
      setPreview(null);
      setFilename("");
      setFileBase64("");
      loadHistory();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Import confirmation failed.";
      setError(msg);
      showToast("error", msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#102A28]">
            Facility Data Ingestion & Official NLEM 2022 Reference
          </h2>
          <p className="text-xs text-[#5B7471] mt-0.5">
            Import verified facility CSV/XLSX stock & consumption records or inspect the NLEM 2022 medicine master.
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-[#DFEAE7] bg-white p-1">
          <button
            type="button"
            onClick={() => setActiveTab("import")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              activeTab === "import"
                ? "bg-[#087E78] text-white"
                : "text-[#526B79] hover:text-[#123047]"
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            CSV / XLSX Importer
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("nlem")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              activeTab === "nlem"
                ? "bg-[#087E78] text-white"
                : "text-[#526B79] hover:text-[#123047]"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            NLEM 2022 Reference ({nlemData?.count ?? 0})
          </button>
        </div>
      </div>

      {activeTab === "import" && (
        <div className="space-y-6">
          {/* Upload Card */}
          <div className="bg-white border border-[#DFEAE7] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#087E78]" />
                <h3 className="text-sm font-bold text-[#102A28]">
                  Step 1: Select Facility & Upload CSV / XLSX
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#E6F4F1] text-[#087E78]">
                  Provenance: facility_imported
                </span>
              </div>
              <button
                type="button"
                onClick={handleDownloadSampleCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DFEAE7] text-[#123047] hover:bg-[#F5F8F7]"
              >
                <Download className="w-3.5 h-3.5" />
                Download Sample CSV Template
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#123047] mb-1">
                  Target Facility {isFacilityLocked && "(Locked to your assigned facility)"}
                </label>
                <select
                  value={facilityId}
                  disabled={isFacilityLocked}
                  onChange={(e) => setFacilityId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#DFEAE7] rounded-lg bg-white text-[#123047] disabled:bg-[#F5F8F7]"
                >
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#123047] mb-1">
                  Inventory File (.csv or .xlsx)
                </label>
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  onChange={handleFileChange}
                  disabled={submitting}
                  className="w-full text-xs text-[#526B79] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#DFEAE7] file:text-xs file:font-semibold file:bg-[#F5F8F7] file:text-[#123047] hover:file:bg-[#E7F4F1]"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-[#FBECEC] border border-[#F2CACA] text-xs text-[#B93838]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Column Mapping & Validation Preview */}
          {preview && (
            <div className="bg-white border border-[#DFEAE7] rounded-xl p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#102A28]">
                    Step 2: Column Mapping & Validation Preview ({preview.filename})
                  </h3>
                  <p className="text-xs text-[#5B7471] mt-0.5">
                    {preview.total_rows} rows parsed •{" "}
                    <span className="text-[#087E78] font-semibold">{preview.valid_count} valid</span> •{" "}
                    <span className="text-[#B93838] font-semibold">{preview.invalid_count} invalid</span> (
                    {preview.duplicate_count} duplicates)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => runPreview(facilityId, filename, fileBase64, mapping)}
                  disabled={submitting}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DFEAE7] hover:bg-[#F5F8F7]"
                >
                  Re-validate Mapping
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {CANONICAL_FIELDS.map((field) => (
                  <div key={field.key}>
                    <label className="block text-[11px] font-semibold text-[#526B79] mb-1">
                      {field.label} {field.required && "*"}
                    </label>
                    <select
                      value={mapping[field.key] ?? ""}
                      onChange={(e) =>
                        setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-[#DFEAE7] rounded-lg bg-white"
                    >
                      <option value="">-- Unmapped --</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              {preview.invalid_rows.length > 0 && (
                <div className="border border-[#F2CACA] rounded-xl overflow-hidden">
                  <div className="bg-[#FBECEC] px-4 py-2.5 text-xs font-bold text-[#B93838]">
                    Invalid & Duplicate Rows ({preview.invalid_rows.length}) — Never Silently Discarded
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-[#F6E4E4] text-xs">
                    {preview.invalid_rows.map((r) => (
                      <div key={r.row_number} className="px-4 py-2 flex items-start justify-between gap-4">
                        <span className="font-semibold text-[#123047]">Row {r.row_number}</span>
                        <span className="text-[#B93838] flex-1">{r.errors.join(" ")}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {preview.valid_rows.length > 0 && (
                <div className="border border-[#DFEAE7] rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F5F8F7] text-[#46605D]">
                      <tr>
                        <th className="px-3 py-2">Row</th>
                        <th className="px-3 py-2">Matched Medicine</th>
                        <th className="px-3 py-2">Batch</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2">Expiry</th>
                        <th className="px-3 py-2">NLEM 2022</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF4F2]">
                      {preview.valid_rows.map((r) => (
                        <tr key={r.row_number}>
                          <td className="px-3 py-2">{r.row_number}</td>
                          <td className="px-3 py-2 font-semibold">{r.medicine_name}</td>
                          <td className="px-3 py-2">{r.batch_number}</td>
                          <td className="px-3 py-2 text-right">
                            {r.quantity} {r.unit_of_measure}
                          </td>
                          <td className="px-3 py-2">{r.expiry_date}</td>
                          <td className="px-3 py-2">
                            {r.nlem_code ? (
                              <span className="px-2 py-0.5 rounded bg-[#E6F4F1] text-[#087E78] font-semibold">
                                {r.nlem_code}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EEF4F2]">
                <label className="inline-flex items-center gap-2 text-xs text-[#526B79]">
                  <input
                    type="checkbox"
                    checked={allowPartial}
                    onChange={(e) => setAllowPartial(e.target.checked)}
                    className="rounded border-[#DFEAE7]"
                  />
                  Allow partial import (skip invalid rows, persist valid rows only)
                </label>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={
                    submitting ||
                    preview.valid_count === 0 ||
                    (preview.invalid_count > 0 && !allowPartial)
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#087E78] text-white hover:bg-[#066863] disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Confirm & Persist {preview.valid_count} Batches
                </button>
              </div>
            </div>
          )}

          {/* Import Audit History */}
          <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DFEAE7] flex items-center gap-2">
              <History className="w-4 h-4 text-[#087E78]" />
              <h3 className="text-sm font-bold text-[#102A28]">Facility Import History</h3>
            </div>
            {history.length === 0 ? (
              <div className="p-5 text-xs text-[#5B7471]">
                No CSV/XLSX imports recorded yet. Upload a file above to create an auditable import record.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F5F8F7] text-[#46605D]">
                    <tr>
                      <th className="px-4 py-2.5">File</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Imported Batches</th>
                      <th className="px-4 py-2.5 text-right">Invalid</th>
                      <th className="px-4 py-2.5">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF4F2]">
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="px-4 py-2.5 font-semibold">{h.filename}</td>
                        <td className="px-4 py-2.5">{h.status}</td>
                        <td className="px-4 py-2.5 text-right">{h.imported_batches_count}</td>
                        <td className="px-4 py-2.5 text-right">{h.invalid_rows}</td>
                        <td className="px-4 py-2.5 text-[#5B7471]">
                          {new Date(h.created_at).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "nlem" && nlemData && (
        <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden">
          <div className="p-5 border-b border-[#DFEAE7] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-[#102A28]">{nlemData.source_document}</h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#E6F4F1] text-[#087E78]">
                    Official NLEM 2022 Reference
                  </span>
                </div>
                <p className="text-xs text-amber-800 mt-1">{nlemData.stock_availability_disclaimer}</p>
              </div>
              <input
                type="search"
                value={nlemQuery}
                onChange={(e) => {
                  setNlemQuery(e.target.value);
                  loadNlem(e.target.value);
                }}
                placeholder="Search generic name, NLEM code, category..."
                className="px-3 py-1.5 text-xs border border-[#DFEAE7] rounded-lg w-64"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F8F7] text-[#46605D]">
                <tr>
                  <th className="px-4 py-2.5">NLEM Code</th>
                  <th className="px-4 py-2.5">Generic Name</th>
                  <th className="px-4 py-2.5">Strength</th>
                  <th className="px-4 py-2.5">Dosage Form</th>
                  <th className="px-4 py-2.5">Level</th>
                  <th className="px-4 py-2.5">Therapeutic Category</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4F2]">
                {nlemData.items.map((item) => (
                  <tr key={item.nlem_code}>
                    <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-[#087E78]">
                      {item.nlem_code}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-[#102A28]">{item.generic_name}</td>
                    <td className="px-4 py-2.5">{item.strength}</td>
                    <td className="px-4 py-2.5">{item.dosage_form}</td>
                    <td className="px-4 py-2.5">{item.healthcare_level}</td>
                    <td className="px-4 py-2.5 text-[#5B7471]">{item.therapeutic_category}</td>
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
