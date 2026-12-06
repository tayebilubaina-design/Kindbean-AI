import React from "react";
import { Activity, Award, ShieldCheck } from "lucide-react";
import { useAppSession } from "../../context/AppSessionContext";
import { ACHIEVEMENT_BADGES } from "../../services/kindBeanContent";

export function ActivityPage() {
  const { user, points, recentActivity, rewardHistory, setActivePage } = useAppSession();

  const unlockedBadges = ACHIEVEMENT_BADGES.filter((b) => points >= b.points);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <h1 className="font-display text-2xl font-bold text-slate-900">My Activity</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
          Your personal learning timeline and kindness points. Private EmpathyBot and Secret with
          Friends conversations are never saved here or shared with other users.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs text-slate-500">Total Kindness Points</div>
            <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {points}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs text-slate-500">Badges Unlocked</div>
            <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {unlockedBadges.length} / {ACHIEVEMENT_BADGES.length}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs text-slate-500">Recent Milestones</div>
            <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {rewardHistory.length}
            </div>
          </div>
        </div>
      </section>

      {/* Parent-Facing Progress Summary (Privacy-Conscious & Consented) */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              Parent-Facing Progress Summary
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            {user?.parent_summary_enabled === 0
              ? "Paused in Profile"
              : "Privacy-safe overview active"}
          </span>
        </div>

        {user?.parent_summary_enabled === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            Parent summary sharing is currently turned off in your Profile settings.
          </p>
        ) : (
          <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 p-5 text-sm leading-relaxed text-slate-700">
            <p>
              <strong>Student:</strong> {user ? user.display_name : "Session Explorer"} ·{" "}
              <strong>Current Kindness Points:</strong>{" "}
              <span className="tabular-nums">{points}</span> ·{" "}
              <strong>Badges Earned:</strong>{" "}
              {unlockedBadges.length > 0
                ? unlockedBadges.map((b) => b.title).join(", ")
                : "Working toward Kind Sprout (100 pts)"}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Privacy protection: This summary only shares high-level learning milestones and points.
              Private chats, personal reflections, and message texts are never shown or emailed.
            </p>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Activity className="h-4 w-4" />
            <span>Recent Feature Activity</span>
          </div>
          {recentActivity.length === 0 ? (
            <div className="mt-4 space-y-3 text-sm text-slate-600">
              <p>No activity recorded yet in this session.</p>
              <button
                type="button"
                onClick={() => setActivePage("verify-earn")}
                className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Try Verify &amp; Earn
              </button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {recentActivity.map((ev) => (
                <li key={ev.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{ev.feature_name}</div>
                    <div className="text-slate-600">{ev.summary}</div>
                  </div>
                  <span className="text-slate-400 tabular-nums shrink-0">
                    {new Date(ev.created_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Award className="h-4 w-4" />
            <span>Reward History</span>
          </div>
          {rewardHistory.length === 0 ? (
            <div className="mt-4 space-y-3 text-sm text-slate-600">
              <p>Complete a Verify &amp; Earn prompt or daily quote to earn your first points.</p>
              <button
                type="button"
                onClick={() => setActivePage("rewards")}
                className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Go to Rewards
              </button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {rewardHistory.map((rw) => (
                <li key={rw.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{rw.reason}</div>
                    <div className="text-slate-500">
                      {new Date(rw.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums shrink-0">
                    {rw.points_delta >= 0 ? `+${rw.points_delta}` : rw.points_delta} pts
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
