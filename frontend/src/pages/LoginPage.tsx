import React, { useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Building2,
  Check,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Mail,
  ShieldCheck,
  Sliders,
  UserPlus,
} from "lucide-react";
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
      "Exponential smoothing forecasts, dynamic reorder points, and coverage horizons from consumption history.",
    icon: Activity,
    iconWrap: "bg-[#E7F4F1] text-[#087E78] border-[#C5E4DD]",
  },
  {
    title: "Contextual FEFO Expiry",
    description:
      "Separates expected local consumption before expiry from true wastage risk to surface redistributable stock.",
    icon: Clock,
    iconWrap: "bg-[#EAF1F8] text-[#2B649A] border-[#CADCEE]",
  },
  {
    title: "Smart Redistribution",
    description:
      "Constraint-verified inter-facility transfers that strictly protect donor safety stock and execute atomically.",
    icon: ArrowLeftRight,
    iconWrap: "bg-[#E7F5EE] text-[#157A4C] border-[#C3E6D3]",
  },
  {
    title: "What-If & Decision Briefing",
    description:
      "Non-mutating demand-surge stress testing paired with actionable, data-grounded supply recommendations.",
    icon: Sliders,
    iconWrap: "bg-[#FDF3E3] text-[#B87A1E] border-[#F2DFBE]",
  },
];

