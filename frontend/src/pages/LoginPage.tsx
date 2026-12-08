import React, { useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Mail,
  Package,
  ShieldCheck,
  Sliders,
  UserPlus,
} from "lucide-react";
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
import { useAuth } from "../contexts/AuthContext";

const DEMO_PERSONAS = [
  {
    id: "coordinator",
    roleLabel: "Regional Healthcare Coordinator",
    shortLabel: "Coordinator",
    scope: "Network oversight, approvals & redistribution",
    email: "coordinator@medipulse.demo",
    pass: "MediPulseDemo!2026",
    icon: Globe,
  },
  {
    id: "manager",
    roleLabel: "Hospital Inventory Manager",
    shortLabel: "Facility Manager",
    scope: "Facility-scoped batches & stock adjustments",
    email: "manager@medipulse.demo",
    pass: "MediPulseDemo!2026",
    icon: Building2,
  },
  {
    id: "admin",
    roleLabel: "Healthcare Supply Administrator",
    shortLabel: "Supply Admin",
    scope: "Master catalog, facilities & governance",
    email: "admin@medipulse.demo",
    pass: "MediPulseDemo!2026",
    icon: ShieldCheck,
  },
];

const FEATURE_CARDS = [
  {
    title: "Predictive Stockout Engine",
    description:
      "Exponential smoothing forecasts, dynamic reorder points, and coverage horizons.",
    icon: Activity,
    iconWrap: "bg-[#E7F4F1] text-[#087E78] border-[#C5E4DD]",
  },
  {
    title: "Contextual FEFO Expiry",
    description:
      "Separates expected local consumption from true wastage risk to surface transfers.",
    icon: Clock,
    iconWrap: "bg-[#EAF1F8] text-[#2B649A] border-[#CADCEE]",
  },
  {
    title: "Smart Redistribution",
    description:
      "Constraint-verified inter-facility transfers that strictly protect donor safety stock.",
    icon: ArrowLeftRight,
    iconWrap: "bg-[#E7F5EE] text-[#157A4C] border-[#C3E6D3]",
  },
  {
    title: "What-If & Decision Briefing",
    description:
      "Non-mutating demand-surge stress testing paired with data-grounded briefings.",
    icon: Sliders,
    iconWrap: "bg-[#FDF3E3] text-[#B87A1E] border-[#F2DFBE]",
  },
];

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

