import React from "react";
import type { RiskLevel } from "../types/domain";

const STYLES: Record<string, string> = {
  CRITICAL: "bg-[#FBECEC] text-[#B93838] border-[#F2CACA]",
  EXPIRED: "bg-[#FBECEC] text-[#B93838] border-[#F2CACA]",
  CRITICAL_EXPIRY: "bg-[#FBECEC] text-[#B93838] border-[#F2CACA]",
  HIGH: "bg-[#FDF3E3] text-[#9E6B1E] border-[#F2DFBE]",
  NEAR_EXPIRY: "bg-[#FDF3E3] text-[#9E6B1E] border-[#F2DFBE]",
  AT_RISK: "bg-[#FDF3E3] text-[#9E6B1E] border-[#F2DFBE]",
  MEDIUM: "bg-[#EAF1F8] text-[#2B649A] border-[#CADCEE]",
  LOW: "bg-[#E7F4F1] text-[#087E78] border-[#C5E4DD]",
  SAFE: "bg-[#E7F4F1] text-[#087E78] border-[#C5E4DD]",
  HEALTHY: "bg-[#E7F4F1] text-[#087E78] border-[#C5E4DD]",
  OVERSTOCK: "bg-[#EEF3F2] text-[#526B79] border-[#D9E3E1]",
};

export const RiskBadge: React.FC<{ level: RiskLevel | string; label?: string }> = ({
  level,
  label,
}) => {
  const style = STYLES[level] ?? "bg-[#EEF3F2] text-[#526B79] border-[#DFEAE7]";
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${style}`}
    >
      {label ?? level.replace(/_/g, " ")}
    </span>
  );
};
