import React, { useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, SearchCheck, ShieldAlert, Square } from "lucide-react";
import { useAIProvider } from "../context/AIProviderContext";
import { runBasicKindScan } from "../services/basicFallback";
import {
  KINDSCAN_SYSTEM_PROMPT,
  checkAgeAppropriateOutput,
  extractJsonObject,
  runSafetyPrecheck,
  wrapUntrustedText,
  type SafetyPrecheckResult,
} from "../services/safety";
import type { KindScanResult } from "../types/kindbean";

interface KindScanViewProps {
  prefilledMessage?: string;
}

const SAMPLE_SCANS = [
  {
    label: "Ambiguous Group Chat",
    message: "Sure, let's see if you actually finish your part on time this week lol.",
    context: "Class group chat after someone missed one deadline last week.",
  },
  {
    label: "Exclusion Signal",
    message: "Don't bother coming to our lunch table today, we already saved the seats for actual friends.",
    context: "Direct message before lunch break.",
  },
  {
    label: "Supportive Feedback",
    message: "Your science poster layout looks super clear—want me to double-check the bibliography for you?",
    context: "Teammate reply before project submission.",
  },
];

interface ParsedKindScan {
  category?: KindScanResult["category"];
  contextAssessment?: string;
  explanation?: string;
  confidenceLabel?: KindScanResult["confidenceLabel"];
  uncertaintyNote?: string;
  suggestedAction?: string;
  respectfulAlternative?: string;
}