export const LoginPage: React.FC = () => {
  const { signIn, signUp, isConfigured } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>("coordinator");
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
    <div className="min-h-screen bg-gradient-to-b from-[#EAF3F0] via-[#F5F8F7] to-[#F5F8F7] text-[#123047] flex flex-col">
      {/* Top Clinical Navigation Bar */}
      <header className="bg-white/90 backdrop-blur-xs border-b border-[#DFEAE7] px-6 py-3.5">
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
              <span className="w-1.5 h-1.5 rounded-full bg-[#087E78] animate-pulse" />
              Live Supply Network · Simulated Dataset
            </span>
          </div>
        </div>
      </header>

      {/* Main Hero + Unified Auth Grid */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left Column: Hero, Dataset Indicators, Clinical Mini-Analytics, Feature Cards */}
        <div className="lg:col-span-7 space-y-7">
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
              across healthcare facilities.
            </p>

            {/* Three Compact Dataset Indicators */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="px-3.5 py-2 bg-white border border-[#DFEAE7] rounded-xl shadow-[0_1px_2px_rgba(18,48,71,0.04)]">
                <span className="text-sm font-bold text-[#123047]">4</span>
                <span className="ml-1.5 text-xs font-medium text-[#526B79]">
                  Healthcare Facilities
                </span>
              </div>
              <div className="px-3.5 py-2 bg-white border border-[#DFEAE7] rounded-xl shadow-[0_1px_2px_rgba(18,48,71,0.04)]">
                <span className="text-sm font-bold text-[#123047]">20</span>
                <span className="ml-1.5 text-xs font-medium text-[#526B79]">
                  Essential Medicines
                </span>
              </div>
              <div className="px-3.5 py-2 bg-white border border-[#DFEAE7] rounded-xl shadow-[0_1px_2px_rgba(18,48,71,0.04)]">
                <span className="text-sm font-bold text-[#123047]">180 Days</span>
                <span className="ml-1.5 text-xs font-medium text-[#526B79]">
                  of Consumption Data (Simulated)
                </span>
              </div>
            </div>
          </div>

          {/* Subtle Clinical Intelligence Visualization */}
          <div className="bg-white border border-[#DFEAE7] rounded-2xl p-5 shadow-[0_2px_8px_rgba(18,48,71,0.04)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#123047]">
                  Regional Supply Intelligence Snapshot
                </div>
                <div className="text-[11px] text-[#526B79]">
                  Forecasted coverage trajectory, FEFO expiry watchlist &amp; facility transfer readiness
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-md bg-[#E7F4F1] text-[#087E78] text-[11px] font-semibold">
                FEFO &amp; Safety-Stock Guarded
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              {/* Mini Stock & Forecast Sparkline */}
              <div className="sm:col-span-7 bg-[#F5F8F7] border border-[#DFEAE7] rounded-xl p-3.5">
                <div className="flex items-center justify-between text-[11px] mb-2">
                  <span className="font-semibold text-[#123047]">
                    Amoxicillin 500mg · 14d Forecast Horizon
                  </span>
                  <span className="font-semibold text-[#D69B43]">Reorder Alert</span>
                </div>
                <svg
                  viewBox="0 0 260 64"
                  className="w-full h-16 overflow-visible"
                  aria-label="Stock coverage forecast trend"
                >
                  <line
                    x1="0"
                    y1="44"
                    x2="260"
                    y2="44"
                    stroke="#D69B43"
                    strokeWidth="1.2"
                    strokeDasharray="4 4"
                  />
                  <path
                    d="M0,14 L42,18 L84,22 L126,29 L168,36 L210,47 L260,56"
                    fill="none"
                    stroke="#087E78"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M168,36 L210,22 L260,18"
                    fill="none"
                    stroke="#2B649A"
                    strokeWidth="2"
                    strokeDasharray="3 3"
                    strokeLinecap="round"
                  />
                  <circle cx="168" cy="36" r="3.5" fill="#087E78" />
                  <circle cx="260" cy="18" r="3.5" fill="#2B649A" />
                </svg>
                <div className="flex items-center justify-between text-[10px] text-[#526B79] mt-1">
                  <span>Baseline depletion</span>
                  <span className="text-[#2B649A] font-medium">Post-redistribution recovery</span>
                </div>
              </div>

              {/* Mini Interconnected Facility Nodes */}
              <div className="sm:col-span-5 space-y-2">
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#E7F4F1]/70 border border-[#C5E4DD] text-xs">
                  <span className="font-semibold text-[#123047]">Central Depot</span>
                  <span className="text-[11px] font-semibold text-[#087E78]">Surplus Ready</span>
                </div>
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#FDF3E3]/80 border border-[#F2DFBE] text-xs">
                  <span className="font-semibold text-[#123047]">District Hospital</span>
                  <span className="text-[11px] font-semibold text-[#9E6B1E]">Near-Expiry FEFO</span>
                </div>
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#FBECEC]/80 border border-[#F2CACA] text-xs">
                  <span className="font-semibold text-[#123047]">Ramanagara PHC</span>
                  <span className="text-[11px] font-semibold text-[#B93838]">Transfer Needed</span>
                </div>
              </div>
            </div>
          </div>

          {/* Four Redesigned Feature Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {FEATURE_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="bg-white border border-[#DFEAE7] rounded-xl p-4 shadow-[0_1px_2px_rgba(18,48,71,0.04)] hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(18,48,71,0.06)] transition-all duration-150 flex items-start gap-3.5"
                >
                  <div
                    className={`w-9 h-9 rounded-[10px] border flex items-center justify-center shrink-0 ${card.iconWrap}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-[13px] font-bold text-[#123047]">{card.title}</h2>
                    <p className="text-xs text-[#526B79] leading-relaxed">{card.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Unified, Visually Connected Judge Access + Sign-In Card */}
        <div className="lg:col-span-5">
          <div className="bg-white border border-[#DFEAE7] rounded-2xl overflow-hidden shadow-[0_8px_24px_rgba(18,48,71,0.06)]">
            {/* Upper Connected Section: Tinted Mint Judge Quick Access */}
            <div className="bg-[#E7F4F1]/75 border-b border-[#D2E6E0] p-5 space-y-3">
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
                      className={`rounded-xl border transition-all duration-150 p-3 flex items-center justify-between gap-3 ${
                        isSelected
                          ? "bg-white border-[#087E78] shadow-[0_2px_8px_rgba(8,126,120,0.10)]"
                          : "bg-white/75 border-[#D2E6E0] hover:bg-white hover:border-[#087E78]/50"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectPersona(persona)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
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
                        Enter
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
                    <p className="text-[11px] text-[#526B79] mt-0.5">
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
    </div>
  );
};
