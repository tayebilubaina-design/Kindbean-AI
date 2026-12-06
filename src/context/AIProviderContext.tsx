import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CreateWebWorkerMLCEngine,
  deleteModelAllInfoInCache,
  type InitProgressReport,
  type WebWorkerMLCEngine,
} from "@mlc-ai/web-llm";
import {
  InterruptableStoppingCriteria,
  TextStreamer,
  pipeline,
} from "@huggingface/transformers";
import type {
  AIProviderId,
  EngineStatus,
  HardwareReport,
  ModelCatalogEntry,
} from "../types/kindbean";
import {
  checkCachedWebLLMModels,
  runHardwareCompatibilityCheck,
} from "../services/hardware";
import {
  BASIC_MODE_MODEL,
  GEMINI_MODELS,
  TRANSFORMERS_MODELS,
  WEBLLM_MODELS,
  getModelsForProvider,
  recommendWebLLMModel,
  resolveActualWebLLMModelId,
} from "../services/models";
import { runBasicChatFallback } from "../services/basicFallback";

export interface GenerationMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface GenerateOptions {
  systemInstruction: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  maxTokens?: number;
  temperature?: number;
  jsonMode?: boolean;
  onToken?: (partialText: string) => void;
}

export interface GenerateOutput {
  text: string;
  providerUsed: AIProviderId;
  modelUsed: string;
  isFallback: boolean;
  stoppedEarly: boolean;
  statsText?: string;
}

interface AIProviderContextValue {
  hardware: HardwareReport | null;
  checkingHardware: boolean;
  refreshHardware: () => Promise<void>;
  cachedModels: Record<string, boolean>;
  refreshCacheStatus: () => Promise<void>;
  clearWebLLMCache: (modelId: string) => Promise<void>;

  selectedProvider: AIProviderId;
  selectedModelEntry: ModelCatalogEntry;
  effectiveModelId: string;
  activeLoadedProvider: AIProviderId | null;
  activeLoadedModelId: string | null;
  status: EngineStatus;
  progress: number;
  progressText: string;
  error: string | null;
  geminiServerAvailable: boolean;
  transformersBackend: "webgpu" | "wasm" | null;
  isGenerativeReady: boolean;

  selectProvider: (provider: AIProviderId, modelId?: string) => Promise<void>;
  selectModel: (modelId: string) => Promise<void>;
  loadSelectedProvider: () => Promise<boolean>;
  cancelLoading: () => Promise<void>;
  unloadProvider: () => Promise<void>;
  stopGeneration: () => void;
  resetEngineSession: () => Promise<void>;

  generateCompletion: (options: GenerateOptions) => Promise<GenerateOutput>;
}

const AIProviderContext = createContext<AIProviderContextValue | null>(null);

function formatFriendlyError(err: unknown, provider: AIProviderId): string {
  const raw = err instanceof Error ? err.message : String(err || "Unknown error");
  const lower = raw.toLowerCase();

  if (lower.includes("device lost") || lower.includes("oom") || lower.includes("out of memory") || lower.includes("allocation")) {
    return "Insufficient GPU or system memory while loading/running this model. Try closing other tabs or switching to SmolLM2 360M or Qwen 2.5 0.5B.";
  }
  if (lower.includes("shader-f16") || lower.includes("f16")) {
    return "Your GPU does not support shader-f16. KindBean automatically uses the q4f32 compatibility build—click Load Model again or choose Transformers.js (WASM).";
  }
  if (lower.includes("webgpu") || lower.includes("adapter")) {
    return "WebGPU is unavailable on this browser session. You can continue using Basic Mode, Transformers.js (WASM), or Gemini.";
  }
  if (lower.includes("fetch") || lower.includes("network") || lower.includes("failed to load")) {
    return `Network error while downloading model files for ${provider}. Check your connection and try again.`;
  }
  return raw;
}

