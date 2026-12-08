import React from "react";
import type { RiskLevel } from "../types/domain";

const STYLES: Record<string, string> = {
  CRITICAL: "bg-[#FBEAEA] text-[#C64C4C] border-[#F0CACA]",
  EXPIRED: "bg-[#FBEAEA] text-[#C64C4C] border-[#F0CACA]",
  CRITICAL_EXPIRY: "bg-[#FBEAEA] text-[#C64C4C] border-[#F0CACA]",
  HIGH: "bg-[#FDF4E3] text-[#A87218] border-[#F3DFB6]",
  NEAR_EXPIRY: "bg-[#FDF4E3] text-[#A87218] border-[#F3DFB6]",
  AT_RISK: "bg-[#FDF4E3] text-[#A87218] border-[#F3DFB6]",
  MEDIUM: "bg-[#EAF0F8] text-[#3569A8] border-[#CBD9EC]",
  LOW: "bg-[#E5F2EF] text-[#126B68] border-[#C4E1DA]",
  SAFE: "bg-[#E5F2EF] text-[#126B68] border-[#C4E1DA]",
  HEALTHY: "bg-[#E5F2EF] text-[#126B68] border-[#C4E1DA]",
  OVERSTOCK: "bg-[#EEF2F1] text-[#667781] border-[#DCE3E0]",
};

export const RiskBadge: React.FC<{ level: RiskLevel | string; label?: string }> = ({
  level,
  label,
}) => {
  const style = STYLES[level] ?? "bg-[#EEF2F1] text-[#667781] border-[#E5EAE8]";
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${style}`}
    >
      {label ?? level.replace(/_/g, " ")}
    </span>
  );
};
