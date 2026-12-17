import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Languages,
  Maximize2,
  MessageSquareText,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { apiRequest } from "../lib/api";
import { Skeleton } from "./Skeleton";
import { CustomSelect } from "./CustomSelect";
import { MarkdownAnswer } from "./MarkdownAnswer";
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

const QUICK_PROMPTS = [
  "Which medicines are at critical stockout risk right now?",
  "Which facilities can safely donate stock for redistribution?",
  "Which batches are likely to expire before local consumption?",
  "What purchase orders should we prioritise today?",
];

export const FloatingAssistantWidget: React.FC = () => {
  const { settings, currentLanguage, setLanguage, t } = useAccessibility();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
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

  const languageOptions = INDIAN_LANGUAGES.map((lang) => ({
    value: lang.code,
    label: lang.nativeName,
    sublabel: lang.name,
  }));

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }
    try {
      const res = await apiRequest<AssistantResponse>("/assistant/query", {
        method: "POST",
        body: JSON.stringify({ question: trimmed, language: settings.language }),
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
      if (transcript) setQuestion(transcript);
      setListening(false);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <section
          role="dialog"
          aria-label={t("assistant.title", "AI Decision Briefing Assistant")}
          className="w-[min(92vw,420px)] max-h-[78vh] flex flex-col bg-white border border-[#DFEAE7] rounded-2xl shadow-2xl overflow-hidden animate-page-enter"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-[#123047] text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">
                  {t("assistant.title", "AI Decision Briefing Assistant")}
                </div>
                <div className="text-[10px] text-white/80 truncate">
                  {currentLanguage.nativeName} · Grounded Supply Intelligence
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Link
                to="/assistant"
                onClick={() => setOpen(false)}
                title={t("assistant.fullView", "Full View")}
                aria-label={t("assistant.fullView", "Full View")}
                className="p-1.5 rounded-lg text-white/85 hover:text-white hover:bg-white/15 transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t("assistant.closeChat", "Close AI Assistant")}
                className="p-1.5 rounded-lg text-white/85 hover:text-white hover:bg-white/15 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Language bar */}
          <div className="px-4 py-2 bg-[#F5F8F7] border-b border-[#DFEAE7] flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#526B79]">
              {t("a11y.language", "Display & AI Language")}
            </span>
            <CustomSelect<IndianLanguageCode>
              value={settings.language}
              onChange={setLanguage}
              options={languageOptions}
              ariaLabel="Chatbot response language"
              menuAlign="right"
              className="w-44"
              buttonClassName="py-1.5 px-2.5 bg-white"
              icon={<Languages className="w-3.5 h-3.5 text-[#087E78] shrink-0" />}
            />
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setQuestion(p);
                    ask(p);
                  }}
                  className="px-2.5 py-1.5 bg-[#F5F8F7] hover:bg-[#E7F4F1] border border-[#DFEAE7] rounded-lg text-[11px] text-[#123047] transition-colors text-left"
                >
                  {p}
                </button>
              ))}
            </div>

            {error && (
              <div
                role="alert"
                className="p-2.5 rounded-lg bg-[#FBECEC] border border-[#F2CACA] text-xs text-[#B93838]"
              >
                {error}
              </div>
            )}

            {loading ? (
              <div className="bg-[#F5F8F7] border border-[#DFEAE7] rounded-xl p-3.5 space-y-2.5">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-11/12" />
                <Skeleton className="h-3 w-4/5" />
              </div>
            ) : response ? (
              <div className="bg-[#F5F8F7]/70 border border-[#DFEAE7] rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFEAE7] pb-2">
                  <div className="flex flex-wrap gap-2 text-[10px] font-semibold text-[#526B79]">
                    <span className="px-2 py-0.5 rounded-full bg-white border border-[#DFEAE7]">
                      Critical: {response.evidence.critical_count}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white border border-[#DFEAE7]">
                      Transfers: {response.evidence.proposals_count}
                    </span>
                  </div>
                  {typeof window !== "undefined" && "speechSynthesis" in window && (
                    <button
                      type="button"
                      onClick={toggleSpeak}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFEAE7] bg-white hover:bg-[#E7F4F1] text-[11px] font-semibold text-[#123047]"
                    >
                      {speaking ? (
                        <>
                          <VolumeX className="w-3 h-3 text-[#B93838]" />
                          {t("assistant.stopSpeak", "Stop Reading")}
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3 h-3 text-[#087E78]" />
                          {t("assistant.speak", "Read Aloud")}
                        </>
                      )}
                    </button>
                  )}
                </div>
                <MarkdownAnswer content={response.answer} compact />
              </div>
            ) : (
              <p className="text-xs text-[#526B79] leading-relaxed">
                {t(
                  "assistant.subtitle",
                  "Ask grounded supply-chain questions in any major Indian language."
                )}
              </p>
            )}
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="p-3 border-t border-[#DFEAE7] bg-white flex gap-1.5">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={t("assistant.placeholder", "Ask about stockouts, expiry, transfers, or POs...")}
              aria-label="Decision briefing question"
              className="flex-1 min-w-0 px-3 py-2 bg-[#F5F8F7] border border-[#DFEAE7] rounded-xl text-xs text-[#123047] focus:outline-none focus:border-[#087E78]"
            />
            <button
              type="button"
              onClick={startVoiceInput}
              aria-label={
                listening ? t("assistant.listening", "Listening...") : t("assistant.voiceInput", "Voice Input")
              }
              title={
                listening ? t("assistant.listening", "Listening...") : t("assistant.voiceInput", "Voice Input")
              }
              className={`px-2.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center ${
                listening
                  ? "bg-[#FBECEC] border-[#F2CACA] text-[#B93838]"
                  : "bg-[#F5F8F7] border-[#DFEAE7] text-[#123047] hover:bg-[#E7F4F1]"
              }`}
            >
              {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-[#087E78]" />}
            </button>
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="px-3.5 py-2 bg-[#087E78] hover:bg-[#066963] text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{t("assistant.ask", "Ask")}</span>
            </button>
          </form>
        </section>
      )}

      {/* Floating Rounded Corner Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={
          open
            ? t("assistant.closeChat", "Close AI Assistant")
            : t("assistant.openChat", "Open AI Assistant")
        }
        title={t("assistant.title", "AI Decision Briefing Assistant")}
        className="group relative w-14 h-14 rounded-full bg-[#087E78] hover:bg-[#066963] text-white shadow-xl hover:shadow-2xl flex items-center justify-center transition-all duration-200 ring-4 ring-white"
      >
        {open ? (
          <X className="w-6 h-6" />
        ) : (
          <>
            <MessageSquareText className="w-6 h-6 transition-transform duration-200 group-hover:scale-105" />
            <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#123047] border-2 border-white flex items-center justify-center">
              <Sparkles className="w-2 h-2 text-[#4CD4CB]" />
            </span>
          </>
        )}
      </button>
    </div>
  );
};