export function AIProviderProvider({ children }: { children: React.ReactNode }) {
  const [hardware, setHardware] = useState<HardwareReport | null>(null);
  const [checkingHardware, setCheckingHardware] = useState(true);
  const [cachedModels, setCachedModels] = useState<Record<string, boolean>>({});

  const [selectedProvider, setSelectedProvider] = useState<AIProviderId>("webllm");
  const [selectedModelId, setSelectedModelId] = useState<string>(WEBLLM_MODELS[0].id);

  const [activeLoadedProvider, setActiveLoadedProvider] = useState<AIProviderId | null>("basic");
  const [activeLoadedModelId, setActiveLoadedModelId] = useState<string | null>(BASIC_MODE_MODEL.id);

  const [status, setStatus] = useState<EngineStatus>("idle");
  const [progress, setProgress] = useState<number>(0);
  const [progressText, setProgressText] = useState<string>("Not loaded yet — KindBean runs in Basic Mode until you load a model.");
  const [error, setError] = useState<string | null>(null);
  const [geminiServerAvailable, setGeminiServerAvailable] = useState<boolean>(false);
  const [transformersBackend, setTransformersBackend] = useState<"webgpu" | "wasm" | null>(null);

  const webllmEngineRef = useRef<WebWorkerMLCEngine | null>(null);
  const webllmWorkerRef = useRef<Worker | null>(null);
  const transformersPipeRef = useRef<any>(null);
  const transformersStopRef = useRef<InterruptableStoppingCriteria | null>(null);
  const geminiAbortRef = useRef<AbortController | null>(null);
  const loadCancelledRef = useRef<boolean>(false);
  const generationAbortedRef = useRef<boolean>(false);

  const selectedModelEntry = useMemo(() => {
    const list = getModelsForProvider(selectedProvider);
    return list.find((m) => m.id === selectedModelId) ?? list[0];
  }, [selectedProvider, selectedModelId]);

  const effectiveModelId = useMemo(() => {
    if (selectedProvider === "webllm") {
      return resolveActualWebLLMModelId(
        selectedModelEntry,
        hardware?.shaderF16Supported ?? true
      );
    }
    return selectedModelEntry.id;
  }, [selectedProvider, selectedModelEntry, hardware?.shaderF16Supported]);

  const isGenerativeReady = useMemo(() => {
    if (activeLoadedProvider === "webllm") {
      return Boolean(webllmEngineRef.current) && (status === "ready" || status === "generating");
    }
    if (activeLoadedProvider === "transformers") {
      return Boolean(transformersPipeRef.current) && (status === "ready" || status === "generating");
    }
    if (activeLoadedProvider === "gemini") {
      return geminiServerAvailable && (status === "ready" || status === "generating");
    }
    return false;
  }, [activeLoadedProvider, status, geminiServerAvailable]);

  const refreshCacheStatus = useCallback(async (f16 = true) => {
    const cached = await checkCachedWebLLMModels(f16);
    setCachedModels(cached);
  }, []);

  const refreshHardware = useCallback(async () => {
    setCheckingHardware(true);
    const report = await runHardwareCompatibilityCheck();
    setHardware(report);
    await refreshCacheStatus(report.shaderF16Supported);

    if (report.compatibilityLevel === "incompatible") {
      setSelectedModelId(recommendWebLLMModel(report).id);
      setStatus((prev) => (prev === "idle" ? "unavailable" : prev));
      setProgressText(
        "WebGPU unavailable in this browser. Basic Mode is active; you can also try Transformers.js (WASM) or Gemini."
      );
    } else {
      const rec = recommendWebLLMModel(report);
      setSelectedModelId((prev) => prev || rec.id);
    }
    setCheckingHardware(false);
  }, [refreshCacheStatus]);

  useEffect(() => {
    void refreshHardware();
    fetch("/api/health")
      .then((res) => res.json())
      .then((data: { geminiAvailable?: boolean }) => {
        setGeminiServerAvailable(Boolean(data.geminiAvailable));
      })
      .catch(() => {
        setGeminiServerAvailable(false);
      });
  }, [refreshHardware]);

  const unloadAllHeavyEngines = useCallback(async () => {
    if (geminiAbortRef.current) {
      geminiAbortRef.current.abort();
      geminiAbortRef.current = null;
    }

    if (transformersStopRef.current) {
      transformersStopRef.current.interrupt();
      transformersStopRef.current = null;
    }

    if (webllmEngineRef.current) {
      try {
        webllmEngineRef.current.interruptGenerate();
        await webllmEngineRef.current.unload();
      } catch {
        // Ignore teardown errors when worker already exited.
      }
      webllmEngineRef.current = null;
    }

    if (webllmWorkerRef.current) {
      try {
        webllmWorkerRef.current.terminate();
      } catch {
        // Ignore worker termination errors.
      }
      webllmWorkerRef.current = null;
    }

    if (transformersPipeRef.current) {
      try {
        if (typeof transformersPipeRef.current.dispose === "function") {
          await transformersPipeRef.current.dispose();
        }
      } catch {
        // Ignore dispose errors.
      }
      transformersPipeRef.current = null;
    }
    setTransformersBackend(null);
  }, []);

  useEffect(() => {
    const handleUnload = () => {
      if (webllmWorkerRef.current) {
        webllmWorkerRef.current.terminate();
      }
    };
    window.addEventListener("beforeunload", handleUnload);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      void unloadAllHeavyEngines();
    };
  }, [unloadAllHeavyEngines]);

  const cancelLoading = useCallback(async () => {
    loadCancelledRef.current = true;
    await unloadAllHeavyEngines();
    setActiveLoadedProvider("basic");
    setActiveLoadedModelId(BASIC_MODE_MODEL.id);
    setStatus("idle");
    setProgress(0);
    setProgressText("Model loading cancelled. Basic Mode remains ready.");
    setError(null);
  }, [unloadAllHeavyEngines]);

  const unloadProvider = useCallback(async () => {
    loadCancelledRef.current = true;
    await unloadAllHeavyEngines();
    setActiveLoadedProvider("basic");
    setActiveLoadedModelId(BASIC_MODE_MODEL.id);
    setStatus("idle");
    setProgress(0);
    setProgressText("Model unloaded from memory. Basic Mode is active.");
    setError(null);
  }, [unloadAllHeavyEngines]);

  const clearWebLLMCache = useCallback(
    async (modelId: string) => {
      const entry = WEBLLM_MODELS.find((m) => m.id === modelId);
      if (!entry) return;
      const targetId = resolveActualWebLLMModelId(
        entry,
        hardware?.shaderF16Supported ?? true
      );
      if (activeLoadedModelId === targetId) {
        await unloadProvider();
      }
      await deleteModelAllInfoInCache(targetId);
      await refreshCacheStatus(hardware?.shaderF16Supported ?? true);
    },
    [hardware?.shaderF16Supported, activeLoadedModelId, unloadProvider, refreshCacheStatus]
  );

  const selectProvider = useCallback(
    async (provider: AIProviderId, modelId?: string) => {
      await unloadAllHeavyEngines();
      setSelectedProvider(provider);
      const list = getModelsForProvider(provider);
      const nextModel = modelId && list.some((m) => m.id === modelId) ? modelId : list[0].id;
      setSelectedModelId(nextModel);
      setError(null);
      setProgress(0);

      if (provider === "basic") {
        setActiveLoadedProvider("basic");
        setActiveLoadedModelId(BASIC_MODE_MODEL.id);
        setStatus("ready");
        setProgress(100);
        setProgressText("Basic Mode active (instant rule-based helper, no neural model loaded).");
      } else if (provider === "gemini") {
        if (geminiServerAvailable) {
          setActiveLoadedProvider("gemini");
          setActiveLoadedModelId(GEMINI_MODELS[0].id);
          setStatus("ready");
          setProgress(100);
          setProgressText("Gemini cloud provider connected via server-side route.");
        } else {
          setActiveLoadedProvider("basic");
          setActiveLoadedModelId(BASIC_MODE_MODEL.id);
          setStatus("unavailable");
          setProgressText("Gemini API key is not configured on the server. Using Basic Mode fallback.");
        }
      } else {
        setActiveLoadedProvider("basic");
        setActiveLoadedModelId(BASIC_MODE_MODEL.id);
        setStatus(
          provider === "webllm" && hardware?.compatibilityLevel === "incompatible"
            ? "unavailable"
            : "idle"
        );
        setProgressText(
          provider === "webllm" && hardware?.compatibilityLevel === "incompatible"
            ? "WebGPU unavailable on this browser. Switch to Transformers.js (WASM) or Basic Mode."
            : "Ready to download & load model into browser memory."
        );
      }
    },
    [unloadAllHeavyEngines, geminiServerAvailable, hardware?.compatibilityLevel]
  );

  const selectModel = useCallback(
    async (modelId: string) => {
      if (modelId === selectedModelId) return;
      await unloadAllHeavyEngines();
      setSelectedModelId(modelId);
      setActiveLoadedProvider("basic");
      setActiveLoadedModelId(BASIC_MODE_MODEL.id);
      setStatus("idle");
      setProgress(0);
      setError(null);
      setProgressText("Model changed. Click Load Model to initialize it.");
    },
    [selectedModelId, unloadAllHeavyEngines]
  );

  const loadSelectedProvider = useCallback(async (): Promise<boolean> => {
    setError(null);
    loadCancelledRef.current = false;

    if (selectedProvider === "basic") {
      await unloadAllHeavyEngines();
      setActiveLoadedProvider("basic");
      setActiveLoadedModelId(BASIC_MODE_MODEL.id);
      setStatus("ready");
      setProgress(100);
      setProgressText("Basic Mode active.");
      return true;
    }

    if (selectedProvider === "gemini") {
      await unloadAllHeavyEngines();
      try {
        const res = await fetch("/api/health");
        const data = (await res.json()) as { geminiAvailable?: boolean };
        setGeminiServerAvailable(Boolean(data.geminiAvailable));
        if (!data.geminiAvailable) {
          setStatus("unavailable");
          setError(
            "Gemini is not configured on the server (GEMINI_API_KEY missing). Use WebLLM Local Chat or Basic Mode."
          );
          return false;
        }
        setActiveLoadedProvider("gemini");
        setActiveLoadedModelId(GEMINI_MODELS[0].id);
        setStatus("ready");
        setProgress(100);
        setProgressText("Gemini 4 Hydrogen ready via server proxy.");
        return true;
      } catch (err) {
        setStatus("error");
        setError(formatFriendlyError(err, "gemini"));
        return false;
      }
    }

    // Ensure only one heavy model loads at a time
    await unloadAllHeavyEngines();

    if (selectedProvider === "webllm") {
      if (!hardware || hardware.compatibilityLevel === "incompatible") {
        setStatus("unavailable");
        setError(
          hardware?.errorReason ||
            "WebGPU is unavailable in this browser. KindBean cannot bypass hardware restrictions."
        );
        return false;
      }

      const targetModelId = resolveActualWebLLMModelId(
        selectedModelEntry,
        hardware.shaderF16Supported
      );

      try {
        setStatus("downloading");
        setProgress(2);
        setProgressText(`Starting WebLLM worker for ${targetModelId}...`);

        const worker = new Worker(
          new URL("../workers/webllm.worker.ts", import.meta.url),
          { type: "module" }
        );
        webllmWorkerRef.current = worker;

        const engine = await CreateWebWorkerMLCEngine(worker, targetModelId, {
          initProgressCallback: (report: InitProgressReport) => {
            if (loadCancelledRef.current) return;
            const pct = Math.max(1, Math.min(100, Math.round(report.progress * 100)));
            setProgress(pct);
            setProgressText(report.text);
            setStatus(pct >= 95 ? "loading" : "downloading");
          },
        });

        if (loadCancelledRef.current) {
          await engine.unload();
          worker.terminate();
          return false;
        }

        webllmEngineRef.current = engine;
        setActiveLoadedProvider("webllm");
        setActiveLoadedModelId(targetModelId);
        setStatus("ready");
        setProgress(100);
        setProgressText(`Local model ${targetModelId} loaded on WebGPU.`);
        await refreshCacheStatus(hardware.shaderF16Supported);
        return true;
      } catch (err) {
        await unloadAllHeavyEngines();
        if (loadCancelledRef.current) {
          return false;
        }
        setActiveLoadedProvider("basic");
        setActiveLoadedModelId(BASIC_MODE_MODEL.id);
        setStatus("error");
        setProgress(0);
        setError(formatFriendlyError(err, "webllm"));
        setProgressText("WebLLM failed to load. KindBean fell back safely to Basic Mode.");
        return false;
      }
    }

    if (selectedProvider === "transformers") {
      const entry =
        TRANSFORMERS_MODELS.find((m) => m.id === selectedModelId) ?? TRANSFORMERS_MODELS[0];
      const canWebGPU = hardware?.compatibilityLevel !== "incompatible";
      const chosenDevice: "webgpu" | "wasm" = canWebGPU ? "webgpu" : "wasm";

      try {
        setStatus("downloading");
        setProgress(3);
        setProgressText(`Downloading ONNX model ${entry.id} (${chosenDevice.toUpperCase()})...`);

        const fileProgress = new Map<string, number>();

        const createPipe = async (device: "webgpu" | "wasm") => {
          return pipeline("text-generation", entry.id, {
            device,
            dtype: device === "webgpu" ? "q4f16" : "q8",
            progress_callback: (info: { status?: string; file?: string; progress?: number }) => {
              if (loadCancelledRef.current) return;
              if (info.file && typeof info.progress === "number") {
                fileProgress.set(info.file, info.progress);
                const values = Array.from(fileProgress.values());
                const avg = values.reduce((a, b) => a + b, 0) / values.length;
                setProgress(Math.max(5, Math.min(98, Math.round(avg))));
                setProgressText(`Loading ${info.file} (${Math.round(info.progress)}%)...`);
              } else if (info.status) {
                setProgressText(`Transformers.js: ${info.status}...`);
              }
            },
          });
        };

        let pipe: any;
        let actualDevice: "webgpu" | "wasm" = chosenDevice;
        try {
          pipe = await createPipe(chosenDevice);
        } catch (webgpuErr) {
          if (chosenDevice === "webgpu" && !loadCancelledRef.current) {
            actualDevice = "wasm";
            setProgressText("WebGPU ONNX initialization failed; falling back to CPU WASM...");
            pipe = await createPipe("wasm");
          } else {
            throw webgpuErr;
          }
        }

        if (loadCancelledRef.current) {
          if (typeof pipe?.dispose === "function") await pipe.dispose();
          return false;
        }

        transformersPipeRef.current = pipe;
        setTransformersBackend(actualDevice);
        setActiveLoadedProvider("transformers");
        setActiveLoadedModelId(entry.id);
        setStatus("ready");
        setProgress(100);
        setProgressText(
          `Transformers.js (${entry.displayName}) ready on ${actualDevice.toUpperCase()}.`
        );
        return true;
      } catch (err) {
        await unloadAllHeavyEngines();
        if (loadCancelledRef.current) return false;
        setActiveLoadedProvider("basic");
        setActiveLoadedModelId(BASIC_MODE_MODEL.id);
        setStatus("error");
        setProgress(0);
        setError(formatFriendlyError(err, "transformers"));
        setProgressText("Transformers.js failed to load. KindBean fell back safely to Basic Mode.");
        return false;
      }
    }

    return false;
  }, [
    selectedProvider,
    selectedModelEntry,
    selectedModelId,
    hardware,
    unloadAllHeavyEngines,
    refreshCacheStatus,
  ]);

  const stopGeneration = useCallback(() => {
    generationAbortedRef.current = true;
    if (activeLoadedProvider === "webllm" && webllmEngineRef.current) {
      try {
        webllmEngineRef.current.interruptGenerate();
      } catch {
        // Ignore interrupt errors.
      }
    }
    if (activeLoadedProvider === "transformers" && transformersStopRef.current) {
      transformersStopRef.current.interrupt();
    }
    if (activeLoadedProvider === "gemini" && geminiAbortRef.current) {
      geminiAbortRef.current.abort();
    }
  }, [activeLoadedProvider]);

  const resetEngineSession = useCallback(async () => {
    if (activeLoadedProvider === "webllm" && webllmEngineRef.current) {
      try {
        await webllmEngineRef.current.resetChat(false);
      } catch {
        // Ignore reset failures if idle.
      }
    }
  }, [activeLoadedProvider]);

  const generateCompletion = useCallback(
    async (options: GenerateOptions): Promise<GenerateOutput> => {
      generationAbortedRef.current = false;

      // 1. WebLLM Local Inference
      if (activeLoadedProvider === "webllm" && webllmEngineRef.current) {
        const engine = webllmEngineRef.current;
        const modelUsed = activeLoadedModelId ?? effectiveModelId;
        setStatus("generating");
        const startMs = performance.now();
        let accumulated = "";

        try {
          const stream = await engine.chat.completions.create({
            messages: [
              { role: "system", content: options.systemInstruction },
              ...options.messages.map((m) => ({ role: m.role, content: m.content })),
            ],
            temperature: options.temperature ?? 0.65,
            max_tokens: options.maxTokens ?? 550,
            stream: true,
            stream_options: { include_usage: true },
          });

          let completionTokens = 0;
          for await (const chunk of stream) {
            if (generationAbortedRef.current) {
              break;
            }
            const delta = chunk.choices[0]?.delta?.content ?? "";
            if (delta) {
              accumulated += delta;
              options.onToken?.(accumulated);
            }
            if (chunk.usage?.completion_tokens) {
              completionTokens = chunk.usage.completion_tokens;
            }
          }

          const elapsedSec = Math.max(0.1, (performance.now() - startMs) / 1000);
          const approxTokens = completionTokens || Math.max(1, Math.round(accumulated.length / 4));
          const tokPerSec = (approxTokens / elapsedSec).toFixed(1);
          setStatus("ready");

          return {
            text: accumulated.trim(),
            providerUsed: "webllm",
            modelUsed,
            isFallback: false,
            stoppedEarly: generationAbortedRef.current,
            statsText: `${tokPerSec} tok/s · Local WebGPU`,
          };
        } catch (err) {
          setStatus("error");
          const msg = formatFriendlyError(err, "webllm");
          setError(msg);
          throw new Error(msg);
        }
      }

      // 2. Transformers.js Local Inference
      if (activeLoadedProvider === "transformers" && transformersPipeRef.current) {
        const pipe = transformersPipeRef.current;
        const modelUsed = activeLoadedModelId ?? TRANSFORMERS_MODELS[0].id;
        setStatus("generating");
        const startMs = performance.now();
        let accumulated = "";

        const stoppingCriteria = new InterruptableStoppingCriteria();
        transformersStopRef.current = stoppingCriteria;

        try {
          const chatMessages = [
            { role: "system", content: options.systemInstruction },
            ...options.messages,
          ];

          const streamer = new TextStreamer(pipe.tokenizer, {
            skip_prompt: true,
            skip_special_tokens: true,
            callback_function: (chunk: string) => {
              if (!generationAbortedRef.current) {
                accumulated += chunk;
                options.onToken?.(accumulated);
              }
            },
          });

          const output = await pipe(chatMessages, {
            max_new_tokens: options.maxTokens ?? 400,
            temperature: options.temperature ?? 0.65,
            do_sample: true,
            streamer,
            stopping_criteria: [stoppingCriteria],
          });

          if (!accumulated && Array.isArray(output) && output[0]?.generated_text) {
            const gen = output[0].generated_text;
            if (Array.isArray(gen)) {
              const last = gen[gen.length - 1];
              accumulated = typeof last?.content === "string" ? last.content : "";
            } else if (typeof gen === "string") {
              accumulated = gen;
            }
          }

          const elapsedSec = Math.max(0.1, (performance.now() - startMs) / 1000);
          const approxTokens = Math.max(1, Math.round(accumulated.length / 4));
          const tokPerSec = (approxTokens / elapsedSec).toFixed(1);
          setStatus("ready");

          return {
            text: accumulated.trim(),
            providerUsed: "transformers",
            modelUsed,
            isFallback: false,
            stoppedEarly: generationAbortedRef.current,
            statsText: `${tokPerSec} tok/s · Local ${transformersBackend?.toUpperCase() ?? "ONNX"}`,
          };
        } catch (err) {
          setStatus("error");
          const msg = formatFriendlyError(err, "transformers");
          setError(msg);
          throw new Error(msg);
        } finally {
          transformersStopRef.current = null;
        }
      }

      // 3. Gemini Server-Side Cloud Provider
      if (activeLoadedProvider === "gemini" && geminiServerAvailable) {
        setStatus("generating");
        const controller = new AbortController();
        geminiAbortRef.current = controller;
        const modelUsed = GEMINI_MODELS[0].id;
        let accumulated = "";

        try {
          const response = await fetch("/api/gemini/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              messages: options.messages,
              systemInstruction: options.systemInstruction,
              stream: !options.jsonMode,
              jsonMode: Boolean(options.jsonMode),
            }),
          });

          if (!response.ok) {
            const errJson = (await response.json().catch(() => ({}))) as { error?: string };
            throw new Error(errJson.error || `Gemini request failed (${response.status})`);
          }

          if (options.jsonMode) {
            const data = (await response.json()) as { text?: string };
            accumulated = data.text ?? "";
          } else if (response.body) {
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";
            while (true) {
              const { done, value } = await reader.read();
              if (done || generationAbortedRef.current) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() ?? "";
              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed.startsWith("data:")) continue;
                const payload = trimmed.slice(5).trim();
                if (payload === "[DONE]") break;
                try {
                  const parsed = JSON.parse(payload) as { text?: string; error?: string };
                  if (parsed.error) throw new Error(parsed.error);
                  if (parsed.text) {
                    accumulated += parsed.text;
                    options.onToken?.(accumulated);
                  }
                } catch (e) {
                  if (e instanceof SyntaxError) continue;
                  throw e;
                }
              }
            }
          }

          setStatus("ready");
          return {
            text: accumulated.trim(),
            providerUsed: "gemini",
            modelUsed,
            isFallback: false,
            stoppedEarly: generationAbortedRef.current,
            statsText: "Cloud API · Gemini 4 Hydrogen",
          };
        } catch (err) {
          if (generationAbortedRef.current) {
            setStatus("ready");
            return {
              text: accumulated.trim(),
              providerUsed: "gemini",
              modelUsed,
              isFallback: false,
              stoppedEarly: true,
              statsText: "Cloud API · Stopped",
            };
          }
          setStatus("error");
          const msg = formatFriendlyError(err, "gemini");
          setError(msg);
          throw new Error(msg);
        } finally {
          geminiAbortRef.current = null;
        }
      }

      // 4. Honest Basic Mode Fallback (Never pretends to be a loaded LLM)
      const latestUser =
        [...options.messages].reverse().find((m) => m.role === "user")?.content ?? "";
      const fallbackReply = runBasicChatFallback(latestUser);
      options.onToken?.(fallbackReply);
      return {
        text: fallbackReply,
        providerUsed: "basic",
        modelUsed: BASIC_MODE_MODEL.id,
        isFallback: true,
        stoppedEarly: false,
        statsText: "Rule-based Basic Mode",
      };
    },
    [
      activeLoadedProvider,
      activeLoadedModelId,
      effectiveModelId,
      transformersBackend,
      geminiServerAvailable,
    ]
  );

  const value: AIProviderContextValue = {
    hardware,
    checkingHardware,
    refreshHardware,
    cachedModels,
    refreshCacheStatus,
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
    stopGeneration,
    resetEngineSession,
    generateCompletion,
  };

  return (
    <AIProviderContext.Provider value={value}>{children}</AIProviderContext.Provider>
  );
}

export function useAIProvider(): AIProviderContextValue {
  const ctx = useContext(AIProviderContext);
  if (!ctx) {
    throw new Error("useAIProvider must be used inside AIProviderProvider");
  }
  return ctx;
}
