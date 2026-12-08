import React, { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";
import type { UserProfile } from "../types/domain";

export const SettingsPage: React.FC = () => {
  const { profile } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);

  useEffect(() => {
    if (!supabase || (profile?.role !== "supply_admin" && profile?.role !== "regional_coordinator")) {
      return;
    }
    supabase
      .from("profiles")
      .select("id, email, full_name, role, facility_id, is_active")
      .order("email")
      .then(({ data }) => {
        if (data) setUsers(data as UserProfile[]);
      });
  }, [profile]);

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white border border-[#E5EAE8] rounded-lg p-5">
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck className="w-4 h-4 text-[#126B68]" />
          <h2 className="text-sm font-semibold text-[#172B36]">Active Operator Profile & Security Context</h2>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <dt className="text-[#667781]">Full Name</dt>
            <dd className="font-semibold text-[#172B36] mt-0.5">{profile?.full_name || "—"}</dd>
          </div>
          <div>
            <dt className="text-[#667781]">Email</dt>
            <dd className="font-semibold text-[#172B36] mt-0.5">{profile?.email || "—"}</dd>
          </div>
          <div>
            <dt className="text-[#667781]">Assigned Persona Role</dt>
            <dd className="font-mono font-semibold text-[#126B68] mt-0.5">{profile?.role || "—"}</dd>
          </div>
          <div>
            <dt className="text-[#667781]">Facility Scope</dt>
            <dd className="font-mono text-[#172B36] mt-0.5">{profile?.facility_id ?? "Network-Wide Access"}</dd>
          </div>
        </dl>
      </div>

      {users.length > 0 && (
        <div className="bg-white border border-[#E5EAE8] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5EAE8]">
            <h2 className="text-sm font-semibold text-[#172B36]">Registered Platform Operators</h2>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F6] border-b border-[#E5EAE8] text-[#667781]">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE8]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-semibold">{u.full_name}</td>
                  <td className="px-4 py-3 text-[#667781]">{u.email}</td>
                  <td className="px-4 py-3 font-mono">{u.role}</td>
                  <td className="px-4 py-3">{u.is_active ? "Active" : "Disabled"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
