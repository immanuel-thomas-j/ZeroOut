import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Building2,
  ClipboardList,
  Clock,
  LogOut,
  MapPin,
  Menu,
  MessageSquareText,
  Package,
  Settings,
  ShoppingCart,
  Sliders,
  X,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Command Centre", icon: Activity },
  { to: "/inventory", label: "Multi-Facility Inventory", icon: Package },
  { to: "/predictions", label: "Stockout Intelligence", icon: AlertTriangle },
  { to: "/expiry", label: "Expiry & FEFO", icon: Clock },
  { to: "/redistribution", label: "Smart Redistribution", icon: ArrowLeftRight },
  { to: "/procurement", label: "Procurement Plan", icon: ShoppingCart },
  { to: "/assistant", label: "AI Decision Assistant", icon: MessageSquareText },
  { to: "/simulator", label: "What-If Simulator", icon: Sliders },
  { to: "/map", label: "Facility Network Map", icon: MapPin },
  { to: "/facilities", label: "Facilities", icon: Building2 },
  { to: "/settings", label: "Settings & Users", icon: Settings },
];

const ROUTE_TITLES: Record<string, string> = {
  "/": "Operations Command Centre",
  "/inventory": "Multi-Facility Inventory",
  "/predictions": "Predictive Stockout Intelligence",
  "/expiry": "Expiry Intelligence (FEFO)",
  "/redistribution": "Smart Redistribution Engine",
  "/procurement": "Intelligent Procurement",
  "/assistant": "AI Decision Assistant",
  "/simulator": "What-If Supply Chain Simulator",
  "/map": "Facility Network Map",
  "/facilities": "Facility Management",
  "/settings": "Settings & User Management",
};

export const Layout: React.FC = () => {
  const { profile, signOut } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadAlerts, setUnreadAlerts] = useState<number>(0);
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  useEffect(() => {
    if (!supabase) return;

    const loadAlertCount = async () => {
      if (!supabase) return;
      const { count } = await supabase
        .from("alerts")
        .select("id", { count: "exact", head: true })
        .eq("is_resolved", false);
      setUnreadAlerts(count ?? 0);
    };

    loadAlertCount();

    const channel = supabase
      .channel("alerts-realtime-badge")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "alerts" },
        () => {
          loadAlertCount();
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, []);

  const currentTitle = ROUTE_TITLES[location.pathname] ?? "Operations";
  const roleLabel =
    profile?.role === "regional_coordinator"
      ? "Regional Healthcare Coordinator"
      : profile?.role === "supply_admin"
        ? "Healthcare Supply Administrator"
        : "Hospital Inventory Manager";

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E5EAE8]">
      <div className="px-5 py-5 border-b border-[#E5EAE8]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-md bg-[#126B68] flex items-center justify-center text-white">
            <ClipboardList className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-[#172B36]">MEDIPULSE AI</div>
            <div className="text-[11px] font-medium text-[#667781]">Predict. Prevent. Redistribute.</div>
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2 rounded-full text-[13px] font-medium transition-all duration-150 active:scale-[0.98] ${
                isActive
                  ? "bg-[#E5F2EF] text-[#126B68] font-semibold shadow-2xs"
                  : "text-[#667781] hover:bg-[#F7F8F6] hover:text-[#172B36] hover:translate-x-0.5"
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-[#E5EAE8] bg-[#F7F8F6]/60">
        <div className="text-xs font-semibold text-[#172B36] truncate">
          {profile?.full_name || profile?.email || "Authenticated User"}
        </div>
        <div className="text-[11px] text-[#667781] truncate mt-0.5">{roleLabel}</div>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#172B36] bg-white border border-[#E5EAE8] rounded-full hover:border-[#F0CACA] hover:bg-[#FBEAEA]/60 hover:text-[#C64C4C] active:scale-[0.97] transition-all duration-150 disabled:opacity-60"
        >
          <LogOut className={`w-3.5 h-3.5 ${signingOut ? "animate-spin" : ""}`} />
          {signingOut ? "Signing out..." : "Sign Out"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8F6] text-[#172B36]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile sidebar drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{SidebarContent}</div>
          <div
            className="flex-1 bg-black/25"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="absolute top-4 right-4 p-2 rounded-md bg-white text-[#172B36]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-[#E5EAE8] px-4 sm:px-6 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 rounded-md border border-[#E5EAE8] text-[#172B36]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <div className="text-[11px] font-medium text-[#667781] uppercase tracking-wider">
                MEDIPULSE AI / {currentTitle}
              </div>
              <h1 className="text-lg font-semibold text-[#172B36] leading-tight">{currentTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E5F2EF] text-[#126B68] text-xs font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-[#126B68]" />
              Simulated Clinical Dataset
            </span>
            <NavLink
              to="/predictions"
              className="relative p-2 rounded-full border border-[#E5EAE8] bg-white hover:bg-[#F7F8F6] text-[#172B36] transition-colors"
              aria-label="Active stockout and expiry alerts"
            >
              <Bell className="w-4 h-4" />
              {unreadAlerts > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 text-[10px] font-bold bg-[#C64C4C] text-white rounded-full leading-none">
                  {unreadAlerts}
                </span>
              )}
            </NavLink>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          <div key={location.pathname} className="animate-page-enter">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};
