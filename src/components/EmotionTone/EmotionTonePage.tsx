import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Eye,
  HeartHandshake,
  Info,
  Lightbulb,
  Loader2,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useAppSession } from "../../context/AppSessionContext";
import {
  analyzeEmotionAndTone,
  cancelLocalInference,
} from "../../services/communicationIntelligenceClient";
import type {
  CommunicationContextOption,
  EmotionToneAnalysisResult,
  QualityMetric,
  RecipientOption,
} from "../../types/communicationIntelligence";
import { ProviderNoticeBanner } from "../AI/AIRouterNotice";
import { LocalAIReadinessPanel } from "../AI/LocalAIReadinessPanel";

const MAX_MESSAGE_LENGTH = 4000;

const CONTEXT_OPTIONS: Array<{ value: CommunicationContextOption; label: string }> = [
  { value: "", label: "Select context (optional)" },
  { value: "Personal conversation", label: "Personal conversation" },
  { value: "Friendship", label: "Friendship" },
  { value: "Workplace", label: "Workplace" },
  { value: "Education", label: "Education" },
  { value: "Family", label: "Family" },
  { value: "Customer communication", label: "Customer communication" },
  { value: "Social media", label: "Social media" },
  { value: "Other", label: "Other" },
];

const RECIPIENT_OPTIONS: Array<{ value: RecipientOption; label: string }> = [
  { value: "", label: "Select recipient (optional)" },
  { value: "Friend", label: "Friend" },
  { value: "Parent", label: "Parent" },
  { value: "Teacher", label: "Teacher" },
  { value: "Student", label: "Student" },
  { value: "Colleague", label: "Colleague" },
  { value: "Manager", label: "Manager" },
  { value: "Customer", label: "Customer" },
  { value: "Other", label: "Other" },
];

const SAMPLE_MESSAGES: Array<{
  label: string;
  text: string;
  context: CommunicationContextOption;
  recipient: RecipientOption;
}> = [
  {
    label: "Frustrated group message",
    text: "I literally stayed up until 2 AM finishing the slides while you didn't even open the document. Do you even care about our grade?",
    context: "Education",
    recipient: "Student",
  },
  {
    label: "Sarcastic reply",
    text: "Oh great, another last-minute change on Friday evening. Thanks so much for respecting everyone's weekend.",
    context: "Workplace",
    recipient: "Colleague",
  },
  {
    label: "Mixed feelings",
    text: "I'm really happy you got into the finals, honestly I am, it just hurts a bit that you forgot to tell me until everyone else knew.",
    context: "Friendship",
    recipient: "Friend",
  },
  {
    label: "Short & ambiguous",
    text: "Fine. Do whatever you want.",
    context: "Personal conversation",
    recipient: "Friend",
  },
];

