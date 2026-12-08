import React, { useState } from "react";
import { AlertCircle, ClipboardList, Lock, Mail, UserPlus } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";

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

  return (
    <div className="min-h-screen bg-[#F7F8F6] flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-md bg-white border border-[#E5EAE8] rounded-lg p-7">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-md bg-[#126B68] flex items-center justify-center text-white">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#172B36]">MEDIPULSE AI</h1>
            <p className="text-xs text-[#667781]">Predict. Prevent. Redistribute.</p>
          </div>
        </div>

        {!isConfigured && (
          <div className="mb-5 p-3.5 rounded-md bg-[#FDF4E3] border border-[#F3DFB6] text-xs text-[#172B36] space-y-1.5">
            <div className="font-semibold flex items-center gap-1.5 text-[#A87218]">
              <AlertCircle className="w-4 h-4" />
              Supabase Configuration Required
            </div>
            <p className="text-[#667781]">
              Set <code className="font-mono bg-white px-1 rounded">VITE_SUPABASE_URL</code> and{" "}
              <code className="font-mono bg-white px-1 rounded">VITE_SUPABASE_ANON_KEY</code> in{" "}
              <code className="font-mono bg-white px-1 rounded">frontend/.env</code> to connect to your live
              Supabase project.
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

        <form onSubmit={handleSubmit} className="space-y-4">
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
                  className="w-full px-3 py-2 text-sm border border-[#E5EAE8] rounded-md focus:border-[#126B68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172B36] mb-1">Operational Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5EAE8] rounded-md bg-white focus:border-[#126B68] focus:outline-none"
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
              <Mail className="w-4 h-4 text-[#667781] absolute left-3 top-2.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="coordinator@medipulse.demo"
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#E5EAE8] rounded-md focus:border-[#126B68] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#172B36] mb-1">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#667781] absolute left-3 top-2.5" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#E5EAE8] rounded-md focus:border-[#126B68] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !isConfigured}
            className="w-full py-2.5 px-4 bg-[#126B68] text-white text-sm font-semibold rounded-md hover:bg-[#0E5754] disabled:opacity-50"
          >
            {submitting
              ? "Authenticating..."
              : mode === "signin"
                ? "Sign In to Operations Platform"
                : "Create Clinical Account"}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-[#E5EAE8] flex items-center justify-between text-xs text-[#667781]">
          <span>{mode === "signin" ? "New facility operator?" : "Already registered?"}</span>
          <button
            type="button"
            onClick={() => {
              setMode(mode === "signin" ? "signup" : "signin");
              setError(null);
            }}
            className="inline-flex items-center gap-1 font-semibold text-[#126B68] hover:underline"
          >
            <UserPlus className="w-3.5 h-3.5" />
            {mode === "signin" ? "Register account" : "Back to sign in"}
          </button>
        </div>
      </div>
    </div>
  );
};
