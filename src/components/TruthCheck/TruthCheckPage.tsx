import React, { useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  HelpCircle,
  Loader2,
  RotateCcw,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { kindAIController, type UnifiedTruthCheckOutput } from "../../ai/KindAIController";
import { useAppSession } from "../../context/AppSessionContext";
import { ProviderNoticeBanner } from "../AI/AIRouterNotice";

const SAMPLE_CLAIMS = [
  {
    label: "Space mission",
    text: "India's Chandrayaan-3 landed near the Moon's south polar region.",
  },
  {
    label: "Tech comparison",
    text: "JavaScript and Java are the same programming language.",
  },
  {
    label: "Outdated fact",
    text: "Pluto is the ninth planet in our solar system.",
  },
  {
    label: "School rumor",
    text: "Someone in chat said all exams next week are canceled, and everyone thinks it's true!",
  },
];

const VERDICT_STYLES: Record<
  UnifiedTruthCheckOutput["verdict"],
  { badge: string; panel: string; icon: React.ComponentType<{ className?: string }> }
> = {
  TRUE: {
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
    panel: "border-emerald-200/80",
    icon: CheckCircle2,
  },
  "MOSTLY TRUE": {
    badge: "border-teal-200 bg-teal-50 text-teal-800",
    panel: "border-teal-200/80",
    icon: CheckCircle2,
  },
  "PARTLY TRUE": {
    badge: "border-amber-200 bg-amber-50 text-amber-900",
    panel: "border-amber-200/80",
    icon: AlertTriangle,
  },
  FALSE: {
    badge: "border-rose-200 bg-rose-50 text-rose-800",
    panel: "border-rose-200/80",
    icon: XCircle,
  },
  MISLEADING: {
    badge: "border-orange-200 bg-orange-50 text-orange-900",
    panel: "border-orange-200/80",
    icon: ShieldAlert,
  },
  OUTDATED: {
    badge: "border-violet-200 bg-violet-50 text-violet-800",
    panel: "border-violet-200/80",
    icon: Clock,
  },
  UNVERIFIABLE: {
    badge: "border-slate-300 bg-slate-100 text-slate-800",
    panel: "border-slate-200",
    icon: HelpCircle,
  },
  "INSUFFICIENT INFORMATION": {
    badge: "border-slate-300 bg-slate-100 text-slate-800",
    panel: "border-slate-200",
    icon: HelpCircle,
  },
  UNVERIFIED: {
    badge: "border-slate-200 bg-slate-100 text-slate-800",
    panel: "border-slate-200",
    icon: HelpCircle,
  },
};

function safeLinkUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function TruthCheckPage() {
  const { theme, logLocalGuestActivity } = useAppSession();
  const [claim, setClaim] = useState("");
  const [submittedClaim, setSubmittedClaim] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UnifiedTruthCheckOutput | null>(null);
  const isSubmittingRef = useRef(false);
  const requestSeqRef = useRef(0);

  const isPink = theme === "pink-hero";
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";
  const focusRing = isPink
    ? "focus:border-pink-500 focus:ring-2 focus:ring-pink-100"
    : "focus:border-sky-500 focus:ring-2 focus:ring-sky-100";

  const handleCheck = async () => {
    if (isSubmittingRef.current) return;

    const trimmed = claim.trim();
    if (!trimmed) {
      setError("Please enter a statement, headline, or claim to check.");
      setResult(null);
      return;
    }

    isSubmittingRef.current = true;
    const reqId = ++requestSeqRef.current;
    setError(null);
    setResult(null);
    setSubmittedClaim(trimmed);
    setLoading(true);

    try {
      const output = await kindAIController.analyseClaim(trimmed);
      if (reqId !== requestSeqRef.current) return;
      setResult(output);
      logLocalGuestActivity(
        "TruthCheck",
        `Checked claim (${output.verdict})`,
        "truthcheck_used"
      );
    } catch {
      if (reqId !== requestSeqRef.current) return;
      setError("TruthCheck could not complete this verification. Please try again.");
    } finally {
      isSubmittingRef.current = false;
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleClear = () => {
    requestSeqRef.current += 1;
    isSubmittingRef.current = false;
    setClaim("");
    setSubmittedClaim("");
    setResult(null);
    setError(null);
    setLoading(false);
  };

  const verdictStyle = result ? VERDICT_STYLES[result.verdict] : VERDICT_STYLES.UNVERIFIED;
  const VerdictIcon = verdictStyle.icon;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">TruthCheck</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
              Think before you share. Check claims against Google Fact Check reviews, official
              references, scientific literature, and news archives—never guesswork.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_CLAIMS.map((s) => (
            <button
              key={s.label}
              type="button"
              disabled={loading}
              onClick={() => {
                setClaim(s.text);
                setError(null);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Try: {s.label}
            </button>
          ))}
        </div>

        <div className="mt-5">
          <label htmlFor="tc-claim" className="block text-sm font-semibold text-slate-800">
            Statement or claim to fact-check
          </label>
          <textarea
            id="tc-claim"
            rows={4}
            value={claim}
            onChange={(e) => {
              setClaim(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Paste a claim, news statement, science fact, or social post..."
            className={`mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none ${focusRing}`}
          />
        </div>

        {error && (
          <p role="alert" className="mt-3 text-xs font-medium text-rose-700">
            {error}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleCheck()}
            className={`inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${primaryBtn}`}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileCheck2 className="h-4 w-4" />
            )}
            {loading ? "Checking Sources..." : "Check Claim"}
          </button>

          {(claim.length > 0 || result !== null) && !loading && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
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
          className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700 shadow-xs"
        >
          <div className="flex items-center gap-2.5 font-medium text-slate-900">
            <Search className="h-4 w-4 animate-pulse text-sky-600" />
            <span>
              Searching Google Fact Check records, scientific references, and public news
              archives...
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Comparing retrieved evidence and checking link validity before assigning a verdict.
          </p>
        </section>
      )}

      {result && !loading && (
        <div className="space-y-5" aria-live="polite">
          <ProviderNoticeBanner
            modeUsed={result.modeUsed}
            fallbackNotice={result.fallbackNotice}
          />

          <section
            className={`rounded-3xl border bg-white p-6 shadow-xs sm:p-8 ${verdictStyle.panel}`}
          >
            {/* Verdict + Timestamp Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
              <div>
                <div className="text-xs font-semibold text-slate-500">
                  TruthCheck Verdict · {result.claimCategory}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 font-display text-base font-bold tracking-tight ${verdictStyle.badge}`}
                  >
                    <VerdictIcon className="h-4 w-4" />
                    {result.verdict}
                  </span>
                  <span className="text-sm font-medium text-slate-800">
                    {result.verdictSummary}
                  </span>
                </div>
              </div>

              <div className="text-right text-xs text-slate-500">
                <div>
                  Last checked:{" "}
                  <span className="font-medium text-slate-700">
                    {new Date(result.checkedAt).toLocaleString()}
                  </span>
                </div>
                <div className="mt-0.5">
                  {result.independentSourceCount} independent source
                  {result.independentSourceCount === 1 ? "" : "s"}
                  {result.cacheHit ? " · Cached snapshot" : ""}
                </div>
              </div>
            </div>

            {/* Checked Claim & Search Query */}
            <div className="mt-5 rounded-2xl border border-slate-100 bg-slate-50 p-4">
              <div className="text-xs font-semibold text-slate-600">Checked Claim</div>
              <p className="mt-1 text-sm font-medium text-slate-900">
                {submittedClaim || claim}
              </p>
              {result.searchQueryUsed && (
                <div className="mt-2 text-[11px] text-slate-500">
                  Search focus: <span className="font-mono">{result.searchQueryUsed}</span>
                </div>
              )}
            </div>

            {/* Claim Breakdown (individual factual assertions) */}
            {result.claimBreakdown && result.claimBreakdown.length > 0 && (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
                <div className="text-xs font-semibold text-slate-800">
                  Claim Breakdown ({result.claimBreakdown.length} assertion
                  {result.claimBreakdown.length === 1 ? "" : "s"})
                </div>
                <div className="mt-2.5 space-y-2">
                  {result.claimBreakdown.map((item, idx) => {
                    const itemStyle =
                      VERDICT_STYLES[item.verdict] ?? VERDICT_STYLES["INSUFFICIENT INFORMATION"];
                    return (
                      <div
                        key={`${idx}-${item.assertion.slice(0, 24)}`}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900">
                            {idx + 1}. {item.assertion}
                          </div>
                          <p className="mt-0.5 leading-relaxed text-slate-600">{item.note}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-lg border px-2.5 py-0.5 font-mono text-[11px] font-bold ${itemStyle.badge}`}
                        >
                          {item.verdict}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Confidence & Knowledge Limitations */}
            {(result.confidence || result.knowledgeLimitations) && (
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                {result.confidence && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold text-slate-800">
                        Confidence Estimate
                      </span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {result.confidence.level} ({result.confidence.score}%)
                      </span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-slate-600">
                      {result.confidence.disclaimer}
                    </p>
                  </div>
                )}

                {result.knowledgeLimitations && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">
                        Knowledge Limitations
                      </span>
                      <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                        {result.knowledgeLimitations.category.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-slate-600">
                      {result.knowledgeLimitations.explanation}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Source disagreement notice if applicable */}
            {result.conflictingSourcesNote && (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>Sources Disagree</span>
                </div>
                <p className="mt-1 leading-relaxed">{result.conflictingSourcesNote}</p>
              </div>
            )}

            {/* What Sources Say vs AI/Engine Conclusion vs Uncertainty */}
            <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Search className="h-4 w-4 text-sky-600" />
                  <span>What the Sources Say</span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  {result.whatSourcesSay}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <FileCheck2 className="h-4 w-4 text-emerald-600" />
                  <span>Comparison & Reasoning</span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  {result.analysisConclusion}
                </p>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>What Remains Uncertain</span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-amber-950">
                  {result.uncertainty}
                </p>
                {result.missingEvidence.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-amber-900">
                    {result.missingEvidence.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Source Cards */}
            <div className="mt-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Retrieved Sources ({result.sources.length})
                </h2>
                <span className="text-xs text-slate-500">
                  Ranked by institutional credibility · Click links to verify independently
                </span>
              </div>

              {result.sources.length === 0 ? (
                <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700">
                  <div className="font-semibold text-slate-900">
                    {result.searchServiceUnavailable
                      ? "Search Services Temporarily Unavailable"
                      : "No Reliable Supporting or Contradicting Sources Found"}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {result.searchServiceUnavailable
                      ? "KindBean could not reach external verification services right now. No sources or verdicts were guessed."
                      : "None of the queried authoritative archives returned clear evidence matching this claim, so it remains Unverified."}
                  </p>
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {result.sources.map((src) => {
                    const href = safeLinkUrl(src.url);
                    return (
                      <article
                        key={src.id}
                        className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-4"
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-semibold text-slate-700">
                              Tier {src.credibilityTier} · {src.credibilityLabel}
                            </span>
                            {src.publishedAt && (
                              <span className="text-slate-500">{src.publishedAt}</span>
                            )}
                          </div>

                          <h3 className="mt-2 font-display text-sm font-bold text-slate-900">
                            {src.title}
                          </h3>
                          <div className="mt-0.5 text-xs font-medium text-slate-600">
                            {src.publisher}
                          </div>
                          <p className="mt-2 text-xs leading-relaxed text-slate-700">
                            {src.evidenceSummary}
                          </p>
                        </div>

                        {href && (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-3 inline-flex items-center gap-1.5 self-start text-xs font-semibold text-sky-700 hover:underline"
                          >
                            <span>View Source</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Provider status summary */}
            {result.providerStatuses.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="text-[11px] font-semibold text-slate-500">
                  Verification Services Checked
                </div>
                <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                  {result.providerStatuses.map((p) => (
                    <span
                      key={p.id}
                      title={p.detail}
                      className={`rounded-lg border px-2.5 py-1 font-medium ${
                        p.status === "ok"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : p.status === "quota_exceeded" || p.status === "unavailable"
                          ? "border-amber-200 bg-amber-50 text-amber-900"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      {p.name}: {p.status.replace(/_/g, " ")}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
