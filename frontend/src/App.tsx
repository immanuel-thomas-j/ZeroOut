import React, { Suspense, lazy, useEffect, useRef } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { ToastProvider } from "./contexts/ToastContext";
import { Layout } from "./components/Layout";
import { KpiGridSkeleton, Skeleton, TableSkeleton } from "./components/Skeleton";
import { LoginPage } from "./pages/LoginPage";

const CommandCentrePage = lazy(() =>
  import("./pages/CommandCentrePage").then((m) => ({ default: m.CommandCentrePage }))
);
const NetworkIntelligencePage = lazy(() =>
  import("./pages/NetworkIntelligencePage").then((m) => ({ default: m.NetworkIntelligencePage }))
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
const AssistantPage = lazy(() =>
  import("./pages/AssistantPage").then((m) => ({ default: m.AssistantPage }))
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
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);

const RouteFallback: React.FC = () => (
  <div className="space-y-5">
    <KpiGridSkeleton count={4} />
    <TableSkeleton rows={5} cols={5} />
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

  // Reset URL to "/" on sign-out or fresh sign-in
  useEffect(() => {
    if (loading) return;
    if (!session) {
      hadSessionRef.current = false;
      if (location.pathname !== "/") {
        navigate("/", { replace: true });
      }
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    } else if (!hadSessionRef.current) {
      hadSessionRef.current = true;
      if (location.pathname !== "/") {
        navigate("/", { replace: true });
      }
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    }
  }, [session, loading, location.pathname, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F8F7] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-[#DFEAE7] rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Skeleton className="w-9 h-9 rounded-[10px]" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
          </div>
          <Skeleton className="h-10 w-full rounded-[10px]" />
          <Skeleton className="h-10 w-full rounded-[10px]" />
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
        <Route element={<Layout />}>
          <Route path="/" element={<CommandCentrePage />} />
          <Route path="/network-intelligence" element={<NetworkIntelligencePage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/predictions" element={<PredictionsPage />} />
          <Route path="/expiry" element={<ExpiryPage />} />
          <Route path="/redistribution" element={<RedistributionPage />} />
          <Route path="/procurement" element={<ProcurementPage />} />
          <Route path="/assistant" element={<AssistantPage />} />
          <Route path="/simulator" element={<SimulatorPage />} />
          <Route path="/map" element={<NetworkMapPage />} />
          <Route path="/cold-chain" element={<ColdChainPage />} />
          <Route path="/receiving" element={<ReceivingPage />} />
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
      <ToastProvider>
        <AuthProvider>
          <ProtectedRoutes />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
};

export default App;
