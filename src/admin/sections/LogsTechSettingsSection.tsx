import React, { useEffect, useState } from "react";
import { kindAIController } from "../../ai/KindAIController";
import { apiRequest } from "../../services/apiClient";

interface SystemLogRow {
  id: string;
  level: string;
  source: string;
  message: string;
  created_at: string;
}

export function SystemLogsSection() {
  const [logs, setLogs] = useState<SystemLogRow[]>([]);

  useEffect(() => {
    apiRequest<{ logs: SystemLogRow[] }>("/api/admin/logs")
      .then((res) => setLogs(res.logs))
      .catch(() => {});
  }, []);

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <th className="px-4 py-3 font-semibold">Level</th>
            <th className="px-4 py-3 font-semibold">Source</th>
            <th className="px-4 py-3 font-semibold">Redacted Message</th>
            <th className="px-4 py-3 font-semibold">Timestamp</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 tabular-nums">
          {logs.length === 0 ? (
            <tr>
              <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                No system errors or warnings logged.
              </td>
            </tr>
          ) : (
            logs.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-2.5 font-mono uppercase">{l.level}</td>
                <td className="px-4 py-2.5 font-mono text-slate-700">{l.source}</td>
                <td className="px-4 py-2.5 text-slate-800">{l.message}</td>
                <td className="px-4 py-2.5 text-slate-500">
                  {new Date(l.created_at).toLocaleString()}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

interface TechInfoData {
  appName: string;
  appVersion: string;
  nodeVersion: string;
  dbEngine: string;
  dbHealthy: boolean;
  geminiConfigured: boolean;
  geminiModel: string;
  repoUrl: string | null;
  dependencies: Record<string, string>;
}

export function TechnicalInfoSection() {
  const [info, setInfo] = useState<TechInfoData | null>(null);
  const aiStatus = kindAIController.getStatus();

  useEffect(() => {
    apiRequest<TechInfoData>("/api/admin/tech-info")
      .then(setInfo)
      .catch(() => {});
  }, []);

  if (!info) return <p className="text-sm text-slate-500">Loading architecture info...</p>;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Application &amp; Backend Health
          </h3>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">Application</dt>
              <dd className="font-mono font-semibold">{info.appName}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Runtime</dt>
              <dd className="font-mono">Node {info.nodeVersion} · Express + React 19</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Database</dt>
              <dd className="font-mono">
                {info.dbEngine} ({info.dbHealthy ? "Healthy" : "Error"})
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">WebLLM Model</dt>
              <dd className="font-mono">{aiStatus.webllm.effectiveModelId}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Gemini Proxy</dt>
              <dd className="font-mono">
                {info.geminiConfigured ? `Configured (${info.geminiModel})` : "Disabled"}
              </dd>
            </div>
            {info.repoUrl && (
              <div className="flex justify-between">
                <dt className="text-slate-500">Repository</dt>
                <dd className="font-mono">{info.repoUrl}</dd>
              </div>
            )}
          </dl>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Installed Packages (package.json)
          </h3>
          <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto font-mono text-xs">
            {Object.entries(info.dependencies).map(([pkg, ver]) => (
              <div key={pkg} className="flex justify-between border-b border-slate-100 pb-1">
                <span className="text-slate-800">{pkg}</span>
                <span className="text-slate-500">{ver}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export function AdminSettingsSection() {
  const [retentionDays, setRetentionDays] = useState(90);
  const [msg, setMsg] = useState<string | null>(null);

  const handleRetention = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await apiRequest<{ retentionDays: number }>("/api/admin/settings/retention", {
      method: "POST",
      body: JSON.stringify({ retentionDays }),
    });
    setMsg(`Retention policy updated to ${res.retentionDays} days and old records pruned.`);
  };

  return (
    <div className="max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      <h3 className="font-display text-sm font-bold text-slate-900">
        Data Retention &amp; Privacy Controls
      </h3>
      <p className="mt-1 text-xs text-slate-600">
        Configure how many days privacy-preserving activity events and system logs are kept.
      </p>
      <form onSubmit={(e) => void handleRetention(e)} className="mt-4 space-y-3">
        <label className="block text-xs font-medium text-slate-700">
          Retention Window (7–365 days)
          <input
            type="number"
            min={7}
            max={365}
            value={retentionDays}
            onChange={(e) => setRetentionDays(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
          />
        </label>
        <button
          type="submit"
          className="rounded-lg bg-[#0B1324] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Apply Retention Policy
        </button>
      </form>
      {msg && <p className="mt-3 text-xs font-medium text-emerald-700">{msg}</p>}
    </div>
  );
}
