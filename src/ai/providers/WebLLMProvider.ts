import type {
  InitProgressReport,
  WebWorkerMLCEngine,
} from "@mlc-ai/web-llm";
import {
  checkCachedWebLLMModels,
  runHardwareCompatibilityCheck,
} from "../../services/hardware";
import {
  WEBLLM_MODELS,
  recommendWebLLMModel,
  resolveActualWebLLMModelId,
} from "../../services/models";
import type { HardwareReport, ModelCatalogEntry } from "../../types/kindbean";
import type { AIProviderStatusCode, ModelLifecycleState } from "./TransformersProvider";

const SELECTED_MODEL_STORAGE_KEY = "kindbean_webllm_selected_model";
const ACTIVE_MODEL_STORAGE_KEY = "kindbean_webllm_active_model";

function readStoredWebLLMModelId(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem(key);
    if (val && WEBLLM_MODELS.some((m) => m.id === val)) {
      return val;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function saveStoredWebLLMModelId(key: string, modelId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (modelId) {
      window.localStorage.setItem(key, modelId);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

export type WebLLMDownloadStatus =
  | "Not downloaded"
  | "Downloading"
  | "Cached"
  | "Unavailable";

export type WebLLMInitializationStatus =
  | "Not initialized"
  | "Initializing"
  | "Ready"
  | "Generating"
  | "Failed"
  | "Unavailable";

export interface WebLLMState {
  status: AIProviderStatusCode;
  lifecycleState: ModelLifecycleState;
  downloadStatus: WebLLMDownloadStatus;
  initializationStatus: WebLLMInitializationStatus;
  canGenerate: boolean;
  progress: number;
  detail: string;
  selectedModel: ModelCatalogEntry;
  effectiveModelId: string;
  hardware: HardwareReport | null;
  error: string | null;
  cachedModels: Record<string, boolean>;
}

export class WebLLMProvider {
  private engine: WebWorkerMLCEngine | null = null;
  private worker: Worker | null = null;
  private status: AIProviderStatusCode = "BASIC MODE";
  private lifecycleState: ModelLifecycleState = "Not downloaded";
  private progress = 0;
  private detail = "Model not downloaded or loaded yet (optional local LLM).";
  private selectedModel: ModelCatalogEntry;
  private hasExplicitSelection = false;
  private hardware: HardwareReport | null = null;
  private error: string | null = null;
  private cachedModels: Record<string, boolean> = {};
  private cancelled = false;
  private stoppedGeneration = false;
  private initPromise: Promise<boolean> | null = null;
  private generationInFlight = false;
  private onStateChange: ((state: WebLLMState) => void) | null = null;

  constructor() {
    const storedActive = readStoredWebLLMModelId(ACTIVE_MODEL_STORAGE_KEY);
    const storedSelected = readStoredWebLLMModelId(SELECTED_MODEL_STORAGE_KEY);
    const initialId = storedActive ?? storedSelected;
    const found = initialId ? WEBLLM_MODELS.find((m) => m.id === initialId) : undefined;
    if (found) {
      this.selectedModel = found;
      this.hasExplicitSelection = true;
    } else {
      this.selectedModel = WEBLLM_MODELS[0];
    }
  }

  setOnStateChange(listener: ((state: WebLLMState) => void) | null): void {
    this.onStateChange = listener;
  }

  private emitState(onUpdate?: (state: WebLLMState) => void): void {
    const snap = this.getState();
    onUpdate?.(snap);
    this.onStateChange?.(snap);
  }

  getEffectiveModelId(): string {
    return resolveActualWebLLMModelId(
      this.selectedModel,
      this.hardware?.shaderF16Supported ?? true
    );
  }

  private deriveStatuses(): {
    downloadStatus: WebLLMDownloadStatus;
    initializationStatus: WebLLMInitializationStatus;
  } {
    const isCached = this.isSelectedModelCached();

    let downloadStatus: WebLLMDownloadStatus = "Not downloaded";
    if (this.status === "UNAVAILABLE") {
      downloadStatus = "Unavailable";
    } else if (this.lifecycleState === "Downloading") {
      downloadStatus = "Downloading";
    } else if (isCached || this.status === "READY") {
      downloadStatus = "Cached";
    }

    let initializationStatus: WebLLMInitializationStatus = "Not initialized";
    if (this.status === "UNAVAILABLE") {
      initializationStatus = "Unavailable";
    } else if (this.lifecycleState === "Generating" && this.engine) {
      initializationStatus = "Generating";
    } else if (this.status === "READY" && this.engine) {
      initializationStatus = "Ready";
    } else if (this.status === "LOADING") {
      initializationStatus = "Initializing";
    } else if (this.status === "ERROR" || this.lifecycleState === "Failed") {
      initializationStatus = "Failed";
    }

    return { downloadStatus, initializationStatus };
  }

  getState(): WebLLMState {
    const { downloadStatus, initializationStatus } = this.deriveStatuses();
    return {
      status: this.status,
      lifecycleState: this.lifecycleState,
      downloadStatus,
      initializationStatus,
      canGenerate: this.isReady() && !this.generationInFlight,
      progress: this.progress,
      detail: this.detail,
      selectedModel: this.selectedModel,
      effectiveModelId: this.getEffectiveModelId(),
      hardware: this.hardware,
      error: this.error,
      cachedModels: this.cachedModels,
    };
  }

  isReady(): boolean {
    return this.status === "READY" && Boolean(this.engine);
  }

  isGenerating(): boolean {
    return this.generationInFlight;
  }

  isSelectedModelCached(): boolean {
    return Boolean(this.cachedModels[this.selectedModel.id]);
  }

  private refreshIdleSummary(): void {
    if (this.engine || this.status === "LOADING" || this.status === "UNAVAILABLE") {
      return;
    }
    if (this.status === "ERROR") {
      return;
    }
    if (this.isSelectedModelCached()) {
      this.status = "BASIC MODE";
      this.lifecycleState = "Not downloaded";
      this.detail = `${this.selectedModel.displayName} weights are cached on this device — click Initialise Cached Model to load into WebGPU.`;
    } else {
      this.status = "BASIC MODE";
      this.lifecycleState = "Not downloaded";
      this.detail = "Model not downloaded or loaded yet (optional local LLM).";
    }
  }

  async checkHardwareAndCache(includeCacheScan = false): Promise<HardwareReport> {
    const hw = await runHardwareCompatibilityCheck();
    this.hardware = hw;
    if (!this.engine && !this.initPromise) {
      if (!this.hasExplicitSelection) {
        this.selectedModel = recommendWebLLMModel(hw);
      }
      if (hw.compatibilityLevel === "incompatible") {
        this.status = "UNAVAILABLE";
        this.lifecycleState = hw.webgpuSupported ? "Unavailable" : "Not installed";
        this.detail = hw.webgpuSupported
          ? "Device does not have a usable WebGPU graphics adapter."
          : "WebGPU is not supported/installed on this browser.";
        this.error = hw.errorReason ?? "Device does not support WebLLM.";
      } else if (this.status === "UNAVAILABLE") {
        this.status = "BASIC MODE";
        this.lifecycleState = "Not downloaded";
        this.error = null;
      }
    }
    if (includeCacheScan && hw.adapterAvailable) {
      this.cachedModels = await checkCachedWebLLMModels(hw.shaderF16Supported);
      this.refreshIdleSummary();
    }
    this.emitState();
    return hw;
  }

  async refreshCacheStatus(): Promise<void> {
    const hw = this.hardware ?? (await runHardwareCompatibilityCheck());
    this.hardware = hw;
    if (hw.adapterAvailable) {
      this.cachedModels = await checkCachedWebLLMModels(hw.shaderF16Supported);
      this.refreshIdleSummary();
    }
    this.emitState();
  }

  async autoRestoreIfCached(onUpdate?: (state: WebLLMState) => void): Promise<boolean> {
    if (this.isReady() || this.initPromise) {
      return this.initPromise ? await this.initPromise : true;
    }
    const activeId = readStoredWebLLMModelId(ACTIVE_MODEL_STORAGE_KEY);
    if (!activeId) return false;

    const found = WEBLLM_MODELS.find((m) => m.id === activeId);
    if (!found) return false;

    this.selectedModel = found;
    this.hasExplicitSelection = true;

    if (!this.hardware) {
      await this.checkHardwareAndCache(true);
    } else if (this.hardware.adapterAvailable && Object.keys(this.cachedModels).length === 0) {
      this.cachedModels = await checkCachedWebLLMModels(this.hardware.shaderF16Supported);
    }

    if (!this.hardware?.adapterAvailable || !this.cachedModels[activeId]) {
      return false;
    }

    return await this.initialize(onUpdate);
  }

  selectModel(modelId: string): void {
    const found = WEBLLM_MODELS.find((m) => m.id === modelId);
    if (!found) return;

    const switchingLoadedModel =
      Boolean(this.engine) && this.selectedModel.id !== found.id;

    this.selectedModel = found;
    this.hasExplicitSelection = true;
    saveStoredWebLLMModelId(SELECTED_MODEL_STORAGE_KEY, found.id);

    if (switchingLoadedModel) {
      // Unload the previous engine asynchronously so the newly selected model is not misreported as Ready
      void this.unload(undefined, { preserveSelected: true, clearActivePref: true });
      return;
    }

    if (!this.engine && !this.initPromise && this.status !== "UNAVAILABLE") {
      this.error = null;
      if (this.status === "ERROR") {
        this.status = "BASIC MODE";
      }
      this.refreshIdleSummary();
      this.emitState();
    }
  }

  private async cleanupWorkerAndEngine(): Promise<void> {
    if (this.engine) {
      try {
        this.engine.interruptGenerate();
        await this.engine.unload();
      } catch {
        // Ignore teardown errors
      }
      this.engine = null;
    }
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore teardown errors
      }
      this.worker = null;
    }
  }

  async initialize(
    onUpdate?: (state: WebLLMState) => void
  ): Promise<boolean> {
    if (this.isReady()) return true;
    if (this.initPromise) {
      return await this.initPromise;
    }

    const runInit = async (): Promise<boolean> => {
      this.cancelled = false;
      this.error = null;

      if (!this.hardware) {
        await this.checkHardwareAndCache(true);
      } else if (this.hardware.adapterAvailable) {
        this.cachedModels = await checkCachedWebLLMModels(this.hardware.shaderF16Supported);
      }

      if (!this.hardware || !this.hardware.adapterAvailable || this.hardware.compatibilityLevel === "incompatible") {
        this.status = "UNAVAILABLE";
        this.lifecycleState = this.hardware?.webgpuSupported ? "Unavailable" : "Not installed";
        this.error =
          this.hardware?.errorReason ??
          "Device does not support WebLLM: WebGPU is unavailable or disabled on this browser.";
        this.detail = "Device does not support WebLLM — use Gemini, Transformers.js, or Built-in Helper.";
        this.emitState(onUpdate);
        return false;
      }

      const storageAvail = this.hardware.storageAvailableMB;
      const isCached = this.isSelectedModelCached();
      if (!isCached && storageAvail !== null && storageAvail < this.selectedModel.estimatedDownloadMB) {
        this.status = "ERROR";
        this.lifecycleState = "Failed";
        this.error = `Insufficient device resources: ~${this.selectedModel.estimatedDownloadMB} MB download needed, but only ~${storageAvail} MB browser storage is available.`;
        this.detail = "Insufficient storage space for this WebLLM model. Pick a smaller model or free disk space.";
        this.emitState(onUpdate);
        return false;
      }

      if (!isCached && typeof navigator !== "undefined" && navigator.onLine === false) {
        this.status = "UNAVAILABLE";
        this.lifecycleState = "Unavailable";
        this.error = "Internet connection lost: cannot download uncached WebLLM weights while offline.";
        this.detail = "Offline with no cached WebLLM model.";
        this.emitState(onUpdate);
        return false;
      }

      const targetId = this.getEffectiveModelId();

      try {
        await this.cleanupWorkerAndEngine();
        this.status = "LOADING";
        this.lifecycleState = isCached ? "Initializing" : "Downloading";
        this.progress = isCached ? 10 : 2;
        this.detail = isCached
          ? `Initializing cached ${this.selectedModel.displayName} into WebGPU...`
          : `Downloading ${this.selectedModel.displayName} (~${this.selectedModel.estimatedDownloadMB} MB)...`;
        this.emitState(onUpdate);

        const { CreateWebWorkerMLCEngine } = await import("@mlc-ai/web-llm");
        const worker = new Worker(
          new URL("../../workers/webllm.worker.ts", import.meta.url),
          { type: "module" }
        );

        worker.onerror = (ev) => {
          if (this.cancelled) return;
          const msg = ev?.message || "WebLLM background worker crashed unexpectedly.";
          this.handleRuntimeFailure(`WebLLM worker error: ${msg}`, onUpdate);
        };

        this.worker = worker;

        const engine = await CreateWebWorkerMLCEngine(worker, targetId, {
          initProgressCallback: (report: InitProgressReport) => {
            if (this.cancelled) return;
            const pct = Math.max(1, Math.min(100, Math.round(report.progress * 100)));
            const lowerReport = report.text.toLowerCase();
            if (lowerReport.includes("fetch") || lowerReport.includes("download")) {
              this.lifecycleState = isCached && lowerReport.includes("cache") ? "Initializing" : "Downloading";
            } else {
              this.lifecycleState = "Initializing";
            }
            this.progress = pct;
            this.detail = report.text;
            this.emitState(onUpdate);
          },
        });

        if (this.cancelled) {
          await engine.unload().catch(() => {});
          worker.terminate();
          if (this.worker === worker) this.worker = null;
          return false;
        }

        this.engine = engine;
        this.status = "READY";
        this.lifecycleState = "Ready";
        this.progress = 100;
        this.error = null;
        this.detail = `Local AI ready (${this.selectedModel.displayName}) on WebGPU.`;
        saveStoredWebLLMModelId(SELECTED_MODEL_STORAGE_KEY, this.selectedModel.id);
        saveStoredWebLLMModelId(ACTIVE_MODEL_STORAGE_KEY, this.selectedModel.id);
        this.cachedModels = await checkCachedWebLLMModels(this.hardware.shaderF16Supported);
        this.emitState(onUpdate);
        return true;
      } catch (err) {
        const wasCancelled = this.cancelled;
        await this.cleanupWorkerAndEngine();
        if (wasCancelled) {
          this.refreshIdleSummary();
          this.emitState(onUpdate);
          return false;
        }
        const raw = err instanceof Error ? err.message : String(err);
        const lower = raw.toLowerCase();
        this.status = "ERROR";
        this.lifecycleState = "Failed";
        this.progress = 0;

        if (typeof navigator !== "undefined" && navigator.onLine === false && !isCached) {
          this.error = "Internet connection lost while downloading WebLLM model files.";
        } else if (
          lower.includes("memory") ||
          lower.includes("oom") ||
          lower.includes("quota") ||
          lower.includes("storage") ||
          lower.includes("buffer") ||
          lower.includes("device lost")
        ) {
          this.error = `Insufficient GPU/browser memory to load ${this.selectedModel.displayName}. Try closing other tabs or choosing SmolLM2 360M (~260 MB).`;
        } else {
          this.error = `WebLLM initialization failed: ${raw}`;
        }
        this.detail = `WebLLM failed to initialize (${this.selectedModel.displayName}) — see error below.`;
        this.emitState(onUpdate);
        return false;
      }
    };

    this.initPromise = runInit().finally(() => {
      this.initPromise = null;
    });

    return await this.initPromise;
  }

  private handleRuntimeFailure(message: string, onUpdate?: (state: WebLLMState) => void): void {
    this.generationInFlight = false;
    this.stoppedGeneration = false;
    void this.cleanupWorkerAndEngine();
    this.status = "ERROR";
    this.lifecycleState = "Failed";
    this.progress = 0;
    this.error = message;
    this.detail = "WebLLM stopped due to a runtime or GPU error — click Initialise to recover.";
    this.emitState(onUpdate);
  }

  async generate(options: {
    systemInstruction: string;
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    maxTokens?: number;
    temperature?: number;
    onToken?: (partialText: string) => void;
  }): Promise<{ text: string; stoppedEarly: boolean; modelId: string }> {
    if (!this.engine || this.status !== "READY") {
      throw new Error(
        this.error || "WebLLM model is not initialized in GPU memory yet."
      );
    }
    if (this.generationInFlight) {
      throw new Error("WebLLM is already generating a response. Please wait or press Stop.");
    }

    this.generationInFlight = true;
    this.stoppedGeneration = false;
    this.lifecycleState = "Generating";
    this.detail = `Generating locally with ${this.selectedModel.displayName}...`;
    this.emitState();

    // Keep recent conversational turns cleanly formatted and bounded for compact 0.5B-1.5B models
    const trimmedHistory = options.messages
      .filter((m) => (m.role === "user" || m.role === "assistant") && m.content.trim().length > 0)
      .slice(-10)
      .map((m) => ({
        role: m.role,
        content: m.content.trim().slice(0, 2400),
      }));

    if (trimmedHistory.length <= 1) {
      await this.engine.resetChat(false).catch(() => {});
    }

    let accumulated = "";
    try {
      const stream = await this.engine.chat.completions.create({
        messages: [
          { role: "system", content: options.systemInstruction },
          ...trimmedHistory,
        ],
        max_tokens: options.maxTokens ?? 450,
        temperature: options.temperature ?? 0.65,
        repetition_penalty: 1.12,
        stream: true,
      });

      for await (const chunk of stream) {
        if (this.stoppedGeneration) break;
        const delta = chunk.choices[0]?.delta?.content ?? "";
        if (delta) {
          accumulated += delta;
          options.onToken?.(accumulated);
        }
      }

      const finalText = accumulated.trim();
      if (!finalText && !this.stoppedGeneration) {
        throw new Error("WebLLM completed without returning any generated tokens.");
      }

      if (this.isReady()) {
        this.lifecycleState = "Ready";
        this.detail = `Local AI ready (${this.selectedModel.displayName}) on WebGPU.`;
        this.emitState();
      }

      return {
        text: finalText,
        stoppedEarly: this.stoppedGeneration,
        modelId: this.getEffectiveModelId(),
      };
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const lower = raw.toLowerCase();
      const fatalWorkerOrGpu =
        lower.includes("device lost") ||
        lower.includes("disposed") ||
        lower.includes("memory") ||
        lower.includes("oom") ||
        lower.includes("worker") ||
        lower.includes("pipeline") ||
        lower.includes("not loaded") ||
        lower.includes("webgpu") ||
        lower.includes("abort");

      if (fatalWorkerOrGpu && !this.stoppedGeneration) {
        this.handleRuntimeFailure(`WebLLM inference error: ${raw}`);
      } else if (this.engine) {
        this.lifecycleState = "Ready";
        this.detail = `Local AI ready (${this.selectedModel.displayName}) on WebGPU.`;
        this.emitState();
      }
      throw new Error(raw || "WebLLM generation failed.");
    } finally {
      this.generationInFlight = false;
      if (this.engine && this.status === "READY" && this.lifecycleState === "Generating") {
        this.lifecycleState = "Ready";
        this.detail = `Local AI ready (${this.selectedModel.displayName}) on WebGPU.`;
        this.emitState();
      }
    }
  }

  stopGeneration(): void {
    this.stoppedGeneration = true;
    try {
      this.engine?.interruptGenerate();
    } catch {
      // Ignore
    }
  }

  async resetConversation(): Promise<void> {
    try {
      await this.engine?.resetChat(false);
    } catch {
      // Ignore
    }
  }

  async clearModelCache(modelId: string): Promise<void> {
    const found = WEBLLM_MODELS.find((m) => m.id === modelId);
    if (!found) return;
    const resolved = resolveActualWebLLMModelId(
      found,
      this.hardware?.shaderF16Supported ?? true
    );
    if (this.getEffectiveModelId() === resolved && this.engine) {
      await this.unload(undefined, { preserveSelected: true, clearActivePref: true });
    }
    if (readStoredWebLLMModelId(ACTIVE_MODEL_STORAGE_KEY) === modelId) {
      saveStoredWebLLMModelId(ACTIVE_MODEL_STORAGE_KEY, null);
    }
    const { deleteModelAllInfoInCache } = await import("@mlc-ai/web-llm");
    await deleteModelAllInfoInCache(resolved);
    await this.checkHardwareAndCache(true);
  }

  async unload(
    onUpdate?: (state: WebLLMState) => void,
    options?: { preserveSelected?: boolean; clearActivePref?: boolean }
  ): Promise<void> {
    this.cancelled = true;
    this.stoppedGeneration = true;
    this.generationInFlight = false;
    if (options?.clearActivePref !== false) {
      saveStoredWebLLMModelId(ACTIVE_MODEL_STORAGE_KEY, null);
    }
    await this.cleanupWorkerAndEngine();
    if (this.hardware?.compatibilityLevel === "incompatible") {
      this.status = "UNAVAILABLE";
      this.lifecycleState = this.hardware.webgpuSupported ? "Unavailable" : "Not installed";
    } else {
      this.status = "BASIC MODE";
      this.lifecycleState = "Not downloaded";
      this.error = null;
    }
    this.progress = 0;
    if (this.hardware?.adapterAvailable) {
      this.cachedModels = await checkCachedWebLLMModels(this.hardware.shaderF16Supported);
    }
    if (options?.preserveSelected && this.isSelectedModelCached()) {
      this.refreshIdleSummary();
    } else if (this.status !== "UNAVAILABLE") {
      this.detail = this.isSelectedModelCached()
        ? `${this.selectedModel.displayName} unloaded from GPU memory (weights remain cached on device).`
        : "WebLLM unloaded (not downloaded or freed from GPU memory).";
    }
    this.emitState(onUpdate);
  }
}
