import React from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  Building2,
  Clock,
  Package,
  Sliders,
} from "lucide-react";
import { SupplySnapshotCard } from "../components/landing/SupplySnapshotCard";
import { AuthPortalCard } from "../components/landing/AuthPortalCard";

const FEATURE_CARDS = [
  {
    title: "Predictive Stockout Engine",
    description:
      "Exponential smoothing forecasts, dynamic reorder points, and coverage horizons.",
    icon: Activity,
    iconWrap: "bg-[#E7F4F1] text-[#087E78] border-[#C5E4DD]",
  },
  {
    title: "Contextual FEFO Expiry",
    description:
      "Separates expected local consumption from true wastage risk to surface transfers.",
    icon: Clock,
    iconWrap: "bg-[#EAF1F8] text-[#2B649A] border-[#CADCEE]",
  },
  {
    title: "Smart Redistribution",
    description:
      "Constraint-verified inter-facility transfers that strictly protect donor safety stock.",
    icon: ArrowLeftRight,
    iconWrap: "bg-[#E7F5EE] text-[#157A4C] border-[#C3E6D3]",
  },
  {
    title: "What-If & Decision Briefing",
    description:
      "Non-mutating demand-surge stress testing paired with data-grounded briefings.",
    icon: Sliders,
    iconWrap: "bg-[#FDF3E3] text-[#B87A1E] border-[#F2DFBE]",
  },
];

export const LoginPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#F5F8F7] text-[#123047] flex flex-col">
      <header className="bg-white/95 backdrop-blur-xs border-b border-[#DFEAE7] px-6 py-3.5 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 group">
            <img
              src="/favicon.svg"
              alt="ZeroOut"
              className="w-9 h-9 rounded-[10px] shadow-2xs shrink-0"
            />
            <div>
              <div className="text-sm font-bold tracking-tight text-[#123047] group-hover:text-[#087E78] transition-colors">
                ZeroOut
              </div>
              <div className="text-[11px] font-medium text-[#087E78]">
                Clinical Intelligence. Predictive Operations.
              </div>
            </div>
          </Link>

          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#E7F4F1] text-[#087E78] text-xs font-semibold border border-[#C5E4DD]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#087E78]" />
            Clinical Supply Intelligence
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-white border border-[#DFEAE7] text-[#123047] text-xs font-semibold shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-[#087E78]" />
              ZeroOut · Predict. Prevent. Redistribute.
            </div>

            <h1 className="text-3xl sm:text-[38px] font-bold tracking-tight text-[#123047] leading-[1.15]">
              Predict Medicine Shortages. Prevent Waste. Protect Every Facility.
            </h1>

            <p className="text-base text-[#526B79] leading-relaxed max-w-2xl font-normal">
              Forecast demand, detect FEFO expiry risks, and execute safety-constrained
              inter-facility redistribution before stockouts occur—without creating secondary shortages.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <div className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-[#DFEAE7] rounded-xl shadow-[0_1px_2px_rgba(18,48,71,0.04)] whitespace-nowrap">
                <Building2 className="w-4 h-4 text-[#087E78] shrink-0" />
                <span className="text-sm font-bold text-[#123047]">4</span>
                <span className="text-xs font-medium text-[#526B79]">Connected Facilities</span>
              </div>
              <div className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-[#DFEAE7] rounded-xl shadow-[0_1px_2px_rgba(18,48,71,0.04)] whitespace-nowrap">
                <Package className="w-4 h-4 text-[#2B649A] shrink-0" />
                <span className="text-sm font-bold text-[#123047]">20</span>
                <span className="text-xs font-medium text-[#526B79]">NLEM-Aligned SKUs</span>
              </div>
              <div className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-[#DFEAE7] rounded-xl shadow-[0_1px_2px_rgba(18,48,71,0.04)] whitespace-nowrap">
                <Activity className="w-4 h-4 text-[#D69B43] shrink-0" />
                <span className="text-sm font-bold text-[#123047]">180d</span>
                <span className="text-xs font-medium text-[#526B79]">History &amp; CSV Import</span>
              </div>
            </div>
          </div>

          <SupplySnapshotCard />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {FEATURE_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="bg-white border border-[#DFEAE7] rounded-xl p-3.5 shadow-[0_1px_2px_rgba(18,48,71,0.04)] hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(18,48,71,0.06)] transition-all duration-150 flex items-start gap-3"
                >
                  <div
                    className={`w-8 h-8 rounded-[10px] border flex items-center justify-center shrink-0 ${card.iconWrap}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <h2 className="text-[13px] font-bold text-[#123047]">{card.title}</h2>
                    <p className="text-xs text-[#526B79] leading-snug">{card.description}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white border border-[#DFEAE7] rounded-xl px-4 py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-[#526B79]">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-md bg-[#E7F4F1] text-[#087E78] font-bold inline-flex items-center justify-center text-[11px] shrink-0">
                1
              </span>
              <span className="font-semibold text-[#123047]">Forecast</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-md bg-[#FDF3E3] text-[#9E6B1E] font-bold inline-flex items-center justify-center text-[11px] shrink-0">
                2
              </span>
              <span className="font-semibold text-[#123047]">FEFO risk detection</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-md bg-[#EAF1F8] text-[#2B649A] font-bold inline-flex items-center justify-center text-[11px] shrink-0">
                3
              </span>
              <span className="font-semibold text-[#123047]">Safety redistribution</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-md bg-[#E7F5EE] text-[#157A4C] font-bold inline-flex items-center justify-center text-[11px] shrink-0">
                4
              </span>
              <span className="font-semibold text-[#123047]">Netted procurement</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 lg:sticky lg:top-20">
          <AuthPortalCard />
        </div>
      </main>

      <footer className="bg-white border-t border-[#DFEAE7] px-6 py-4 mt-8">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-[#526B79]">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#123047]">ZeroOut</span>
            <span>·</span>
            <span>Clinical Intelligence. Predictive Operations.</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span>Last-Mile Essential Medicine Supply-Chain Platform</span>
            <span className="px-2 py-0.5 rounded bg-[#F5F8F7] border border-[#DFEAE7] text-[11px] font-medium">
              NLEM 2022 + CSV Ingestion · 2026
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
