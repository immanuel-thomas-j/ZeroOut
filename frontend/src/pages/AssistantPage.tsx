import React, { useState } from "react";
import { Send, Sparkles } from "lucide-react";
import { apiRequest } from "../lib/api";
import { Skeleton } from "../components/Skeleton";

interface AssistantResponse {
  answer: string;
  mode: string;
  evidence: {
    critical_count: number;
    high_risk_count: number;
    proposals_count: number;
    near_expiry_wastage_batches: number;
    procurement_items_count: number;
  };
}

const SUGGESTED_PROMPTS = [
  "Which medicines are at critical stockout risk right now and why?",
  "Which facilities can safely provide stock for redistribution without breaching safety stock?",
  "Which batches are likely to expire before local consumption?",
  "What supply-chain actions and purchase orders should we prioritise today?",
];

export const AssistantPage: React.FC = () => {
  const [question, setQuestion] = useState(SUGGESTED_PROMPTS[0]);
  const [response, setResponse] = useState<AssistantResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const ask = async (q: string) => {
    setLoading(true);
    try {
      const res = await apiRequest<AssistantResponse>("/assistant/query", {
        method: "POST",
        body: JSON.stringify({ question: q }),
      });
      setResponse(res);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (question.trim()) ask(question);
  };

  return (
    <div className="max-w-4xl space-y-5">
      <div className="bg-white border border-[#E5EAE8] rounded-lg p-5">
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="w-4 h-4 text-[#126B68]" />
          <h2 className="text-sm font-semibold text-[#172B36]">
            Contextual Supply-Chain Decision Assistant
          </h2>
        </div>
        <p className="text-xs text-[#667781] mb-4">
          All explanations are grounded strictly in deterministic backend calculations from live Supabase inventory, FEFO expiry, and redistribution constraints.
        </p>

        <div className="flex flex-wrap gap-2 mb-4">
          {SUGGESTED_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setQuestion(p);
                ask(p);
              }}
              className="text-left px-3.5 py-1.5 text-xs bg-[#F7F8F6] border border-[#E5EAE8] rounded-full hover:bg-[#E5F2EF] hover:text-[#126B68] transition-colors"
            >
              {p}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about stockout risks, feasible transfers, expiry wastage, or procurement..."
            className="flex-1 px-4 py-2 text-sm border border-[#E5EAE8] rounded-full focus:border-[#126B68] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#126B68] text-white text-xs font-semibold rounded-full hover:bg-[#0E5754] transition-colors disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {loading ? "Analysing..." : "Analyse"}
          </button>
        </form>
      </div>

      {loading ? (
        <div className="bg-white border border-[#E5EAE8] rounded-lg p-5 space-y-3">
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-11/12" />
          <Skeleton className="h-3.5 w-4/5" />
        </div>
      ) : response && (
        <div className="bg-white border border-[#E5EAE8] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5EAE8] pb-3">
            <span className="text-xs font-semibold text-[#126B68] uppercase tracking-wider">
              Grounded Decision Briefing ({response.mode})
            </span>
            <div className="flex gap-3 text-[11px] text-[#667781]">
              <span>Critical: {response.evidence.critical_count}</span>
              <span>Proposals: {response.evidence.proposals_count}</span>
              <span>Wastage Batches: {response.evidence.near_expiry_wastage_batches}</span>
            </div>
          </div>
          <div className="text-sm text-[#172B36] whitespace-pre-wrap leading-relaxed">
            {response.answer}
          </div>
        </div>
      )}
    </div>
  );
};
