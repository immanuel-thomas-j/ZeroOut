import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/LoginPage";
import { CommandCentrePage } from "./pages/CommandCentrePage";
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
      <div className="min-h-screen bg-[#F7F8F6] flex items-center justify-center text-sm text-[#667781]">
        Initializing MEDIPULSE AI session...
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
    <BrowserRouter>
      <AuthProvider>
        <ProtectedRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
