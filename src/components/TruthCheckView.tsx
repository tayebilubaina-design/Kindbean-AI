import React, { useState } from "react";
import { AlertTriangle, FileCheck2, ShieldAlert, Square } from "lucide-react";
import { useAIProvider } from "../context/AIProviderContext";
import { runBasicTruthCheck } from "../services/basicFallback";
import {
  TRUTHCHECK_SYSTEM_PROMPT,
  checkAgeAppropriateOutput,
  extractJsonObject,
  runSafetyPrecheck,
  wrapUntrustedText,
} from "../services/safety";
import type { TruthCheckResult } from "../types/kindbean";

const SAMPLE_CLAIMS = [
  {
    label: "Viral School Rumor",
    text: "Someone in the chat said the school district canceled all final exams next week because of a new rule, and honestly that's the best news ever.",
  },
  {
    label: "Social Media Science Claim",
    text: "A post with 50k likes says drinking 4 cups of lemon water cures every winter cold in 24 hours. Doctors clearly don't want people knowing simple cures!",
  },
  {
    label: "Mixed Fact & Opinion",
    text: "Our city opened three new bike lanes near the library in October, which proves everyone prefers cycling over buses.",
  },
];

interface ParsedTruthCheck {
  verdict?: TruthCheckResult["verdict"];
  factualClaims?: string[];
  opinionsDetected?: string[];
  missingEvidence?: string[];
  verificationSteps?: string[];
  cautionNote?: string;
}

export function TruthCheckView() {
  const { isGenerativeReady, activeLoadedProvider, generateCompletion, stopGeneration } =
    useAIProvider();

  const [claimText, setClaimText] = useState("");
  const [result, setResult] = useState<TruthCheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExamine = async () => {
    const trimmed = claimText.trim();
    if (!trimmed) {
      setError("Please paste a claim, post, or rumor to examine.");
      return;
    }

    setError(null);
    const precheck = runSafetyPrecheck(trimmed);
    if (!precheck.safeToSendToModel) {
      setError(`${precheck.bannerTitle}: ${precheck.bannerMessage}`);
      return;
    }

    if (!isGenerativeReady) {
      setResult(runBasicTruthCheck(trimmed));
      return;
    }

    setLoading(true);
    try {
      const prompt = `Break down factual claims vs opinions, missing evidence, and verification steps for the text below. Remember: you cannot verify live news and must use UNVERIFIED when primary evidence is absent.\n\n${wrapUntrustedText("user_claim", trimmed)}`;

      const output = await generateCompletion({
        systemInstruction: TRUTHCHECK_SYSTEM_PROMPT,
        messages: [{ role: "user", content: prompt }],
        maxTokens: 600,
        temperature: 0.25,
        jsonMode: activeLoadedProvider === "gemini",
      });

      const parsed = extractJsonObject<ParsedTruthCheck>(output.text);
      if (parsed && Array.isArray(parsed.factualClaims)) {
        setResult({
          verdict: parsed.verdict ?? "UNVERIFIED",
          factualClaims: parsed.factualClaims.map((s) => checkAgeAppropriateOutput(s).safeText),
          opinionsDetected: (parsed.opinionsDetected ?? []).map(
            (s) => checkAgeAppropriateOutput(s).safeText
          ),
          missingEvidence: (parsed.missingEvidence ?? [
            "No primary source or verifiable citation was provided.",
          ]).map((s) => checkAgeAppropriateOutput(s).safeText),
          verificationSteps: (parsed.verificationSteps ?? [
            "Look up the original official announcement or primary source.",
          ]).map((s) => checkAgeAppropriateOutput(s).safeText),
          cautionNote: checkAgeAppropriateOutput(
            parsed.cautionNote ??
              "This model has no live web access and does not invent sources. Unconfirmed claims remain UNVERIFIED."
          ).safeText,
          providerUsed: output.providerUsed,
          modelUsed: output.modelUsed,
          isFallback: false,
        });
      } else {
        const fallback = runBasicTruthCheck(trimmed);
        setResult({
          ...fallback,
          cautionNote: output.text.trim() || fallback.cautionNote,
          providerUsed: output.providerUsed,
          modelUsed: output.modelUsed,
          isFallback: false,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "TruthCheck failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>TruthCheck Media Literacy</span>
          <span aria-hidden="true">·</span>
          <span>
            {isGenerativeReady
              ? `Powered by ${activeLoadedProvider}`
              : "Basic Mode (Rule-based until local or cloud AI is loaded)"}
          </span>
        </div>

        <h1 className="mt-2 font-display text-2xl font-bold text-slate-900">
          Separate facts from opinions and spot missing evidence
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          TruthCheck never pretends to know live breaking news or invent sources. When primary
          evidence is absent, claims stay clearly marked{" "}
          <span className="font-mono font-semibold text-slate-800">UNVERIFIED</span> with practical
          steps to check them yourself.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_CLAIMS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                setClaimText(sample.text);
                setError(null);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50/40 whitespace-nowrap shrink-0"
            >
              Sample: {sample.label}
            </button>
          ))}
        </div>

        <div className="mt-4">
          <label htmlFor="truthcheck-input" className="block text-xs font-medium text-slate-700">
            Post, headline, or rumor to examine
          </label>
          <textarea
            id="truthcheck-input"
            rows={4}
            value={claimText}
            onChange={(e) => setClaimText(e.target.value)}
            placeholder="Paste a claim or social media post..."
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
              Stop Check
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleExamine()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="h-4 w-4" />
              Examine Claims
            </button>
          )}
        </div>
      </section>

      {result && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              <div>
                <div className="text-xs text-slate-500">Verification Status</div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {result.verdict}
                </h2>
              </div>
            </div>
            <div className="font-mono text-xs text-slate-500">
              {result.modelUsed} {result.isFallback ? "· Basic Mode" : ""}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">Factual Claims Identified</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-slate-700">
                {result.factualClaims.length > 0 ? (
                  result.factualClaims.map((item, idx) => <li key={idx}>{item}</li>)
                ) : (
                  <li>No specific verifiable factual claim found.</li>
                )}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-900">Opinions & Value Judgments</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-slate-700">
                {result.opinionsDetected.length > 0 ? (
                  result.opinionsDetected.map((item, idx) => <li key={idx}>{item}</li>)
                ) : (
                  <li>No strong opinion markers separated.</li>
                )}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-900">What Evidence Is Missing</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-slate-700">
                {result.missingEvidence.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Suggested Verification Methods
              </h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-slate-700">
                {result.verificationSteps.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
            <span className="font-semibold">Honesty & Source Policy: </span>
            {result.cautionNote}
          </div>
        </section>
      )}
    </div>
  );
}
