import React, { useState } from "react";
import {
  ArrowRight,
  Award,
  BadgeCheck,
  Check,
  CheckCircle2,
  Copy,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  kindAIController,
  type UnifiedVerifyAndEarnOutput,
} from "../../ai/KindAIController";
import { useAppSession } from "../../context/AppSessionContext";
import { CloudAIConsentBanner, ProviderNoticeBanner } from "../AI/AIRouterNotice";

const SAMPLE_SENTENCES = [
  {
    label: "Positive teamwork",
    msg: "Great job on your science poster! Let me know if you want help finishing the last slide.",
  },
  {
    label: "Negative blame",
    msg: "You never help with anything, you are ruining our whole project!",
  },
  {
    label: "Negative reply",
    msg: "Shut up, nobody asked for your opinion.",
  },
  {
    label: "Kind appreciation",
    msg: "Thank you for saving me a seat at lunch today—I really appreciated it!",
  },
];

export function VerifyAndEarnPage() {
  const { theme, points, submitVerifyAndEarn } = useAppSession();
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    analysis: UnifiedVerifyAndEarnOutput;
    pointsAwarded: number;
    rewardNote: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const isPink = theme === "pink-hero";
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";
  const accentBadge = isPink
    ? "border-pink-200 bg-pink-50 text-pink-800"
    : "border-sky-200 bg-sky-50 text-sky-800";

  const handleVerify = async () => {
    const trimmed = text.trim();
    if (trimmed.length < 4) {
      setError("Please type a sentence (at least 4 characters) to verify.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const analysis = await kindAIController.verifyAndCorrectMessage(trimmed);

      try {
        const rewardRes = await submitVerifyAndEarn(trimmed, analysis.isPositive);
        setResult({
          analysis,
          pointsAwarded: rewardRes.pointsAwarded,
          rewardNote: rewardRes.note,
        });
      } catch (rewardErr) {
        if (analysis.isPositive) {
          // Already earned points for this exact positive sentence today
          setResult({
            analysis,
            pointsAwarded: 0,
            rewardNote:
              rewardErr instanceof Error
                ? rewardErr.message
                : "You already earned points for this exact sentence today.",
          });
        } else {
          setResult({
            analysis,
            pointsAwarded: 0,
            rewardNote:
              "0 points rewarded — this sentence sounded negative. Try the corrected version below!",
          });
        }
      }
    } catch {
      setError("KindBean could not check this message right now. Please try again.");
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
      // Ignore clipboard failures
    }
  };

  const handleUseCorrected = (corrected: string) => {
    setText(corrected);
    setError(null);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Verify &amp; Earn
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
              Write a positive, respectful sentence to earn <strong>+10 kindness points</strong>.
              If your sentence sounds negative or harsh, you earn <strong>0 points</strong> and
              KindBean corrects your sentence into a kinder version.
            </p>
          </div>
          <div className={`rounded-2xl border px-4 py-2.5 text-right ${accentBadge}`}>
            <div className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
              Your Points
            </div>
            <div className="font-display text-2xl font-bold tabular-nums">{points} pts</div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_SENTENCES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => {
                setText(ex.msg);
                setError(null);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Try: {ex.label}
            </button>
          ))}
        </div>

        <div className="mt-5">
          <label htmlFor="ve-input" className="block text-sm font-medium text-slate-800">
            Write your message or sentence
          </label>
          <textarea
            id="ve-input"
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type a message here... Positive & kind messages earn +10 points!"
            className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
          />
        </div>

        {error && <p className="mt-3 text-xs font-medium text-rose-700">{error}</p>}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleVerify()}
            className={`inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${primaryBtn}`}
          >
            <BadgeCheck className="h-4 w-4" />
            {loading ? "Verifying..." : "Verify & Earn (+10 pts)"}
          </button>
          <span className="text-xs text-slate-500">
            Positive message = +10 pts · Negative sentence = 0 pts + corrected sentence
          </span>
        </div>

        <CloudAIConsentBanner />
      </section>

      {result && (
        <section className="space-y-4">
          <ProviderNoticeBanner
            modeUsed={result.analysis.modeUsed}
            fallbackNotice={result.analysis.fallbackNotice}
          />
          {result.analysis.adultSupportBanner && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-950">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
                <div>
                  <h2 className="font-display font-bold">
                    {result.analysis.adultSupportBanner.heading}
                  </h2>
                  <p className="mt-1 leading-relaxed">
                    {result.analysis.adultSupportBanner.message}
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">
                    {result.analysis.adultSupportBanner.resources.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
                result.analysis.isPositive
                  ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                  : "border-amber-200 bg-amber-50 text-amber-950"
              }`}
            >
              <div className="flex items-center gap-3">
                {result.analysis.isPositive ? (
                  <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
                ) : (
                  <Award className="h-6 w-6 shrink-0 text-amber-700" />
                )}
                <div>
                  <div className="font-display text-base font-bold">
                    {result.analysis.isPositive
                      ? result.pointsAwarded > 0
                        ? `+${result.pointsAwarded} Points Earned! Positive Message`
                        : "Positive Message Verified"
                      : "0 Points — Negative Sentence"}
                  </div>
                  <p className="mt-0.5 text-xs">{result.rewardNote}</p>
                </div>
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums">
                {result.pointsAwarded > 0 ? `+${result.pointsAwarded} pts` : "0 pts"}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <h2 className="text-xs font-semibold text-slate-800">Why</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                  {result.analysis.explanation}
                </p>
                {result.analysis.sentimentSignal && (
                  <p className="mt-2 text-xs text-slate-500">
                    Signal: {result.analysis.sentimentSignal}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-800">Kindness Tip</h2>
                  <span className="text-[11px] text-slate-500">{result.analysis.modeUsed}</span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                  {result.analysis.tip}
                </p>
              </div>
            </div>

            {!result.analysis.isPositive && result.analysis.correctedSentence && (
              <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                    <Sparkles className="h-4 w-4 text-emerald-700" />
                    <span>Corrected Positive Sentence</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy(result.analysis.correctedSentence ?? "")}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
                    <button
                      type="button"
                      onClick={() =>
                        handleUseCorrected(result.analysis.correctedSentence ?? "")
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <span>Use Corrected Sentence</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-3 text-base font-medium leading-relaxed text-slate-900">
                  “{result.analysis.correctedSentence}”
                </p>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
