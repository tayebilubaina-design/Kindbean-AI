import React, { useEffect, useState } from "react";
import { apiRequest } from "../../services/apiClient";

interface OverviewData {
  totalUsers: number;
  activeUsers: number;
  totalSessions: number;
  kindscanRequests: number;
  empathybotRequests: number;
  truthcheckRequests: number;
  pointsAwarded: number;
  aiTotalRequests: number;
  aiSuccessCount: number;
  aiFailureCount: number;
  featureBreakdown: Array<{ feature: string; count: number }>;
}

export function OverviewSection() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<OverviewData>("/api/admin/overview")
      .then(setData)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Failed to load overview.")
      );
  }, []);

  if (error) return <p className="text-sm text-rose-700">{error}</p>;
  if (!data) return <p className="text-sm text-slate-500">Loading database metrics...</p>;

  const successRate =
    data.aiTotalRequests > 0
      ? Math.round((data.aiSuccessCount / data.aiTotalRequests) * 100)
      : 100;

  const stats = [
    { label: "Total Registered Users", value: data.totalUsers },
    { label: "Active Users (24h)", value: data.activeUsers },
    { label: "Active Sessions", value: data.totalSessions },
    { label: "Points Awarded", value: data.pointsAwarded },
    { label: "Verify & Earn Checks", value: data.kindscanRequests },
    { label: "EmpathyBot Requests", value: data.empathybotRequests },
    { label: "TruthCheck Requests", value: data.truthcheckRequests },
    { label: "AI Success Rate", value: `${successRate}% (${data.aiFailureCount} failed)` },
  ];

  const maxCount = Math.max(1, ...data.featureBreakdown.map((f) => f.count));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="text-xs text-slate-500">{item.label}</div>
            <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {item.value}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Feature Usage Distribution (Database Events)
          </h3>
          {data.featureBreakdown.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              No activity recorded yet. Metrics update live as students use KindBean tools.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {data.featureBreakdown.map((row) => (
                <div key={row.feature} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-700">{row.feature}</span>
                    <span className="font-mono text-slate-600 tabular-nums">{row.count}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-[#0B1324]"
                      style={{ width: `${Math.round((row.count / maxCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="font-display text-sm font-bold text-slate-900">
            AI Request Outcomes
          </h3>
          <div className="mt-4 grid grid-cols-3 gap-3 text-center text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-slate-500">Total Logged</div>
              <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {data.aiTotalRequests}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-emerald-800">Succeeded</div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-900 tabular-nums">
                {data.aiSuccessCount}
              </div>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
              <div className="text-rose-800">Failed</div>
              <div className="mt-1 font-mono text-lg font-bold text-rose-900 tabular-nums">
                {data.aiFailureCount}
              </div>
            </div>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-slate-500">
            All numbers above come directly from SQLite tables—zero invented or simulated demo
            counts.
          </p>
        </section>
      </div>
    </div>
  );
}
