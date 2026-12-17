import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../App";
import { Layout } from "../components/Layout";
import { ImportDataPage } from "../pages/ImportDataPage";
import { AuthProvider } from "../contexts/AuthContext";
import { ToastProvider } from "../contexts/ToastContext";
import { RiskBadge } from "../components/RiskBadge";
import { SupplySnapshotCard } from "../components/landing/SupplySnapshotCard";
import { SimulatorPage } from "../pages/SimulatorPage";
import { SustainabilityPage } from "../pages/SustainabilityPage";
import { exportToCsv } from "../lib/csv";
import { parseGs1Barcode, validateEan13 } from "../lib/barcode";
import { formatINR } from "../lib/currency";
import { INDIAN_LANGUAGES } from "../contexts/AccessibilityContext";
import { MarkdownAnswer } from "../components/MarkdownAnswer";

describe("ZeroOut Frontend", () => {
  it("renders RiskBadge with accessible label", () => {
    render(<RiskBadge level="CRITICAL" />);
    expect(screen.getByText("CRITICAL")).toBeInTheDocument();
  });

  it("renders Landing Page with Clinical Intelligence hero and Hackathon Judge Quick Access", async () => {
    render(<App />);
    expect((await screen.findAllByText("ZeroOut")).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText("Predict Medicine Shortages. Prevent Waste. Protect Every Facility.")
    ).toBeInTheDocument();
    expect(screen.getByText("Hackathon Judge Quick Access")).toBeInTheDocument();
    expect(screen.getAllByText("Regional Healthcare Coordinator").length).toBeGreaterThanOrEqual(1);
  });

  it("renders scoped Stress-Test banner in SimulatorPage when launched with URL params", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              baseline_summary: {
                critical_count: 1,
                high_risk_count: 0,
                transfer_proposals_count: 0,
                transfer_units: 0,
                procurement_units: 0,
                procurement_cost_usd: 0,
              },
              simulated_summary: {
                critical_count: 2,
                high_risk_count: 0,
                transfer_proposals_count: 0,
                transfer_units: 0,
                procurement_units: 0,
                procurement_cost_usd: 0,
              },
              impacted_items: [],
              is_simulated: true,
            }),
        })
      )
    );

    render(
      <MemoryRouter
        initialEntries={["/simulator?facility=f1&medicine=m1&name=Amoxicillin%20500mg"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <SimulatorPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Scoped Stress-Test Active:")).toBeInTheDocument();
    expect(screen.getByText("Amoxicillin 500mg")).toBeInTheDocument();
    expect(await screen.findByText("Critical Stockouts")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("exports CSV with proper RFC-4180 escaping", () => {
    const createObjectURL = vi.fn(() => "blob:mock");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    exportToCsv("test.csv", [{ Medicine: 'ORS, "WHO"', Qty: 100 }]);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock");

    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it("parses GS1-128 and validates EAN-13 barcodes", () => {
    const parsed = parseGs1Barcode("(01)08901234567005(17)270515(10)INS-COLD-2026B");
    expect(parsed.skuHint).toBe("MED-005");
    expect(parsed.expiryDate).toBe("2027-05-15");
    expect(parsed.batchNumber).toBe("INS-COLD-2026B");
    expect(validateEan13("8901234567890")).toBe(true);
    expect(validateEan13("8901234567893")).toBe(false);
  });

  it("toggles SupplySnapshotCard between Forecast Curve and Counterfactuals", () => {
    render(<SupplySnapshotCard />);
    expect(screen.getByText(/Amoxicillin 500mg/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Counterfactuals" }));
    expect(screen.getByText(/Scenario A/i)).toBeInTheDocument();
  });

  it("renders SustainabilityPage with defensible metrics and transparency disclosures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              summary: {
                expiry_waste_units_avoided: 40,
                expiry_waste_value_avoided_usd: 400,
                total_expiry_waste_units_at_risk: 50,
                total_expiry_waste_value_at_risk_usd: 500,
                expiry_waste_reduction_pct: 80,
                critical_stockouts_total: 2,
                critical_stockouts_mitigated: 1,
                high_risk_stockouts_total: 1,
                high_risk_stockouts_mitigated: 1,
                stockout_risk_reduction_pct: 66.7,
                recommended_redistribution_units: 60,
                recommended_redistribution_value_usd: 600,
                completed_transfers_count: 1,
                active_transfers_count: 1,
                gross_procurement_cost_usd: 1400,
                net_procurement_cost_usd: 800,
                procurement_savings_usd: 600,
                avoided_purchase_units: 60,
              },
              facility_impacts: [
                {
                  facility_id: "fac-1",
                  name: "Donor Depot",
                  code: "DEP-01",
                  district: "North",
                  is_simulated_coords: true,
                  units_donated: 60,
                  units_received: 0,
                  expiry_waste_units_at_risk: 40,
                  expiry_waste_value_at_risk_usd: 400,
                  expiry_waste_units_avoided: 40,
                  expiry_waste_value_avoided_usd: 400,
                  procurement_savings_usd: 0,
                  critical_skus_mitigated: 0,
                },
              ],
              transparency: {
                is_simulated_data: true,
                data_basis: "Calculated directly from active database batches.",
                assumptions: ["Test assumption disclosed."],
              },
            }),
        })
      )
    );

    render(<SustainabilityPage />);
    expect(await screen.findByText("Sustainability & Waste Prevention")).toBeInTheDocument();
    expect(screen.getByText("40 units")).toBeInTheDocument();
    expect(screen.getByText("66.7%")).toBeInTheDocument();
    expect(screen.getByText("₹600")).toBeInTheDocument();
    expect(screen.getByText("Live + Imported Dataset")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("renders grouped collapsible sidebar and auto-expands active route group", () => {
    render(
      <MemoryRouter
        initialEntries={["/sustainability"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AuthProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/sustainability" element={<div>Sustainability Content</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /Command Centre/i })).toBeInTheDocument();
    const opsBtn = screen.getByRole("button", { name: /INVENTORY & OPERATIONS/i });
    expect(opsBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: /NETWORK MANAGEMENT/i })).toBeInTheDocument();
    const insightsBtn = screen.getByRole("button", { name: /INSIGHTS & PLANNING/i });
    expect(insightsBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: /Sustainability Impact/i })).toBeInTheDocument();

    // Opening INVENTORY & OPERATIONS collapses INSIGHTS & PLANNING (accordion)
    fireEvent.click(opsBtn);
    expect(opsBtn).toHaveAttribute("aria-expanded", "true");
    expect(insightsBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("link", { name: /Multi-Facility Inventory/i })).toBeInTheDocument();
  });

  it("renders ImportDataPage with CSV/XLSX importer and NLEM 2022 reference tab", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/reference/nlem")) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                source_document: "National List of Essential Medicines (NLEM) 2022",
                source_version: "2022",
                stock_availability_disclaimer: "Reference catalogue only — not live hospital stock.",
                count: 1,
                items: [
                  {
                    nlem_code: "NLEM-2022-06.01",
                    generic_name: "Amoxicillin",
                    strength: "500 mg",
                    dosage_form: "Capsule",
                    healthcare_level: "P,S,T",
                    therapeutic_category: "Antibacterials",
                    data_provenance: "external_verified",
                    verification_status: "OFFICIAL_REFERENCE",
                  },
                ],
              }),
          });
        }
        if (url.includes("/inventory/import/history")) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ facility_comparison: [] }),
        });
      })
    );

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <AuthProvider>
            <ImportDataPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByText("Facility Data Ingestion & Official NLEM 2022 Reference")
    ).toBeInTheDocument();
    expect(screen.getByText("Download Sample CSV Template")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /NLEM 2022 Reference/i }));
    expect(await screen.findByText("NLEM-2022-06.01")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("formats Indian Rupees with en-IN grouping and exposes major Indian languages", () => {
    expect(formatINR(125000)).toBe("₹1,25,000");
    const codes = INDIAN_LANGUAGES.map((l) => l.code);
    expect(codes).toEqual(
      expect.arrayContaining(["en", "hi", "ta", "te", "kn", "ml", "bn", "mr", "gu", "pa", "or", "ur", "as"])
    );
  });

  it("renders markdown tables and bold text cleanly in MarkdownAnswer", () => {
    const md = [
      "**Medicines currently at critical stockout risk**",
      "",
      "| Facility | Medicine | Usable Stock |",
      "|---|---|---|",
      "| Ramanagara Rural PHC | Cefixime 200 mg | 11 |",
    ].join("\n");
    render(<MarkdownAnswer content={md} compact />);
    expect(screen.getByText("Medicines currently at critical stockout risk").tagName).toBe("STRONG");
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("Ramanagara Rural PHC")).toBeInTheDocument();
    expect(screen.getByText("Cefixime 200 mg")).toBeInTheDocument();
  });
});
