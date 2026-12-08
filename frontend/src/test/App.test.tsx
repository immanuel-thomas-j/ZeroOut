import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "../App";
import { RiskBadge } from "../components/RiskBadge";

describe("MEDIPULSE AI Frontend", () => {
  it("renders RiskBadge with accessible label", () => {
    render(<RiskBadge level="CRITICAL" />);
    expect(screen.getByText("CRITICAL")).toBeInTheDocument();
  });

  it("renders LoginPage with Supabase setup prompt when env is unconfigured", () => {
    render(<App />);
    expect(screen.getByText("MEDIPULSE AI")).toBeInTheDocument();
    expect(screen.getByText("Predict. Prevent. Redistribute.")).toBeInTheDocument();
    expect(screen.getByText("Supabase Configuration Required")).toBeInTheDocument();
  });
});
