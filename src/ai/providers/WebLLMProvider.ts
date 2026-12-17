import type {
  InitProgressReport,
  MLCEngineInterface,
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
import { installWebGPUAdapterShim } from "../../services/webgpuAdapterShim";
import type { AIProviderStatusCode, ModelLifecycleState } from "./TransformersProvider";

const SELECTED_MODEL_STORAGE_KEY = "kindbean_webllm_selected_model";
const ACTIVE_MODEL_STORAGE_KEY = "kindbean_webllm_active_model";

export function isFatalWebLLMGpuError(raw: string): boolean {
  const lower = raw.toLowerCase();
  return (
    lower.includes("mapasync") ||
    lower.includes("gpubuffer") ||
    lower.includes("device lost") ||
    lower.includes("disposed") ||
    lower.includes("external instance") ||
    lower.includes("instance reference") ||
    lower.includes("no longer exists") ||
    lower.includes("operationerror") ||
    lower.includes("memory") ||
    lower.includes("oom") ||
    lower.includes("worker") ||
    lower.includes("pipeline") ||
    lower.includes("not loaded") ||
    lower.includes("webgpu") ||
    lower.includes("gpu") ||
    lower.includes("buffer") ||
    lower.includes("destroyed") ||
    lower.includes("context lost") ||
    lower.includes("abort") ||
    lower.includes("invalid")
  );
}

function isWorkerExternalInstanceError(raw: string): boolean {
  const lower = raw.toLowerCase();
  return (
    lower.includes("external instance") ||
    lower.includes("instance reference") ||
    lower.includes("no longer exists") ||
    lower.includes("operationerror") ||
    lower.includes("worker") ||
    lower.includes("compatible gpu") ||
    lower.includes("requestadapter") ||
    lower.includes("webgpu")
  );
}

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
  private engine: MLCEngineInterface | null = null;
  private worker: Worker | null = null;
  private executionMode: "worker" | "main-thread" = "worker";
  private activeContextWindow = 2048;
  private status: AIProviderStatusCode = "BASIC MODE";
  private lifecycleState: ModelLifecycleState = "Not downloaded";
  private progress = 0;
  private detail = "Model not downloaded or loaded yet (optional local LLM).";
  private selectedModel: ModelCatalogEntry;
  private hasExplicitSelection = false;
  private userPickedModelThisSession = false;
  private hardware: HardwareReport | null = null;
  private lastKnownGoodHardware: HardwareReport | null = null;
  private hardwareCheckInFlight: Promise<HardwareReport> | null = null;
  private lastHardwareCheckAt = 0;
  private lastProgressEmitPct = -1;
  private lastProgressEmitState: ModelLifecycleState | null = null;
  private error: string | null = null;
  private cachedModels: Record<string, boolean> = {};
  private cacheScanned = false;
  private cancelled = false;
  private stoppedGeneration = false;
  private initPromise: Promise<boolean> | null = null;
  private generationInFlight = false;
  private lastFailedAt = 0;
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
    const f16Supported = this.hardware?.adapterAvailable
      ? this.hardware.shaderF16Supported
      : true;
    return resolveActualWebLLMModelId(this.selectedModel, f16Supported);
  }

  private isConstrainedDevice(): boolean {
    if (!this.hardware) return false;
    return Boolean(
      this.hardware.isMobileDevice ||
        (this.hardware.deviceMemoryGB !== null && this.hardware.deviceMemoryGB <= 4) ||
        (this.hardware.maxStorageBufferBindingSizeMB !== null &&
          this.hardware.maxStorageBufferBindingSizeMB < 512)
    );
  }

  private getRecommendedContextWindow(): number {
    if (this.hardware?.isMobileDevice) return 768;
    return this.isConstrainedDevice() ? 1024 : 2048;
  }

  private deriveStatuses(): {
    downloadStatus: WebLLMDownloadStatus;
    initializationStatus: WebLLMInitializationStatus;
  } {
    const isCached = this.isSelectedModelCached();

    let downloadStatus: WebLLMDownloadStatus = "Not downloaded";
    if (this.lifecycleState === "Downloading") {
      downloadStatus = "Downloading";
    } else if (isCached || this.status === "READY") {
      downloadStatus = "Cached";
    } else if (this.status === "UNAVAILABLE") {
      downloadStatus = "Unavailable";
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

  private findAnyCachedModel(): ModelCatalogEntry | null {
    if (this.cachedModels[this.selectedModel.id]) {
      return this.selectedModel;
    }
    const cachedList = WEBLLM_MODELS.filter((m) => Boolean(this.cachedModels[m.id]));
    if (cachedList.length === 0) return null;
    if (this.isConstrainedDevice()) {
      // On mobile/low-memory devices, prefer the smallest cached model by VRAM
      return [...cachedList].sort((a, b) => a.vramRequiredMB - b.vramRequiredMB)[0];
    }
    return cachedList[0];
  }

  private adoptCachedModelIfAvailable(): void {
    if (this.engine || this.initPromise || this.userPickedModelThisSession) {
      return;
    }
    if (this.isSelectedModelCached()) {
      return;
    }
    const cached = this.findAnyCachedModel();
    if (cached) {
      this.selectedModel = cached;
      this.hasExplicitSelection = true;
      saveStoredWebLLMModelId(SELECTED_MODEL_STORAGE_KEY, cached.id);
    }
  }

  async checkHardwareAndCache(
    includeCacheScan = false,
    force = false
  ): Promise<HardwareReport> {
    const now = Date.now();
    // Reuse fresh *successful* hardware reports (45s TTL) unless explicitly forced, avoiding
    // repeated navigator.gpu.requestAdapter() calls that cause transient null flapping under load.
    // Never cache a failed probe (adapterAvailable === false) for 45s — only debounce for 2s so
    // transient Android Chrome GPU process resets recover promptly!
    const cacheTtlMs = this.hardware?.adapterAvailable ? 45_000 : 2_000;
    if (
      !force &&
      this.hardware &&
      now - this.lastHardwareCheckAt < cacheTtlMs &&
      (!includeCacheScan || this.cacheScanned)
    ) {
      return this.hardware;
    }

    // Deduplicate concurrent hardware checks
    if (this.hardwareCheckInFlight) {
      const shared = await this.hardwareCheckInFlight;
      if (includeCacheScan && !this.cacheScanned && (shared.adapterAvailable || shared.cacheApiSupported)) {
        this.cachedModels = await checkCachedWebLLMModels(shared.shaderF16Supported);
        this.cacheScanned = true;
        this.adoptCachedModelIfAvailable();
        this.refreshIdleSummary();
        this.emitState();
      }
      return shared;
    }

    const runCheck = async (): Promise<HardwareReport> => {
      // Never disturb an active or initializing WebGPU engine with a fresh requestAdapter() probe
      let hw: HardwareReport;
      if ((this.engine || this.initPromise) && this.lastKnownGoodHardware) {
        hw = { ...this.lastKnownGoodHardware, checkedAt: new Date().toISOString() };
      } else {
        const probed = await runHardwareCompatibilityCheck();
        if (probed.adapterAvailable) {
          this.lastKnownGoodHardware = probed;
          hw = probed;
        } else if (
          !force &&
          probed.webgpuSupported &&
          this.lastKnownGoodHardware?.adapterAvailable
        ) {
          // Transient requestAdapter() === null on a session where WebGPU already succeeded:
          // preserve lastKnownGoodHardware instead of flapping WebLLM into UNAVAILABLE!
          hw = { ...this.lastKnownGoodHardware, checkedAt: new Date().toISOString() };
        } else if (
          force &&
          probed.webgpuSupported &&
          this.lastKnownGoodHardware?.adapterAvailable
        ) {
          // Even on explicit recheck, give the browser one extra moment before declaring incompatible
          await new Promise((resolve) => setTimeout(resolve, 350));
          const secondProbe = await runHardwareCompatibilityCheck();
          if (secondProbe.adapterAvailable) {
            this.lastKnownGoodHardware = secondProbe;
            hw = secondProbe;
          } else {
            hw = { ...this.lastKnownGoodHardware, checkedAt: new Date().toISOString() };
          }
        } else {
          hw = probed;
        }
      }

      this.hardware = hw;
      this.lastHardwareCheckAt = Date.now();

      if (!this.engine && !this.initPromise) {
        if (!this.hasExplicitSelection) {
          this.selectedModel = recommendWebLLMModel(hw);
        }
        if (hw.compatibilityLevel === "incompatible") {
          this.status = "UNAVAILABLE";
          this.lifecycleState = hw.webgpuSupported ? "Unavailable" : "Not installed";
          this.detail =
            hw.headline ||
            (hw.webgpuSupported
              ? "Device does not have a usable WebGPU graphics adapter."
              : "WebGPU is not supported/installed on this browser.");
          this.error = hw.errorReason ?? "Device does not support WebLLM.";
        } else if (this.status === "UNAVAILABLE") {
          this.status = "BASIC MODE";
          this.lifecycleState = "Not downloaded";
          this.error = null;
          this.refreshIdleSummary();
        }
      }

      if (includeCacheScan && (hw.adapterAvailable || hw.cacheApiSupported)) {
        this.cachedModels = await checkCachedWebLLMModels(hw.shaderF16Supported);
        this.cacheScanned = true;
        this.adoptCachedModelIfAvailable();
        this.refreshIdleSummary();
      }
      this.emitState();
      return hw;
    };

    this.hardwareCheckInFlight = runCheck().finally(() => {
      this.hardwareCheckInFlight = null;
    });
    return await this.hardwareCheckInFlight;
  }

  async refreshCacheStatus(): Promise<void> {
    const hw = this.hardware ?? (await this.checkHardwareAndCache(false, false));
    if (hw.adapterAvailable || hw.cacheApiSupported) {
      this.cachedModels = await checkCachedWebLLMModels(hw.shaderF16Supported);
      this.cacheScanned = true;
      this.adoptCachedModelIfAvailable();
      this.refreshIdleSummary();
    }
    this.emitState();
  }

  async autoRestoreIfCached(onUpdate?: (state: WebLLMState) => void): Promise<boolean> {
    if (this.isReady() || this.initPromise) {
      return this.initPromise ? await this.initPromise : true;
    }

    if (!this.hardware || !this.cacheScanned) {
      await this.checkHardwareAndCache(true);
    }

    if (!this.hardware?.adapterAvailable) {
      return false;
    }

    const activeId = readStoredWebLLMModelId(ACTIVE_MODEL_STORAGE_KEY);
    let targetModel: ModelCatalogEntry | null = null;

    if (activeId && this.cachedModels[activeId]) {
      targetModel = WEBLLM_MODELS.find((m) => m.id === activeId) ?? null;
    }
    if (!targetModel) {
      // Even if ACTIVE_MODEL_STORAGE_KEY was never set or cleared, automatically restore
      // whichever WebLLM model is already downloaded/cached in this browser!
      targetModel = this.findAnyCachedModel();
    }

    if (!targetModel) {
      return false;
    }

    this.selectedModel = targetModel;
    this.hasExplicitSelection = true;
    return await this.initialize(onUpdate, { allowDirectRetry: false });
  }

  /**
   * Ensures a downloaded/cached (or currently loading) WebLLM model is initialized in GPU memory
   * before EmpathyBot / Kindness Lab / Kind Stories falls back to Smart Rules.
   * Never downloads an uncached model automatically.
   */
  async ensureReadyIfCachedOrLoading(onUpdate?: (state: WebLLMState) => void): Promise<boolean> {
    if (this.isReady()) return true;
    if (this.initPromise) {
      return await this.initPromise;
    }
    if (this.status === "UNAVAILABLE") {
      // If navigator.gpu exists, allow a quick forced recheck in case Chrome's GPU process recovered
      const lastCheckedMs = this.hardware?.checkedAt ? Date.parse(this.hardware.checkedAt) : 0;
      if (this.hardware?.webgpuSupported && Date.now() - lastCheckedMs >= 3_000) {
        await this.checkHardwareAndCache(true, true);
      }
      if (!this.hardware?.adapterAvailable) {
        return false;
      }
    }
    // Avoid tight retry loops right after an error, but allow recovery after 10 seconds
    if (this.status === "ERROR" && Date.now() - this.lastFailedAt < 10_000) {
      return false;
    }

    if (!this.hardware || !this.cacheScanned) {
      await this.checkHardwareAndCache(true);
    }
    if (!this.hardware?.adapterAvailable) {
      return false;
    }

    const cached = this.findAnyCachedModel();
    if (!cached) {
      return false;
    }

    if (this.selectedModel.id !== cached.id) {
      this.selectedModel = cached;
      this.hasExplicitSelection = true;
      saveStoredWebLLMModelId(SELECTED_MODEL_STORAGE_KEY, cached.id);
    }

    return await this.initialize(onUpdate, { allowDirectRetry: false });
  }

  selectModel(modelId: string): void {
    const found = WEBLLM_MODELS.find((m) => m.id === modelId);
    if (!found) return;

    const switchingLoadedModel =
      Boolean(this.engine) && this.selectedModel.id !== found.id;

    this.selectedModel = found;
    this.hasExplicitSelection = true;
    this.userPickedModelThisSession = true;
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
    const staleEngine = this.engine;
    const staleWorker = this.worker;
    this.engine = null;
    this.worker = null;

    if (staleWorker) {
      // Detach error handler and terminate immediately so a crashed worker never deadlocks unload()
      try {
        staleWorker.onerror = null;
        staleWorker.onmessage = null;
        staleWorker.terminate();
      } catch {
        // Ignore teardown errors
      }
    }

    if (staleEngine && !staleWorker) {
      // Main-thread engine: race unload() with a short timeout so a lost WebGPU device never hangs
      try {
        staleEngine.interruptGenerate();
        await Promise.race([
          staleEngine.unload(),
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ]);
      } catch {
        // Ignore teardown errors on already-disposed GPU instances
      }
    }
  }

  private async createEngineInstance(
    targetId: string,
    mode: "worker" | "main-thread",
    contextWindow: number,
    isCached: boolean,
    onUpdate?: (state: WebLLMState) => void
  ): Promise<MLCEngineInterface> {
    const webllmMod = await import("@mlc-ai/web-llm");
    const initProgressCallback = (report: InitProgressReport) => {
      if (this.cancelled) return;
      const pct = Math.max(1, Math.min(100, Math.round(report.progress * 100)));
      const lowerReport = report.text.toLowerCase();
      const nextLifecycle: ModelLifecycleState =
        lowerReport.includes("fetch") || lowerReport.includes("download")
          ? isCached && lowerReport.includes("cache")
            ? "Initializing"
            : "Downloading"
          : "Initializing";
      this.lifecycleState = nextLifecycle;
      this.progress = pct;
      this.detail = report.text;
      // Throttle state emissions during rapid download/init callbacks to prevent UI jank
      if (
        nextLifecycle !== this.lastProgressEmitState ||
        pct === 100 ||
        Math.abs(pct - this.lastProgressEmitPct) >= 2
      ) {
        this.lastProgressEmitPct = pct;
        this.lastProgressEmitState = nextLifecycle;
        this.emitState(onUpdate);
      }
    };

    const chatOpts = { context_window_size: contextWindow };
    const timeoutMs = isCached ? 60_000 : 300_000;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const createPromise = (async () => {
      installWebGPUAdapterShim();
      if (mode === "main-thread") {
        return await webllmMod.CreateMLCEngine(targetId, { initProgressCallback }, chatOpts);
      }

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
      return await webllmMod.CreateWebWorkerMLCEngine(
        worker,
        targetId,
        { initProgressCallback },
        chatOpts
      );
    })();

    try {
      return await Promise.race([
        createPromise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(
              new Error(
                isCached
                  ? "WebGPU initialization timed out while loading cached model weights."
                  : "WebLLM model download/initialization timed out."
              )
            );
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  async initialize(
    onUpdate?: (state: WebLLMState) => void,
    options?: {
      forceMode?: "worker" | "main-thread";
      contextWindow?: number;
      allowDirectRetry?: boolean;
    }
  ): Promise<boolean> {
    if (this.isReady()) return true;
    if (this.initPromise) {
      return await this.initPromise;
    }

    const allowDirectRetry = options?.allowDirectRetry !== false;

    const runInit = async (): Promise<boolean> => {
      this.cancelled = false;
      this.error = null;

      // Always run a fresh hardware check if no report exists OR the last probe returned no adapter
      if (!this.hardware || !this.hardware.adapterAvailable) {
        await this.checkHardwareAndCache(true, true);
      } else {
        this.cachedModels = await checkCachedWebLLMModels(this.hardware.shaderF16Supported);
        this.cacheScanned = true;
      }

      const hasWebGPUApi = Boolean(this.hardware?.webgpuSupported);
      const adapterReady = Boolean(
        this.hardware &&
          this.hardware.adapterAvailable &&
          this.hardware.compatibilityLevel !== "incompatible"
      );

      // Only hard-block when navigator.gpu does NOT exist at all, OR when a silent background
      // restore saw no adapter. On an explicit user click (allowDirectRetry === true) when
      // navigator.gpu IS exposed, still allow WebLLM's engine to attempt initialization directly
      // (some Android Chrome builds grant an adapter inside WebLLM/Worker even after a transient
      // main-thread null).
      if (!this.hardware || !hasWebGPUApi || (!adapterReady && !allowDirectRetry)) {
        this.status = "UNAVAILABLE";
        this.lifecycleState = hasWebGPUApi ? "Unavailable" : "Not installed";
        this.error =
          this.hardware?.errorReason ??
          "Device does not support WebLLM: WebGPU is unavailable or disabled on this browser.";
        this.detail = hasWebGPUApi
          ? "WebGPU adapter was temporarily unavailable — tap Initialise Cached Model or Recheck Compatibility to try again."
          : "Device does not support WebLLM — use Gemini, Transformers.js, or Built-in Helper.";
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
        // Offline with uncached weights is a recoverable error, NOT unsupported WebGPU hardware
        this.status = "ERROR";
        this.lifecycleState = "Failed";
        this.error = "Internet connection lost: cannot download uncached WebLLM weights while offline.";
        this.detail = "Offline — reconnect to download WebLLM weights or use Basic Mode.";
        this.emitState(onUpdate);
        return false;
      }

      const targetId = this.getEffectiveModelId();
      const desiredContext = options?.contextWindow ?? this.getRecommendedContextWindow();
      // On Android Chrome & mobile/tablet browsers, Dedicated Worker WebGPU frequently drops
      // external instances ("OperationError: A valid external Instance reference no longer exists").
      // Defaulting directly to main-thread WebGPU on mobile avoids that failure on Turn 1.
      const preferredMode: "worker" | "main-thread" =
        options?.forceMode ?? (this.hardware.isMobileDevice ? "main-thread" : this.executionMode);

      try {
        await this.cleanupWorkerAndEngine();
        this.status = "LOADING";
        this.lifecycleState = isCached ? "Initializing" : "Downloading";
        this.progress = isCached ? 10 : 2;
        this.detail = isCached
          ? `Initializing cached ${this.selectedModel.displayName} into WebGPU...`
          : `Downloading ${this.selectedModel.displayName} (~${this.selectedModel.estimatedDownloadMB} MB)...`;
        this.emitState(onUpdate);

        let engine: MLCEngineInterface;
        let finalMode: "worker" | "main-thread" = preferredMode;
        let finalContext = desiredContext;

        try {
          engine = await this.createEngineInstance(
            targetId,
            finalMode,
            finalContext,
            isCached,
            onUpdate
          );
        } catch (primaryErr) {
          const primaryRaw =
            primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
          // On Android Chrome / mobile WebGPU, Dedicated Workers can drop external GPU instances;
          // retry once on main-thread with a compact 1024-token KV cache before failing.
          if (
            !this.cancelled &&
            finalMode === "worker" &&
            (isWorkerExternalInstanceError(primaryRaw) || this.isConstrainedDevice())
          ) {
            await this.cleanupWorkerAndEngine();
            finalMode = "main-thread";
            finalContext = Math.min(finalContext, 1024);
            this.detail = `Retrying ${this.selectedModel.displayName} in mobile-safe WebGPU mode...`;
            this.emitState(onUpdate);
            engine = await this.createEngineInstance(
              targetId,
              finalMode,
              finalContext,
              isCached,
              onUpdate
            );
          } else {
            throw primaryErr;
          }
        }

        if (this.cancelled) {
          await engine.unload().catch(() => {});
          await this.cleanupWorkerAndEngine();
          return false;
        }

        // If main-thread probe had returned null but WebLLM engine succeeded directly,
        // promote hardware report to adapterAvailable = true so UI stays cleanly Ready!
        if (!this.hardware.adapterAvailable) {
          this.hardware = {
            ...this.hardware,
            checkedAt: new Date().toISOString(),
            adapterAvailable: true,
            compatibilityLevel: this.hardware.shaderF16Supported ? "optimal" : "compatible-f32",
            headline: "WebGPU Ready (Verified via WebLLM Engine)",
            summary:
              "WebLLM successfully acquired a WebGPU device and loaded your local model in browser memory.",
            errorReason: null,
          };
          this.lastKnownGoodHardware = this.hardware;
        }

        this.engine = engine;
        this.executionMode = finalMode;
        this.activeContextWindow = finalContext;
        this.status = "READY";
        this.lifecycleState = "Ready";
        this.progress = 100;
        this.error = null;
        this.detail = `Local AI ready (${this.selectedModel.displayName}) on WebGPU${finalMode === "main-thread" ? " (compatibility mode)" : ""}.`;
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
        this.lastFailedAt = Date.now();
        this.progress = 0;

        if (
          lower.includes("unable to find a compatible gpu") ||
          lower.includes("requestadapter") ||
          lower.includes("no compatible gpu") ||
          lower.includes("webgpu is not supported") ||
          lower.includes("mapasync") ||
          lower.includes("gpubuffer") ||
          lower.includes("device lost") ||
          lower.includes("external instance")
        ) {
          this.status = "UNAVAILABLE";
          this.lifecycleState = "Unavailable";
          this.error =
            "WebGPU device reset or buffer mapping failure encountered on this mobile/tablet browser. KindBean automatically uses backup AI so every feature continues working smoothly.";
          this.detail =
            "WebGPU GPU reset encountered — backup AI is active automatically.";
          this.emitState(onUpdate);
          return false;
        }

        this.status = "ERROR";
        this.lifecycleState = "Failed";

        if (typeof navigator !== "undefined" && navigator.onLine === false && !isCached) {
          this.error = "Internet connection lost while downloading WebLLM model files.";
        } else if (
          lower.includes("memory") ||
          lower.includes("oom") ||
          lower.includes("quota") ||
          lower.includes("storage") ||
          lower.includes("buffer") ||
          lower.includes("device lost") ||
          lower.includes("external instance") ||
          lower.includes("no longer exists")
        ) {
          this.error = `Mobile/GPU memory limit reached for ${this.selectedModel.displayName}. Close other browser tabs or switch to SmolLM2 360M (~260 MB) in AI Control Centre.`;
        } else {
          this.error = `WebLLM initialization paused: ${raw.replace(/https?:\/\/\S+/g, "").trim()}`;
        }
        this.detail = `WebLLM could not initialize (${this.selectedModel.displayName}) — backup AI remains active.`;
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
    this.lastFailedAt = Date.now();
    void this.cleanupWorkerAndEngine();
    this.status = "ERROR";
    this.lifecycleState = "Failed";
    this.progress = 0;
    this.error = message;
    this.detail = "WebLLM stopped due to a GPU or memory reset — click Retry or pick SmolLM2 360M.";
    this.emitState(onUpdate);
  }

  private async runCompletionOnce(options: {
    systemInstruction: string;
    trimmedHistory: Array<{ role: "user" | "assistant"; content: string }>;
    maxTokens?: number;
    temperature?: number;
    onToken?: (partialText: string) => void;
  }): Promise<{ text: string; stoppedEarly: boolean; modelId: string }> {
    if (!this.engine) {
      throw new Error("WebLLM engine handle is not available.");
    }

    const compactBudget = this.activeContextWindow <= 1024;
    const boundedSystem = compactBudget
      ? options.systemInstruction.slice(0, 650)
      : options.systemInstruction;
    const boundedMaxTokens = compactBudget
      ? Math.min(options.maxTokens ?? 240, 240)
      : options.maxTokens ?? 450;

    let accumulated = "";
    let firstTokenTimer: ReturnType<typeof setTimeout> | null = null;
    let totalTimer: ReturnType<typeof setTimeout> | null = null;
    let timedOut = false;

    const abortForTimeout = () => {
      timedOut = true;
      try {
        this.engine?.interruptGenerate();
      } catch {
        // Ignore
      }
    };

    const runStream = async () => {
      const stream = await this.engine!.chat.completions.create({
        messages: [
          { role: "system", content: boundedSystem },
          ...options.trimmedHistory,
        ],
        max_tokens: boundedMaxTokens,
        temperature: options.temperature ?? 0.65,
        repetition_penalty: 1.12,
        stream: true,
      });

      for await (const chunk of stream) {
        if (firstTokenTimer !== null) {
          clearTimeout(firstTokenTimer);
          firstTokenTimer = null;
        }
        if (this.stoppedGeneration || timedOut) break;
        const delta = chunk.choices[0]?.delta?.content ?? "";
        if (delta) {
          accumulated += delta;
          options.onToken?.(accumulated);
        }
      }
    };

    try {
      await Promise.race([
        runStream(),
        new Promise<never>((_, reject) => {
          firstTokenTimer = setTimeout(() => {
            abortForTimeout();
            reject(
              new Error(
                "WebGPU generation timed out waiting for the first token (device GPU may be busy or low on memory)."
              )
            );
          }, 30_000);
          totalTimer = setTimeout(() => {
            abortForTimeout();
            if (!accumulated.trim()) {
              reject(new Error("WebLLM generation timed out after 65 seconds."));
            }
          }, 65_000);
        }),
      ]);
    } finally {
      if (firstTokenTimer !== null) clearTimeout(firstTokenTimer);
      if (totalTimer !== null) clearTimeout(totalTimer);
    }

    const finalText = accumulated.trim();
    if (!finalText && !this.stoppedGeneration) {
      throw new Error("WebLLM completed without returning any generated tokens.");
    }

    return {
      text: finalText,
      stoppedEarly: this.stoppedGeneration || timedOut,
      modelId: this.getEffectiveModelId(),
    };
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

    // Keep recent conversational turns cleanly formatted and bounded for compact 0.36B-1.5B models
    const compactBudget = this.activeContextWindow <= 1024 || this.isConstrainedDevice();
    const maxTurns = compactBudget ? 4 : 10;
    const maxCharsPerTurn = compactBudget ? 500 : 2400;
    const trimmedHistory = options.messages
      .filter((m) => (m.role === "user" || m.role === "assistant") && m.content.trim().length > 0)
      .slice(-maxTurns)
      .map((m) => ({
        role: m.role,
        content: m.content.trim().slice(0, maxCharsPerTurn),
      }));

    try {
      const result = await this.runCompletionOnce({
        systemInstruction: options.systemInstruction,
        trimmedHistory,
        maxTokens: options.maxTokens,
        temperature: options.temperature,
        onToken: options.onToken,
      });

      if (this.isReady()) {
        this.lifecycleState = "Ready";
        this.detail = `Local AI ready (${this.selectedModel.displayName}) on WebGPU${this.executionMode === "main-thread" ? " (compatibility mode)" : ""}.`;
        this.emitState();
      }

      return result;
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);

      // If browser WebGPU dropped the GPUDevice/external instance or disposed the TVM object,
      // tear down cleanly and attempt ONE automatic recovery reload (using main-thread mode +
      // compact context window) before surfacing an error or falling back.
      if (isFatalWebLLMGpuError(raw) && !this.stoppedGeneration) {
        const nextMode: "worker" | "main-thread" =
          this.executionMode === "worker" && isWorkerExternalInstanceError(raw)
            ? "main-thread"
            : this.executionMode;
        const nextContext =
          this.activeContextWindow > 768 ? 768 : 512;

        await this.cleanupWorkerAndEngine();
        this.status = "LOADING";
        this.lifecycleState = "Initializing";
        this.detail = `WebGPU reset detected — automatically recovering ${this.selectedModel.displayName}...`;
        this.emitState();

        const recovered = await this.initialize(undefined, {
          forceMode: nextMode,
          contextWindow: nextContext,
        });

        if (recovered && this.engine && !this.stoppedGeneration) {
          try {
            this.lifecycleState = "Generating";
            this.detail = `Generating locally with ${this.selectedModel.displayName}...`;
            this.emitState();

            const retryResult = await this.runCompletionOnce({
              systemInstruction: options.systemInstruction,
              trimmedHistory: trimmedHistory.slice(-4),
              maxTokens: options.maxTokens,
              temperature: options.temperature,
              onToken: options.onToken,
            });

            if (this.isReady()) {
              this.lifecycleState = "Ready";
              this.detail = `Local AI ready (${this.selectedModel.displayName}) on WebGPU${this.executionMode === "main-thread" ? " (compatibility mode)" : ""}.`;
              this.emitState();
            }

            return retryResult;
          } catch (retryErr) {
            const retryRaw = retryErr instanceof Error ? retryErr.message : String(retryErr);
            const friendly = this.isConstrainedDevice()
              ? `WebGPU memory was reclaimed by your browser (${retryRaw}). Switch to SmolLM2 360M (~260 MB) in AI Control Centre and close extra tabs.`
              : `WebLLM GPU session ended (${retryRaw}). Click Retry WebLLM Initialisation or choose a smaller model.`;
            this.handleRuntimeFailure(friendly);
            throw new Error(friendly);
          }
        }

        const friendly = this.isConstrainedDevice()
          ? `WebGPU reset on this mobile/tablet browser (${raw}). Switch to SmolLM2 360M (~260 MB) in AI Control Centre and close extra tabs.`
          : `WebLLM GPU error (${raw}). Click Retry WebLLM Initialisation or pick a smaller model.`;
        this.handleRuntimeFailure(friendly);
        throw new Error(friendly);
      }

      if (this.engine) {
        this.lifecycleState = "Ready";
        this.detail = `Local AI ready (${this.selectedModel.displayName}) on WebGPU.`;
        this.emitState();
      }
      throw new Error(raw || "WebLLM generation failed.");
    } finally {
      this.generationInFlight = false;
      if (this.engine && this.status === "READY" && this.lifecycleState === "Generating") {
        this.lifecycleState = "Ready";
        this.detail = `Local AI ready (${this.selectedModel.displayName}) on WebGPU${this.executionMode === "main-thread" ? " (compatibility mode)" : ""}.`;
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
    if (!this.engine || this.status !== "READY") return;
    try {
      await this.engine.resetChat(false);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (isFatalWebLLMGpuError(raw)) {
        this.handleRuntimeFailure(`WebGPU session was reset (${raw}).`);
      }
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

  /**
   * Called on page beforeunload: releases GPU/worker handles without clearing
   * ACTIVE_MODEL_STORAGE_KEY so the downloaded model auto-restores after refresh.
   */
  async releaseOnPageUnload(): Promise<void> {
    this.cancelled = true;
    this.stoppedGeneration = true;
    this.generationInFlight = false;
    await this.cleanupWorkerAndEngine();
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
      this.cacheScanned = true;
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
