import React, { useState } from "react";
import { AlertCircle, CheckCircle, FileCheck2, HelpCircle } from "lucide-react";
import { kindAIController, type UnifiedTruthCheckOutput } from "../../ai/KindAIController";
import { useAppSession } from "../../context/AppSessionContext";
import { CloudAIConsentBanner, ProviderNoticeBanner } from "../AI/AIRouterNotice";

const SAMPLE_CLAIMS = [
  {
    label: "School rumor",
    text: "Someone in chat said all exams next week are canceled, and everyone thinks it's true!",
  },
  {
    label: "Health claim",
    text: "A video with 50k likes claims drinking lemon water cures every cold in 24 hours.",
  },
  {
    label: "Fact + opinion mix",
    text: "Our town added three bike lanes in October, which proves nobody wants to take buses anymore.",
  },
];

export function TruthCheckPage() {
  const { theme, logLocalGuestActivity } = useAppSession();
  const [claim, setClaim] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UnifiedTruthCheckOutput | null>(null);

  const isPink = theme === "pink-hero";
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";

  const handleCheck = async () => {
    const trimmed = claim.trim();
    if (!trimmed) {
      setError("Please paste a claim or post to explore.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const output = await kindAIController.analyseClaim(trimmed);
      setResult(output);
      logLocalGuestActivity("TruthCheck", "Examined a claim for facts and missing evidence", "truthcheck_used");
    } catch {
      setError("KindBean is temporarily unavailable. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <h1 className="font-display text-2xl font-bold text-slate-900">TruthCheck</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
          Think before you share. Paste a rumor, headline, or post to separate facts from opinions
          and see what proof is missing.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_CLAIMS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => {
                setClaim(s.text);
                setError(null);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Try: {s.label}
            </button>
          ))}
        </div>

        <div className="mt-5">
          <label htmlFor="tc-claim" className="block text-sm font-medium text-slate-800">
            Claim or post to explore
          </label>
          <textarea
            id="tc-claim"
            rows={4}
            value={claim}
            onChange={(e) => setClaim(e.target.value)}
            placeholder="Paste a headline, rumor, or social post..."
            className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
          />
        </div>

        {error && <p className="mt-3 text-xs font-medium text-rose-700">{error}</p>}

        <div className="mt-5">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleCheck()}
            className={`inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${primaryBtn}`}
          >
            <FileCheck2 className="h-4 w-4" />
            {loading ? "Exploring..." : "Explore Claim"}
          </button>
        </div>

        <CloudAIConsentBanner />
      </section>

      {result && (
        <div className="space-y-4">
          <ProviderNoticeBanner
            modeUsed={result.modeUsed}
            fallbackNotice={result.fallbackNotice}
          />
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <div className="text-xs font-medium text-slate-500">Claim Category</div>
              <h2 className="mt-0.5 font-display text-xl font-bold text-slate-900">
                {result.claimCategory}
              </h2>
            </div>
            <span className="text-xs text-slate-500">{result.modeUsed}</span>
          </div>

          <div className="mt-5 rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <div className="text-xs font-semibold text-slate-700">Entered Claim</div>
            <p className="mt-1 text-sm text-slate-800">{claim}</p>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <CheckCircle className="h-4 w-4 text-sky-600" />
                <span>Available Evidence & Sources</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                {result.availableEvidence}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                KindBean never invents citations or claims news is verified without reliable proof.
              </p>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                <AlertCircle className="h-4 w-4" />
                <span>Missing Evidence</span>
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-amber-950">
                {result.missingEvidence.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <HelpCircle className="h-4 w-4 text-slate-600" />
                <span>Uncertainty</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                {result.uncertainty}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 p-4">
              <h3 className="text-xs font-semibold text-slate-800">Explanation</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                {result.explanation}
              </p>
            </div>
          </div>
        </section>
        </div>
      )}
    </div>
  );
}
