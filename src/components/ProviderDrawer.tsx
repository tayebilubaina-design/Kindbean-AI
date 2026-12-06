import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useAIProvider } from "../context/AIProviderContext";
import {
  getModelsForProvider,
  recommendWebLLMModel,
  resolveActualWebLLMModelId,
} from "../services/models";
import type { AIProviderId } from "../types/kindbean";

interface ProviderDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

const PROVIDER_TABS: Array<{ id: AIProviderId; label: string; subtitle: string }> = [
  { id: "webllm", label: "WebLLM", subtitle: "Local WebGPU" },
  { id: "transformers", label: "Transformers.js", subtitle: "ONNX / WASM" },
  { id: "gemini", label: "Gemini", subtitle: "Server Cloud" },
  { id: "basic", label: "Basic Mode", subtitle: "Rule Fallback" },
];

export function ProviderDrawer({ isOpen, onClose }: ProviderDrawerProps) {
  const {
    hardware,
    checkingHardware,
    refreshHardware,
    cachedModels,
    clearWebLLMCache,
    selectedProvider,
    selectedModelEntry,
    effectiveModelId,
    activeLoadedProvider,
    activeLoadedModelId,
    status,
    progress,
    progressText,
    error,
    geminiServerAvailable,
    transformersBackend,
    isGenerativeReady,
    selectProvider,
    selectModel,
    loadSelectedProvider,
    cancelLoading,
    unloadProvider,
  } = useAIProvider();

  if (!isOpen) return null;

  const models = getModelsForProvider(selectedProvider);
  const recommendedWebLLM = recommendWebLLMModel(hardware);
  const isBusyLoading = status === "downloading" || status === "loading";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="AI Engine Setup"
    >
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              KindBean AI Engine Setup
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Active Engine: {activeLoadedProvider ?? "basic"} · {activeLoadedModelId ?? "None"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-600"
            aria-label="Close AI Engine Setup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          {/* Hardware Compatibility Summary */}
          <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-lg border border-slate-200 bg-white p-2 text-slate-700">
                  <Cpu className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    {checkingHardware
                      ? "Checking browser & WebGPU hardware..."
                      : hardware?.headline ?? "Hardware Check Pending"}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    {hardware?.summary}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void refreshHardware()}
                disabled={checkingHardware}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checkingHardware ? "animate-spin" : ""}`} />
                Re-check
              </button>
            </div>

            {hardware && (
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 text-xs sm:grid-cols-4">
                <div>
                  <div className="text-slate-500">WebGPU</div>
                  <div className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums">
                    {hardware.adapterAvailable
                      ? hardware.shaderF16Supported
                        ? "Ready (FP16)"
                        : "Ready (FP32)"
                      : "Unavailable"}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Browser</div>
                  <div className="mt-0.5 font-mono font-medium text-slate-900 truncate">
                    {hardware.browserName} {hardware.browserVersion}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Device RAM</div>
                  <div className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums">
                    {hardware.deviceMemoryGB ? `${hardware.deviceMemoryGB} GB` : "Not exposed"}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Free Cache</div>
                  <div className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums">
                    {hardware.storageAvailableMB !== null
                      ? `${hardware.storageAvailableMB.toLocaleString()} MB`
                      : "Unknown"}
                  </div>
                </div>
              </div>
            )}

            {hardware?.errorReason && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <span className="font-semibold">Compatibility note: </span>
                  {hardware.errorReason}
                </div>
              </div>
            )}
          </section>

          {/* Provider Switcher */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                1. Choose AI Provider (Single Active Model)
              </h3>
              <span className="text-xs text-slate-500">Only one engine loads at a time</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PROVIDER_TABS.map((tab) => {
                const isSelected = selectedProvider === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    disabled={isBusyLoading}
                    onClick={() => void selectProvider(tab.id)}
                    className={`flex flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600 ${
                      isSelected
                        ? "border-emerald-600 bg-emerald-50/70 text-slate-900"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    } ${isBusyLoading ? "cursor-not-allowed opacity-60" : ""}`}
                  >
                    <span className="text-sm font-semibold whitespace-nowrap shrink-0">
                      {tab.label}
                    </span>
                    <span className="mt-0.5 text-xs text-slate-500 whitespace-nowrap shrink-0">
                      {tab.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Model Selection */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                2. Select Model
              </h3>
              {selectedProvider === "webllm" && (
                <span className="text-xs text-emerald-700 font-medium">
                  Memory-aware pick: {recommendedWebLLM.displayName}
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              {models.map((model) => {
                const isSelected = selectedModelEntry.id === model.id;
                const resolvedId =
                  selectedProvider === "webllm"
                    ? resolveActualWebLLMModelId(model, hardware?.shaderF16Supported ?? true)
                    : model.id;
                const isCached = selectedProvider === "webllm" && Boolean(cachedModels[model.id]);
                const isCurrentlyRunning =
                  activeLoadedProvider === selectedProvider &&
                  activeLoadedModelId === resolvedId &&
                  isGenerativeReady;
                const vramDisplay =
                  selectedProvider === "webllm" &&
                  hardware &&
                  !hardware.shaderF16Supported &&
                  model.vramF32RequiredMB
                    ? model.vramF32RequiredMB
                    : model.vramRequiredMB;

                return (
                  <div
                    key={model.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      isSelected
                        ? "border-emerald-600 bg-emerald-50/40"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <button
                        type="button"
                        disabled={isBusyLoading}
                        onClick={() => void selectModel(model.id)}
                        className="flex-1 text-left focus-visible:outline-2 focus-visible:outline-emerald-600"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-semibold text-slate-900">
                            {model.displayName}
                          </span>
                          {isCurrentlyRunning && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Loaded & Active
                            </span>
                          )}
                        </div>
                        <div className="mt-1 font-mono text-xs text-slate-500">
                          {resolvedId}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
                          <span>Params: {model.parameterSize}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {model.vramRequiredMB > 0 ? `VRAM ~${vramDisplay} MB` : "0 MB local VRAM"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {model.estimatedDownloadMB > 0
                              ? `Download ~${model.estimatedDownloadMB} MB`
                              : "No download"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{model.license}</span>
                          {isCached && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-emerald-700">Cached in browser</span>
                            </>
                          )}
                        </div>
                        <p className="mt-2 text-xs text-slate-600">{model.recommendedFor}</p>
                      </button>

                      {isCached && (
                        <button
                          type="button"
                          onClick={() => void clearWebLLMCache(model.id)}
                          disabled={isBusyLoading}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 whitespace-nowrap shrink-0"
                          title="Delete cached model weights from browser storage"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear Cache
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* First-time download notice & progress */}
          {(selectedProvider === "webllm" || selectedProvider === "transformers") && (
            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">
              <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
              <div>
                <p className="font-semibold text-slate-900">
                  First download notice & local privacy
                </p>
                <p className="mt-1">
                  The first download fetches model weights (~{selectedModelEntry.estimatedDownloadMB} MB)
                  into your browser cache and compiles GPU shaders. This can take 1–4 minutes depending on Wi-Fi,
                  and uses significant browser storage. You can keep using all KindBean pages while it loads.
                  Once loaded, inference runs 100% locally in your browser without sending chat text to external servers.
                </p>
              </div>
            </div>
          )}

          {selectedProvider === "gemini" && !geminiServerAvailable && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">Gemini server key not configured</p>
                <p className="mt-1">
                  To keep API keys off the browser, Gemini runs only through our backend route when
                  GEMINI_API_KEY is set in project Secrets. Meanwhile, WebLLM, Transformers.js, and Basic Mode
                  work without any Gemini API key.
                </p>
              </div>
            </div>
          )}

          {/* Live Status & Progress */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900">
                Engine Status: {status.toUpperCase()}
                {activeLoadedProvider === "transformers" && transformersBackend
                  ? ` (${transformersBackend.toUpperCase()})`
                  : ""}
              </span>
              <span className="font-mono text-slate-600 tabular-nums">{progress}%</span>
            </div>

            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full transition-all duration-200 ${
                  status === "error" || status === "unavailable"
                    ? "bg-amber-500"
                    : "bg-emerald-600"
                }`}
                style={{ width: `${progress}%` }}
              />
            </div>

            <p className="mt-2.5 text-xs text-slate-600">{progressText}</p>

            {error && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <span className="font-semibold">Error details: </span>
                {error}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              {(selectedProvider === "webllm" || selectedProvider === "transformers") && (
                <>
                  {!isBusyLoading ? (
                    <button
                      type="button"
                      onClick={() => void loadSelectedProvider()}
                      disabled={
                        selectedProvider === "webllm" &&
                        hardware?.compatibilityLevel === "incompatible"
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
                    >
                      <Download className="h-4 w-4" />
                      {activeLoadedProvider === selectedProvider &&
                      activeLoadedModelId === effectiveModelId &&
                      isGenerativeReady
                        ? "Reload Model"
                        : "Load Model Locally"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void cancelLoading()}
                      className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap shrink-0"
                    >
                      Cancel Loading
                    </button>
                  )}

                  {(activeLoadedProvider === "webllm" || activeLoadedProvider === "transformers") &&
                    isGenerativeReady && (
                      <button
                        type="button"
                        onClick={() => void unloadProvider()}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
                      >
                        Unload & Free Memory
                      </button>
                    )}
                </>
              )}

              {selectedProvider === "gemini" && (
                <button
                  type="button"
                  onClick={() => void loadSelectedProvider()}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Verify Server Connection
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
