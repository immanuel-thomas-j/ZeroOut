import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "../App";
import { RiskBadge } from "../components/RiskBadge";

describe("MEDIPULSE AI Frontend", () => {
  it("renders RiskBadge with accessible label", () => {
    render(<RiskBadge level="CRITICAL" />);
    expect(screen.getByText("CRITICAL")).toBeInTheDocument();
  });

  it("renders Landing Page with Clinical Intelligence hero and Hackathon Judge Quick Access", async () => {
    render(<App />);
    expect((await screen.findAllByText("MEDIPULSE AI")).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText("Preventing Essential Medicine Stockouts Before They Happen.")
    ).toBeInTheDocument();
    expect(screen.getByText("Hackathon Judge Quick Access")).toBeInTheDocument();
    expect(screen.getAllByText("Regional Healthcare Coordinator").length).toBeGreaterThanOrEqual(1);
  });
});
