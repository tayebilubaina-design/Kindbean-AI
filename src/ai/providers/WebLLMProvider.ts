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

export interface WebLLMState {
  status: AIProviderStatusCode;
  lifecycleState: ModelLifecycleState;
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
  private selectedModel: ModelCatalogEntry = WEBLLM_MODELS[0];
  private hardware: HardwareReport | null = null;
  private error: string | null = null;
  private cachedModels: Record<string, boolean> = {};
  private cancelled = false;
  private stoppedGeneration = false;

  getEffectiveModelId(): string {
    return resolveActualWebLLMModelId(
      this.selectedModel,
      this.hardware?.shaderF16Supported ?? true
    );
  }

  getState(): WebLLMState {
    return {
      status: this.status,
      lifecycleState: this.lifecycleState,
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

  isSelectedModelCached(): boolean {
    return Boolean(this.cachedModels[this.selectedModel.id]);
  }

  async checkHardwareAndCache(includeCacheScan = false): Promise<HardwareReport> {
    const hw = await runHardwareCompatibilityCheck();
    this.hardware = hw;
    if (!this.engine) {
      this.selectedModel = recommendWebLLMModel(hw);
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
    }
    return hw;
  }

  async refreshCacheStatus(): Promise<void> {
    const hw = this.hardware ?? (await runHardwareCompatibilityCheck());
    this.hardware = hw;
    this.cachedModels = await checkCachedWebLLMModels(hw.shaderF16Supported);
  }

  selectModel(modelId: string): void {
    const found = WEBLLM_MODELS.find((m) => m.id === modelId);
    if (found) {
      this.selectedModel = found;
    }
  }

  async initialize(
    onUpdate?: (state: WebLLMState) => void
  ): Promise<boolean> {
    if (this.isReady()) return true;
    this.cancelled = false;
    this.error = null;

    if (!this.hardware) {
      await this.checkHardwareAndCache(true);
    }

    if (!this.hardware || this.hardware.compatibilityLevel === "incompatible") {
      this.status = "UNAVAILABLE";
      this.lifecycleState = this.hardware?.webgpuSupported ? "Unavailable" : "Not installed";
      this.error =
        "Device does not support WebLLM: WebGPU is unavailable or disabled on this browser.";
      this.detail = "Device does not support WebLLM — use Gemini, Transformers.js, or Built-in Helper.";
      onUpdate?.(this.getState());
      return false;
    }

    const storageAvail = this.hardware.storageAvailableMB;
    const isCached = this.isSelectedModelCached();
    if (!isCached && storageAvail !== null && storageAvail < this.selectedModel.estimatedDownloadMB) {
      this.status = "ERROR";
      this.lifecycleState = "Failed";
      this.error = `Insufficient device resources: ~${this.selectedModel.estimatedDownloadMB} MB download needed, but only ~${storageAvail} MB browser storage is available.`;
      this.detail = "Insufficient storage space for this WebLLM model. Pick a smaller model or free disk space.";
      onUpdate?.(this.getState());
      return false;
    }

    if (!isCached && typeof navigator !== "undefined" && navigator.onLine === false) {
      this.status = "UNAVAILABLE";
      this.lifecycleState = "Unavailable";
      this.error = "Internet connection lost: cannot download uncached WebLLM weights while offline.";
      this.detail = "Offline with no cached WebLLM model.";
      onUpdate?.(this.getState());
      return false;
    }

    const targetId = this.getEffectiveModelId();

    try {
      this.status = "LOADING";
      this.lifecycleState = isCached ? "Loading" : "Downloading";
      this.progress = 2;
      this.detail = isCached
        ? `Loading cached ${this.selectedModel.displayName} into GPU memory...`
        : `Downloading ${this.selectedModel.displayName} (~${this.selectedModel.estimatedDownloadMB} MB)...`;
      onUpdate?.(this.getState());

      const { CreateWebWorkerMLCEngine } = await import("@mlc-ai/web-llm");
      const worker = new Worker(
        new URL("../../workers/webllm.worker.ts", import.meta.url),
        { type: "module" }
      );
      this.worker = worker;

      const engine = await CreateWebWorkerMLCEngine(worker, targetId, {
        initProgressCallback: (report: InitProgressReport) => {
          if (this.cancelled) return;
          const pct = Math.max(1, Math.min(100, Math.round(report.progress * 100)));
          const lowerReport = report.text.toLowerCase();
          if (lowerReport.includes("fetch") || lowerReport.includes("download")) {
            this.lifecycleState = "Downloading";
          } else {
            this.lifecycleState = isCached || pct > 80 ? "Loading" : "Downloading";
          }
          this.progress = pct;
          this.detail = report.text;
          onUpdate?.(this.getState());
        },
      });

      if (this.cancelled) {
        await engine.unload();
        worker.terminate();
        return false;
      }

      this.engine = engine;
      this.status = "READY";
      this.lifecycleState = "Ready";
      this.progress = 100;
      this.detail = `Local AI ready (${this.selectedModel.displayName}) on WebGPU.`;
      await this.checkHardwareAndCache(true);
      onUpdate?.(this.getState());
      return true;
    } catch (err) {
      await this.unload(onUpdate);
      if (this.cancelled) return false;
      const raw = err instanceof Error ? err.message : String(err);
      const lower = raw.toLowerCase();
      this.status = "ERROR";
      this.lifecycleState = "Failed";

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        this.error = "Internet connection lost while downloading WebLLM model files.";
      } else if (
        lower.includes("memory") ||
        lower.includes("oom") ||
        lower.includes("quota") ||
        lower.includes("storage") ||
        lower.includes("buffer")
      ) {
        this.error = `Insufficient device resources to load ${this.selectedModel.displayName}. Try closing other tabs or choosing SmolLM2 360M (~260 MB).`;
      } else {
        this.error = `Model loading failed: ${raw}`;
      }
      this.detail = "WebLLM loading failed — KindBean falls back safely.";
      onUpdate?.(this.getState());
      return false;
    }
  }

  async generate(options: {
    systemInstruction: string;
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    maxTokens?: number;
    temperature?: number;
    onToken?: (partialText: string) => void;
  }): Promise<{ text: string; stoppedEarly: boolean; modelId: string }> {
    if (!this.engine) {
      throw new Error("Model not downloaded or loaded yet.");
    }
    this.stoppedGeneration = false;
    let accumulated = "";
    const stream = await this.engine.chat.completions.create({
      messages: [
        { role: "system", content: options.systemInstruction },
        ...options.messages,
      ],
      max_tokens: options.maxTokens ?? 450,
      temperature: options.temperature ?? 0.6,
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

    return {
      text: accumulated.trim(),
      stoppedEarly: this.stoppedGeneration,
      modelId: this.getEffectiveModelId(),
    };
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
      await this.unload();
    }
    const { deleteModelAllInfoInCache } = await import("@mlc-ai/web-llm");
    await deleteModelAllInfoInCache(resolved);
    await this.checkHardwareAndCache(true);
  }

  async unload(onUpdate?: (state: WebLLMState) => void): Promise<void> {
    this.cancelled = true;
    this.stoppedGeneration = true;
    if (this.engine) {
      try {
        this.engine.interruptGenerate();
        await this.engine.unload();
      } catch {
        // Ignore
      }
      this.engine = null;
    }
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore
      }
      this.worker = null;
    }
    if (this.hardware?.compatibilityLevel === "incompatible") {
      this.status = "UNAVAILABLE";
      this.lifecycleState = this.hardware.webgpuSupported ? "Unavailable" : "Not installed";
    } else {
      this.status = "BASIC MODE";
      this.lifecycleState = "Not downloaded";
    }
    this.progress = 0;
    this.detail = "WebLLM unloaded (download cancelled or freed from GPU memory).";
    onUpdate?.(this.getState());
  }
}
