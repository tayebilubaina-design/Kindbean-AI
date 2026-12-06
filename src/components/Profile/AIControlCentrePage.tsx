import React, { useEffect } from "react";
import { ArrowLeft, Cpu, Download, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import { kindAIController } from "../../ai/KindAIController";
import {
  TRANSFORMERS_CLASSIFIER_MODEL,
  TRANSFORMERS_SENTIMENT_MODEL,
} from "../../ai/providers/TransformersProvider";
import { useAppSession } from "../../context/AppSessionContext";
import { WEBLLM_MODELS } from "../../services/models";

export function AIControlCentrePage() {
  const { aiStatus, setActivePage } = useAppSession();

  useEffect(() => {
    void kindAIController.refreshWebLLMHardware(true);
  }, []);

  const statusBadgeColor = (code: string) => {
    switch (code) {
      case "READY":
        return "text-emerald-700 bg-emerald-50 border-emerald-200";
      case "LOADING":
        return "text-sky-700 bg-sky-50 border-sky-200";
      case "ERROR":
        return "text-rose-700 bg-rose-50 border-rose-200";
      case "UNAVAILABLE":
        return "text-amber-800 bg-amber-50 border-amber-200";
      default:
        return "text-slate-700 bg-slate-100 border-slate-200";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setActivePage("profile")}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Profile
        </button>
      </div>

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">AI Control Centre</h1>
            <p className="mt-1 text-sm text-slate-600">
              Honest technical status for KindBean&apos;s local and optional AI providers. Local
              inference runs on your device only when a local model status is READY.
            </p>
          </div>
          <span
            className={`rounded-xl border px-3 py-1.5 font-mono text-xs font-semibold ${statusBadgeColor(
              aiStatus.overallStatus
            )}`}
          >
            {aiStatus.overallStatus}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-5 text-xs sm:grid-cols-4">
          <div>
            <div className="text-slate-500">Current AI Mode</div>
            <div className="mt-0.5 font-semibold text-slate-900">{aiStatus.activeModeLabel}</div>
          </div>
          <div>
            <div className="text-slate-500">WebGPU Support</div>
            <div className="mt-0.5 font-mono font-semibold text-slate-900">
              {aiStatus.webgpuAvailable
                ? aiStatus.webllm.hardware?.shaderF16Supported
                  ? "Available (FP16)"
                  : "Available (FP32)"
                : "Unavailable"}
            </div>
          </div>
          <div>
            <div className="text-slate-500">WASM Support</div>
            <div className="mt-0.5 font-mono font-semibold text-slate-900">
              {aiStatus.wasmAvailable ? "Available" : "Unavailable"}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Preferred Routing</div>
            <select
              value={aiStatus.preferredProvider}
              onChange={(e) =>
                kindAIController.setPreferredProvider(
                  e.target.value as typeof aiStatus.preferredProvider
                )
              }
              className="mt-0.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-900"
            >
              <option value="auto-local">Auto Local (Transformers + WebLLM)</option>
              <option value="webllm">Prefer WebLLM</option>
              <option value="transformers">Prefer Transformers.js</option>
              <option value="basic">Basic Mode Only</option>
              {aiStatus.gemini.serverConfigured && (
                <option value="gemini">Cloud Gemini Proxy</option>
              )}
            </select>
          </div>
        </div>
      </section>

      {/* Provider 1: WebLLM */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                WebLLM (Local Conversational LLM)
              </h2>
              <p className="text-xs text-slate-500">
                Powers EmpathyBot, Kindness Lab rewrites, contextual explanations, and Kind Stories.
              </p>
            </div>
          </div>
          <span
            className={`rounded-xl border px-3 py-1 font-mono text-xs font-semibold ${statusBadgeColor(
              aiStatus.webllm.status
            )}`}
          >
            {aiStatus.webllm.status}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {WEBLLM_MODELS.map((m) => {
            const selected = aiStatus.webllm.selectedModel.id === m.id;
            const cached = aiStatus.webllm.cachedModels[m.id];
            return (
              <div
                key={m.id}
                className={`flex items-start justify-between rounded-2xl border p-4 text-xs ${
                  selected ? "border-sky-500 bg-sky-50/40" : "border-slate-200 bg-slate-50/40"
                }`}
              >
                <button
                  type="button"
                  onClick={() => kindAIController.selectWebLLMModel(m.id)}
                  className="text-left"
                >
                  <div className="font-semibold text-slate-900">{m.displayName}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500">{m.id}</div>
                  <div className="mt-1 text-slate-600 tabular-nums">
                    VRAM ~{m.vramRequiredMB} MB · Download ~{m.estimatedDownloadMB} MB · {m.license}
                    {cached ? " · Cached" : ""}
                  </div>
                </button>
                {cached && (
                  <button
                    type="button"
                    onClick={() => void kindAIController.clearWebLLMCache(m.id)}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-rose-600"
                    title="Delete cached model"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>{aiStatus.webllm.detail}</span>
            <span className="font-mono tabular-nums">{aiStatus.webllm.progress}%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-sky-600 transition-all duration-200"
              style={{ width: `${aiStatus.webllm.progress}%` }}
            />
          </div>
          {aiStatus.webllm.error && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <strong>Recovery:</strong> {aiStatus.webllm.error} — Use Basic Mode or
                Transformers.js (WASM) if WebGPU is blocked or low on memory.
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {aiStatus.webllm.status === "LOADING" ? (
            <button
              type="button"
              onClick={() => void kindAIController.webllm.unload()}
              className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700"
            >
              Cancel Loading
            </button>
          ) : (
            <button
              type="button"
              disabled={!aiStatus.webgpuAvailable}
              onClick={() => void kindAIController.loadWebLLM()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300"
            >
              <Download className="h-3.5 w-3.5" />
              {aiStatus.webllm.status === "READY" ? "WebLLM Loaded" : "Load WebLLM"}
            </button>
          )}
          {aiStatus.webllm.status === "READY" && (
            <button
              type="button"
              onClick={() => void kindAIController.webllm.unload()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Unload WebLLM
            </button>
          )}
          <button
            type="button"
            onClick={() => void kindAIController.refreshWebLLMHardware(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-check WebGPU
          </button>
        </div>
      </section>

      {/* Provider 2: Transformers.js */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Transformers.js (Local Sentiment &amp; Classification)
            </h2>
            <p className="text-xs text-slate-500">
              {TRANSFORMERS_SENTIMENT_MODEL.displayName} (~{TRANSFORMERS_SENTIMENT_MODEL.approxSizeMB} MB) +{" "}
              {TRANSFORMERS_CLASSIFIER_MODEL.displayName} (~{TRANSFORMERS_CLASSIFIER_MODEL.approxSizeMB} MB)
            </p>
          </div>
          <span
            className={`rounded-xl border px-3 py-1 font-mono text-xs font-semibold ${statusBadgeColor(
              aiStatus.transformers.status
            )}`}
          >
            {aiStatus.transformers.status}
          </span>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>{aiStatus.transformers.detail}</span>
            <span className="font-mono tabular-nums">{aiStatus.transformers.progress}%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-emerald-600 transition-all duration-200"
              style={{ width: `${aiStatus.transformers.progress}%` }}
            />
          </div>
          {aiStatus.transformers.error && (
            <p className="mt-2 text-xs text-rose-700">{aiStatus.transformers.error}</p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {aiStatus.transformers.status === "LOADING" ? (
            <button
              type="button"
              onClick={() => void kindAIController.transformers.unload()}
              className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700"
            >
              Cancel Loading
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void kindAIController.loadTransformers()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Download className="h-3.5 w-3.5" />
              {aiStatus.transformers.status === "READY"
                ? "Transformers.js Ready"
                : "Load Transformers.js (~90 MB)"}
            </button>
          )}
          {aiStatus.transformers.status === "READY" && (
            <button
              type="button"
              onClick={() => void kindAIController.transformers.unload()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Unload Transformers.js
            </button>
          )}
        </div>
      </section>

      {/* Provider 3: Gemini (Optional Server Proxy) */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Gemini Cloud Provider (Optional Server Route)
            </h2>
            <p className="text-xs text-slate-500">{aiStatus.gemini.detail}</p>
          </div>
          <span
            className={`rounded-xl border px-3 py-1 font-mono text-xs font-semibold ${statusBadgeColor(
              aiStatus.gemini.status
            )}`}
          >
            {aiStatus.gemini.status}
          </span>
        </div>

        {aiStatus.gemini.serverConfigured && (
          <div className="mt-4">
            <button
              type="button"
              onClick={() => kindAIController.enableGemini(!aiStatus.gemini.enabled)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              {aiStatus.gemini.enabled ? "Disable Cloud Fallback" : "Enable Cloud Fallback"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
