import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Award,
  BadgeCheck,
  BookOpenCheck,
  CheckCircle2,
  FileCheck2,
  MessageCircleHeart,
  Sparkles,
} from "lucide-react";
import { useAppSession } from "../../context/AppSessionContext";
import {
  ACHIEVEMENT_BADGES,
  KINDNESS_CHALLENGES,
  getTodaysQuote,
} from "../../services/kindBeanContent";

export function HomeDashboard() {
  const {
    theme,
    points,
    lastReadDate,
    recentActivity,
    setActivePage,
    claimDailyRead,
    completeChallenge,
  } = useAppSession();

  const [mascotFailed, setMascotFailed] = useState(false);
  const [readCountdown, setReadCountdown] = useState(5);
  const [mountTime] = useState(() => Date.now());
  const [readStatus, setReadStatus] = useState<string | null>(null);
  const [challengeStatus, setChallengeStatus] = useState<string | null>(null);

  const isPink = theme === "pink-hero";
  const mascotSrc = isPink
    ? "/src/assets/images/kindbean_mascot_pink_1796389348514.jpg"
    : "/src/assets/images/kindbean_mascot_blue_1796389348552.jpg";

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
  const dailyChallenge = KINDNESS_CHALLENGES[new Date().getDate() % KINDNESS_CHALLENGES.length];
  const nextMilestone =
    ACHIEVEMENT_BADGES.find((b) => points < b.points) ??
    ACHIEVEMENT_BADGES[ACHIEVEMENT_BADGES.length - 1];
  const prevMilestonePts =
    ACHIEVEMENT_BADGES.filter((b) => b.points <= points).slice(-1)[0]?.points ?? 0;
  const progressPct =
    points >= nextMilestone.points
      ? 100
      : Math.min(
          100,
          Math.round(
            ((points - prevMilestonePts) /
              Math.max(1, nextMilestone.points - prevMilestonePts)) *
              100
          )
        );

  const handleClaimRead = async () => {
    setReadStatus(null);
    try {
      const res = await claimDailyRead(Date.now() - mountTime);
      setReadStatus(`+${res.pointsAwarded} points earned for today's reflection!`);
    } catch (err) {
      setReadStatus(
        err instanceof Error ? err.message : "Could not claim today's reading reward."
      );
    }
  };

  const handleCompleteChallenge = async () => {
    setChallengeStatus(null);
    try {
      const res = await completeChallenge(dailyChallenge.id, dailyChallenge.title);
      setChallengeStatus(`Challenge complete! +${res.pointsAwarded} kindness points.`);
    } catch (err) {
      setChallengeStatus(
        err instanceof Error ? err.message : "Already completed today."
      );
    }
  };

  const primaryBtnClass = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";

  const cardHoverBorder = isPink
    ? "hover:border-pink-300"
    : "hover:border-sky-300";

  const accentIconBg = isPink
    ? "bg-pink-50 text-pink-700 border-pink-100"
    : "bg-sky-50 text-sky-700 border-sky-100";

  const progressFill = isPink ? "bg-pink-600" : "bg-sky-600";

  const mainCards = [
    {
      title: "VERIFY & EARN",
      description: "Type a positive message for +10 points, or get negative sentences corrected.",
      buttonLabel: "Verify & Earn",
      icon: BadgeCheck,
      target: "verify-earn" as const,
    },
    {
      title: "EMPATHYBOT",
      description: "Find kinder ways to communicate.",
      buttonLabel: "Chat with EmpathyBot",
      icon: MessageCircleHeart,
      target: "empathybot" as const,
    },
    {
      title: "TRUTHCHECK",
      description: "Think before you share. Explore information carefully.",
      buttonLabel: "Check a Claim",
      icon: FileCheck2,
      target: "truthcheck" as const,
    },
    {
      title: "REWARDS & BADGES",
      description: "Unlock badges, read daily quotes, and complete kindness challenges.",
      buttonLabel: "Open Rewards",
      icon: Award,
      target: "rewards" as const,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <section
        className={`flex flex-col justify-between gap-6 rounded-3xl border bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:p-8 ${
          isPink ? "border-pink-100" : "border-sky-100"
        }`}
      >
        <div className="flex items-center gap-5">
          {!mascotFailed ? (
            <img
              src={mascotSrc}
              alt="KindBean Mascot"
              referrerPolicy="no-referrer"
              onError={() => setMascotFailed(true)}
              className="h-20 w-20 shrink-0 rounded-2xl border border-slate-200 object-cover shadow-xs"
            />
          ) : (
            <div
              className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-slate-200 font-display text-2xl font-bold ${accentIconBg}`}
            >
              KB
            </div>
          )}
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Welcome to KindBean!
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 sm:text-base">
              Your little companion for a kinder digital world.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 border-t border-slate-100 pt-4 sm:border-t-0 sm:pt-0">
          <div className="text-left sm:text-right">
            <div className="text-xs font-medium text-slate-500">Kindness Points</div>
            <div className="font-display text-3xl font-bold text-slate-900 tabular-nums">
              {points}
            </div>
          </div>
        </div>
      </section>

      {/* Four Main Feature Cards */}
      <section aria-label="Main KindBean tools">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {mainCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className={`group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${cardHoverBorder}`}
              >
                <div>
                  <div
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border ${accentIconBg}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h2 className="mt-4 font-display text-base font-bold tracking-tight text-slate-900">
                    {card.title}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {card.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActivePage(card.target)}
                  className={`mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${primaryBtnClass}`}
                >
                  <span>{card.buttonLabel}</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Progress, Daily Quote, Daily Challenge & Recent Activity */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Daily Motivational Quote + READ (+2 pts) */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <BookOpenCheck className="h-4 w-4 text-slate-600" />
              <span>Daily Motivational Quote</span>
            </div>
            <blockquote className="mt-3 text-base font-medium leading-relaxed text-slate-900">
              “{quote.quote}”
            </blockquote>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {quote.reflection}
            </p>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            {alreadyReadToday ? (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Today&apos;s READ reward (+2 points) claimed
              </div>
            ) : readCountdown > 0 ? (
              <div className="text-xs text-slate-500 tabular-nums">
                Read for {readCountdown}s to unlock your +2 point READ reward...
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleClaimRead()}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors ${primaryBtnClass}`}
              >
                READ (+2 Points)
              </button>
            )}
            {readStatus && (
              <p className="mt-2 text-xs font-medium text-slate-700">{readStatus}</p>
            )}
          </div>
        </div>

        {/* Next Achievement & Daily Challenge */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Next Achievement</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {points} / {nextMilestone.points} pts
              </span>
            </div>
            <div className="mt-2 font-display text-base font-bold text-slate-900">
              {nextMilestone.title}
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full transition-all duration-300 ${progressFill}`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-slate-600">{nextMilestone.description}</p>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Today&apos;s Kindness Challenge (+10 pts)</span>
            </div>
            <div className="mt-1 text-sm font-semibold text-slate-900">
              {dailyChallenge.title}
            </div>
            <p className="mt-1 text-xs text-slate-600">{dailyChallenge.description}</p>
            <button
              type="button"
              onClick={() => void handleCompleteChallenge()}
              className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100"
            >
              I Did This Today
            </button>
            {challengeStatus && (
              <p className="mt-2 text-xs font-medium text-slate-700">{challengeStatus}</p>
            )}
          </div>
        </div>

        {/* Recent Personal Activity */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-500">Recent Activity</h3>
              <button
                type="button"
                onClick={() => setActivePage("activity")}
                className="text-xs font-medium text-slate-700 hover:text-slate-900"
              >
                View all
              </button>
            </div>

            {recentActivity.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                Try checking a message in Verify &amp; Earn or reading today&apos;s quote to see
                your personal progress here.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {recentActivity.slice(0, 4).map((item) => (
                  <li key={item.id} className="py-2.5 text-xs">
                    <div className="font-medium text-slate-800">{item.feature_name}</div>
                    <div className="mt-0.5 text-slate-500">{item.summary}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button
            type="button"
            onClick={() => setActivePage("kindness-lab")}
            className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            Open Kindness Transformation Lab
          </button>
        </div>
      </section>
    </div>
  );
}
