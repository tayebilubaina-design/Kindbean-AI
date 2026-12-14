// @huggingface/transformers is dynamically imported in initialize() so initial page load stays fast.

export type AIProviderStatusCode =
  | "READY"
  | "LOADING"
  | "UNAVAILABLE"
  | "ERROR"
  | "BASIC MODE";

export interface TransformersModelSpec {
  id: string;
  task: "sentiment-analysis" | "zero-shot-classification";
  displayName: string;
  approxSizeMB: number;
  license: string;
}

export const TRANSFORMERS_SENTIMENT_MODEL: TransformersModelSpec = {
  id: "Xenova/distilbert-base-uncased-finetuned-sst-2-english",
  task: "sentiment-analysis",
  displayName: "DistilBERT SST-2 Sentiment (ONNX q8)",
  approxSizeMB: 65,
  license: "Apache-2.0",
};

export const TRANSFORMERS_CLASSIFIER_MODEL: TransformersModelSpec = {
  id: "Xenova/mobilebert-uncased-mnli",
  task: "zero-shot-classification",
  displayName: "MobileBERT MNLI Zero-Shot Tone Classifier (ONNX int8)",
  approxSizeMB: 25,
  license: "Apache-2.0",
};

export interface TransformersProgressState {
  status: AIProviderStatusCode;
  progress: number;
  detail: string;
  backend: "webgpu" | "wasm" | null;
  cacheSupported: boolean;
  supportedTasks: string[];
  error: string | null;
}

export class TransformersProvider {
  private sentimentPipe: any = null;
  private zeroShotPipe: any = null;
  private status: AIProviderStatusCode = "BASIC MODE";
  private progress = 0;
  private detail = "Model not downloaded yet (~90 MB total, cached in browser after first load).";
  private backend: "webgpu" | "wasm" | null = null;
  private error: string | null = null;
  private cancelled = false;

  private isCacheApiAvailable(): boolean {
    return typeof window !== "undefined" && "caches" in window;
  }

  getState(): TransformersProgressState {
    return {
      status: this.status,
      progress: this.progress,
      detail: this.detail,
      backend: this.backend,
      cacheSupported: this.isCacheApiAvailable(),
      supportedTasks: ["Tone & Sentiment Classification", "Claim Type & Label Classification"],
      error: this.error,
    };
  }

  isReady(): boolean {
    return this.status === "READY" && Boolean(this.sentimentPipe || this.zeroShotPipe);
  }

