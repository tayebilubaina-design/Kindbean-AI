import React, { useState } from "react";
import { ArrowRight, Check, Copy, RefreshCw, ShieldAlert, Square } from "lucide-react";
import { useAIProvider } from "../context/AIProviderContext";
import { runBasicKindnessRewrite } from "../services/basicFallback";
import {
  KINDNESS_LAB_SYSTEM_PROMPT,
  checkAgeAppropriateOutput,
  extractJsonObject,
  runSafetyPrecheck,
  wrapUntrustedText,
} from "../services/safety";
import type { KindnessLabResult } from "../types/kindbean";

interface KindnessLabViewProps {
  onSendToKindScan: (text: string) => void;
}

const SAMPLE_DRAFTS = [
  {
    label: "Group Project Frustration",
    text: "Why haven't you done your slides yet? Everyone else finished yesterday and you're making our whole group look bad!",
  },
  {
    label: "Gaming Chat Snapping",
    text: "You keep messing up the match. Honestly just leave if you don't know how to play.",
  },
  {
    label: "Misunderstanding with a Friend",
    text: "Fine, whatever. Ignore my texts all weekend if you want, see if I care.",
  },
];

interface ParsedRewrites {
  friendly?: string;
  respectful?: string;
  professional?: string;
  explanation?: string;
}

export function KindnessLabView({ onSendToKindScan }: KindnessLabViewProps) {
  const { isGenerativeReady, activeLoadedProvider, generateCompletion, stopGeneration } =
    useAIProvider();

  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<KindnessLabResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleTransform = async () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setError("Please enter a message draft first.");
      return;
    }

    setError(null);
    const precheck = runSafetyPrecheck(trimmed);
    if (!precheck.safeToSendToModel) {
      setError(
        `${precheck.bannerTitle}: ${precheck.bannerMessage} ${(precheck.supportResources ?? []).join(" ")}`
      );
      return;
    }

    if (!isGenerativeReady) {
      setResult(runBasicKindnessRewrite(trimmed));
      return;
    }

    setLoading(true);
    try {
      const prompt = `Rewrite the following message draft into Friendly, Respectful, and Professional versions while preserving the original meaning:\n\n${wrapUntrustedText("user_draft", trimmed)}`;
      const output = await generateCompletion({
        systemInstruction: KINDNESS_LAB_SYSTEM_PROMPT,
        messages: [{ role: "user", content: prompt }],
        maxTokens: 520,
        temperature: 0.45,
        jsonMode: activeLoadedProvider === "gemini",
      });

      const parsed = extractJsonObject<ParsedRewrites>(output.text);
      if (parsed && parsed.friendly && parsed.respectful && parsed.professional) {
        const safeFriendly = checkAgeAppropriateOutput(parsed.friendly).safeText;
        const safeRespectful = checkAgeAppropriateOutput(parsed.respectful).safeText;
        const safeProfessional = checkAgeAppropriateOutput(parsed.professional).safeText;
        const safeExplanation = checkAgeAppropriateOutput(
          parsed.explanation ?? "These versions keep your core point while removing blame and encouraging dialogue."
        ).safeText;

        setResult({
          originalText: trimmed,
          friendly: safeFriendly,
          respectful: safeRespectful,
          professional: safeProfessional,
          explanation: safeExplanation,
          providerUsed: output.providerUsed,
          modelUsed: output.modelUsed,
          isFallback: false,
        });
      } else {
        // If a tiny model didn't produce strict JSON, show honest parsed fallback
        const fallback = runBasicKindnessRewrite(trimmed);
        setResult({
          ...fallback,
          explanation:
            output.text.trim() ||
            "The active local model returned freeform notes rather than structured JSON; a safe structured rewrite is shown above.",
          providerUsed: output.providerUsed,
          modelUsed: output.modelUsed,
          isFallback: false,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not transform message.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore clipboard errors.
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>Kindness Transformation Lab</span>
          <span aria-hidden="true">·</span>
          <span>
            {isGenerativeReady
              ? `Powered by ${activeLoadedProvider}`
              : "Basic Mode (Rule-based until local or cloud AI is loaded)"}
          </span>
        </div>

        <h1 className="mt-2 font-display text-2xl font-bold text-slate-900">
          Turn tense drafts into clear, constructive messages
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Paste a frustrated text, group-chat reply, or email draft. KindBean rewrites it into
          Friendly, Respectful, and Professional options while keeping your real point intact.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_DRAFTS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                setDraft(sample.text);
                setError(null);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50/40 whitespace-nowrap shrink-0"
            >
              Sample: {sample.label}
            </button>
          ))}
        </div>

        <div className="mt-4">
          <label htmlFor="kindness-draft" className="block text-xs font-medium text-slate-700">
            Your message draft
          </label>
          <textarea
            id="kindness-draft"
            rows={4}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write or paste a message you want to soften or make clearer..."
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
          />
        </div>

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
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
              Stop Rewriting
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleTransform()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-4 w-4" />
              Generate 3 Rewrites
            </button>
          )}
        </div>
      </section>

      {result && (
        <section className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {[
              { key: "friendly", title: "1. Friendly Rewrite", subtitle: "Warm & approachable", text: result.friendly },
              { key: "respectful", title: "2. Respectful Rewrite", subtitle: "Calm & boundary-safe", text: result.respectful },
              { key: "professional", title: "3. Professional Rewrite", subtitle: "Clear & polite", text: result.professional },
            ].map((card) => (
              <div
                key={card.key}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      {card.title}
                    </h2>
                    <span className="text-xs text-slate-500">{card.subtitle}</span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-slate-800">
                    {card.text}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => void handleCopy(card.key, card.text)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    {copiedKey === card.key ? (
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
                  <button
                    type="button"
                    onClick={() => onSendToKindScan(card.text)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                  >
                    Check in KindScan
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Why these versions are more constructive
              </h3>
              <span className="font-mono text-xs text-slate-500">
                {result.modelUsed} {result.isFallback ? "· Basic Mode" : ""}
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {result.explanation}
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
