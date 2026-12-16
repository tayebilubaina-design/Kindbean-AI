import React, { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../services/apiClient";

interface LedgerRow {
  id: string;
  username: string;
  action_type: string;
  points_delta: number;
  suspicious_flag: number;
  reason: string;
  created_at: string;
}

interface RuleRow {
  key: string;
  value: string;
}

interface AuditRow {
  id: string;
  admin_username: string;
  action: string;
  details: string;
  created_at: string;
}

interface AdminUserSimple {
  id: string;
  username: string;
  points: number;
}

interface AdminDeedRow {
  id: string;
  user_id: string;
  username: string;
  display_name: string;
  deed_text: string;
  status: "APPROVED" | "PENDING" | "REJECTED";
  points_awarded: number;
  suggested_points: number;
  tier_label: string;
  evaluation_reason: string;
  created_at: string;
}

export function RewardsManagementSection() {
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
  const [users, setUsers] = useState<AdminUserSimple[]>([]);
  const [deeds, setDeeds] = useState<AdminDeedRow[]>([]);
  const [selectedPointsByDeed, setSelectedPointsByDeed] = useState<Record<string, number>>({});
  const [feedbackByDeed, setFeedbackByDeed] = useState<Record<string, string>>({});
  const [decidingDeedId, setDecidingDeedId] = useState<string | null>(null);

  const [verifyPts, setVerifyPts] = useState(10);
  const [readPts, setReadPts] = useState(2);
  const [challengePts, setChallengePts] = useState(10);

  const [targetUserId, setTargetUserId] = useState("");
  const [pointsDelta, setPointsDelta] = useState(5);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [rw, us, ds] = await Promise.all([
      apiRequest<{ ledger: LedgerRow[]; rules: RuleRow[]; auditLogs: AuditRow[] }>(
        "/api/admin/rewards"
      ),
      apiRequest<{ users: AdminUserSimple[] }>("/api/admin/users"),
      apiRequest<{ deeds: AdminDeedRow[] }>("/api/admin/deeds"),
    ]);
    setLedger(rw.ledger);
    setAuditLogs(rw.auditLogs);
    setUsers(us.users);
    setDeeds(ds.deeds);
    if (!targetUserId && us.users[0]) setTargetUserId(us.users[0].id);

    for (const r of rw.rules) {
      if (r.key === "verify_points") setVerifyPts(Number(r.value));
      if (r.key === "daily_read_points") setReadPts(Number(r.value));
      if (r.key === "challenge_points") setChallengePts(Number(r.value));
    }
  }, [targetUserId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    await apiRequest("/api/admin/rewards/rules", {
      method: "PATCH",
      body: JSON.stringify({
        verifyPoints: verifyPts,
        dailyReadPoints: readPts,
        challengePoints: challengePts,
      }),
    });
    setNotice("Reward rules updated and recorded in audit log.");
    await loadData();
  };

  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    await apiRequest("/api/admin/rewards/adjust", {
      method: "POST",
      body: JSON.stringify({ userId: targetUserId, pointsDelta, reason }),
    });
    setReason("");
    setNotice("Points adjustment saved and audited.");
    await loadData();
  };

  const handleDeedDecision = async (
    deed: AdminDeedRow,
    decision: "APPROVED" | "REJECTED"
  ) => {
    if (decidingDeedId) return;
    setDecidingDeedId(deed.id);
    setNotice(null);
    try {
      const chosenPoints =
        selectedPointsByDeed[deed.id] ??
        (deed.suggested_points >= 5 ? deed.suggested_points : 5);
      const customFeedback = feedbackByDeed[deed.id]?.trim();

      await apiRequest(`/api/admin/deeds/${encodeURIComponent(deed.id)}/decision`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          points: decision === "APPROVED" ? chosenPoints : 0,
          feedback: customFeedback || undefined,
        }),
      });
      setNotice(
        decision === "APPROVED"
          ? `Approved @${deed.username}'s deed (+${chosenPoints} pts).`
          : `Rejected @${deed.username}'s deed (0 pts).`
      );
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not save deed decision.");
    } finally {
      setDecidingDeedId(null);
    }
  };

  const pendingDeeds = deeds.filter((d) => d.status === "PENDING");
  const recentDeeds = deeds.filter((d) => d.status !== "PENDING").slice(0, 10);

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          {notice}
        </div>
      )}

      {/* KindSprout Pending Good Deeds Queue */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              KindSprout Pending Deeds Review
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Vague or uncertain submissions wait here with 0 points until approved or rejected.
            </p>
          </div>
          <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-mono text-xs font-semibold text-amber-800 tabular-nums">
            {pendingDeeds.length} pending
          </span>
        </div>

        {pendingDeeds.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No pending KindSprout deeds awaiting review.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {pendingDeeds.map((deed) => {
              const selectedPts =
                selectedPointsByDeed[deed.id] ??
                ([5, 10, 15].includes(deed.suggested_points) ? deed.suggested_points : 5);
              return (
                <div
                  key={deed.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-800">
                      @{deed.username} · Suggested +{deed.suggested_points || 5} pts
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      {new Date(deed.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-medium text-slate-900">“{deed.deed_text}”</p>
                  <p className="mt-1 text-slate-600">{deed.evaluation_reason}</p>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Points tier"
                      value={selectedPts}
                      onChange={(e) =>
                        setSelectedPointsByDeed((prev) => ({
                          ...prev,
                          [deed.id]: Number(e.target.value),
                        }))
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono"
                    >
                      <option value={5}>+5 pts (Everyday)</option>
                      <option value={10}>+10 pts (Thoughtful)</option>
                      <option value={15}>+15 pts (Community)</option>
                    </select>
                    <input
                      type="text"
                      value={feedbackByDeed[deed.id] ?? ""}
                      onChange={(e) =>
                        setFeedbackByDeed((prev) => ({ ...prev, [deed.id]: e.target.value }))
                      }
                      placeholder="Optional moderator feedback..."
                      className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={decidingDeedId === deed.id}
                      onClick={() => void handleDeedDecision(deed, "APPROVED")}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={decidingDeedId === deed.id}
                      onClick={() => void handleDeedDecision(deed, "REJECTED")}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {recentDeeds.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="text-xs font-semibold text-slate-600">Recent Evaluated Deeds</div>
            <ul className="mt-2 divide-y divide-slate-100 text-xs">
              {recentDeeds.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <strong className="font-mono">@{d.username}</strong> ·{" "}
                    <span className="font-semibold">{d.status}</span> (
                    {d.points_awarded > 0 ? `+${d.points_awarded}` : "0"} pts) — “{d.deed_text}”
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    {new Date(d.created_at).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => void handleSaveRules(e)}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="font-display text-sm font-bold text-slate-900">Reward Rules</h3>
          <div className="grid grid-cols-3 gap-3 text-xs">
            <label>
              <span className="text-slate-600">Verify &amp; Earn</span>
              <input
                type="number"
                min={1}
                max={50}
                value={verifyPts}
                onChange={(e) => setVerifyPts(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono"
              />
            </label>
            <label>
              <span className="text-slate-600">Daily READ</span>
              <input
                type="number"
                min={1}
                max={25}
                value={readPts}
                onChange={(e) => setReadPts(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono"
              />
            </label>
            <label>
              <span className="text-slate-600">Challenge</span>
              <input
                type="number"
                min={1}
                max={100}
                value={challengePts}
                onChange={(e) => setChallengePts(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono"
              />
            </label>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-[#0B1324] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Save Rules
          </button>
        </form>

        <form
          onSubmit={(e) => void handleAdjustPoints(e)}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="font-display text-sm font-bold text-slate-900">
            Audited Points Adjustment
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <select
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-1.5"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  @{u.username} ({u.points} pts)
                </option>
              ))}
            </select>
            <input
              type="number"
              value={pointsDelta}
              onChange={(e) => setPointsDelta(Number(e.target.value))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-mono"
            />
          </div>
          <input
            type="text"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Mandatory audit reason..."
            className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="rounded-lg bg-[#0B1324] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Apply Adjustment
          </button>
        </form>
      </div>

      {/* Reward Ledger + Suspicious Flags */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="px-4 py-3 font-semibold">User</th>
              <th className="px-4 py-3 font-semibold">Type</th>
              <th className="px-4 py-3 font-semibold">Delta</th>
              <th className="px-4 py-3 font-semibold">Duplicate/Suspicious Flag</th>
              <th className="px-4 py-3 font-semibold">Reason</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {ledger.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  No reward transactions recorded yet.
                </td>
              </tr>
            ) : (
              ledger.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-mono">@{r.username}</td>
                  <td className="px-4 py-2.5 font-mono">{r.action_type}</td>
                  <td className="px-4 py-2.5 font-mono font-semibold">{r.points_delta}</td>
                  <td className="px-4 py-2.5">
                    {r.suspicious_flag ? (
                      <span className="font-semibold text-amber-700">Flagged Duplicate</span>
                    ) : (
                      <span className="text-slate-500">Normal</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{r.reason}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Audit Log */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="font-display text-sm font-bold text-slate-900">Administrative Audit Log</h3>
        <ul className="mt-3 divide-y divide-slate-100 text-xs">
          {auditLogs.map((log) => (
            <li key={log.id} className="flex flex-wrap justify-between gap-2 py-2.5">
              <span>
                <strong className="font-mono">@{log.admin_username}</strong> · {log.action} ·{" "}
                {log.details}
              </span>
              <span className="text-slate-400 tabular-nums">
                {new Date(log.created_at).toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function SafetyModerationSection() {
  const [counts, setCounts] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    apiRequest<{ counts: Record<string, number> }>("/api/admin/safety")
      .then((res) => setCounts(res.counts))
      .catch(() => {});
  }, []);

  if (!counts) return <p className="text-sm text-slate-500">Loading aggregate safety metrics...</p>;

  const cards = [
    { label: "Potentially Harmful Content Flags", value: counts.potentially_harmful_flag ?? 0 },
    { label: "Uncertain Classifications", value: counts.uncertain_classification ?? 0 },
    { label: "Moderation Events", value: counts.moderation_event ?? 0 },
    { label: "Safety Guardrail Errors", value: counts.safety_error ?? 0 },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="text-xs text-slate-500">{c.label}</div>
            <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {c.value}
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs leading-relaxed text-slate-600 shadow-xs">
        Privacy protection: KindBean records only aggregate safety event counts. Individual student
        messages, confessions, and EmpathyBot chats are never stored in moderation tables.
      </div>
    </div>
  );
}
