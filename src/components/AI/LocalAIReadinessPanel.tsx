import React, { useEffect } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { kindBeanAIRouter } from "../../ai/KindBeanAIRouter";
import { useAppSession } from "../../context/AppSessionContext";
import {
  initializeLocalIntelligence,
  loadTransformersModels,
  loadWebLLMModel,
} from "../../services/communicationIntelligenceClient";

interface LocalAIReadinessPanelProps {
  featureName: string;
}

export function LocalAIReadinessPanel({ featureName }: LocalAIReadinessPanelProps) {
  const { aiStatus, setActivePage } = useAppSession();

  useEffect(() => {
    void initializeLocalIntelligence();
  }, []);

  const webllm = aiStatus.webllm;
  const transformers = aiStatus.transformers;
  const webgpuApiPresent = Boolean(webllm.hardware?.webgpuSupported);
  const webgpuSupported = aiStatus.webgpuAvailable && webgpuApiPresent;
  const canAttemptWebLLM = webgpuSupported || webgpuApiPresent;
  const webllmReady = webllm.status === "READY";
  const webllmLoading = webllm.status === "LOADING";
  const transformersReady = transformers.status === "READY";
  const transformersLoading = transformers.status === "LOADING";
  const downloadSizeMB = webllm.selectedModel.estimatedDownloadMB;

  return (
    <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {webllmReady ? (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          ) : !webgpuSupported ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          ) : (
            <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
          )}
          <div>
            <div className="font-semibold text-slate-900">
              100% On-Device Local AI · {featureName}
            </div>
            <p className="mt-0.5 leading-relaxed text-slate-600">
              Runs strictly in your browser using <strong>WebLLM</strong> +{" "}
              <strong>Transformers.js</strong>. Zero messages are sent to Gemini or any cloud AI
              server.{" "}
              <span className="text-slate-500">
                (One-time model weight download is cached in your browser; inference stays local.)
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActivePage("ai-control-centre")}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>AI Control Centre</span>
        </button>
      </div>

      {/* Model Readiness Cards */}
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        {/* WebLLM Generative Model */}
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
              <Sparkles className="h-3.5 w-3.5 text-indigo-700" />
              <span>WebLLM ({webllm.selectedModel.displayName})</span>
            </div>
            <span
              className={`rounded-lg border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                webllmReady
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : webllmLoading
                  ? "border-sky-200 bg-sky-50 text-sky-700"
                  : !webgpuSupported
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : webllm.status === "ERROR"
                  ? "border-rose-200 bg-rose-50 text-rose-700"
                  : "border-slate-200 bg-slate-100 text-slate-700"
              }`}
            >
              {webllmReady
                ? "Ready"
                : webllmLoading
                ? `${webllm.lifecycleState} ${webllm.progress}%`
                : !webgpuApiPresent
                ? "WebGPU Unavailable"
                : !webgpuSupported
                ? "GPU Adapter Busy"
                : webllm.downloadStatus === "Cached"
                ? "Cached (Load Needed)"
                : "Not Loaded"}
            </span>
          </div>

          <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
            {!webgpuApiPresent
              ? "WebGPU is not enabled in this browser. Use a WebGPU-capable browser (Chrome/Edge desktop or supported mobile) to load WebLLM."
              : webllm.error
              ? webllm.error
              : webllmReady
              ? `Active in GPU memory (~${downloadSizeMB} MB). Ready for instant local analysis.`
              : webllmLoading
              ? webllm.detail
              : webllm.downloadStatus === "Cached"
              ? `Model weights are cached in your browser (~${downloadSizeMB} MB). Click Load to initialise in GPU memory.`
              : `Required for contextual analysis & rewrites (~${downloadSizeMB} MB one-time download).`}
          </p>

          {webllmLoading && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-sky-600 transition-all duration-300"
                style={{ width: `${Math.max(4, Math.min(100, webllm.progress))}%` }}
              />
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {!webllmReady && canAttemptWebLLM && !webllmLoading && (
              <button
                type="button"
                onClick={() => void loadWebLLMModel()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-slate-800"
              >
                <Download className="h-3 w-3" />
                <span>
                  {webllm.downloadStatus === "Cached"
                    ? !webgpuSupported
                      ? "Retry & Load Cached WebLLM"
                      : "Load Cached WebLLM"
                    : `Download & Load (~${downloadSizeMB} MB)`}
                </span>
              </button>
            )}

            {!webllmReady && webgpuApiPresent && !webgpuSupported && !webllmLoading && (
              <button
                type="button"
                onClick={() => void kindBeanAIRouter.refreshWebLLMHardware(true, true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span>Recheck WebGPU</span>
              </button>
            )}

            {webllmLoading && (
              <button
                type="button"
                onClick={() => void kindBeanAIRouter.webllm.unload(undefined, { preserveSelected: true })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <X className="h-3 w-3" />
                <span>Cancel</span>
              </button>
            )}

            {webllmReady && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Synced with AI Control Centre</span>
              </span>
            )}
          </div>
        </div>

        {/* Transformers.js Local NLP Classifier */}
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
              <Cpu className="h-3.5 w-3.5 text-teal-700" />
              <span>Transformers.js NLP Classifier</span>
            </div>
            <span
              className={`rounded-lg border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                transformersReady
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : transformersLoading
                  ? "border-sky-200 bg-sky-50 text-sky-700"
                  : "border-slate-200 bg-slate-100 text-slate-700"
              }`}
            >
              {transformersReady
                ? `Ready (${(transformers.backend ?? "wasm").toUpperCase()})`
                : transformersLoading
                ? `${transformers.lifecycleState} ${transformers.progress}%`
                : transformers.cachedInBrowser
                ? "Cached"
                : "Optional (~90 MB)"}
            </span>
          </div>

          <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
            {transformers.error
              ? transformers.error
              : transformersReady
              ? "Active on CPU WebAssembly for independent sentiment, emotion, and tone cross-checking."
              : transformersLoading
              ? transformers.detail
              : "Adds independent DistilBERT sentiment + MobileBERT zero-shot emotion & tone verification on CPU WASM."}
          </p>

          {transformersLoading && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-teal-600 transition-all duration-300"
                style={{ width: `${Math.max(4, Math.min(100, transformers.progress))}%` }}
              />
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {!transformersReady && !transformersLoading && (
              <button
                type="button"
                onClick={() => void loadTransformersModels()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 transition-colors hover:bg-slate-50"
              >
                <Download className="h-3 w-3" />
                <span>
                  {transformers.cachedInBrowser
                    ? "Load Cached NLP Models"
                    : "Load NLP Classifier (~90 MB)"}
                </span>
              </button>
            )}

            {transformersLoading && (
              <span className="inline-flex items-center gap-1 text-[11px] text-sky-700">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Preparing WASM models...</span>
              </span>
            )}

            {transformersReady && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Active alongside WebLLM</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
