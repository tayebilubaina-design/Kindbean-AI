import React, { useEffect, useRef, useState } from "react";
import {
  Award,
  BookOpenCheck,
  CheckCircle2,
  Clock3,
  HeartHandshake,
  RotateCcw,
  Sparkles,
  Sprout,
  XCircle,
} from "lucide-react";
import { kindAIController } from "../../ai/KindAIController";
import { useAppSession, type DeedStatus, type SubmitDeedResult } from "../../context/AppSessionContext";
import {
  ACHIEVEMENT_BADGES,
  KINDNESS_CHALLENGES,
  getTodaysQuote,
} from "../../services/kindBeanContent";
import blueMascotImg from "../../assets/images/kindbean_mascot_blue_1796389348552.jpg";
import pinkMascotImg from "../../assets/images/kindbean_mascot_pink_1796389348514.jpg";

function statusBadgeClasses(status: DeedStatus): string {
  if (status === "APPROVED") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (status === "PENDING") {
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  return "border-rose-200 bg-rose-50 text-rose-800";
}

function statusIcon(status: DeedStatus) {
  if (status === "APPROVED") return <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />;
  if (status === "PENDING") return <Clock3 className="h-4 w-4 text-amber-600 shrink-0" />;
  return <XCircle className="h-4 w-4 text-rose-600 shrink-0" />;
}

export function RewardsPage() {
  const {
    theme,
    points,
    isSignedIn,
    lastReadDate,
    deedHistory,
    setActivePage,
    loadMyDeeds,
    submitGoodDeed,
    submitVerifyAndEarn,
    claimDailyRead,
    completeChallenge,
  } = useAppSession();

  // KindSprout Good Deed state
  const [deedText, setDeedText] = useState("");
  const [deedSubmitting, setDeedSubmitting] = useState(false);
  const [deedStatusText, setDeedStatusText] = useState<string | null>(null);
  const [deedError, setDeedError] = useState<string | null>(null);
  const [deedResult, setDeedResult] = useState<SubmitDeedResult | null>(null);
  const deedSubmittingRef = useRef(false);
  const deedTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Existing Verify & Earn, Daily Reading & Challenges state
  const [practiceText, setPracticeText] = useState("");
  const [checking, setChecking] = useState(false);
  const [practiceFeedback, setPracticeFeedback] = useState<{
    awarded: number;
    note: string;
    coaching?: string;
  } | null>(null);
  const [practiceError, setPracticeError] = useState<string | null>(null);
  const verifySubmittingRef = useRef(false);

  const [readCountdown, setReadCountdown] = useState(5);
  const [mountTime] = useState(() => Date.now());
  const [readMsg, setReadMsg] = useState<string | null>(null);
  const readSubmittingRef = useRef(false);

  const [challengeMsg, setChallengeMsg] = useState<string | null>(null);
  const challengeSubmittingRef = useRef(false);
  const [mascotFailed, setMascotFailed] = useState(false);

  const isPink = theme === "pink-hero";
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";
  const softAccentBg = isPink
    ? "border-pink-200 bg-pink-50/60 text-pink-800"
    : "border-sky-200 bg-sky-50/60 text-sky-800";
  const mascotSrc = isPink ? pinkMascotImg : blueMascotImg;

  const todayStr = new Date().toISOString().slice(0, 10);
  const alreadyReadToday = lastReadDate === todayStr;

  useEffect(() => {
    if (isSignedIn) {
      void loadMyDeeds();
    }
  }, [isSignedIn, loadMyDeeds]);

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

  const handleSubmitDeed = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (deedSubmittingRef.current) return;

    const trimmed = deedText.trim();
    if (!trimmed) {
      setDeedError("Please describe the kind deed you performed before submitting.");
      setDeedResult(null);
      return;
    }

    deedSubmittingRef.current = true;
    setDeedSubmitting(true);
    setDeedError(null);
    setDeedStatusText("Evaluating your good deed...");

    try {
      const res = await submitGoodDeed(trimmed);
      setDeedResult(res);
      setDeedStatusText(
        res.submission.status === "APPROVED"
          ? `Approved! +${res.submission.points_awarded} points added.`
          : res.submission.status === "PENDING"
          ? "Submitted for review (0 points awarded yet)."
          : "Not approved (0 points awarded)."
      );
      if (res.submission.status === "APPROVED") {
        setDeedText("");
      }
    } catch (err) {
      setDeedError(
        err instanceof Error ? err.message : "Could not submit your good deed right now."
      );
      setDeedStatusText(null);
    } finally {
      setDeedSubmitting(false);
      deedSubmittingRef.current = false;
    }
  };

  const handleEditResubmit = (previousText: string) => {
    setDeedText(previousText);
    setDeedError(null);
    deedTextareaRef.current?.focus();
  };

  const handleVerifyAndEarn = async () => {
    if (verifySubmittingRef.current) return;
    const trimmed = practiceText.trim();
    if (trimmed.length < 4) {
      setPracticeError("Please write a short message (at least 4 characters).");
      return;
    }

    verifySubmittingRef.current = true;
    setPracticeError(null);
    setPracticeFeedback(null);
    setChecking(true);
    try {
      const result = await kindAIController.verifyAndCorrectMessage(trimmed);
      try {
        const rewardRes = await submitVerifyAndEarn(trimmed, result.isPositive);
        setPracticeFeedback({
          awarded: rewardRes.pointsAwarded,
          note: rewardRes.note,
          coaching: result.isPositive ? undefined : result.correctedSentence ?? undefined,
        });
      } catch (rewardErr) {
        setPracticeFeedback({
          awarded: 0,
          note:
            rewardErr instanceof Error
              ? rewardErr.message
              : result.isPositive
              ? "Your sentence is positive and respectful!"
              : "0 points rewarded — try the kinder version below.",
          coaching: result.isPositive ? undefined : result.correctedSentence ?? undefined,
        });
      }
    } catch (err) {
      setPracticeError(
        err instanceof Error ? err.message : "Could not check this message right now."
      );
    } finally {
      setChecking(false);
      verifySubmittingRef.current = false;
    }
  };

  const handleRead = async () => {
    if (readSubmittingRef.current) return;
    readSubmittingRef.current = true;
    setReadMsg(null);
    try {
      const res = await claimDailyRead(Date.now() - mountTime);
      setReadMsg(`+${res.pointsAwarded} points awarded for reading today's quote!`);
    } catch (err) {
      setReadMsg(err instanceof Error ? err.message : "Could not claim READ reward.");
    } finally {
      readSubmittingRef.current = false;
    }
  };

  const handleChallenge = async (id: string, title: string) => {
    if (challengeSubmittingRef.current) return;
    challengeSubmittingRef.current = true;
    setChallengeMsg(null);
    try {
      const res = await completeChallenge(id, title);
      setChallengeMsg(`Completed "${title}" (+${res.pointsAwarded} points)!`);
    } catch (err) {
      setChallengeMsg(err instanceof Error ? err.message : "Already completed today.");
    } finally {
      challengeSubmittingRef.current = false;
    }
  };

  return (
    <div className="space-y-6">
      {/* Points Header + Badges 100-500+ */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              KindSprout &amp; Rewards
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Share genuine good deeds in KindSprout, earn +10 points in Verify &amp; Earn, +2 points
              daily for reading reflections, and unlock badges at 100, 200, 300, 400, and 500+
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

      {/* KindSprout Deed Submission & Smart Reward System */}
      <section
        aria-labelledby="kindsprout-heading"
        className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            {!mascotFailed ? (
              <img
                src={mascotSrc}
                alt="KindBean Mascot"
                referrerPolicy="no-referrer"
                onError={() => setMascotFailed(true)}
                className="hidden h-12 w-12 shrink-0 rounded-2xl border border-slate-200 object-cover sm:block"
              />
            ) : (
              <div
                className={`hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-display text-sm font-bold text-white sm:flex ${
                  isPink ? "bg-pink-600" : "bg-sky-600"
                }`}
              >
                KB
              </div>
            )}
            <div>
              <div className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${softAccentBg}`}>
                <Sprout className="h-3.5 w-3.5" />
                <span>KindSprout · Smart Good Deed Rewards</span>
              </div>
              <h2
                id="kindsprout-heading"
                className="mt-2 font-display text-xl font-bold text-slate-900"
              >
                Share Your Good Deed
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Tell us how you made someone&apos;s day better!
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            <div className="font-semibold text-slate-800">Reward Tiers (Approved Only)</div>
            <div className="mt-0.5 tabular-nums">
              Everyday: +5 pts · Thoughtful: +10 pts · Community: +15 pts
            </div>
          </div>
        </div>

        {!isSignedIn && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
            <span>
              Guest Explorer mode active: your good deeds are evaluated immediately for session
              points. Sign in on Profile anytime to save points &amp; history permanently.
            </span>
            <button
              type="button"
              onClick={() => setActivePage("profile")}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap hover:bg-slate-100"
            >
              Sign In / Profile
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmitDeed(e)} className="mt-5 space-y-3">
          <label htmlFor="kindsprout-deed-input" className="sr-only">
            Describe the kind deed you performed
          </label>
          <textarea
            ref={deedTextareaRef}
            id="kindsprout-deed-input"
            rows={3}
            maxLength={1000}
            value={deedText}
            onChange={(e) => setDeedText(e.target.value)}
            placeholder="Describe the kind deed you performed..."
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={deedSubmitting}
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 ${primaryBtn}`}
              >
                <HeartHandshake className="h-4 w-4" />
                <span>{deedSubmitting ? "Evaluating Deed..." : "Submit Deed"}</span>
              </button>

              {deedStatusText && (
                <span
                  role="status"
                  className="text-xs font-medium text-slate-700"
                >
                  {deedStatusText}
                </span>
              )}
            </div>

            <span className="text-xs text-slate-400 tabular-nums">
              {deedText.length}/1000
            </span>
          </div>
        </form>

        {deedError && (
          <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-800">
            {deedError}
          </div>
        )}

        {deedResult && (
          <div
            aria-live="polite"
            className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {statusIcon(deedResult.submission.status)}
                <span
                  className={`rounded-lg border px-2.5 py-0.5 text-xs font-bold ${statusBadgeClasses(
                    deedResult.submission.status
                  )}`}
                >
                  {deedResult.submission.status}
                </span>
                <span className="text-xs font-semibold text-slate-700">
                  {deedResult.submission.tier_label}
                </span>
              </div>

              <div className="font-display text-lg font-bold text-slate-900 tabular-nums">
                {deedResult.submission.points_awarded > 0
                  ? `+${deedResult.submission.points_awarded} points earned`
                  : "0 points earned"}
              </div>
            </div>

            <dl className="mt-4 space-y-2.5 text-sm">
              <div>
                <dt className="text-xs font-semibold text-slate-500">Deed submitted</dt>
                <dd className="mt-0.5 text-slate-900">“{deedResult.submission.deed_text}”</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500">Evaluation result</dt>
                <dd className="mt-0.5 text-slate-700">
                  {deedResult.submission.evaluation_reason}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500">Encouraging message</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {deedResult.submission.encouraging_message}
                </dd>
              </div>
            </dl>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
              <span>{deedResult.submission.assessment_source}</span>
              {deedResult.submission.status !== "APPROVED" && (
                <button
                  type="button"
                  onClick={() => handleEditResubmit(deedResult.submission.deed_text)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Edit &amp; Resubmit
                </button>
              )}
            </div>
          </div>
        )}

        {/* KindSprout Submission History */}
        <div className="mt-6 border-t border-slate-100 pt-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Your KindSprout Deed History
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {deedHistory.length} {deedHistory.length === 1 ? "entry" : "entries"}
            </span>
          </div>

          {deedHistory.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              No deeds submitted yet. Describe a kind action above to earn your first KindSprout
              points!
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {deedHistory.map((item) => (
                <li
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {statusIcon(item.status)}
                      <span
                        className={`rounded-md border px-2 py-0.5 font-bold ${statusBadgeClasses(
                          item.status
                        )}`}
                      >
                        {item.status}
                      </span>
                      <span className="font-mono font-semibold text-slate-800 tabular-nums">
                        {item.points_awarded > 0 ? `+${item.points_awarded} pts` : "0 pts"}
                      </span>
                    </div>
                    <span className="text-slate-400 tabular-nums">
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                  </div>

                  <p className="mt-2 text-sm font-medium text-slate-900">“{item.deed_text}”</p>
                  <p className="mt-1 text-slate-600">{item.evaluation_reason}</p>

                  {item.status !== "APPROVED" && (
                    <button
                      type="button"
                      onClick={() => handleEditResubmit(item.deed_text)}
                      className="mt-2.5 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Edit &amp; Resubmit
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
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
