import React, { useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { kindAIController, type UnifiedRewriteOutput } from "../../ai/KindAIController";
import { useAppSession } from "../../context/AppSessionContext";
import { CloudAIConsentBanner, ProviderNoticeBanner } from "../AI/AIRouterNotice";

const SAMPLE_DRAFTS = [
  {
    label: "Group project frustration",
    text: "Why haven't you finished your slides yet? Everyone else is done and you're holding our whole group back!",
  },
  {
    label: "Gaming chat frustration",
    text: "You keep messing up the match. Just leave if you don't know how to play.",
  },
];

export function KindnessLabPage() {
  const { theme, logLocalGuestActivity } = useAppSession();
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UnifiedRewriteOutput | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const isPink = theme === "pink-hero";
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";

  const handleTransform = async () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setError("Please enter a draft message first.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await kindAIController.rewriteMessage(trimmed);
      setResult(res);
      logLocalGuestActivity("Kindness Lab", "Transformed a draft into kinder wording", "kindness_lab_used");
    } catch {
      setError("KindBean is temporarily unavailable. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Kindness Transformation Lab
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
          Turn frustrating or tense drafts into clear, respectful messages while keeping what you
          actually mean to say.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_DRAFTS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => {
                setDraft(s.text);
                setError(null);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Try: {s.label}
            </button>
          ))}
        </div>

        <div className="mt-5">
          <label htmlFor="kl-draft" className="block text-sm font-medium text-slate-800">
            Your draft message
          </label>
          <textarea
            id="kl-draft"
            rows={4}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write or paste a message you want to make kinder and clearer..."
            className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
          />
        </div>

        {error && <p className="mt-3 text-xs font-medium text-rose-700">{error}</p>}

        <div className="mt-5">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleTransform()}
            className={`inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${primaryBtn}`}
          >
            <Sparkles className="h-4 w-4" />
            {loading ? "Transforming..." : "Transform Message"}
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
          {/* Side-by-side comparison */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
              <div className="text-xs font-semibold text-slate-500">Original Wording</div>
              <p className="mt-2 text-sm leading-relaxed text-slate-800">
                {result.originalText}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-slate-800">
                  What Changed &amp; Why
                </div>
                <span className="text-xs text-slate-500">{result.modeUsed}</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                {result.explanation}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {[
              { key: "friendly", title: "Friendly Version", text: result.friendly },
              { key: "respectful", title: "Respectful Version", text: result.respectful },
              { key: "professional", title: "Teacher / Team Version", text: result.professional },
            ].map((item) => (
              <div
                key={item.key}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {item.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-700">{item.text}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(item.key, item.text)}
                  className="mt-4 inline-flex items-center gap-1.5 self-start text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  {copiedKey === item.key ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Suggestion
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
