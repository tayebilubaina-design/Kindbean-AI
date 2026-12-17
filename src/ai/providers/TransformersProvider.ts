// @huggingface/transformers is dynamically imported in initialize() so initial page load stays fast.

export type AIProviderStatusCode =
  | "READY"
  | "LOADING"
  | "UNAVAILABLE"
  | "ERROR"
  | "BASIC MODE";

export type ModelLifecycleState =
  | "Not installed"
  | "Not downloaded"
  | "Downloading"
  | "Initializing"
  | "Loading"
  | "Ready"
  | "Generating"
  | "Failed"
  | "Unavailable";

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
  lifecycleState: ModelLifecycleState;
  cachedInBrowser: boolean;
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
  private lifecycleState: ModelLifecycleState =
    typeof WebAssembly === "undefined" ? "Not installed" : "Not downloaded";
  private cachedInBrowser = false;
  private progress = 0;
  private detail = "Model not downloaded yet (~90 MB total, cached in browser after first load).";
  private backend: "webgpu" | "wasm" | null = null;
  private error: string | null = null;
  private cancelled = false;
  private inferenceQueue: Promise<unknown> = Promise.resolve();

  private enqueueInference<T>(task: () => Promise<T>): Promise<T> {
    const next = this.inferenceQueue.then(task, task);
    this.inferenceQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private isCacheApiAvailable(): boolean {
    return typeof window !== "undefined" && "caches" in window;
  }

  async checkBrowserCache(): Promise<boolean> {
    if (!this.isCacheApiAvailable()) {
      this.cachedInBrowser = false;
      return false;
    }
    try {
      const cache = await window.caches.open("transformers-cache");
      const keys = await cache.keys();
      const hasSentiment = keys.some((req) =>
        req.url.includes("distilbert-base-uncased-finetuned-sst-2-english")
      );
      const hasClassifier = keys.some((req) => req.url.includes("mobilebert-uncased-mnli"));
      this.cachedInBrowser = hasSentiment && hasClassifier;
      if (this.cachedInBrowser && !this.isReady() && this.status !== "LOADING") {
        this.detail =
          "Cached in browser storage (~90 MB already downloaded) — click Load Cached Models to activate.";
      }
      return this.cachedInBrowser;
    } catch {
      this.cachedInBrowser = false;
      return false;
    }
  }

  getState(): TransformersProgressState {
    return {
      status: this.status,
      lifecycleState: this.lifecycleState,
      cachedInBrowser: this.cachedInBrowser,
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
    await this.checkBrowserCache();

    this.status = "LOADING";
    this.lifecycleState = this.cachedInBrowser ? "Loading" : "Downloading";
    this.progress = 5;
    this.detail = this.cachedInBrowser
      ? "Loading cached Transformers.js ONNX models into memory..."
      : "Checking WebGPU, WebAssembly, and browser cache support...";
    onUpdate?.(this.getState());

    // Use CPU WebAssembly (WASM) by default for lightweight ONNX classification (~90 MB).
    // Sharing WebGPU between ONNX Runtime and WebLLM (TVMJS) causes GPUDevice loss /
    // "OperationError: A valid external Instance reference no longer exists" on mobile and
    // integrated GPUs. WASM keeps classification fast (~25-60ms) with zero WebGPU contention.
    const wasmSupported = typeof WebAssembly !== "undefined";
    const canWebGPU =
      !wasmSupported &&
      typeof navigator !== "undefined" &&
      "gpu" in navigator &&
      Boolean(await (navigator as Navigator & { gpu?: GPU }).gpu?.requestAdapter().catch(() => null));

    const chosenDevice: "webgpu" | "wasm" = wasmSupported ? "wasm" : "webgpu";

    if (!wasmSupported && !canWebGPU) {
      this.status = "UNAVAILABLE";
      this.lifecycleState = "Not installed";
      this.error = "Device does not support WebAssembly or WebGPU for local ML models.";
      this.detail = "Transformers.js runtime is unavailable on this browser.";
      onUpdate?.(this.getState());
      return false;
    }

    if (!this.cachedInBrowser && typeof navigator !== "undefined" && navigator.onLine === false) {
      this.status = "UNAVAILABLE";
      this.lifecycleState = "Unavailable";
      this.progress = 0;
      this.error = "Internet connection is required the first time you download Transformers.js models.";
      this.detail = "Offline before initial download — Built-in Smart Rules stay active.";
      onUpdate?.(this.getState());
      return false;
    }

    let transformersMod: typeof import("@huggingface/transformers");
    try {
      transformersMod = await import("@huggingface/transformers");
    } catch {
      this.status = "ERROR";
      this.lifecycleState = "Failed";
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
      if (info.status === "download" || info.status === "progress") {
        this.lifecycleState = this.cachedInBrowser ? "Loading" : "Downloading";
      } else if (info.status === "done" || info.status === "ready" || info.status === "initiate") {
        this.lifecycleState = "Loading";
      }

      if (info.file && typeof info.progress === "number") {
        fileMap.set(info.file, info.progress);
        const vals = Array.from(fileMap.values());
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        this.progress = Math.max(8, Math.min(96, Math.round(avg)));
        this.detail = `${this.lifecycleState}: ${info.file} (${Math.round(info.progress)}%)...`;
        onUpdate?.(this.getState());
      } else if (info.status) {
        this.detail = `Transformers.js (${this.lifecycleState}): ${info.status}...`;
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
          this.lifecycleState = "Loading";
          this.detail = "WebGPU ONNX init failed; switching to CPU WebAssembly fallback...";
          onUpdate?.(this.getState());
          loaded = await loadPipelines("wasm");
        } else {
          throw primaryErr;
        }
      }

      if (this.cancelled || !loaded) {
        this.status = "BASIC MODE";
        this.lifecycleState = "Not downloaded";
        this.progress = 0;
        this.detail = "Transformers.js loading cancelled (download stopped).";
        onUpdate?.(this.getState());
        return false;
      }

      this.sentimentPipe = loaded.sent;
      this.zeroShotPipe = loaded.zeroShot;
      this.backend = actualDevice;
      this.cachedInBrowser = true;
      this.status = "READY";
      this.lifecycleState = "Ready";
      this.progress = 100;
      this.detail = `Ready on ${actualDevice.toUpperCase()} (${TRANSFORMERS_SENTIMENT_MODEL.displayName} + ${TRANSFORMERS_CLASSIFIER_MODEL.displayName}). Cached in browser for reuse.`;
      onUpdate?.(this.getState());
      return true;
    } catch (err) {
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      this.status = "ERROR";
      this.lifecycleState = "Failed";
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
    return await this.enqueueInference(async () => {
      if (!this.sentimentPipe) return null;
      const output = (await this.sentimentPipe(text.slice(0, 512))) as Array<{
        label: string;
        score: number;
      }>;
      if (!Array.isArray(output) || !output[0]) return null;
      return { label: output[0].label, score: output[0].score };
    });
  }

  async classifyLabels(
    text: string,
    candidateLabels: string[],
    multiLabel = false
  ): Promise<{ topLabel: string; topScore: number; scores: Array<{ label: string; score: number }> } | null> {
    if (!this.zeroShotPipe) return null;
    return await this.enqueueInference(async () => {
      if (!this.zeroShotPipe) return null;
      const res = (await this.zeroShotPipe(text.slice(0, 512), candidateLabels, {
        multi_label: multiLabel,
      })) as {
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
    });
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
    this.lifecycleState = "Not downloaded";
    this.progress = 0;
    this.error = null;
    await this.checkBrowserCache();
    if (!this.cachedInBrowser) {
      this.detail = "Transformers.js unloaded from memory (not downloaded yet).";
    }
    onUpdate?.(this.getState());
  }
}
