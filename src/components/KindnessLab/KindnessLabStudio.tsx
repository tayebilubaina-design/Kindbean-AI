import React, { useRef, useState } from "react";
import {
  Activity,
  Check,
  Copy,
  Cpu,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { kindAIController, type UnifiedRewriteOutput } from "../../ai/KindAIController";
import { useAppSession } from "../../context/AppSessionContext";
import { ProviderNoticeBanner } from "../AI/AIRouterNotice";
import blueMascotImg from "../../assets/images/kindbean_mascot_blue_1796389348552.jpg";
import pinkMascotImg from "../../assets/images/kindbean_mascot_pink_1796389348514.jpg";

const SAMPLE_DRAFTS = [
  {
    label: "Group project frustration",
    text: "Why haven't you finished your slides yet? Everyone else is done and you're holding our whole group back!",
  },
  {
    label: "Harsh idea critique",
    text: "I hate your ideas.",
  },
  {
    label: "Setting a calm boundary",
    text: "Please leave me alone.",
  },
  {
    label: "Frustrated moment",
    text: "I am frustrated with this situation.",
  },
];

export function KindnessLabStudio({
  variant = "page",
}: {
  variant?: "flagship" | "page";
}) {
  const { theme, points, aiStatus, setActivePage, logLocalGuestActivity } = useAppSession();
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UnifiedRewriteOutput | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [mascotFailed, setMascotFailed] = useState(false);
  const requestSeqRef = useRef(0);
  const isSubmittingRef = useRef(false);

  const isPink = theme === "pink-hero";
  const isFlagship = variant === "flagship";
  const mascotSrc = isPink ? pinkMascotImg : blueMascotImg;

  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";

  const accentBorder = isPink ? "border-pink-200/80" : "border-sky-200/80";
  const accentIconBg = isPink
    ? "bg-pink-50 text-pink-700 border-pink-200"
    : "bg-sky-50 text-sky-700 border-sky-200";
  const focusRing = isPink
    ? "focus:border-pink-500 focus:ring-2 focus:ring-pink-100"
    : "focus:border-sky-500 focus:ring-2 focus:ring-sky-100";

  const webllmStatus = aiStatus.webllm;
  const transformersStatus = aiStatus.transformers;
  const webllmReady = webllmStatus.status === "READY";

  const handleTransform = async () => {
    if (isSubmittingRef.current) return;

    const trimmed = draft.trim();
    if (!trimmed) {
      setError("Please enter a message or sentence first so KindBean can transform it.");
      setResult(null);
      return;
    }

    isSubmittingRef.current = true;
    const requestId = ++requestSeqRef.current;
    setError(null);
    setResult(null);
    setCopiedKey(null);
    setLoading(true);

    try {
      const res = await kindAIController.rewriteMessage(trimmed);
      if (requestId !== requestSeqRef.current) return;
      setResult(res);
      logLocalGuestActivity(
        "Kindness Lab",
        "Transformed a draft into kinder wording",
        "kindness_lab_used"
      );
    } catch {
      if (requestId !== requestSeqRef.current) return;
      setError("KindBean could not complete this transformation. Please try again.");
    } finally {
      isSubmittingRef.current = false;
      if (requestId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleClear = () => {
    requestSeqRef.current += 1;
    isSubmittingRef.current = false;
    setDraft("");
    setResult(null);
    setError(null);
    setCopiedKey(null);
    setLoading(false);
  };

  const handleCopy = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const renderWebLLMStatusText = () => {
    if (webllmStatus.status === "READY") {
      return `WebLLM Ready (${webllmStatus.selectedModel.displayName})`;
    }
    if (webllmStatus.status === "LOADING") {
      return `WebLLM Loading (${webllmStatus.progress}%)`;
    }
    if (webllmStatus.status === "UNAVAILABLE") {
      return "WebLLM Unsupported (WebGPU unavailable) — Smart Rules fallback active";
    }
    if (webllmStatus.status === "ERROR") {
      return "WebLLM Load Failed — Retry in AI Control Centre";
    }
    return "WebLLM Not Loaded — Load in AI Control Centre for local AI";
  };

  return (
    <div className="space-y-5">
      <section
        aria-label="Kindness Transformation Lab"
        className={`rounded-3xl border bg-white p-6 shadow-xs sm:p-8 ${
          isFlagship ? `${accentBorder} shadow-sm` : "border-slate-200"
        }`}
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-start gap-4">
            {isFlagship ? (
              !mascotFailed ? (
                <img
                  src={mascotSrc}
                  alt="KindBean Mascot"
                  referrerPolicy="no-referrer"
                  onError={() => setMascotFailed(true)}
                  className="h-14 w-14 shrink-0 rounded-2xl border border-slate-200 object-cover shadow-xs sm:h-16 sm:w-16"
                />
              ) : (
                <div
                  className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border font-display text-xl font-bold sm:h-16 sm:w-16 ${accentIconBg}`}
                >
                  KB
                </div>
              )
            ) : (
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${accentIconBg}`}
              >
                <Sparkles className="h-6 w-6" />
              </div>
            )}

            <div>
              {isFlagship && (
                <div
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold ${accentIconBg}`}
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Main Feature · KindBean 3.0</span>
                </div>
              )}
              <h1
                className={`font-display font-bold tracking-tight text-slate-900 ${
                  isFlagship ? "mt-1.5 text-2xl sm:text-3xl" : "text-2xl"
                }`}
              >
                Kindness Transformation Lab
              </h1>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
                Transform unkind words into kindness, empathy and understanding.
              </p>
            </div>
          </div>

          {isFlagship && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-2.5 sm:flex-col sm:items-end sm:justify-center">
              <div className="text-[11px] font-medium text-slate-500">Kindness Points</div>
              <div className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {points}
              </div>
            </div>
          )}
        </div>

        {/* Local AI readiness bar (WebLLM primary + Transformers.js supporting tone analysis) */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-700">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
              <Cpu
                className={`h-3.5 w-3.5 ${
                  webllmReady ? "text-emerald-600" : "text-amber-600"
                }`}
              />
              <span>{renderWebLLMStatusText()}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <Activity
                className={`h-3.5 w-3.5 ${
                  transformersStatus.status === "READY"
                    ? "text-emerald-600"
                    : "text-slate-400"
                }`}
              />
              <span>
                Tone Analysis (Transformers.js):{" "}
                {transformersStatus.status === "READY"
                  ? "Ready"
                  : transformersStatus.status === "LOADING"
                  ? `Loading ${transformersStatus.progress}%`
                  : "Optional"}
              </span>
            </span>
          </div>

          {!webllmReady && (
            <button
              type="button"
              onClick={() => setActivePage("ai-control-centre")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Open AI Control Centre
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_DRAFTS.map((s) => (
            <button
              key={s.label}
              type="button"
              disabled={loading}
              onClick={() => {
                setDraft(s.text);
                setError(null);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Try: {s.label}
            </button>
          ))}
        </div>

        <div className="mt-4">
          <label htmlFor="kl-draft" className="block text-sm font-semibold text-slate-800">
            Enter a sentence, message, or draft to transform
          </label>
          <textarea
            id="kl-draft"
            rows={isFlagship ? 3 : 4}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (error) setError(null);
            }}
            placeholder='Type anything—for example: "I hate your ideas." or "Nobody wants to work with you."'
            className={`mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none ${focusRing}`}
          />
        </div>

        {error && (
          <p role="alert" className="mt-3 text-xs font-medium text-rose-700">
            {error}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleTransform()}
            className={`inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${primaryBtn}`}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {loading ? "Transforming..." : "Transform Message"}
          </button>

          {(draft.length > 0 || result !== null) && !loading && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </section>

      {loading && (
        <section
          aria-live="polite"
          className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-xs"
        >
          <div className="flex items-center gap-2.5 font-medium text-slate-800">
            <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
            <span>
              {webllmReady
                ? "Running Transformers.js tone check and generating contextual alternatives with WebLLM..."
                : "Analyzing context and preparing a thoughtful transformation..."}
            </span>
          </div>
        </section>
      )}

      {result && !loading && (
        <section aria-live="polite" className="space-y-4">
          <ProviderNoticeBanner
            modeUsed={result.modeUsed}
            fallbackNotice={result.fallbackNotice}
          />

          {/* Original vs Primary Transformed Sentence + Provider & Explanation */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
              <div className="text-xs font-semibold text-slate-500">Original Sentence</div>
              <p className="mt-2 text-sm leading-relaxed text-slate-800">
                {result.originalText}
              </p>
              {result.supportingAnalysis && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
                  <span className="font-semibold text-slate-800">
                    Supporting Analysis (Transformers.js):{" "}
                  </span>
                  <span>{result.supportingAnalysis}</span>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-800">
                  Transformed Sentence
                </div>
                <span
                  className={`rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold ${
                    result.providerKey === "webllm"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-amber-200 bg-amber-50 text-amber-900"
                  }`}
                >
                  {result.modeUsed}
                </span>
              </div>
              <p className="mt-2 text-sm font-medium leading-relaxed text-slate-900">
                {result.friendly}
              </p>
              <div className="mt-3 border-t border-slate-100 pt-3">
                <div className="text-[11px] font-semibold text-slate-500">
                  Why This Is Kinder
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">
                  {result.explanation}
                </p>
              </div>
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
