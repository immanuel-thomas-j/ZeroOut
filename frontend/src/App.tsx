import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { Layout } from "./components/Layout";
import { Skeleton } from "./components/Skeleton";
import { LoginPage } from "./pages/LoginPage";
import { CommandCentrePage } from "./pages/CommandCentrePage";
import { NetworkIntelligencePage } from "./pages/NetworkIntelligencePage";
import { InventoryPage } from "./pages/InventoryPage";
import { PredictionsPage } from "./pages/PredictionsPage";
import { ExpiryPage } from "./pages/ExpiryPage";
import { RedistributionPage } from "./pages/RedistributionPage";
import { ProcurementPage } from "./pages/ProcurementPage";
import { AssistantPage } from "./pages/AssistantPage";
import { SimulatorPage } from "./pages/SimulatorPage";
import { NetworkMapPage } from "./pages/NetworkMapPage";
import { FacilitiesPage } from "./pages/FacilitiesPage";
import { SettingsPage } from "./pages/SettingsPage";

const ProtectedRoutes: React.FC = () => {
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F8F6] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-[#E5EAE8] rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Skeleton className="w-9 h-9 rounded-full" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
          </div>
          <Skeleton className="h-10 w-full rounded-full" />
          <Skeleton className="h-10 w-full rounded-full" />
        </div>
      </div>
    );
  }

  if (!session) {
    return <LoginPage />;
  }

  return (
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
        <Route path="/facilities" element={<FacilitiesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <ProtectedRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