  async initialize(
    onUpdate?: (state: TransformersProgressState) => void
  ): Promise<boolean> {
    if (this.isReady()) return true;
    this.cancelled = false;
    this.error = null;
    this.status = "LOADING";
    this.progress = 5;
    this.detail = "Checking WebGPU, WebAssembly, and browser cache support...";
    onUpdate?.(this.getState());

    const canWebGPU =
      typeof navigator !== "undefined" &&
      "gpu" in navigator &&
      Boolean(await (navigator as Navigator & { gpu?: GPU }).gpu?.requestAdapter().catch(() => null));

    const chosenDevice: "webgpu" | "wasm" = canWebGPU ? "webgpu" : "wasm";
    const wasmSupported = typeof WebAssembly !== "undefined";

    if (!canWebGPU && !wasmSupported) {
      this.status = "UNAVAILABLE";
      this.error = "Device does not support WebGPU or WebAssembly for local ML models.";
      this.detail = "Transformers.js is unavailable on this browser.";
      onUpdate?.(this.getState());
      return false;
    }

    let transformersMod: typeof import("@huggingface/transformers");
    try {
      transformersMod = await import("@huggingface/transformers");
    } catch {
      this.status = "ERROR";
      this.progress = 0;
      this.error = "Model loading failed: could not load the Transformers.js runtime.";
      this.detail = "Transformers.js loading failed; other KindBean modes remain available.";
      onUpdate?.(this.getState());
      return false;
    }

    const { pipeline, env } = transformersMod;

    try {
      env.allowLocalModels = false;
      env.useBrowserCache = this.isCacheApiAvailable();
    } catch {
      // Ignore env config quirks
    }

    const fileMap = new Map<string, number>();
    const trackProgress = (info: { file?: string; progress?: number; status?: string }) => {
      if (this.cancelled) return;
      if (info.file && typeof info.progress === "number") {
        fileMap.set(info.file, info.progress);
        const vals = Array.from(fileMap.values());
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        this.progress = Math.max(8, Math.min(96, Math.round(avg)));
        this.detail = `Downloading or loading from cache: ${info.file} (${Math.round(info.progress)}%)...`;
        onUpdate?.(this.getState());
      } else if (info.status) {
        this.detail = `Transformers.js: ${info.status}...`;
        onUpdate?.(this.getState());
      }
    };

    const loadPipelines = async (device: "webgpu" | "wasm") => {
      const sent = await (pipeline as any)("sentiment-analysis", TRANSFORMERS_SENTIMENT_MODEL.id, {
        device,
        dtype: "q8",
        progress_callback: trackProgress,
      });
      if (this.cancelled) {
        await sent.dispose?.();
        return null;
      }
      const zeroShot = await (pipeline as any)(
        "zero-shot-classification",
        TRANSFORMERS_CLASSIFIER_MODEL.id,
        {
          device,
          dtype: "q8",
          progress_callback: trackProgress,
        }
      );
      if (this.cancelled) {
        await sent.dispose?.();
        await zeroShot.dispose?.();
        return null;
      }
      return { sent, zeroShot };
    };

    try {
      let loaded: { sent: any; zeroShot: any } | null = null;
      let actualDevice: "webgpu" | "wasm" = chosenDevice;

      try {
        loaded = await loadPipelines(chosenDevice);
      } catch (primaryErr) {
        if (chosenDevice === "webgpu" && !this.cancelled && wasmSupported) {
          actualDevice = "wasm";
          this.detail = "WebGPU ONNX init failed; switching to CPU WebAssembly fallback...";
          onUpdate?.(this.getState());
          loaded = await loadPipelines("wasm");
        } else {
          throw primaryErr;
        }
      }

      if (this.cancelled || !loaded) {
        this.status = "BASIC MODE";
        this.progress = 0;
        this.detail = "Transformers.js loading cancelled (download stopped).";
        onUpdate?.(this.getState());
        return false;
      }

      this.sentimentPipe = loaded.sent;
      this.zeroShotPipe = loaded.zeroShot;
      this.backend = actualDevice;
      this.status = "READY";
      this.progress = 100;
      this.detail = `Ready on ${actualDevice.toUpperCase()} (${TRANSFORMERS_SENTIMENT_MODEL.displayName} + ${TRANSFORMERS_CLASSIFIER_MODEL.displayName}). Cached in browser for reuse.`;
      onUpdate?.(this.getState());
      return true;
    } catch (err) {
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      this.status = "ERROR";
      this.progress = 0;
      this.error = offline
        ? "Internet connection lost while downloading Transformers.js models (cached models work offline once downloaded)."
        : err instanceof Error
        ? `Model loading failed: ${err.message}`
        : "Model loading failed: could not download or initialize Transformers.js ONNX models.";
      this.detail = "Transformers.js loading failed; KindBean falls back cleanly.";
      onUpdate?.(this.getState());
      return false;
    }
  }

  async classifySentiment(
    text: string
  ): Promise<{ label: string; score: number } | null> {
    if (!this.sentimentPipe) return null;
    const output = (await this.sentimentPipe(text.slice(0, 512))) as Array<{
      label: string;
      score: number;
    }>;
    if (!Array.isArray(output) || !output[0]) return null;
    return { label: output[0].label, score: output[0].score };
  }

  async classifyLabels(
    text: string,
    candidateLabels: string[]
  ): Promise<{ topLabel: string; topScore: number; scores: Array<{ label: string; score: number }> } | null> {
    if (!this.zeroShotPipe) return null;
    const res = (await this.zeroShotPipe(text.slice(0, 512), candidateLabels)) as {
      labels: string[];
      scores: number[];
    };
    if (!res?.labels?.length) return null;
    const pairs = res.labels.map((label, idx) => ({
      label,
      score: res.scores[idx] ?? 0,
    }));
    return {
      topLabel: pairs[0].label,
      topScore: pairs[0].score,
      scores: pairs,
    };
  }

  async unload(onUpdate?: (state: TransformersProgressState) => void): Promise<void> {
    this.cancelled = true;
    try {
      await this.sentimentPipe?.dispose?.();
    } catch {
      // Ignore
    }
    try {
      await this.zeroShotPipe?.dispose?.();
    } catch {
      // Ignore
    }
    this.sentimentPipe = null;
    this.zeroShotPipe = null;
    this.backend = null;
    this.status = "BASIC MODE";
    this.progress = 0;
    this.error = null;
    this.detail = "Transformers.js unloaded from memory (browser cache preserved if previously downloaded).";
    onUpdate?.(this.getState());
  }
}
