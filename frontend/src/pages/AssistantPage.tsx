import React, { useEffect, useState } from "react";
import { Languages, Mic, MicOff, Send, Sparkles, Volume2, VolumeX } from "lucide-react";
import { apiRequest } from "../lib/api";
import { Skeleton } from "../components/Skeleton";
import { CustomSelect } from "../components/CustomSelect";
import { MarkdownAnswer } from "../components/MarkdownAnswer";
import {
  INDIAN_LANGUAGES,
  type IndianLanguageCode,
  useAccessibility,
} from "../contexts/AccessibilityContext";

interface AssistantResponse {
  answer: string;
  mode: string;
  language?: string;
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
  const { settings, currentLanguage, setLanguage, t } = useAccessibility();
  const [question, setQuestion] = useState(SUGGESTED_PROMPTS[0]);
  const [response, setResponse] = useState<AssistantResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const ask = async (q: string) => {
    setLoading(true);
    setError(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }
    try {
      const res = await apiRequest<AssistantResponse>("/assistant/query", {
        method: "POST",
        body: JSON.stringify({ question: q, language: settings.language }),
      });
      setResponse(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch decision briefing.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (question.trim()) ask(question);
  };

  const toggleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !response?.answer) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(response.answer.replace(/[*#`]/g, ""));
    utterance.lang = currentLanguage.speechLocale;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const startVoiceInput = () => {
    if (typeof window === "undefined") return;
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("Voice input is not supported in this browser.");
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang = currentLanguage.speechLocale;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);
    recognition.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setQuestion(transcript);
      }
      setListening(false);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white border border-[#DFEAE7] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#E7F4F1] border border-[#BFDCD5] flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-[#087E78]" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#123047]">
                {t("assistant.title", "AI Decision Briefing Assistant")}
              </h2>
              <p className="text-xs text-[#526B79]">
                {t(
                  "assistant.subtitle",
                  "Ask grounded supply-chain questions in any major Indian language."
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <CustomSelect<IndianLanguageCode>
              value={settings.language}
              onChange={setLanguage}
              options={INDIAN_LANGUAGES.map((lang) => ({
                value: lang.code,
                label: lang.nativeName,
                sublabel: lang.name,
              }))}
              ariaLabel="Response language"
              menuAlign="right"
              className="w-48"
              icon={<Languages className="w-3.5 h-3.5 text-[#087E78] shrink-0" />}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {SUGGESTED_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setQuestion(p);
                ask(p);
              }}
              className="px-3 py-1.5 bg-[#F5F8F7] hover:bg-[#E7F4F1] border border-[#DFEAE7] rounded-lg text-xs text-[#123047] transition-colors text-left"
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
            placeholder="Ask about stockouts, expiry risks, transfers, or procurement..."
            aria-label="Decision briefing question"
            className="flex-1 px-3.5 py-2.5 bg-[#F5F8F7] border border-[#DFEAE7] rounded-lg text-sm text-[#123047] focus:outline-none focus:border-[#087E78]"
          />
          <button
            type="button"
            onClick={startVoiceInput}
            aria-label={listening ? t("assistant.listening", "Listening...") : t("assistant.voiceInput", "Voice Input")}
            title={listening ? t("assistant.listening", "Listening...") : t("assistant.voiceInput", "Voice Input")}
            className={`px-3 py-2.5 rounded-lg border text-sm font-semibold inline-flex items-center gap-1.5 ${
              listening
                ? "bg-[#FBECEC] border-[#F2CACA] text-[#B93838]"
                : "bg-[#F5F8F7] border-[#DFEAE7] text-[#123047] hover:bg-[#E7F4F1]"
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-[#087E78]" />}
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2.5 bg-[#087E78] hover:bg-[#066963] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            {t("assistant.ask", "Ask")}
          </button>
        </form>

        {error && (
          <div role="alert" className="p-3 rounded-lg bg-[#FBECEC] border border-[#F2CACA] text-xs text-[#B93838]">
            {error}
          </div>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-5 space-y-3">
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-11/12" />
          <Skeleton className="h-3.5 w-4/5" />
        </div>
      ) : response && (
        <div className="bg-white border border-[#DFEAE7] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFEAE7] pb-3">
            <span className="text-xs font-semibold text-[#087E78] uppercase tracking-wider">
              Supply-Chain Decision Briefing ({currentLanguage.nativeName})
            </span>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#526B79]">
              <span>Critical: {response.evidence.critical_count}</span>
              <span>Proposals: {response.evidence.proposals_count}</span>
              <span>Wastage Batches: {response.evidence.near_expiry_wastage_batches}</span>
              {typeof window !== "undefined" && "speechSynthesis" in window && (
                <button
                  type="button"
                  onClick={toggleSpeak}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DFEAE7] bg-[#F5F8F7] hover:bg-[#E7F4F1] text-[#123047] font-semibold"
                >
                  {speaking ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5 text-[#B93838]" />
                      {t("assistant.stopSpeak", "Stop Reading")}
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-[#087E78]" />
                      {t("assistant.speak", "Read Aloud")}
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
          <MarkdownAnswer content={response.answer} />
        </div>
      )}
    </div>
  );
};
