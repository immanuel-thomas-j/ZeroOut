import React, { useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";

interface ServiceStatusStateProps {
  title?: string;
  message: string;
  onRetry: () => Promise<void> | void;
}

export const ServiceStatusState: React.FC<ServiceStatusStateProps> = ({
  title = "Intelligence Server Unreachable",
  message,
  onRetry,
}) => {
  const [retrying, setRetrying] = useState(false);

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="bg-white border border-[#DFEAE7] rounded-2xl p-8 max-w-xl mx-auto my-6 text-center shadow-[0_4px_16px_rgba(18,48,71,0.05)] space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-[#FDF3E3] border border-[#F2DFBE] text-[#B87A1E] flex items-center justify-center mx-auto">
        <WifiOff className="w-5 h-5" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-base font-bold text-[#123047]">{title}</h2>
        <p className="text-xs text-[#526B79] leading-relaxed max-w-md mx-auto">{message}</p>
      </div>
      <div className="pt-1 flex justify-center">
        <button
          type="button"
          disabled={retrying}
          onClick={handleRetry}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#087E78] text-white text-xs font-semibold rounded-[10px] hover:bg-[#066863] disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${retrying ? "animate-spin" : ""}`} />
          {retrying ? "Reconnecting..." : "Retry Connection"}
        </button>
      </div>
    </div>
  );
};
