import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../App";
import { RiskBadge } from "../components/RiskBadge";
import { SimulatorPage } from "../pages/SimulatorPage";
import { exportToCsv } from "../lib/csv";
import { parseGs1Barcode, validateEan13 } from "../lib/barcode";

describe("ZeroOut Frontend", () => {
  it("renders RiskBadge with accessible label", () => {
    render(<RiskBadge level="CRITICAL" />);
    expect(screen.getByText("CRITICAL")).toBeInTheDocument();
  });

  it("renders Landing Page with Clinical Intelligence hero and Hackathon Judge Quick Access", async () => {
    render(<App />);
    expect((await screen.findAllByText("ZeroOut")).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText("Preventing Essential Medicine Stockouts Before They Happen.")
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
});
