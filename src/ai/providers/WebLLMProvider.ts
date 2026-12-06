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
import type { AIProviderStatusCode } from "./TransformersProvider";

export interface WebLLMState {
  status: AIProviderStatusCode;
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
  private progress = 0;
  private detail = "WebLLM is not loaded yet (lazy-loaded on demand).";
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

  async checkHardwareAndCache(includeCacheScan = false): Promise<HardwareReport> {
    const hw = await runHardwareCompatibilityCheck();
    this.hardware = hw;
    if (!this.engine) {
      this.selectedModel = recommendWebLLMModel(hw);
      if (hw.compatibilityLevel === "incompatible") {
        this.status = "UNAVAILABLE";
        this.detail = hw.summary;
        this.error = hw.errorReason;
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
      await this.checkHardwareAndCache();
    }

    if (!this.hardware || this.hardware.compatibilityLevel === "incompatible") {
      this.status = "UNAVAILABLE";
      this.error =
        this.hardware?.errorReason ?? "WebGPU is unavailable in this browser.";
      this.detail = "WebGPU unavailable — Basic Mode or Transformers.js WASM can still run.";
      onUpdate?.(this.getState());
      return false;
    }

    const targetId = this.getEffectiveModelId();

    try {
      this.status = "LOADING";
      this.progress = 2;
      this.detail = `Starting WebLLM worker for ${targetId}...`;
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
          this.progress = Math.max(1, Math.min(100, Math.round(report.progress * 100)));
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
      this.progress = 100;
      this.detail = `Local conversational AI (${this.selectedModel.displayName}) ready on WebGPU.`;
      await this.checkHardwareAndCache(true);
      onUpdate?.(this.getState());
      return true;
    } catch (err) {
      await this.unload(onUpdate);
      if (this.cancelled) return false;
      const raw = err instanceof Error ? err.message : String(err);
      this.status = "ERROR";
      this.error = raw;
      this.detail = "WebLLM failed to load. Check memory/WebGPU or switch to Basic Mode.";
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
      throw new Error("WebLLM model is not loaded.");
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
    this.status =
      this.hardware?.compatibilityLevel === "incompatible" ? "UNAVAILABLE" : "BASIC MODE";
    this.progress = 0;
    this.detail = "WebLLM unloaded from GPU memory.";
    onUpdate?.(this.getState());
  }
}