export const LoginPage: React.FC = () => {
  const { signIn, signUp, isConfigured } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [snapshotTab, setSnapshotTab] = useState<"forecast" | "counterfactual">("forecast");
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>("coordinator");
  const [activeFacilityId, setActiveFacilityId] = useState<string>("phc");
  const [email, setEmail] = useState(DEMO_PERSONAS[0].email);
  const [password, setPassword] = useState(DEMO_PERSONAS[0].pass);
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("facility_manager");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedPersona =
    DEMO_PERSONAS.find((p) => p.id === selectedPersonaId) ?? DEMO_PERSONAS[0];
  const selectedFacility =
    FACILITY_READINESS.find((f) => f.id === activeFacilityId) ?? FACILITY_READINESS[2];

  const handleSelectPersona = (persona: (typeof DEMO_PERSONAS)[number]) => {
    setSelectedPersonaId(persona.id);
    setEmail(persona.email);
    setPassword(persona.pass);
    setMode("signin");
    setError(null);
  };

  const handleOneClickEnter = async (persona: (typeof DEMO_PERSONAS)[number]) => {
    handleSelectPersona(persona);
    setSubmitting(true);
    try {
      await signIn(persona.email, persona.pass);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo login failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      if (mode === "signin") {
        await signIn(email, password);
      } else {
        await signUp(email, password, fullName, role);
        setInfo("Account created. Check your email or sign in.");
        setMode("signin");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#E8F2EF] via-[#F5F8F7] to-[#F5F8F7] text-[#123047] flex flex-col">
      {/* Top Clinical Navigation Bar */}
      <header className="bg-white/95 backdrop-blur-xs border-b border-[#DFEAE7] px-6 py-3.5 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[10px] bg-[#123047] flex items-center justify-center text-white shadow-2xs">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-[#123047]">MEDIPULSE AI</div>
              <div className="text-[11px] font-medium text-[#087E78]">
                Clinical Intelligence. Predictive Operations.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#E7F4F1] text-[#087E78] font-semibold border border-[#C5E4DD]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#087E78]" />
              Interactive Demo · Simulated Clinical Dataset
            </span>
          </div>
        </div>
      </header>

      {/* Main Hero + Unified Auth Grid */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left Column: Hero, Dataset Indicators, Clinical Intelligence Snapshot, Feature Cards */}
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-white border border-[#DFEAE7] text-[#123047] text-xs font-semibold shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-[#087E78]" />
              MEDIPULSE AI · Predict. Prevent. Redistribute.
            </div>

            <h1 className="text-3xl sm:text-[42px] font-bold tracking-tight text-[#123047] leading-[1.12]">
              Preventing Essential Medicine Stockouts Before They Happen.
            </h1>

            <p className="text-base text-[#526B79] leading-relaxed max-w-2xl font-normal">
              Predict demand. Identify expiry risks. Redistribute essential medicines intelligently
              across healthcare facilities without triggering secondary shortages.
            </p>

            {/* Three Compact Dataset Indicators */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-[#DFEAE7] rounded-xl shadow-[0_1px_2px_rgba(18,48,71,0.04)]">
                <Building2 className="w-4 h-4 text-[#087E78]" />
                <span className="text-sm font-bold text-[#123047]">4</span>
                <span className="text-xs font-medium text-[#526B79]">Healthcare Facilities</span>
              </div>
              <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-[#DFEAE7] rounded-xl shadow-[0_1px_2px_rgba(18,48,71,0.04)]">
                <Package className="w-4 h-4 text-[#2B649A]" />
                <span className="text-sm font-bold text-[#123047]">20</span>
                <span className="text-xs font-medium text-[#526B79]">Essential Medicines</span>
              </div>
              <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-[#DFEAE7] rounded-xl shadow-[0_1px_2px_rgba(18,48,71,0.04)]">
                <Activity className="w-4 h-4 text-[#D69B43]" />
                <span className="text-sm font-bold text-[#123047]">180 Days</span>
                <span className="text-xs font-medium text-[#526B79]">
                  Consumption Data (Simulated)
                </span>
              </div>
            </div>
          </div>

          {/* Regional Supply Intelligence Snapshot with Interactive View Switcher */}
          <div className="bg-white border border-[#DFEAE7] rounded-2xl p-5 shadow-[0_2px_10px_rgba(18,48,71,0.04)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#123047]">
                  Regional Supply Intelligence Snapshot
                </div>
                <div className="text-[11px] text-[#526B79]">
                  Amoxicillin 500mg · Network-wide forecast &amp; Day 7 intervention simulation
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
                {/* Interactive Recharts Forecast Chart */}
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

                {/* Clickable Network Readiness Indicator */}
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
                  <div className="text-lg font-bold text-[#087E78]">$0 Spend · ~2.5h</div>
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

          {/* Four Compact Redesigned Feature Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {FEATURE_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="bg-white border border-[#DFEAE7] rounded-xl p-3.5 shadow-[0_1px_2px_rgba(18,48,71,0.04)] hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(18,48,71,0.06)] transition-all duration-150 flex items-start gap-3"
                >
                  <div
                    className={`w-8 h-8 rounded-[10px] border flex items-center justify-center shrink-0 ${card.iconWrap}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <h2 className="text-[13px] font-bold text-[#123047]">{card.title}</h2>
                    <p className="text-xs text-[#526B79] leading-snug">{card.description}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Compact Decision Workflow Strip */}
          <div className="bg-white border border-[#DFEAE7] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#526B79]">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-md bg-[#E7F4F1] text-[#087E78] font-bold inline-flex items-center justify-center text-[11px]">
                1
              </span>
              <span className="font-semibold text-[#123047]">Predict network deficits</span>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-[#526B79] hidden sm:block" />
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-md bg-[#EAF1F8] text-[#2B649A] font-bold inline-flex items-center justify-center text-[11px]">
                2
              </span>
              <span className="font-semibold text-[#123047]">Guard cascading donor risk</span>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-[#526B79] hidden sm:block" />
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-md bg-[#E7F5EE] text-[#157A4C] font-bold inline-flex items-center justify-center text-[11px]">
                3
              </span>
              <span className="font-semibold text-[#123047]">Execute atomic transfers</span>
            </div>
          </div>
        </div>

        {/* Right Column: Sticky Unified Judge Access + Sign-In Card */}
        <div className="lg:col-span-5 lg:sticky lg:top-20">
          <div className="bg-white border border-[#DFEAE7] rounded-2xl overflow-hidden shadow-[0_8px_24px_rgba(18,48,71,0.06)]">
            {/* Upper Connected Section: Tinted Mint Judge Quick Access */}
            <div className="bg-[#E7F4F1]/80 border-b border-[#D2E6E0] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#123047]">
                    Hackathon Judge Quick Access
                  </div>
                  <div className="text-[11px] text-[#526B79]">
                    Select a persona to prefill or enter directly
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-white border border-[#C5E4DD] text-[10px] font-semibold text-[#087E78]">
                  3 Personas
                </span>
              </div>

              <div className="space-y-2">
                {DEMO_PERSONAS.map((persona) => {
                  const Icon = persona.icon;
                  const isSelected = selectedPersonaId === persona.id;
                  return (
                    <div
                      key={persona.id}
                      className={`rounded-xl border transition-all duration-200 p-3 flex items-center justify-between gap-3 ${
                        isSelected
                          ? "bg-[#F3FAF8] border-[#087E78] ring-1 ring-[#087E78]/20 shadow-[0_2px_10px_rgba(8,126,120,0.12)]"
                          : "bg-white/80 border-[#D2E6E0] hover:bg-white hover:border-[#087E78]/50"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectPersona(persona)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors duration-200 ${
                            isSelected
                              ? "bg-[#087E78] text-white"
                              : "bg-[#E7F4F1] text-[#087E78]"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#123047] flex items-center gap-1.5 truncate">
                            {persona.roleLabel}
                            {isSelected && <Check className="w-3.5 h-3.5 text-[#087E78] shrink-0" />}
                          </div>
                          <div className="text-[11px] text-[#526B79] truncate">{persona.scope}</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={submitting || !isConfigured}
                        onClick={() => handleOneClickEnter(persona)}
                        className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#087E78] text-white text-[11px] font-semibold hover:bg-[#066863] disabled:opacity-50"
                      >
                        {submitting && isSelected ? "Entering..." : "Enter"}
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Lower Connected Section: Operator Sign-In */}
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-[#123047]">
                    {mode === "signin" ? "Operator Sign In" : "Register Operator"}
                  </h2>
                  {mode === "signin" && (
                    <p className="text-[11px] text-[#526B79] mt-0.5 transition-all duration-200">
                      Connected profile:{" "}
                      <span className="font-semibold text-[#087E78]">
                        {selectedPersona.roleLabel}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              {!isConfigured && (
                <div className="p-3.5 rounded-xl bg-[#FDF3E3] border border-[#F2DFBE] text-xs text-[#123047] space-y-1">
                  <div className="font-semibold flex items-center gap-1.5 text-[#9E6B1E]">
                    <AlertCircle className="w-4 h-4" />
                    Configuration Required
                  </div>
                  <p className="text-[#526B79]">
                    Set <code className="font-mono bg-white px-1 rounded">VITE_SUPABASE_URL</code> and{" "}
                    <code className="font-mono bg-white px-1 rounded">VITE_SUPABASE_ANON_KEY</code> in{" "}
                    <code className="font-mono bg-white px-1 rounded">frontend/.env</code>.
                  </p>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-[#FBECEC] border border-[#F2CACA] text-xs text-[#B93838]">
                  {error}
                </div>
              )}
              {info && (
                <div className="p-3 rounded-xl bg-[#E7F4F1] border border-[#C5E4DD] text-xs text-[#087E78]">
                  {info}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === "signup" && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-[#123047] mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Dr. Ananya Rao"
                        className="w-full px-3.5 py-2 text-sm border border-[#DFEAE7] rounded-[10px] focus:border-[#087E78] focus:ring-2 focus:ring-[#087E78]/15 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#123047] mb-1">
                        Operational Role
                      </label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm border border-[#DFEAE7] rounded-[10px] bg-white focus:border-[#087E78] focus:ring-2 focus:ring-[#087E78]/15 focus:outline-none"
                      >
                        <option value="facility_manager">Hospital Inventory Manager</option>
                        <option value="regional_coordinator">Regional Healthcare Coordinator</option>
                        <option value="supply_admin">Healthcare Supply Administrator</option>
                      </select>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#123047] mb-1">
                    Work Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#526B79] absolute left-3.5 top-2.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="coordinator@medipulse.demo"
                      className="w-full pl-10 pr-3.5 py-2 text-sm border border-[#DFEAE7] rounded-[10px] focus:border-[#087E78] focus:ring-2 focus:ring-[#087E78]/15 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#123047] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#526B79] absolute left-3.5 top-2.5" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-10 py-2 text-sm border border-[#DFEAE7] rounded-[10px] focus:border-[#087E78] focus:ring-2 focus:ring-[#087E78]/15 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-2.5 text-[#526B79] hover:text-[#123047]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || !isConfigured}
                  className="w-full py-2.5 px-5 bg-[#087E78] text-white text-xs font-semibold rounded-[10px] hover:bg-[#066863] shadow-[0_2px_6px_rgba(8,126,120,0.20)] transition-all disabled:opacity-50"
                >
                  {submitting
                    ? "Signing in..."
                    : mode === "signin"
                      ? `Sign In as ${selectedPersona.shortLabel}`
                      : "Create Clinical Account"}
                </button>
              </form>

              <div className="pt-3 border-t border-[#DFEAE7] flex items-center justify-between text-xs text-[#526B79]">
                <span>{mode === "signin" ? "New facility operator?" : "Already registered?"}</span>
                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === "signin" ? "signup" : "signin");
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-semibold text-[#087E78] bg-[#E7F4F1] hover:bg-[#D5ECE6] transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {mode === "signin" ? "Register account" : "Back to sign in"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Clinical Footer */}
      <footer className="bg-white border-t border-[#DFEAE7] px-6 py-4 mt-8">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-[#526B79]">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#123047]">MEDIPULSE AI</span>
            <span>·</span>
            <span>Clinical Intelligence. Predictive Operations.</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span>Last-Mile Essential Medicine Supply-Chain Platform</span>
            <span className="px-2 py-0.5 rounded bg-[#F5F8F7] border border-[#DFEAE7] text-[11px] font-medium">
              Simulated Dataset · 2026
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
