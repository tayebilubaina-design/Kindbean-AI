import React, { useCallback, useEffect, useState } from "react";
import { kindAIController } from "../../ai/KindAIController";
import { apiRequest } from "../../services/apiClient";

interface ActivityRow {
  id: string;
  username: string;
  event_type: string;
  feature_name: string;
  summary: string;
  created_at: string;
}

export function UserActivitySection() {
  const [eventType, setEventType] = useState("");
  const [days, setDays] = useState(30);
  const [events, setEvents] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ events: ActivityRow[] }>(
        `/api/admin/activity?eventType=${encodeURIComponent(eventType)}&days=${days}`
      );
      setEvents(res.events);
    } finally {
      setLoading(false);
    }
  }, [eventType, days]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="text-xs text-slate-600">
          Privacy-preserving event stream (private conversations and message text are never logged).
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="">All Events</option>
            <option value="login">Login</option>
            <option value="logout">Logout</option>
            <option value="feature_opened">Feature Opened</option>
            <option value="verify_earn_used">Verify &amp; Earn Used</option>
            <option value="kindscan_used">Legacy KindScan Used</option>
            <option value="empathybot_used">EmpathyBot Used</option>
            <option value="truthcheck_used">TruthCheck Used</option>
            <option value="reward_earned">Reward Earned</option>
          </select>

          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800"
          >
            <option value={1}>Last 24 Hours</option>
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="px-4 py-3 font-semibold">User</th>
              <th className="px-4 py-3 font-semibold">Event Type</th>
              <th className="px-4 py-3 font-semibold">Feature</th>
              <th className="px-4 py-3 font-semibold">Summary</th>
              <th className="px-4 py-3 font-semibold">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  Loading events...
                </td>
              </tr>
            ) : events.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  No matching activity events in this window.
                </td>
              </tr>
            ) : (
              events.map((ev) => (
                <tr key={ev.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-800">@{ev.username}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">{ev.event_type}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{ev.feature_name}</td>
                  <td className="px-4 py-2.5 text-slate-600">{ev.summary}</td>
                  <td className="px-4 py-2.5 text-slate-500">
                    {new Date(ev.created_at).toLocaleString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface ProviderMetricRow {
  provider: string;
  requests: number;
  failures: number;
  fallbacks: number;
  avg_latency_ms: number;
}

interface FeatureMetricRow {
  feature: string;
  requests: number;
  failures: number;
  fallbacks: number;
  avg_latency_ms: number;
}

interface ErrorCategoryRow {
  error_category: string;
  count: number;
}

interface AIPerformancePayload {
  byProvider: ProviderMetricRow[];
  byFeature: FeatureMetricRow[];
  byErrorCategory: ErrorCategoryRow[];
  totals: {
    totalRequests: number;
    totalFailures: number;
    totalFallbacks: number;
    fallbackRatePct: number;
  };
  geminiConfigured: boolean;
  geminiModel: string;
  geminiStatus?: {
    available: boolean;
    cooldownRemainingSec: number;
    cooldownReason: string | null;
    lastErrorCategory: string | null;
  };
}

export function AIPerformanceSection() {
  const [metrics, setMetrics] = useState<AIPerformancePayload | null>(null);
  const liveStatus = kindAIController.getStatus();

  useEffect(() => {
    apiRequest<AIPerformancePayload>("/api/admin/ai-performance")
      .then(setMetrics)
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-slate-500">Active Browser Route</div>
          <div className="mt-1 font-display text-base font-bold text-slate-900">
            {liveStatus.activeModeLabel}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            WebLLM: {liveStatus.webllm.lifecycleState} · Transformers:{" "}
            {liveStatus.transformers.lifecycleState}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-slate-500">Total AI Requests</div>
          <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {metrics?.totals.totalRequests ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Privacy-safe counts only (no user text stored)
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-slate-500">Fallback Usage</div>
          <div className="mt-1 font-mono text-xl font-bold text-amber-800 tabular-nums">
            {metrics?.totals.totalFallbacks ?? 0}{" "}
            <span className="text-xs font-medium text-slate-500">
              ({metrics?.totals.fallbackRatePct ?? 0}%)
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Automatic switches to backup or Helper
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-slate-500">Server Gemini Status</div>
          <div className="mt-1 font-mono text-sm font-bold text-slate-900">
            {metrics?.geminiConfigured
              ? metrics.geminiStatus?.cooldownRemainingSec
                ? `Cooldown (${metrics.geminiStatus.cooldownRemainingSec}s)`
                : `Ready (${metrics.geminiModel})`
              : "Not Configured"}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {metrics?.geminiStatus?.lastErrorCategory
              ? `Last error: ${metrics.geminiStatus.lastErrorCategory.replaceAll("_", " ")}`
              : "No active server errors"}
          </div>
        </div>
      </div>

      {/* Provider Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-4 py-3 text-xs font-semibold text-slate-700">
          By AI Provider
        </div>
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="px-4 py-3 font-semibold">Provider</th>
              <th className="px-4 py-3 font-semibold">Requests</th>
              <th className="px-4 py-3 font-semibold">Failures</th>
              <th className="px-4 py-3 font-semibold">Fallbacks</th>
              <th className="px-4 py-3 font-semibold">Avg Latency</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {!metrics || metrics.byProvider.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  No AI provider metrics logged yet.
                </td>
              </tr>
            ) : (
              metrics.byProvider.map((row) => (
                <tr key={row.provider}>
                  <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                    {row.provider}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700">{row.requests}</td>
                  <td className="px-4 py-3 font-mono text-rose-700">{row.failures}</td>
                  <td className="px-4 py-3 font-mono text-amber-800">{row.fallbacks}</td>
                  <td className="px-4 py-3 font-mono text-slate-700">{row.avg_latency_ms} ms</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Feature & Error Category Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 px-4 py-3 text-xs font-semibold text-slate-700">
            By KindBean Feature
          </div>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-2.5 font-semibold">Feature</th>
                <th className="px-4 py-2.5 font-semibold">Requests</th>
                <th className="px-4 py-2.5 font-semibold">Fallbacks</th>
                <th className="px-4 py-2.5 font-semibold">Avg Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {!metrics || metrics.byFeature.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-5 text-center text-slate-500">
                    No feature metrics recorded yet.
                  </td>
                </tr>
              ) : (
                metrics.byFeature.map((row) => (
                  <tr key={row.feature}>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                      {row.feature}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{row.requests}</td>
                    <td className="px-4 py-2.5 font-mono text-amber-800">{row.fallbacks}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">
                      {row.avg_latency_ms} ms
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 px-4 py-3 text-xs font-semibold text-slate-700">
            Recorded Error Categories
          </div>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-2.5 font-semibold">Error Category</th>
                <th className="px-4 py-2.5 font-semibold">Occurrences</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {!metrics || metrics.byErrorCategory.length === 0 ? (
                <tr>
                  <td colSpan={2} className="px-4 py-5 text-center text-slate-500">
                    No error categories recorded.
                  </td>
                </tr>
              ) : (
                metrics.byErrorCategory.map((row) => (
                  <tr key={row.error_category}>
                    <td className="px-4 py-2.5 font-mono font-semibold text-rose-700">
                      {row.error_category}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{row.count}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
