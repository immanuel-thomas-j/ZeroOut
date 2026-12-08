import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "../App";
import { RiskBadge } from "../components/RiskBadge";

describe("MEDIPULSE AI Frontend", () => {
  it("renders RiskBadge with accessible label", () => {
    render(<RiskBadge level="CRITICAL" />);
    expect(screen.getByText("CRITICAL")).toBeInTheDocument();
  });

  it("renders Landing Page with Hackathon Judge Quick Access personas", async () => {
    render(<App />);
    expect(await screen.findByText("MEDIPULSE AI")).toBeInTheDocument();
    expect(screen.getByText("Predict. Prevent. Redistribute.")).toBeInTheDocument();
    expect(screen.getByText("Hackathon Judge Quick Access")).toBeInTheDocument();
    expect(screen.getByText("Regional Healthcare Coordinator")).toBeInTheDocument();
  });
});