function QualityMeterCard({
  title,
  metric,
  barColor,
}: {
  title: string;
  metric: QualityMetric;
  barColor: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-slate-900">{title}</span>
        <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
          {metric.score}/100 · {metric.level}
        </span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${Math.max(4, Math.min(100, metric.score))}%` }}
        />
      </div>
      <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{metric.note}</p>
    </div>
  );
}

export function EmotionTonePage() {
  const { theme, logLocalGuestActivity } = useAppSession();
  const isPink = theme === "pink-hero";

  const [message, setMessage] = useState("");
  const [context, setContext] = useState<CommunicationContextOption>("");
  const [recipient, setRecipient] = useState<RecipientOption>("");
  const [loading, setLoading] = useState(false);
  const [progressStage, setProgressStage] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EmotionToneAnalysisResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      cancelLocalInference();
    };
  }, []);

  const accentBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";
  const accentSoftBg = isPink
    ? "bg-pink-50 border-pink-200 text-pink-900"
    : "bg-sky-50 border-sky-200 text-sky-900";
  const accentBar = isPink ? "bg-pink-600" : "bg-sky-600";
  const focusRing = isPink
    ? "focus:border-pink-400 focus:ring-pink-100"
    : "focus:border-sky-400 focus:ring-sky-100";

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      setError("Could not copy automatically. You can select and copy the text manually.");
    }
  };

  const handleAnalyze = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (inFlightRef.current) return;

    const trimmed = message.trim();
    if (!trimmed) {
      setError("Please enter a message for KindBean to analyse.");
      textareaRef.current?.focus();
      return;
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setError(`Please keep your message under ${MAX_MESSAGE_LENGTH.toLocaleString()} characters.`);
      return;
    }

    inFlightRef.current = true;
    setLoading(true);
    setProgressStage("Preparing on-device models...");
    setError(null);

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const analysis = await analyzeEmotionAndTone(
        {
          message: trimmed,
          context,
          recipient,
        },
        controller.signal,
        (stage) => setProgressStage(stage)
      );

      setResult(analysis);
      logLocalGuestActivity(
        "Emotion & Tone Intelligence",
        `Analysed message tone locally (${analysis.primaryEmotion})`,
        "feature_opened"
      );

      window.requestAnimationFrame(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "KindBean could not analyse this message locally right now. Please try again."
      );
    } finally {
      inFlightRef.current = false;
      setLoading(false);
      setProgressStage("");
    }
  };

  const handleCancelInference = () => {
    abortControllerRef.current?.abort();
    cancelLocalInference();
    inFlightRef.current = false;
    setLoading(false);
    setProgressStage("");
  };

  const handleClearInput = () => {
    abortControllerRef.current?.abort();
    cancelLocalInference();
    inFlightRef.current = false;
    setLoading(false);
    setProgressStage("");
    setMessage("");
    setContext("");
    setRecipient("");
    setError(null);
    textareaRef.current?.focus();
  };

  const handleClearAll = () => {
    handleClearInput();
    setResult(null);
    setCopiedKey(null);
  };

  const handleAnalyzeAnother = () => {
    setResult(null);
    setError(null);
    setCopiedKey(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.setTimeout(() => textareaRef.current?.focus(), 180);
  };

  const intensityColor =
    result && result.emotionalIntensity.score >= 75
      ? "bg-amber-600"
      : result && result.emotionalIntensity.score >= 50
      ? "bg-indigo-600"
      : accentBar;

  return (
    <div className="space-y-6">
      {/* Header & Input Workspace */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500">
              <SlidersHorizontal className="h-4 w-4 text-slate-700" />
              <span>KindBean Communication Intelligence</span>
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Emotion &amp; Tone Intelligence
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Understand the emotions behind your words before you send them.
            </p>
          </div>
          <div className="text-xs text-slate-500">
            100% local in-browser analysis · Never sent to Gemini or cloud servers
          </div>
        </div>

        <LocalAIReadinessPanel featureName="Emotion & Tone Intelligence" />

        {/* Sample quick-fill scenarios */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <span className="text-xs font-medium text-slate-500">Try an example:</span>
          {SAMPLE_MESSAGES.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                setMessage(sample.text);
                setContext(sample.context);
                setRecipient(sample.recipient);
                setError(null);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => void handleAnalyze(e)} className="mt-5 space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="emotion-tone-message"
                className="text-xs font-semibold text-slate-800"
              >
                Your message
              </label>
              <span
                className={`font-mono text-xs tabular-nums ${
                  message.length > MAX_MESSAGE_LENGTH ? "font-semibold text-rose-700" : "text-slate-500"
                }`}
              >
                {message.length.toLocaleString()} / {MAX_MESSAGE_LENGTH.toLocaleString()}
              </span>
            </div>
            <textarea
              ref={textareaRef}
              id="emotion-tone-message"
              rows={5}
              maxLength={MAX_MESSAGE_LENGTH + 200}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Enter the message you want KindBean to analyse..."
              className={`w-full rounded-2xl border border-slate-200 bg-slate-50/50 p-4 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 ${focusRing}`}
            />
          </div>

          {/* Optional Context & Recipient Selectors */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="emotion-tone-context"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Context <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <select
                id="emotion-tone-context"
                value={context}
                onChange={(e) => setContext(e.target.value as CommunicationContextOption)}
                className={`w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 ${focusRing}`}
              >
                {CONTEXT_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="emotion-tone-recipient"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Recipient <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <select
                id="emotion-tone-recipient"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value as RecipientOption)}
                className={`w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 ${focusRing}`}
              >
                {RECIPIENT_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                <span className="leading-relaxed">{error}</span>
              </div>
              {message.trim().length > 0 && !loading && (
                <button
                  type="button"
                  onClick={() => void handleAnalyze()}
                  className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100 whitespace-nowrap"
                >
                  Try Again
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={loading || message.trim().length === 0}
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${accentBtn}`}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Analysing emotion &amp; tone...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Analyse Message</span>
                  </>
                )}
              </button>

              {loading && (
                <button
                  type="button"
                  onClick={handleCancelInference}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-800 transition-colors hover:bg-rose-100"
                >
                  <span>Cancel</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleClearInput}
                disabled={loading && !message}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Trash2 className="h-4 w-4 text-slate-500" />
                <span>Clear</span>
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Processed locally in your browser via WebLLM &amp; Transformers.js.
            </p>
          </div>
        </form>
      </section>

      <ProviderNoticeBanner modeUsed={result?.modeUsed} />

      {/* Loading Skeleton */}
      {loading && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Loader2 className="h-5 w-5 animate-spin text-slate-600" />
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  {progressStage || "Running on-device emotion & tone analysis..."}
                </h2>
                <p className="text-xs text-slate-500">
                  Running 100% locally in your browser — evaluating tone, clarity, recipient
                  impact, and meaning-preserving rewrites.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCancelInference}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Stop Local Inference
            </button>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 animate-pulse rounded-2xl bg-slate-100" />
            ))}
          </div>
        </section>
      )}

      {/* Results Dashboard */}
      {result && !loading && (
        <div ref={resultsRef} className="space-y-6">
          {/* Safety Notice if triggered */}
          {result.safetyNotice && (
            <section className="rounded-3xl border border-amber-300 bg-amber-50 p-6 shadow-xs">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />
                <div>
                  <h2 className="font-display text-base font-bold text-amber-950">
                    {result.safetyNotice.heading}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-amber-900">
                    {result.safetyNotice.message}
                  </p>
                  {result.safetyNotice.resources.length > 0 && (
                    <ul className="mt-3 space-y-1 text-xs text-amber-900">
                      {result.safetyNotice.resources.map((resItem) => (
                        <li key={resItem}>• {resItem}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Original Message & Metadata Summary */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Original Message
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {result.context ? `Context: ${result.context}` : "Context: General"}
                  {" · "}
                  {result.recipient ? `Recipient: ${result.recipient}` : "Recipient: Not specified"}
                  {" · "}
                  <span>{result.modeUsed}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy("original", result.originalMessage)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
              >
                {copiedKey === "original" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Original</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
              {result.originalMessage}
            </div>

            {(result.isShortOrAmbiguous || result.uncertaintyNote) && (
              <div className="mt-3 flex items-start gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  {result.isShortOrAmbiguous && (
                    <span className="font-semibold text-slate-800">
                      Brief or context-dependent wording:{" "}
                    </span>
                  )}
                  <span>{result.uncertaintyNote}</span>
                </div>
              </div>
            )}
          </section>

          {/* Emotional Profile & Intensity */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
              <h2 className="font-display text-base font-bold text-slate-900">
                Emotional &amp; Tone Profile
              </h2>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className={`rounded-2xl border p-4 ${accentSoftBg}`}>
                  <div className="text-xs font-medium opacity-80">Primary Emotion</div>
                  <div className="mt-1 font-display text-xl font-bold">
                    {result.primaryEmotion}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="text-xs font-medium text-slate-500">Secondary Emotions</div>
                  <div className="mt-1.5 text-sm font-medium text-slate-900">
                    {result.secondaryEmotions.length > 0
                      ? result.secondaryEmotions.join(" · ")
                      : "None distinctly signalled"}
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="text-xs font-medium text-slate-500">Communication Tone</div>
                <div className="mt-1.5 text-sm font-semibold text-slate-900">
                  {result.communicationTones.join(" · ")}
                </div>
              </div>

              {result.localNlpSignals?.transformersActive && (
                <div className="mt-4 rounded-2xl border border-teal-200/80 bg-teal-50/50 p-4 text-xs text-teal-950">
                  <div className="font-semibold">
                    Independent Transformers.js Signal (CPU WASM)
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-teal-900">
                    {result.localNlpSignals.sentiment && (
                      <span>
                        Sentiment: <strong>{result.localNlpSignals.sentiment.label}</strong> (
                        {Math.round(result.localNlpSignals.sentiment.score * 100)}%)
                      </span>
                    )}
                    {result.localNlpSignals.topEmotions[0] && (
                      <span>
                        Top Zero-Shot Emotion:{" "}
                        <strong>{result.localNlpSignals.topEmotions[0].label}</strong> (
                        {Math.round(result.localNlpSignals.topEmotions[0].score * 100)}%)
                      </span>
                    )}
                  </div>
                </div>
              )}

              {result.modelAgreementNote && (
                <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    <strong>Model comparison note:</strong> {result.modelAgreementNote}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Emotional Intensity
                  </h2>
                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {result.emotionalIntensity.score} / 100
                  </span>
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-600">
                  Estimated level: {result.emotionalIntensity.label}
                </div>

                <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${intensityColor}`}
                    style={{
                      width: `${Math.max(4, Math.min(100, result.emotionalIntensity.score))}%`,
                    }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between font-mono text-[11px] text-slate-400 tabular-nums">
                  <span>0 · Calm</span>
                  <span>50 · Moderate</span>
                  <span>100 · Intense</span>
                </div>
              </div>

              <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500">
                {result.emotionalIntensity.disclaimer}
              </p>
            </div>
          </section>

          {/* Communication Quality Indicators */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                Communication Quality Indicators
              </h2>
              <span className="text-xs text-slate-500">
                {result.communicationQuality.disclaimer}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <QualityMeterCard
                title="Clarity"
                metric={result.communicationQuality.clarity}
                barColor={accentBar}
              />
              <QualityMeterCard
                title="Respectfulness"
                metric={result.communicationQuality.respectfulness}
                barColor={accentBar}
              />
              <QualityMeterCard
                title="Empathy"
                metric={result.communicationQuality.empathy}
                barColor={accentBar}
              />
              <QualityMeterCard
                title="Constructiveness"
                metric={result.communicationQuality.constructiveness}
                barColor={accentBar}
              />
            </div>
          </section>

          {/* Recipient Perception */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-slate-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                How This May Sound to the Recipient
              </h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-800">
              {result.recipientPerception.summary}
            </p>
            <div className="mt-4">
              <div className="text-xs font-semibold text-slate-500">
                Possible ways the recipient may interpret this message
              </div>
              <ul className="mt-2 space-y-2">
                {result.recipientPerception.possibleInterpretations.map((item, idx) => (
                  <li
                    key={`${idx}-${item.slice(0, 20)}`}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-sm leading-relaxed text-slate-700"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Potential Risks & Improvement Suggestions */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Potential Communication Risks
                </h2>
              </div>

              {result.potentialRisks.length === 0 ? (
                <p className="mt-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-4 text-sm text-slate-600">
                  No major communication risks were flagged in this wording. It reads as reasonably
                  clear and low-friction.
                </p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {result.potentialRisks.map((risk, idx) => (
                    <li
                      key={`${idx}-${risk.slice(0, 20)}`}
                      className="rounded-2xl border border-amber-200/70 bg-amber-50/50 px-4 py-3 text-sm leading-relaxed text-slate-800"
                    >
                      {risk}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-slate-700" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Improvement Suggestions
                </h2>
              </div>

              <ol className="mt-3 space-y-2.5">
                {result.improvementSuggestions.map((tip, idx) => (
                  <li
                    key={`${idx}-${tip.slice(0, 20)}`}
                    className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm leading-relaxed text-slate-800"
                  >
                    <span className="mt-0.5 font-mono text-xs font-bold text-slate-500 tabular-nums">
                      0{idx + 1}
                    </span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* KindBean Rewrites */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <HeartHandshake className="h-4 w-4 text-slate-700" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  KindBean Rewrite Suggestions
                </h2>
              </div>
              <span className="text-xs text-slate-500">
                Preserves your meaning and intent without inventing facts or promises
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
              {(
                [
                  {
                    key: "gentle",
                    title: "Gentle Version",
                    subtitle: "Warm, empathetic, and reassuring",
                    text: result.rewrites.gentle,
                  },
                  {
                    key: "balanced",
                    title: "Balanced Version",
                    subtitle: "Respectful, clear, and honest",
                    text: result.rewrites.balanced,
                  },
                  {
                    key: "professional",
                    title: "Professional Version",
                    subtitle: "Calm, composed, and structured",
                    text: result.rewrites.professional,
                  },
                ] as const
              ).map((card) => (
                <div
                  key={card.key}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-5"
                >
                  <div>
                    <div className="font-display text-sm font-bold text-slate-900">
                      {card.title}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">{card.subtitle}</div>
                    <p className="mt-3 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                      {card.text}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopy(card.key, card.text)}
                    className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100"
                  >
                    {copiedKey === card.key ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                        <span>Copied to Clipboard</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy {card.title}</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Bottom Interactive Action Bar */}
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
            <span className="text-xs text-slate-500">
              Want to refine your phrasing? Edit above or test another message.
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleAnalyzeAnother}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${accentBtn}`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Analyse Another Message</span>
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear Analysis</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
