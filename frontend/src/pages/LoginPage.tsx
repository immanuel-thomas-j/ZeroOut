import React, { useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  ClipboardList,
  Clock,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";

const DEMO_PERSONAS = [
  {
    roleLabel: "Regional Healthcare Coordinator",
    scope: "Network-wide oversight, approvals & redistribution",
    email: "coordinator@medipulse.demo",
    pass: "MediPulseDemo!2026",
  },
  {
    roleLabel: "Hospital Inventory Manager",
    scope: "Facility-scoped stock, batches & adjustments",
    email: "manager@medipulse.demo",
    pass: "MediPulseDemo!2026",
  },
  {
    roleLabel: "Healthcare Supply Administrator",
    scope: "Master catalog, facilities, suppliers & governance",
    email: "admin@medipulse.demo",
    pass: "MediPulseDemo!2026",
  },
];

export const LoginPage: React.FC = () => {
  const { signIn, signUp, isConfigured } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("facility_manager");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeDemoEmail, setActiveDemoEmail] = useState<string | null>(null);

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
        setInfo("Account created. Check your email for confirmation or sign in if auto-confirmed.");
        setMode("signin");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleJudgeDemoLogin = async (demoEmail: string, demoPass: string) => {
    setError(null);
    setInfo(null);
    setEmail(demoEmail);
    setPassword(demoPass);
    setActiveDemoEmail(demoEmail);
    setSubmitting(true);
    try {
      await signIn(demoEmail, demoPass);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Demo login failed.";
      setError(
        `${msg} — Ensure Supabase migrations are applied and python scripts/seed_supabase.py has been run.`
      );
    } finally {
      setSubmitting(false);
      setActiveDemoEmail(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F6] text-[#172B36] flex flex-col">
      {/* Top Clinical Navigation Bar */}
      <header className="bg-white border-b border-[#E5EAE8] px-6 py-4">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#126B68] flex items-center justify-center text-white">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-[#172B36]">MEDIPULSE AI</span>
              <span className="ml-2.5 px-2.5 py-0.5 rounded-full bg-[#E5F2EF] text-[#126B68] text-[11px] font-semibold">
                Predict. Prevent. Redistribute.
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#667781]">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F7F8F6] border border-[#E5EAE8] font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-[#126B68]" />
              Multi-Facility Clinical Operations
            </span>
          </div>
        </div>
      </header>

      {/* Main Landing + Judge Demo & Auth Grid */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* Left Column: Clinical Value Proposition */}
        <div className="lg:col-span-7 space-y-7">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E5F2EF] text-[#126B68] text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              Last-Mile Healthcare Supply-Chain Intelligence
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#172B36] leading-tight">
              Preventing Essential Medicine Stockouts Before They Happen.
            </h1>
            <p className="text-sm sm:text-base text-[#667781] leading-relaxed max-w-2xl">
              MEDIPULSE AI unifies multi-facility batch tracking, demand forecasting,
              FEFO expiry intelligence, and constraint-based stock redistribution into one
              clinical operations platform.
            </p>
          </div>

          {/* Four Core Pillars */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white border border-[#E5EAE8] rounded-lg p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#126B68]">
                <Activity className="w-4 h-4" />
                Predictive Stockout Engine
              </div>
              <p className="text-xs text-[#667781] leading-relaxed">
                Exponential smoothing + moving average demand forecasts, dynamic reorder points, and
                coverage horizons calculated from real consumption history.
              </p>
            </div>

            <div className="bg-white border border-[#E5EAE8] rounded-lg p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#3569A8]">
                <Clock className="w-4 h-4" />
                Contextual FEFO Expiry
              </div>
              <p className="text-xs text-[#667781] leading-relaxed">
                Separates expected local consumption before expiry from true wastage risk to surface
                safely redistributable batches.
              </p>
            </div>

            <div className="bg-white border border-[#E5EAE8] rounded-lg p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#126B68]">
                <ArrowLeftRight className="w-4 h-4" />
                Smart Redistribution
              </div>
              <p className="text-xs text-[#667781] leading-relaxed">
                Constraint-verified inter-facility transfers that strictly protect donor safety
                stock and execute atomically across facilities.
              </p>
            </div>

            <div className="bg-white border border-[#E5EAE8] rounded-lg p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#A87218]">
                <ShieldCheck className="w-4 h-4" />
                What-If & AI Decision Briefing
              </div>
              <p className="text-xs text-[#667781] leading-relaxed">
                Scenario stress testing for demand surges and supply delays alongside
                data-grounded operational briefings.
              </p>
            </div>
          </div>

          <div className="text-xs text-[#667781] flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-full bg-white border border-[#E5EAE8] font-medium text-[#172B36]">
              Simulated Clinical Dataset
            </span>
            <span>
              4 facilities · 20 essential medicines · 180 days of consumption history
            </span>
          </div>
        </div>

        {/* Right Column: Judge Demo Access + Standard Auth Card */}
        <div className="lg:col-span-5 space-y-5">
          {/* Hackathon Judge 1-Click Demo Login Card */}
          <div className="bg-white border border-[#E5EAE8] rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#126B68]">
                <UserCheck className="w-4 h-4" />
                Hackathon Judge Quick Access
              </div>
              <span className="text-[11px] text-[#667781] font-medium">1-Click Persona Login</span>
            </div>
            <div className="space-y-2">
              {DEMO_PERSONAS.map((persona) => (
                <button
                  key={persona.email}
                  type="button"
                  disabled={submitting || !isConfigured}
                  onClick={() => handleJudgeDemoLogin(persona.email, persona.pass)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-full border border-[#E5EAE8] bg-[#F7F8F6] hover:bg-[#E5F2EF] hover:border-[#C4E1DA] hover:shadow-2xs active:scale-[0.98] transition-all duration-150 text-left disabled:opacity-50"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#172B36] truncate">
                      {persona.roleLabel}
                    </div>
                    <div className="text-[11px] text-[#667781] truncate">
                      {activeDemoEmail === persona.email ? "Signing in..." : persona.scope}
                    </div>
                  </div>
                  <ArrowRight
                    className={`w-4 h-4 text-[#126B68] shrink-0 transition-transform duration-150 ${
                      activeDemoEmail === persona.email ? "translate-x-1" : ""
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Standard Sign In / Sign Up Card */}
          <div className="bg-white border border-[#E5EAE8] rounded-lg p-6">
            <h2 className="text-sm font-semibold text-[#172B36] mb-4">
              {mode === "signin" ? "Operator Sign In" : "Register Clinical Operator"}
            </h2>

            {!isConfigured && (
              <div className="mb-4 p-3.5 rounded-md bg-[#FDF4E3] border border-[#F3DFB6] text-xs text-[#172B36] space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-[#A87218]">
                  <AlertCircle className="w-4 h-4" />
                  Supabase Configuration Required
                </div>
                <p className="text-[#667781]">
                  Set <code className="font-mono bg-white px-1 rounded">VITE_SUPABASE_URL</code> and{" "}
                  <code className="font-mono bg-white px-1 rounded">VITE_SUPABASE_ANON_KEY</code> in{" "}
                  <code className="font-mono bg-white px-1 rounded">frontend/.env</code>.
                </p>
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 rounded-md bg-[#FBEAEA] border border-[#F0CACA] text-xs text-[#C64C4C]">
                {error}
              </div>
            )}
            {info && (
              <div className="mb-4 p-3 rounded-md bg-[#E5F2EF] border border-[#C4E1DA] text-xs text-[#126B68]">
                {info}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "signup" && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#172B36] mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Dr. Ananya Rao"
                      className="w-full px-3.5 py-2 text-sm border border-[#E5EAE8] rounded-full focus:border-[#126B68] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172B36] mb-1">Operational Role</label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm border border-[#E5EAE8] rounded-full bg-white focus:border-[#126B68] focus:outline-none"
                    >
                      <option value="facility_manager">Hospital Inventory Manager</option>
                      <option value="regional_coordinator">Regional Healthcare Coordinator</option>
                      <option value="supply_admin">Healthcare Supply Administrator</option>
                    </select>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-[#172B36] mb-1">Work Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#667781] absolute left-3.5 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="coordinator@medipulse.demo"
                    className="w-full pl-10 pr-3.5 py-2 text-sm border border-[#E5EAE8] rounded-full focus:border-[#126B68] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#172B36] mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#667781] absolute left-3.5 top-2.5" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-3.5 py-2 text-sm border border-[#E5EAE8] rounded-full focus:border-[#126B68] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !isConfigured}
                className="w-full py-2.5 px-5 bg-[#126B68] text-white text-xs font-semibold rounded-full hover:bg-[#0E5754] transition-colors disabled:opacity-50"
              >
                {submitting
                  ? "Authenticating..."
                  : mode === "signin"
                    ? "Sign In to Operations Platform"
                    : "Create Clinical Account"}
              </button>
            </form>

            <div className="mt-4 pt-3.5 border-t border-[#E5EAE8] flex items-center justify-between text-xs text-[#667781]">
              <span>{mode === "signin" ? "New facility operator?" : "Already registered?"}</span>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "signin" ? "signup" : "signin");
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold text-[#126B68] bg-[#E5F2EF] hover:bg-[#D5ECE6] transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {mode === "signin" ? "Register account" : "Back to sign in"}
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
