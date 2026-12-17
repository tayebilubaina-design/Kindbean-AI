import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Cloud,
  Cpu,
  Download,
  FlaskConical,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  kindBeanAIRouter,
  type PreferredAIProvider,
  type ProviderTestResult,
} from "../../ai/KindBeanAIRouter";
import {
  TRANSFORMERS_CLASSIFIER_MODEL,
  TRANSFORMERS_SENTIMENT_MODEL,
} from "../../ai/providers/TransformersProvider";
import { useAppSession } from "../../context/AppSessionContext";
import { WEBLLM_MODELS } from "../../services/models";

export function AIControlCentrePage() {
  const { aiStatus, setActivePage } = useAppSession();
  const [testTarget, setTestTarget] = useState<PreferredAIProvider>(aiStatus.preferredProvider);
  const [testPrompt, setTestPrompt] = useState(
    "Say one warm, supportive sentence to help a student who feels nervous before a class presentation."
  );
  const [testingModel, setTestingModel] = useState(false);
  const [testResult, setTestResult] = useState<ProviderTestResult | null>(null);

  useEffect(() => {
    void kindBeanAIRouter.refreshWebLLMHardware(true, false);
  }, []);

  useEffect(() => {
    setTestTarget(aiStatus.preferredProvider);
  }, [aiStatus.preferredProvider]);

  const handleRunModelTest = async () => {
    if (testingModel) return;
    setTestingModel(true);
    try {
      const res = await kindBeanAIRouter.testProvider(testTarget, testPrompt);
      setTestResult(res);
    } finally {
      setTestingModel(false);
    }
  };

  const lifecycleBadgeColor = (state: string) => {
    switch (state) {
      case "Ready":
      case "Generating":
        return "text-emerald-700 bg-emerald-50 border-emerald-200";
      case "Downloading":
      case "Initializing":
      case "Loading":
        return "text-sky-700 bg-sky-50 border-sky-200";
      case "Failed":
        return "text-rose-700 bg-rose-50 border-rose-200";
      case "Unavailable":
      case "Not installed":
        return "text-amber-800 bg-amber-50 border-amber-200";
      default:
        return "text-slate-700 bg-slate-100 border-slate-200";
    }
  };

  const overallBadgeColor = (code: string) => {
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

  const hw = aiStatus.webllm.hardware;
  const totalTransformersMB =
    TRANSFORMERS_SENTIMENT_MODEL.approxSizeMB + TRANSFORMERS_CLASSIFIER_MODEL.approxSizeMB;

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

      {/* Overview & KindBean AI Router Controls */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              AI Control Centre
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Manage KindBean&apos;s multi-AI router: <strong>Google Gemini (Primary)</strong>,{" "}
              <strong>Transformers.js (Lightweight Backup)</strong>, and{" "}
              <strong>WebLLM (Advanced Local Backup)</strong>. You never need to download all
              three—KindBean keeps working even if all AI models are unavailable.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                aiStatus.isOnline
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              {aiStatus.isOnline ? (
                <>
                  <Wifi className="h-3.5 w-3.5" />
                  Online
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  Offline
                </>
              )}
            </span>
            <span
              className={`rounded-xl border px-3 py-1.5 font-mono text-xs font-semibold ${overallBadgeColor(
                aiStatus.overallStatus
              )}`}
            >
              {aiStatus.overallStatus}
            </span>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3.5">
            <div className="text-slate-500">Active Primary Route</div>
            <div className="mt-1 font-semibold text-slate-900">
              {aiStatus.primaryProviderLabel}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">{aiStatus.activeModeLabel}</div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3.5">
            <div className="text-slate-500">Device &amp; Browser Compatibility</div>
            <div className="mt-1 font-mono font-semibold text-slate-900">
              WebGPU:{" "}
              {aiStatus.webgpuAvailable
                ? hw?.shaderF16Supported
                  ? "Yes (FP16)"
                  : "Yes (FP32)"
                : "No"}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-600">
              WASM: {aiStatus.wasmAvailable ? "Yes" : "No"}
              {hw?.storageAvailableMB !== null && hw?.storageAvailableMB !== undefined
                ? ` · Free cache ~${hw.storageAvailableMB} MB`
                : ""}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3.5">
            <label htmlFor="manual-provider" className="block text-slate-500">
              Manual Provider Choice
            </label>
            <select
              id="manual-provider"
              value={aiStatus.preferredProvider}
              onChange={(e) =>
                kindBeanAIRouter.setPreferredProvider(e.target.value as PreferredAIProvider)
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
            >
              <option value="auto">Automatic (Gemini → Backup → Helper)</option>
              <option value="gemini">Google Gemini (Primary AI)</option>
              <option value="transformers">Transformers.js (Classification)</option>
              <option value="webllm">WebLLM (Local LLM)</option>
              <option value="basic">Built-in Non-AI Helper Only</option>
            </select>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3.5">
            <div className="text-slate-500">Automatic AI Switching</div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">
                {aiStatus.autoSwitchEnabled ? "Enabled" : "Disabled (Manual)"}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={aiStatus.autoSwitchEnabled}
                onClick={() =>
                  kindBeanAIRouter.setAutoSwitchEnabled(!aiStatus.autoSwitchEnabled)
                }
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  aiStatus.autoSwitchEnabled
                    ? "bg-emerald-600 text-white hover:bg-emerald-700"
                    : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                {aiStatus.autoSwitchEnabled ? "ON" : "OFF"}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Switches automatically if Gemini quota runs out or a connection drops.
            </p>
          </div>
        </div>

        {/* Live Diagnostics & Test Selected Model Panel */}
        <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <span className="text-slate-500">Can Generate AI Responses:</span>{" "}
              <span
                className={`ml-1 inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold ${
                  aiStatus.canGenerate
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-900"
                }`}
              >
                {aiStatus.canGenerate ? "Yes (Neural AI Active)" : "No (Fallback Only)"}
              </span>
            </div>
            <div>
              <span className="text-slate-500">WebLLM State:</span>{" "}
              <span className="font-semibold text-slate-900">
                {aiStatus.webllm.downloadStatus} / {aiStatus.webllm.initializationStatus}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Last Error:</span>{" "}
              <span className={aiStatus.lastError ? "font-medium text-rose-700" : "text-slate-700"}>
                {aiStatus.lastError ?? "None"}
              </span>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <FlaskConical className="h-4 w-4 text-sky-700" />
                <span>Live Model Inference Test</span>
              </div>
              <span className="text-[11px] text-slate-500">
                Sends a real prompt to verify whether the selected provider generates a genuine response.
              </span>
            </div>

            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
              <select
                aria-label="Provider to test"
                value={testTarget}
                onChange={(e) => setTestTarget(e.target.value as PreferredAIProvider)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 sm:w-52"
              >
                <option value="auto">Active Route ({aiStatus.preferredProvider})</option>
                <option value="gemini">Google Gemini ({aiStatus.gemini.modelName})</option>
                <option value="webllm">WebLLM ({aiStatus.webllm.selectedModel.displayName})</option>
                <option value="transformers">Transformers.js (Classifier)</option>
                <option value="basic">Built-in Non-AI Helper</option>
              </select>
              <input
                type="text"
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
                placeholder="Enter a short test prompt..."
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={testingModel || !testPrompt.trim()}
                onClick={() => void handleRunModelTest()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 whitespace-nowrap"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                {testingModel ? "Testing..." : "Test Selected Model"}
              </button>
            </div>

            {testResult && (
              <div
                className={`mt-3 rounded-xl border p-3.5 text-xs ${
                  testResult.success && testResult.isAiGenerated
                    ? "border-emerald-200 bg-emerald-50/70 text-slate-900"
                    : testResult.success
                    ? "border-amber-200 bg-amber-50/70 text-slate-900"
                    : "border-rose-200 bg-rose-50/70 text-rose-950"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold">
                    {testResult.success && testResult.isAiGenerated ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-amber-800" />
                    )}
                    <span>
                      {testResult.isAiGenerated
                        ? "Real AI Inference Succeeded"
                        : testResult.success
                        ? "Non-AI Fallback Response"
                        : "Model Test Failed / Unavailable"}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                    Provider: {testResult.providerKey} · Model: {testResult.modelName} ·{" "}
                    {testResult.latencyMs} ms
                  </span>
                </div>
                {testResult.errorMessage && (
                  <p className="mt-1.5 font-medium text-rose-800">{testResult.errorMessage}</p>
                )}
                {testResult.outputText && (
                  <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2.5 text-slate-800 whitespace-pre-wrap">
                    {testResult.outputText}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 1. Primary AI: Google Gemini */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                1. Google Gemini API — Primary AI
              </h2>
              <p className="text-xs text-slate-500">
                Runs via Central KindBean AI Service ({aiStatus.gemini.modelName}). Server API key
                stays hidden on the backend—never exposed to browser code.
              </p>
            </div>
          </div>
          <span
            className={`rounded-xl border px-3 py-1 font-mono text-xs font-semibold ${lifecycleBadgeColor(
              aiStatus.gemini.lifecycleState
            )}`}
          >
            {aiStatus.gemini.lifecycleState}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="text-slate-500">Server Connection</div>
            <div
              className={`mt-1 font-semibold ${
                aiStatus.gemini.serverConnected ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              {aiStatus.gemini.serverConnected ? "Connected" : "Unreachable"}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="text-slate-500">API Availability</div>
            <div
              className={`mt-1 font-semibold ${
                aiStatus.gemini.apiAvailable ? "text-emerald-700" : "text-amber-800"
              }`}
            >
              {aiStatus.gemini.apiAvailable
                ? "Available"
                : !aiStatus.gemini.serverConfigured
                ? "Not Configured"
                : aiStatus.gemini.cooldownRemainingSec > 0
                ? `Cooldown (${aiStatus.gemini.cooldownRemainingSec}s)`
                : "Unavailable"}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="text-slate-500">Error Status</div>
            <div
              className={`mt-1 font-semibold ${
                aiStatus.gemini.lastErrorCategory &&
                aiStatus.gemini.lastErrorCategory !== "consent_required"
                  ? "text-rose-700"
                  : "text-slate-700"
              }`}
            >
              {aiStatus.gemini.lastErrorCategory
                ? aiStatus.gemini.lastErrorCategory.replaceAll("_", " ")
                : "No active errors"}
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
          <div className="font-semibold text-slate-900">Status &amp; Privacy Details</div>
          <p className="mt-1 leading-relaxed">{aiStatus.gemini.detail}</p>
          <p className="mt-1.5 text-slate-600">
            <strong>External AI Notice:</strong> When allowed, only the text you type into a tool
            (never your username, password, or account ID) is sent to Google Gemini through our
            server.
          </p>
          {aiStatus.gemini.cooldownRemainingSec > 0 && (
            <p className="mt-2 font-medium text-amber-800">
              Cooldown active: {aiStatus.gemini.cooldownRemainingSec}s remaining before Gemini is
              tried again (prevents repeated quota errors).
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {aiStatus.gemini.serverConfigured && (
            <button
              type="button"
              onClick={() =>
                kindBeanAIRouter.enableGemini(aiStatus.cloudConsentDecision !== "granted")
              }
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                aiStatus.cloudConsentDecision === "granted"
                  ? "border border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                  : "bg-sky-600 text-white hover:bg-sky-700"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {aiStatus.cloudConsentDecision === "granted"
                ? "Disable External Gemini AI"
                : "Allow Google Gemini (Primary AI)"}
            </button>
          )}

          {(aiStatus.gemini.lastErrorCode || aiStatus.gemini.cooldownRemainingSec > 0) && (
            <button
              type="button"
              onClick={() => void kindBeanAIRouter.resetGeminiCooldown()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reset Gemini Cooldown &amp; Recheck
            </button>
          )}
        </div>
      </section>

      {/* 2. Lightweight Backup AI: Hugging Face Transformers.js */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-emerald-700" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                2. Hugging Face Transformers.js — Lightweight Backup AI
              </h2>
              <p className="text-xs text-slate-500">
                {TRANSFORMERS_SENTIMENT_MODEL.displayName} (~
                {TRANSFORMERS_SENTIMENT_MODEL.approxSizeMB} MB) +{" "}
                {TRANSFORMERS_CLASSIFIER_MODEL.displayName} (~
                {TRANSFORMERS_CLASSIFIER_MODEL.approxSizeMB} MB)
              </p>
            </div>
          </div>
          <span
            className={`rounded-xl border px-3 py-1 font-mono text-xs font-semibold ${lifecycleBadgeColor(
              aiStatus.transformers.lifecycleState
            )}`}
          >
            {aiStatus.transformers.lifecycleState}
          </span>
        </div>

        <div className="mt-3 rounded-2xl border border-slate-100 bg-slate-50 p-3.5 text-xs text-slate-600">
          <div>
            <strong>Supported tasks:</strong> Verify &amp; Earn sentiment checks, KindScan tone
            signals, and TruthCheck claim classification.{" "}
            <span className="text-slate-500">
              (Not used as a replacement for generative conversation in EmpathyBot or Kindness
              Lab.)
            </span>
          </div>
          <div className="mt-1">
            <strong>Browser Cache:</strong>{" "}
            {aiStatus.transformers.cacheSupported
              ? aiStatus.transformers.cachedInBrowser
                ? "Cached locally — ready to reload from browser cache without full re-download."
                : "Supported — downloaded weights are cached locally so repeat visits don't re-download."
              : "Unavailable in this browser session."}
          </div>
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
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{aiStatus.transformers.error}</span>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {aiStatus.transformers.status === "LOADING" ? (
            <button
              type="button"
              onClick={() => void kindBeanAIRouter.transformers.unload()}
              className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700"
            >
              Cancel Download
            </button>
          ) : (
            <button
              type="button"
              disabled={aiStatus.transformers.lifecycleState === "Not installed"}
              onClick={() => void kindBeanAIRouter.loadTransformers()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:bg-slate-300"
            >
              <Download className="h-3.5 w-3.5" />
              {aiStatus.transformers.status === "READY"
                ? "Transformers.js Ready"
                : aiStatus.transformers.cachedInBrowser
                ? `Load Cached Models (~${totalTransformersMB} MB)`
                : `Download & Load (~${totalTransformersMB} MB)`}
            </button>
          )}
          {aiStatus.transformers.status === "READY" && (
            <button
              type="button"
              onClick={() => void kindBeanAIRouter.transformers.unload()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Unload From Memory
            </button>
          )}
        </div>
      </section>

      {/* 3. Advanced Local Backup: WebLLM */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-5 w-5 text-sky-700" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                3. WebLLM — Advanced Local AI Backup
              </h2>
              <p className="text-xs text-slate-500">
                Optional on-device language model for EmpathyBot, Kindness Lab, Kind Stories, and
                full local backup when Gemini is unavailable. Only downloaded if you click Download.
              </p>
            </div>
          </div>
          <span
            className={`rounded-xl border px-3 py-1 font-mono text-xs font-semibold ${lifecycleBadgeColor(
              aiStatus.webllm.lifecycleState
            )}`}
          >
            {aiStatus.webllm.lifecycleState}
          </span>
        </div>

        {hw && (
          <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 p-3.5 text-xs text-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-900">{hw.headline}</div>
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                <span className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                  Download: {aiStatus.webllm.downloadStatus}
                </span>
                <span className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                  Init: {aiStatus.webllm.initializationStatus}
                </span>
                <span
                  className={`rounded-lg border px-2 py-0.5 ${
                    aiStatus.webllm.canGenerate
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  Can Generate: {aiStatus.webllm.canGenerate ? "Yes" : "No"}
                </span>
              </div>
            </div>
            <p className="mt-0.5 text-slate-600">{hw.summary}</p>
            {hw.compatibilityLevel === "incompatible" && hw.recommendations.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-4 text-amber-950">
                {hw.recommendations.map((rec) => (
                  <li key={rec}>{rec}</li>
                ))}
              </ul>
            )}
            <p className="mt-1.5 text-[11px] text-slate-500">
              Browser: {hw.browserName} {hw.browserVersion}
              {hw.deviceMemoryGB !== null ? ` · Device RAM reported: ~${hw.deviceMemoryGB} GB` : ""}
              {hw.isMobileDevice ? " · Mobile profile" : ""}
            </p>
          </div>
        )}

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
                  onClick={() => kindBeanAIRouter.selectWebLLMModel(m.id)}
                  className="text-left"
                >
                  <div className="font-semibold text-slate-900">{m.displayName}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500">{m.id}</div>
                  <div className="mt-1 text-slate-600 tabular-nums">
                    Download ~{m.estimatedDownloadMB} MB · VRAM ~{m.vramRequiredMB} MB ·{" "}
                    {m.license}
                    {cached ? " · Cached on Device" : ""}
                  </div>
                </button>
                {cached && (
                  <button
                    type="button"
                    onClick={() => void kindBeanAIRouter.clearWebLLMCache(m.id)}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-rose-600"
                    title="Delete cached WebLLM model"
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
              <div>{aiStatus.webllm.error}</div>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {aiStatus.webllm.status === "LOADING" ? (
            <button
              type="button"
              onClick={() => void kindBeanAIRouter.webllm.unload()}
              className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700"
            >
              Cancel Download
            </button>
          ) : (
            <button
              type="button"
              disabled={Boolean(hw && !hw.webgpuSupported)}
              onClick={() => void kindBeanAIRouter.loadWebLLM()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300"
            >
              <Download className="h-3.5 w-3.5" />
              {aiStatus.webllm.status === "READY"
                ? `WebLLM Ready (${aiStatus.webllm.selectedModel.displayName})`
                : aiStatus.webllm.status === "ERROR" || aiStatus.webllm.status === "UNAVAILABLE"
                ? aiStatus.webllm.cachedModels[aiStatus.webllm.selectedModel.id]
                  ? `Retry & Initialise Cached Model (${aiStatus.webllm.selectedModel.displayName})`
                  : `Retry Download & Initialise (${aiStatus.webllm.selectedModel.displayName})`
                : aiStatus.webllm.cachedModels[aiStatus.webllm.selectedModel.id]
                ? `Initialise Cached Model (${aiStatus.webllm.selectedModel.displayName})`
                : `Download & Initialise (~${aiStatus.webllm.selectedModel.estimatedDownloadMB} MB)`}
            </button>
          )}
          {aiStatus.webllm.status === "READY" && (
            <button
              type="button"
              onClick={() => void kindBeanAIRouter.webllm.unload()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Unload WebLLM
            </button>
          )}
          <button
            type="button"
            onClick={() => void kindBeanAIRouter.refreshWebLLMHardware(true, true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recheck Compatibility
          </button>
        </div>
      </section>
    </div>
  );
}
