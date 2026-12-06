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

export function RewardsManagementSection() {
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
  const [users, setUsers] = useState<AdminUserSimple[]>([]);
  const [verifyPts, setVerifyPts] = useState(10);
  const [readPts, setReadPts] = useState(2);
  const [challengePts, setChallengePts] = useState(10);

  const [targetUserId, setTargetUserId] = useState("");
  const [pointsDelta, setPointsDelta] = useState(5);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [rw, us] = await Promise.all([
      apiRequest<{ ledger: LedgerRow[]; rules: RuleRow[]; auditLogs: AuditRow[] }>(
        "/api/admin/rewards"
      ),
      apiRequest<{ users: AdminUserSimple[] }>("/api/admin/users"),
    ]);
    setLedger(rw.ledger);
    setAuditLogs(rw.auditLogs);
    setUsers(us.users);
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

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          {notice}
        </div>
      )}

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
