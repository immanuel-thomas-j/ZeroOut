import React, { useState } from "react";
import { CheckCircle2, ChevronRight } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const SNAPSHOT_FORECAST_DATA = [
  { day: "D1", baseline: 210, recovery: 210 },
  { day: "D3", baseline: 174, recovery: 174 },
  { day: "D5", baseline: 138, recovery: 138 },
  { day: "D7", baseline: 102, recovery: 102 },
  { day: "D9", baseline: 66, recovery: 198 },
  { day: "D11", baseline: 30, recovery: 164 },
  { day: "D14", baseline: 0, recovery: 122 },
];

const FACILITY_READINESS = [
  {
    id: "depot",
    name: "Central Depot",
    status: "Surplus Ready",
    badgeClass: "bg-[#E7F4F1]/80 border-[#C5E4DD] text-[#087E78]",
    detail: "Amoxicillin 500mg: 1,180 usable units (+420 above safety buffer) ready for dispatch.",
  },
  {
    id: "district",
    name: "District Hospital",
    status: "Near-Expiry FEFO",
    badgeClass: "bg-[#FDF3E3]/85 border-[#F2DFBE] text-[#9E6B1E]",
    detail: "2 batches expiring within 35 days flagged for FEFO prioritization or transfer.",
  },
  {
    id: "phc",
    name: "Ramanagara PHC",
    status: "Transfer Needed",
    badgeClass: "bg-[#FBECEC]/85 border-[#F2CACA] text-[#B93838]",
    detail: "2.4 days of Amoxicillin cover remaining; +140 unit transfer scheduled on Day 7.",
  },
];

export const SupplySnapshotCard: React.FC = () => {
  const [snapshotTab, setSnapshotTab] = useState<"forecast" | "counterfactual">("forecast");
  const [activeFacilityId, setActiveFacilityId] = useState<string>("phc");

  const selectedFacility =
    FACILITY_READINESS.find((f) => f.id === activeFacilityId) ?? FACILITY_READINESS[2];

  return (
    <div className="bg-white border border-[#DFEAE7] rounded-2xl p-5 shadow-[0_2px_10px_rgba(18,48,71,0.04)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#123047]">
              Regional Supply Intelligence Snapshot
            </span>
            <span className="px-2 py-0.5 rounded bg-[#F5F8F7] border border-[#DFEAE7] text-[10px] font-semibold text-[#526B79]">
              Forecast Preview
            </span>
          </div>
          <div className="text-[11px] text-[#526B79] mt-0.5">
            Amoxicillin 500mg · Baseline depletion vs. Day 7 post-transfer projection (+140u)
          </div>
        </div>

        <div className="inline-flex p-0.5 rounded-lg bg-[#F5F8F7] border border-[#DFEAE7]">
          <button
            type="button"
            onClick={() => setSnapshotTab("forecast")}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
              snapshotTab === "forecast"
                ? "bg-white text-[#123047] shadow-2xs"
                : "text-[#526B79] hover:text-[#123047]"
            }`}
          >
            Forecast Curve
          </button>
          <button
            type="button"
            onClick={() => setSnapshotTab("counterfactual")}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
              snapshotTab === "counterfactual"
                ? "bg-white text-[#087E78] shadow-2xs"
                : "text-[#526B79] hover:text-[#123047]"
            }`}
          >
            Counterfactuals
          </button>
        </div>
      </div>

      {snapshotTab === "forecast" ? (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          <div className="md:col-span-7 bg-[#F5F8F7] border border-[#DFEAE7] rounded-xl p-3.5 flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#526B79] mb-2">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#123047]">
                  <span className="w-3 h-0.5 bg-[#087E78]" /> Baseline Depletion
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#2B649A]">
                  <span className="w-3 border-t-2 border-dashed border-[#2B649A]" /> Post-Transfer
                </span>
              </div>
              <span className="font-semibold text-[#D69B43]">Safety: 80u · Day 7</span>
            </div>

            <div className="h-36 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={SNAPSHOT_FORECAST_DATA}
                  margin={{ top: 6, right: 8, left: -24, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#DFEAE7" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: "#526B79" }} />
                  <YAxis tick={{ fontSize: 10, fill: "#526B79" }} />
                  <Tooltip
                    contentStyle={{
                      fontSize: "11px",
                      borderRadius: "8px",
                      border: "1px solid #DFEAE7",
                    }}
                  />
                  <ReferenceLine y={80} stroke="#D69B43" strokeDasharray="3 3" />
                  <ReferenceLine x="D7" stroke="#2B649A" strokeDasharray="4 4" />
                  <Line
                    type="monotone"
                    dataKey="baseline"
                    name="Baseline Units"
                    stroke="#087E78"
                    strokeWidth={2.2}
                    dot={{ r: 2.5, fill: "#087E78" }}
                  />
                  <Line
                    type="monotone"
                    dataKey="recovery"
                    name="Post-Transfer Units"
                    stroke="#2B649A"
                    strokeWidth={2.2}
                    strokeDasharray="5 4"
                    dot={{ r: 2.5, fill: "#2B649A" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="md:col-span-5 flex flex-col justify-between space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#526B79]">
              Network Readiness
            </div>
            <div className="space-y-1.5">
              {FACILITY_READINESS.map((fac) => {
                const active = activeFacilityId === fac.id;
                return (
                  <button
                    key={fac.id}
                    type="button"
                    onClick={() => setActiveFacilityId(fac.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-all duration-150 ${
                      fac.badgeClass
                    } ${active ? "ring-1 ring-[#123047]/25 shadow-2xs" : "opacity-85 hover:opacity-100"}`}
                  >
                    <span className="font-semibold text-[#123047]">{fac.name}</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
                      {fac.status}
                      <ChevronRight className="w-3 h-3" />
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="p-2.5 rounded-lg bg-[#F5F8F7] border border-[#DFEAE7] text-[11px] text-[#526B79] leading-snug">
              <span className="font-semibold text-[#123047]">{selectedFacility.name}: </span>
              {selectedFacility.detail}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-[#FBECEC]/70 border border-[#F2CACA] space-y-1.5">
            <div className="text-[11px] font-bold text-[#B93838]">Scenario A · Do Nothing</div>
            <div className="text-lg font-bold text-[#123047]">Stockout Day 14</div>
            <p className="text-[11px] text-[#526B79] leading-snug">
              Ramanagara PHC depletes essential stock with 0 units buffered.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#E7F4F1]/85 border border-[#C5E4DD] space-y-1.5">
            <div className="text-[11px] font-bold text-[#087E78] flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Scenario B · Redistribute
            </div>
            <div className="text-lg font-bold text-[#087E78]">₹0 Spend · ~2.5h</div>
            <p className="text-[11px] text-[#526B79] leading-snug">
              Central Depot transfers 140 units; donor stays above safety buffer.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#FDF3E3]/80 border border-[#F2DFBE] space-y-1.5">
            <div className="text-[11px] font-bold text-[#9E6B1E]">Scenario C · Procure Only</div>
            <div className="text-lg font-bold text-[#123047]">7d Lead Gap</div>
            <p className="text-[11px] text-[#526B79] leading-snug">
              Supplier PO leaves a multi-day coverage gap and adds avoidable spend.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
