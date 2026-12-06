import React, { useEffect, useState } from "react";
import { Award, BookOpenCheck, CheckCircle2, Sparkles } from "lucide-react";
import { kindAIController } from "../../ai/KindAIController";
import { useAppSession } from "../../context/AppSessionContext";
import {
  ACHIEVEMENT_BADGES,
  KINDNESS_CHALLENGES,
  getTodaysQuote,
} from "../../services/kindBeanContent";

export function RewardsPage() {
  const {
    theme,
    points,
    lastReadDate,
    submitVerifyAndEarn,
    claimDailyRead,
    completeChallenge,
  } = useAppSession();

  const [practiceText, setPracticeText] = useState("");
  const [checking, setChecking] = useState(false);
  const [practiceFeedback, setPracticeFeedback] = useState<{
    awarded: number;
    note: string;
    coaching?: string;
  } | null>(null);
  const [practiceError, setPracticeError] = useState<string | null>(null);

  const [readCountdown, setReadCountdown] = useState(5);
  const [mountTime] = useState(() => Date.now());
  const [readMsg, setReadMsg] = useState<string | null>(null);
  const [challengeMsg, setChallengeMsg] = useState<string | null>(null);

  const isPink = theme === "pink-hero";
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";

  const todayStr = new Date().toISOString().slice(0, 10);
  const alreadyReadToday = lastReadDate === todayStr;

  useEffect(() => {
    if (alreadyReadToday) {
      setReadCountdown(0);
      return;
    }
    const timer = setInterval(() => {
      setReadCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [alreadyReadToday]);

  const quote = getTodaysQuote();

  const handleVerifyAndEarn = async () => {
    const trimmed = practiceText.trim();
    if (trimmed.length < 4) {
      setPracticeError("Please write a short message (at least 4 characters).");
      return;
    }

    setPracticeError(null);
    setPracticeFeedback(null);
    setChecking(true);
    try {
      const result = await kindAIController.verifyAndCorrectMessage(trimmed);
      const rewardRes = await submitVerifyAndEarn(trimmed, result.isPositive);
      setPracticeFeedback({
        awarded: rewardRes.pointsAwarded,
        note: rewardRes.note,
        coaching: result.isPositive ? undefined : result.correctedSentence ?? undefined,
      });
    } catch (err) {
      setPracticeError(
        err instanceof Error ? err.message : "Could not check this message right now."
      );
    } finally {
      setChecking(false);
    }
  };

  const handleRead = async () => {
    setReadMsg(null);
    try {
      const res = await claimDailyRead(Date.now() - mountTime);
      setReadMsg(`+${res.pointsAwarded} points awarded for reading today's quote!`);
    } catch (err) {
      setReadMsg(err instanceof Error ? err.message : "Could not claim READ reward.");
    }
  };

  const handleChallenge = async (id: string, title: string) => {
    setChallengeMsg(null);
    try {
      const res = await completeChallenge(id, title);
      setChallengeMsg(`Completed "${title}" (+${res.pointsAwarded} points)!`);
    } catch (err) {
      setChallengeMsg(err instanceof Error ? err.message : "Already completed today.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Points Header + Badges 100-500+ */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Rewards &amp; Badges
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Earn +10 points for positive messages in Verify &amp; Earn, +2 points once a day for
              reading the daily reflection, and unlock badges at 100, 200, 300, 400, and 500+
              points.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3 text-right">
            <div className="text-xs font-medium text-slate-500">Your Total</div>
            <div className="font-display text-3xl font-bold text-slate-900 tabular-nums">
              {points} pts
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {ACHIEVEMENT_BADGES.map((badge) => {
            const unlocked = points >= badge.points;
            return (
              <div
                key={badge.points}
                className={`rounded-2xl border p-4 transition-colors ${
                  unlocked
                    ? isPink
                      ? "border-pink-300 bg-pink-50/70"
                      : "border-sky-300 bg-sky-50/70"
                    : "border-slate-200 bg-slate-50 opacity-75"
                }`}
              >
                <div className="flex items-center justify-between text-xs font-mono font-semibold text-slate-700 tabular-nums">
                  <span>{badge.points} pts</span>
                  {unlocked && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                </div>
                <div className="mt-1.5 font-display text-sm font-bold text-slate-900">
                  {badge.title}
                </div>
                <p className="mt-1 text-xs leading-snug text-slate-600">{badge.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Verify & Earn Practice + Daily Read */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Award className="h-4 w-4" />
            <span>Quick Verify &amp; Earn (+10 Points)</span>
          </div>
          <h2 className="mt-1 font-display text-lg font-bold text-slate-900">
            Write a positive, kind message
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Positive messages earn +10 points. If a sentence sounds negative, you earn 0 points and
            KindBean corrects your sentence instead!
          </p>

          <textarea
            rows={3}
            value={practiceText}
            onChange={(e) => setPracticeText(e.target.value)}
            placeholder="Example: Great job on our science slides today! Want help reviewing the notes?"
            className="mt-4 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
          />

          {practiceError && (
            <p className="mt-2 text-xs font-medium text-rose-700">{practiceError}</p>
          )}

          <button
            type="button"
            disabled={checking}
            onClick={() => void handleVerifyAndEarn()}
            className={`mt-4 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 ${primaryBtn}`}
          >
            {checking ? "Verifying..." : "Verify & Earn (+10 pts)"}
          </button>

          {practiceFeedback && (
            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
              <div className="font-semibold">{practiceFeedback.note}</div>
              {practiceFeedback.coaching && (
                <p className="mt-2 text-xs text-slate-700">
                  <span className="font-semibold text-emerald-700">Corrected sentence: </span>
                  “{practiceFeedback.coaching}”
                </p>
              )}
            </div>
          )}
        </section>

        <section className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <BookOpenCheck className="h-4 w-4" />
              <span>Daily Motivational Reading (+2 Points)</span>
            </div>
            <blockquote className="mt-3 text-base font-medium leading-relaxed text-slate-900">
              “{quote.quote}”
            </blockquote>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">{quote.reflection}</p>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            {alreadyReadToday ? (
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Already claimed today — come back tomorrow!
              </div>
            ) : readCountdown > 0 ? (
              <p className="text-xs text-slate-500 tabular-nums">
                READ button unlocks in {readCountdown} seconds...
              </p>
            ) : (
              <button
                type="button"
                onClick={() => void handleRead()}
                className={`rounded-xl px-5 py-2.5 text-sm font-semibold ${primaryBtn}`}
              >
                READ (+2 Points)
              </button>
            )}
            {readMsg && <p className="mt-2 text-xs font-medium text-slate-700">{readMsg}</p>}
          </div>
        </section>
      </div>

      {/* Kindness Challenges */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          <Sparkles className="h-4 w-4" />
          <span>Kindness Challenges (+10 Points Each)</span>
        </div>
        {challengeMsg && (
          <p className="mt-2 text-xs font-semibold text-emerald-700">{challengeMsg}</p>
        )}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {KINDNESS_CHALLENGES.map((ch) => (
            <div
              key={ch.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-4"
            >
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Daily Action</span>
                  <span className="tabular-nums">+{ch.points} pts</span>
                </div>
                <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                  {ch.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{ch.description}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleChallenge(ch.id, ch.title)}
                className="mt-4 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Mark Completed
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