export function KindScanView({ prefilledMessage }: KindScanViewProps) {
  const { isGenerativeReady, activeLoadedProvider, generateCompletion, stopGeneration } =
    useAIProvider();

  const [message, setMessage] = useState(prefilledMessage ?? "");
  const [contextText, setContextText] = useState("");
  const [result, setResult] = useState<KindScanResult | null>(null);
  const [safetyWarning, setSafetyWarning] = useState<SafetyPrecheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedAlt, setCopiedAlt] = useState(false);

  useEffect(() => {
    if (prefilledMessage) {
      setMessage(prefilledMessage);
    }
  }, [prefilledMessage]);

  const handleAnalyze = async () => {
    const trimmed = message.trim();
    if (!trimmed) {
      setError("Please enter a message to analyze.");
      return;
    }

    setError(null);
    const precheck = runSafetyPrecheck(trimmed);
    setSafetyWarning(precheck.requiresHumanSupportBanner || precheck.promptInjectionDetected ? precheck : null);

    if (!precheck.safeToSendToModel) {
      setResult({
        category: "Hostile / Potential Bullying",
        contextAssessment: "Separate safety precheck paused model inference to prioritize immediate support.",
        explanation: precheck.bannerMessage ?? "This message may reflect distress or an unsafe situation.",
        confidenceLabel: "Low Certainty",
        uncertaintyNote: "Keyword safety guardrails cannot assess full real-life context.",
        suggestedAction: (precheck.supportResources ?? []).join(" "),
        respectfulAlternative: "Please speak with a parent, teacher, or school counsellor right away.",
        safetyBanner: precheck.bannerTitle,
        providerUsed: "basic",
        modelUsed: "kindbean-safety-guardrail",
        isFallback: true,
      });
      return;
    }

    if (!isGenerativeReady) {
      setResult(runBasicKindScan(trimmed, contextText));
      return;
    }

    setLoading(true);
    try {
      const prompt = [
        "Analyze the following message and optional context:",
        wrapUntrustedText("user_message", trimmed),
        wrapUntrustedText("user_context", contextText.trim() || "No extra context provided"),
      ].join("\n\n");

      const output = await generateCompletion({
        systemInstruction: KINDSCAN_SYSTEM_PROMPT,
        messages: [{ role: "user", content: prompt }],
        maxTokens: 600,
        temperature: 0.35,
        jsonMode: activeLoadedProvider === "gemini",
      });

      const parsed = extractJsonObject<ParsedKindScan>(output.text);
      if (parsed && parsed.category && parsed.explanation) {
        setResult({
          category: parsed.category,
          contextAssessment: checkAgeAppropriateOutput(
            parsed.contextAssessment ?? "Context was weighed alongside wording."
          ).safeText,
          explanation: checkAgeAppropriateOutput(parsed.explanation).safeText,
          confidenceLabel: parsed.confidenceLabel ?? "Moderate Certainty",
          uncertaintyNote: checkAgeAppropriateOutput(
            parsed.uncertaintyNote ??
              "This is a language-model estimate, not a calibrated scientific probability or guaranteed bullying detector."
          ).safeText,
          suggestedAction: checkAgeAppropriateOutput(
            parsed.suggestedAction ?? "Pause, reflect, and consult a trusted adult if needed."
          ).safeText,
          respectfulAlternative: checkAgeAppropriateOutput(
            parsed.respectfulAlternative ?? "Could we talk calmly about what you meant?"
          ).safeText,
          providerUsed: output.providerUsed,
          modelUsed: output.modelUsed,
          isFallback: false,
        });
      } else {
        const fallback = runBasicKindScan(trimmed, contextText);
        setResult({
          ...fallback,
          explanation: output.text.trim() || fallback.explanation,
          providerUsed: output.providerUsed,
          modelUsed: output.modelUsed,
          isFallback: false,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopyAlternative = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.respectfulAlternative);
      setCopiedAlt(true);
      setTimeout(() => setCopiedAlt(false), 1500);
    } catch {
      // Ignore clipboard failures.
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>KindScan Contextual Analyzer</span>
          <span aria-hidden="true">·</span>
          <span>
            {isGenerativeReady
              ? `Powered by ${activeLoadedProvider}`
              : "Basic Mode (Rule-based until local or cloud AI is loaded)"}
          </span>
        </div>

        <h1 className="mt-2 font-display text-2xl font-bold text-slate-900">
          Examine tone, missing context, and respectful next steps
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Text messages often sound harsher or more confusing without facial expressions or voice
          tone. KindScan runs separate safety checks first, then helps you think through context,
          uncertainty, and constructive responses.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_SCANS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                setMessage(sample.message);
                setContextText(sample.context);
                setError(null);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50/40 whitespace-nowrap shrink-0"
            >
              Sample: {sample.label}
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <label htmlFor="kindscan-msg" className="block text-xs font-medium text-slate-700">
              Message to examine
            </label>
            <textarea
              id="kindscan-msg"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Paste a text, comment, or draft message..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="kindscan-ctx" className="block text-xs font-medium text-slate-700">
              Optional context (who sent it, setting, or backstory)
            </label>
            <textarea
              id="kindscan-ctx"
              rows={4}
              value={contextText}
              onChange={(e) => setContextText(e.target.value)}
              placeholder="Example: Sent in a 6-person science group chat right before a deadline..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {safetyWarning && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <span className="font-semibold">{safetyWarning.bannerTitle}: </span>
              {safetyWarning.bannerMessage}
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {loading ? (
            <button
              type="button"
              onClick={stopGeneration}
              className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100 whitespace-nowrap shrink-0"
            >
              <Square className="h-4 w-4 fill-current" />
              Stop Scan
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleAnalyze()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <SearchCheck className="h-4 w-4" />
              Run KindScan Analysis
            </button>
          )}
        </div>
      </section>

      {result && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <span className="text-xs text-slate-500">KindScan Structured Assessment</span>
              <h2 className="mt-0.5 font-display text-xl font-bold text-slate-900">
                {result.category}
              </h2>
            </div>
            <div className="text-right text-xs text-slate-500">
              <div className="font-medium text-slate-800">{result.confidenceLabel}</div>
              <div className="font-mono">{result.modelUsed}</div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">Context Assessment</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {result.contextAssessment}
              </p>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-slate-900">Explanation</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {result.explanation}
              </p>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Uncertainty & Responsible AI Limit
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {result.uncertaintyNote} Model certainty labels are qualitative guides, not
                calibrated scientific probabilities, and no automated tool can achieve perfect
                cyberbullying detection.
              </p>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-slate-900">Suggested Action</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {result.suggestedAction}
              </p>
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900">Respectful Alternative</h3>
              <button
                type="button"
                onClick={() => void handleCopyAlternative()}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                {copiedAlt ? (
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
              {result.respectfulAlternative}
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
