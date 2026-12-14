import React, { useState } from "react";
import { Check, Copy, HelpCircle, SearchCheck, ShieldAlert } from "lucide-react";
import { kindAIController, type UnifiedKindScanOutput } from "../../ai/KindAIController";
import { useAppSession } from "../../context/AppSessionContext";
import { CloudAIConsentBanner, ProviderNoticeBanner } from "../AI/AIRouterNotice";

const EXAMPLE_MESSAGES = [
  {
    label: "Group chat reply",
    msg: "Sure, let's see if you actually finish your slides on time this week lol.",
    ctx: "School group chat before our science presentation",
  },
  {
    label: "Lunch table message",
    msg: "Don't sit with us today, we saved those seats for real friends.",
    ctx: "Direct text before lunch",
  },
  {
    label: "Supportive note",
    msg: "Your poster layout looks awesome! Want me to help double-check the spelling?",
    ctx: "Teammate reply",
  },
];

export function KindScanPage() {
  const { theme, logLocalGuestActivity } = useAppSession();
  const [text, setText] = useState("");
  const [contextText, setContextText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UnifiedKindScanOutput | null>(null);
  const [copied, setCopied] = useState(false);

  const isPink = theme === "pink-hero";
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";

  const handleAnalyse = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setError("Please type or paste a message first.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const output = await kindAIController.analyseMessage(trimmed, contextText);
      setResult(output);
      logLocalGuestActivity("KindScan", "Checked a message for tone and context", "kindscan_used");
    } catch {
      setError("KindBean is temporarily unavailable. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <h1 className="font-display text-2xl font-bold text-slate-900">KindScan</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
          Paste a message to explore how it might come across. Text messages miss facial expressions
          and voice tone, so KindScan also tells you when more context is needed.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {EXAMPLE_MESSAGES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => {
                setText(ex.msg);
                setContextText(ex.ctx);
                setError(null);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Try: {ex.label}
            </button>
          ))}
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="ks-input" className="block text-sm font-medium text-slate-800">
              Message to check
            </label>
            <textarea
              id="ks-input"
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste or type a message here..."
              className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="ks-context" className="block text-xs font-medium text-slate-600">
              Optional context (who sent it or what happened before)
            </label>
            <input
              id="ks-context"
              type="text"
              value={contextText}
              onChange={(e) => setContextText(e.target.value)}
              placeholder="Example: Inside joke with a friend, or a class group chat"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {error && (
          <p className="mt-3 text-xs font-medium text-rose-700">{error}</p>
        )}

        <div className="mt-5">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleAnalyse()}
            className={`inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${primaryBtn}`}
          >
            <SearchCheck className="h-4 w-4" />
            {loading ? "Analysing..." : "Analyse"}
          </button>
        </div>

        <CloudAIConsentBanner />
      </section>

      {result && (
        <section className="space-y-4">
          <ProviderNoticeBanner
            modeUsed={result.modeUsed}
            fallbackNotice={result.fallbackNotice}
          />
          {result.adultSupportBanner && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-950">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
                <div>
                  <h2 className="font-display font-bold">{result.adultSupportBanner.heading}</h2>
                  <p className="mt-1 leading-relaxed">{result.adultSupportBanner.message}</p>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">
                    {result.adultSupportBanner.resources.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <div className="text-xs font-medium text-slate-500">Tone Impression</div>
                <h2 className="mt-0.5 font-display text-xl font-bold text-slate-900">
                  {result.category}
                </h2>
              </div>
              <span className="text-xs text-slate-500">{result.modeUsed}</span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <h3 className="text-xs font-semibold text-slate-800">Explanation</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                  {result.explanation}
                </p>
                {result.sentimentSignal && (
                  <p className="mt-2 text-xs text-slate-500">
                    Mood signal: {result.sentimentSignal}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-amber-100 bg-amber-50/70 p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                  <HelpCircle className="h-4 w-4" />
                  <span>Uncertainty Indicator</span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-amber-950">
                  {result.uncertainty}
                </p>
                <p className="mt-2 text-xs text-amber-800">
                  Remember: An automated check cannot prove someone&apos;s true intentions.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-800">
                    Suggested Constructive Response
                  </h3>
                  <button
                    type="button"
                    onClick={() => void handleCopy(result.suggestedResponse)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-800">
                  {result.suggestedResponse}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <h3 className="text-xs font-semibold text-slate-800">Learning Takeaway</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  {result.learningTakeaway}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
