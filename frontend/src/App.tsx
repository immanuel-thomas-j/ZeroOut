import React, { Suspense, lazy, useEffect, useRef } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { AccessibilityProvider } from "./contexts/AccessibilityContext";
import { ToastProvider } from "./contexts/ToastContext";
import { Layout } from "./components/Layout";
import { ColdStartLoadingBanner, KpiGridSkeleton, TableSkeleton } from "./components/Skeleton";
import { LoginPage } from "./pages/LoginPage";

const CommandCentrePage = lazy(() =>
  import("./pages/CommandCentrePage").then((m) => ({ default: m.CommandCentrePage }))
);
const NetworkIntelligencePage = lazy(() =>
  import("./pages/NetworkIntelligencePage").then((m) => ({ default: m.NetworkIntelligencePage }))
);
const SustainabilityPage = lazy(() =>
  import("./pages/SustainabilityPage").then((m) => ({ default: m.SustainabilityPage }))
);
const InventoryPage = lazy(() =>
  import("./pages/InventoryPage").then((m) => ({ default: m.InventoryPage }))
);
const PredictionsPage = lazy(() =>
  import("./pages/PredictionsPage").then((m) => ({ default: m.PredictionsPage }))
);
const ExpiryPage = lazy(() =>
  import("./pages/ExpiryPage").then((m) => ({ default: m.ExpiryPage }))
);
const RedistributionPage = lazy(() =>
  import("./pages/RedistributionPage").then((m) => ({ default: m.RedistributionPage }))
);
const ProcurementPage = lazy(() =>
  import("./pages/ProcurementPage").then((m) => ({ default: m.ProcurementPage }))
);
const SimulatorPage = lazy(() =>
  import("./pages/SimulatorPage").then((m) => ({ default: m.SimulatorPage }))
);
const NetworkMapPage = lazy(() =>
  import("./pages/NetworkMapPage").then((m) => ({ default: m.NetworkMapPage }))
);
const FacilitiesPage = lazy(() =>
  import("./pages/FacilitiesPage").then((m) => ({ default: m.FacilitiesPage }))
);
const ColdChainPage = lazy(() =>
  import("./pages/ColdChainPage").then((m) => ({ default: m.ColdChainPage }))
);
const ReceivingPage = lazy(() =>
  import("./pages/ReceivingPage").then((m) => ({ default: m.ReceivingPage }))
);
const ImportDataPage = lazy(() =>
  import("./pages/ImportDataPage").then((m) => ({ default: m.ImportDataPage }))
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);

const RouteFallback: React.FC = () => (
  <div className="min-h-screen bg-[#F5F8F7] p-4 sm:p-6">
    <div className="max-w-[1440px] mx-auto space-y-5">
      <div className="flex items-center gap-3 bg-white border border-[#DFEAE7] rounded-xl px-4 py-3">
        <img src="/favicon.svg" alt="ZeroOut" className="w-8 h-8 rounded-lg shrink-0" />
        <div className="min-w-0">
          <div className="text-sm font-bold text-[#123047]">ZeroOut</div>
          <div className="text-[11px] text-[#526B79]">Loading clinical workspace...</div>
        </div>
      </div>
      <ColdStartLoadingBanner label="Loading module..." />
      <KpiGridSkeleton count={4} />
      <TableSkeleton rows={5} cols={5} />
    </div>
  </div>
);

const ProtectedRoutes: React.FC = () => {
  const { session, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const hadSessionRef = useRef<boolean>(false);

  // Scroll to top cleanly on every route navigation
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname]);

  // Reset URL to "/" only when unauthenticated / signed out; preserve deep links when signed in
  useEffect(() => {
    if (loading) return;
    if (!session) {
      hadSessionRef.current = false;
      if (location.pathname !== "/") {
        navigate("/", { replace: true });
      }
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    } else {
      hadSessionRef.current = true;
    }
  }, [session, loading, location.pathname, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F8F7] flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-[#DFEAE7] rounded-2xl p-6 shadow-sm space-y-5 text-center">
          <div className="flex flex-col items-center gap-3">
            <img src="/favicon.svg" alt="ZeroOut" className="w-11 h-11 rounded-xl shadow-xs ring-1 ring-[#DFEAE7]" />
            <div>
              <div className="text-base font-bold text-[#123047]">ZeroOut</div>
              <div className="text-xs text-[#526B79]">Clinical Supply Intelligence</div>
            </div>
          </div>
          <div className="flex items-center justify-center gap-2.5 py-2 px-3 rounded-xl bg-[#F5F8F7] border border-[#DFEAE7]">
            <span className="w-4 h-4 rounded-full border-2 border-[#087E78] border-t-transparent animate-spin shrink-0" />
            <span className="text-xs font-medium text-[#123047]">Restoring session...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return <LoginPage />;
  }

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/home" element={<LoginPage />} />
        <Route element={<Layout />}>
          <Route path="/" element={<CommandCentrePage />} />
          <Route path="/network-intelligence" element={<NetworkIntelligencePage />} />
          <Route path="/sustainability" element={<SustainabilityPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/predictions" element={<PredictionsPage />} />
          <Route path="/expiry" element={<ExpiryPage />} />
          <Route path="/redistribution" element={<RedistributionPage />} />
          <Route path="/procurement" element={<ProcurementPage />} />
          <Route path="/simulator" element={<SimulatorPage />} />
          <Route path="/map" element={<NetworkMapPage />} />
          <Route path="/cold-chain" element={<ColdChainPage />} />
          <Route path="/receiving" element={<ReceivingPage />} />
          <Route path="/import" element={<ImportDataPage />} />
          <Route path="/facilities" element={<FacilitiesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AccessibilityProvider>
        <ToastProvider>
          <AuthProvider>
            <ProtectedRoutes />
          </AuthProvider>
        </ToastProvider>
      </AccessibilityProvider>
    </BrowserRouter>
  );
};

export default App;
