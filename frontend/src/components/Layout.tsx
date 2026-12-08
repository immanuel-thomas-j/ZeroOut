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
  GitBranch,
  LogOut,
  MapPin,
  Menu,
  MessageSquareText,
  Package,
  ScanBarcode,
  Settings,
  ShoppingCart,
  Sliders,
  ThermometerSnowflake,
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
  { to: "/network-intelligence", label: "Network Intelligence", icon: GitBranch },
  { to: "/inventory", label: "Multi-Facility Inventory", icon: Package },
  { to: "/predictions", label: "Stockout Intelligence", icon: AlertTriangle },
  { to: "/expiry", label: "Expiry & FEFO", icon: Clock },
  { to: "/redistribution", label: "Smart Redistribution", icon: ArrowLeftRight },
  { to: "/procurement", label: "Procurement Plan", icon: ShoppingCart },
  { to: "/assistant", label: "Decision Briefing", icon: MessageSquareText },
  { to: "/simulator", label: "What-If Simulator", icon: Sliders },
  { to: "/map", label: "Facility Network Map", icon: MapPin },
  { to: "/cold-chain", label: "Cold-Chain Monitor", icon: ThermometerSnowflake },
  { to: "/receiving", label: "Dock Receiving (GS1)", icon: ScanBarcode },
  { to: "/facilities", label: "Facilities", icon: Building2 },
  { to: "/settings", label: "Settings & Users", icon: Settings },
];

const ROUTE_TITLES: Record<string, string> = {
  "/": "Operations Command Centre",
  "/network-intelligence": "Network Intelligence Engine",
  "/inventory": "Multi-Facility Inventory",
  "/predictions": "Predictive Stockout Intelligence",
  "/expiry": "Expiry Intelligence (FEFO)",
  "/redistribution": "Smart Redistribution Engine",
  "/procurement": "Intelligent Procurement",
  "/assistant": "Decision Briefing",
  "/simulator": "What-If Supply Chain Simulator",
  "/map": "Facility Network Map",
  "/cold-chain": "Cold-Chain Excursion Monitor",
  "/receiving": "GS1 / EAN-13 Dock Receiving",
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
    <div className="flex flex-col h-full bg-white border-r border-[#DFEAE7]">
      <div className="px-5 py-5 border-b border-[#DFEAE7]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-[10px] bg-[#123047] flex items-center justify-center text-white shadow-2xs">
            <ClipboardList className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-[#123047]">ZeroOut</div>
            <div className="text-[11px] font-medium text-[#087E78]">Clinical Supply Intelligence</div>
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
              `flex items-center gap-3 px-3 py-2 rounded-[10px] text-[13px] font-medium transition-all duration-150 ${
                isActive
                  ? "bg-[#E7F4F1] text-[#087E78] font-semibold shadow-2xs"
                  : "text-[#526B79] hover:bg-[#F5F8F7] hover:text-[#123047]"
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-[#DFEAE7] bg-[#F5F8F7]/70">
        <div className="text-xs font-semibold text-[#123047] truncate">
          {profile?.full_name || profile?.email || "Authenticated User"}
        </div>
        <div className="text-[11px] text-[#526B79] truncate mt-0.5">{roleLabel}</div>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#123047] bg-white border border-[#DFEAE7] rounded-[10px] hover:border-[#F2CACA] hover:bg-[#FBECEC]/60 hover:text-[#B93838] transition-all duration-150 disabled:opacity-60"
        >
          <LogOut className={`w-3.5 h-3.5 ${signingOut ? "animate-spin" : ""}`} />
          {signingOut ? "Signing out..." : "Sign Out"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F5F8F7] text-[#123047] overflow-x-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#123047] focus:text-white focus:rounded-lg focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>
      <aside className="hidden lg:block lg:fixed lg:inset-y-0 lg:left-0 w-64 z-40">
        {SidebarContent}
      </aside>

      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div className="w-64 h-full">{SidebarContent}</div>
          <div
            className="flex-1 bg-[#123047]/25"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="absolute top-4 right-4 p-2 rounded-[10px] bg-white text-[#123047] border border-[#DFEAE7]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-[#DFEAE7] px-4 sm:px-6 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              className="lg:hidden p-1.5 rounded-[10px] border border-[#DFEAE7] text-[#123047]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <div className="text-[11px] font-medium text-[#526B79] uppercase tracking-wider">
                ZeroOut / {currentTitle}
              </div>
              <h1 className="text-lg font-bold text-[#123047] leading-tight">{currentTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#E7F4F1] text-[#087E78] text-xs font-semibold border border-[#C5E4DD]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#087E78]" />
              Simulated Clinical Dataset
            </span>
            <NavLink
              to="/predictions"
              className="relative p-2 rounded-[10px] border border-[#DFEAE7] bg-white hover:bg-[#F5F8F7] text-[#123047] transition-colors"
              aria-label="Active stockout and expiry alerts"
            >
              <Bell className="w-4 h-4" />
              {unreadAlerts > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 text-[10px] font-bold bg-[#B93838] text-white rounded-full leading-none">
                  {unreadAlerts}
                </span>
              )}
            </NavLink>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto focus:outline-none">
          <div key={location.pathname} className="animate-page-enter">
            <Outlet />
          </div>
        </main>

        <footer className="border-t border-[#DFEAE7] bg-white/80 px-4 sm:px-6 py-3">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#526B79]">
            <div>
              <span className="font-bold text-[#123047]">ZeroOut</span> · Predict. Prevent. Redistribute.
            </div>
            <div>
              Active Role: <span className="font-semibold text-[#123047]">{roleLabel}</span> · Simulated Clinical Dataset
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
};
