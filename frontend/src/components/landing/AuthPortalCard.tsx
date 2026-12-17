import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Mail,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";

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

export const AuthPortalCard: React.FC = () => {
  const { session, signIn, signUp, isConfigured } = useAuth();
  const navigate = useNavigate();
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
      navigate("/");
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
        navigate("/");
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
    <div className="bg-white border border-[#DFEAE7] rounded-2xl overflow-hidden shadow-[0_8px_24px_rgba(18,48,71,0.06)]">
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
                      isSelected ? "bg-[#087E78] text-white" : "bg-[#E7F4F1] text-[#087E78]"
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

        {session ? (
          <Link
            to="/"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#087E78] text-white text-xs font-semibold hover:bg-[#066863] transition-colors"
          >
            Open Command Centre
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        ) : (
          <button
            type="button"
            disabled={submitting || !isConfigured}
            onClick={() => handleOneClickEnter(selectedPersona)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#123047] text-white text-xs font-semibold hover:bg-[#0D2335] transition-colors disabled:opacity-50"
          >
            {submitting ? "Entering Demo..." : `Explore Demo as ${selectedPersona.shortLabel}`}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[#123047]">
            {mode === "signin" ? "Operator Sign In" : "Register Operator"}
          </h2>
          {mode === "signin" && (
            <p className="text-[11px] text-[#526B79] mt-0.5 transition-all duration-200">
              Connected profile:{" "}
              <span className="font-semibold text-[#087E78]">{selectedPersona.roleLabel}</span>
            </p>
          )}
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
                <label className="block text-xs font-semibold text-[#123047] mb-1">Full Name</label>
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
            <label className="block text-xs font-semibold text-[#123047] mb-1">Work Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#526B79] absolute left-3.5 top-2.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="coordinator@zeroout.demo"
                className="w-full pl-10 pr-3.5 py-2 text-sm border border-[#DFEAE7] rounded-[10px] focus:border-[#087E78] focus:ring-2 focus:ring-[#087E78]/15 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#123047] mb-1">Password</label>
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
  );
};
