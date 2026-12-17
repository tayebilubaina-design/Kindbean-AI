import type { HardwareReport } from "../types/kindbean";
import { WEBLLM_MODELS, resolveActualWebLLMModelId } from "./models";

function detectBrowser(): { name: string; version: string; isMobile: boolean } {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);

  let name = "Unknown Browser";
  let version = "";

  if (/Edg\/(\d+)/.test(ua)) {
    name = "Microsoft Edge";
    version = ua.match(/Edg\/(\d+\.\d+)/)?.[1] ?? "";
  } else if (/OPR\/(\d+)/.test(ua)) {
    name = "Opera";
    version = ua.match(/OPR\/(\d+\.\d+)/)?.[1] ?? "";
  } else if (/Chrome\/(\d+)/.test(ua) && !/Chromium/.test(ua)) {
    name = "Google Chrome";
    version = ua.match(/Chrome\/(\d+\.\d+)/)?.[1] ?? "";
  } else if (/Firefox\/(\d+)/.test(ua)) {
    name = "Mozilla Firefox";
    version = ua.match(/Firefox\/(\d+\.\d+)/)?.[1] ?? "";
  } else if (/Safari\/(\d+)/.test(ua) && /Version\/(\d+)/.test(ua)) {
    name = "Apple Safari";
    version = ua.match(/Version\/(\d+\.\d+)/)?.[1] ?? "";
  }

  return { name, version, isMobile };
}

export async function runHardwareCompatibilityCheck(): Promise<HardwareReport> {
  const browser = detectBrowser();
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & {
    deviceMemory?: number;
    gpu?: GPU;
  }) : undefined;

  const deviceMemoryGB = typeof nav?.deviceMemory === "number" ? nav.deviceMemory : null;
  const hardwareConcurrency =
    typeof nav?.hardwareConcurrency === "number" ? nav.hardwareConcurrency : null;
  const cacheApiSupported = typeof window !== "undefined" && "caches" in window;

  let storageQuotaMB: number | null = null;
  let storageUsageMB: number | null = null;
  let storageAvailableMB: number | null = null;

  if (nav?.storage?.estimate) {
    try {
      const estimate = await nav.storage.estimate();
      if (typeof estimate.quota === "number") {
        storageQuotaMB = Math.round(estimate.quota / (1024 * 1024));
      }
      if (typeof estimate.usage === "number") {
        storageUsageMB = Math.round(estimate.usage / (1024 * 1024));
      }
      if (storageQuotaMB !== null && storageUsageMB !== null) {
        storageAvailableMB = Math.max(0, storageQuotaMB - storageUsageMB);
      }
    } catch {
      // Storage estimate may be restricted in private browsing modes.
    }
  }

  const webgpuSupported = Boolean(nav?.gpu);

  if (!webgpuSupported || !nav?.gpu) {
    return {
      checkedAt: new Date().toISOString(),
      webgpuSupported: false,
      adapterAvailable: false,
      shaderF16Supported: false,
      isFallbackAdapter: false,
      gpuVendor: "Unavailable",
      gpuArchitecture: "Unavailable",
      gpuDescription: "navigator.gpu is not exposed by this browser",
      maxStorageBufferBindingSizeMB: null,
      maxBufferSizeMB: null,
      deviceMemoryGB,
      hardwareConcurrency,
      storageQuotaMB,
      storageUsageMB,
      storageAvailableMB,
      cacheApiSupported,
      browserName: browser.name,
      browserVersion: browser.version,
      isMobileDevice: browser.isMobile,
      compatibilityLevel: "incompatible",
      headline: "WebGPU is not available in this browser",
      summary:
        "WebLLM requires WebGPU to run local neural models at interactive speeds on your graphics hardware. Your other KindBean tools remain fully usable in Basic Mode, Transformers.js (WASM CPU), or Gemini.",
      recommendations: [
        "Try Google Chrome 113+ or Microsoft Edge 113+ on a desktop or laptop.",
        "Make sure hardware graphics acceleration is turned on in your browser settings.",
        "If you cannot use WebGPU right now, switch to Transformers.js (WASM) or Basic Mode in the AI Engine Setup panel.",
      ],
      errorReason:
        "navigator.gpu is undefined. This browser or device profile does not expose WebGPU.",
    };
  }

  try {
    const adapter = await nav.gpu.requestAdapter();
    if (!adapter) {
      return {
        checkedAt: new Date().toISOString(),
        webgpuSupported: true,
        adapterAvailable: false,
        shaderF16Supported: false,
        isFallbackAdapter: false,
        gpuVendor: "No GPU Adapter",
        gpuArchitecture: "Unavailable",
        gpuDescription: "WebGPU API exists, but requestAdapter() returned null",
        maxStorageBufferBindingSizeMB: null,
        maxBufferSizeMB: null,
        deviceMemoryGB,
        hardwareConcurrency,
        storageQuotaMB,
        storageUsageMB,
        storageAvailableMB,
        cacheApiSupported,
        browserName: browser.name,
        browserVersion: browser.version,
        isMobileDevice: browser.isMobile,
        compatibilityLevel: "incompatible",
        headline: "WebGPU API found, but no usable GPU adapter was granted",
        summary:
          "Your browser supports WebGPU, but your graphics driver, virtual machine, or power settings prevented creating a GPU adapter. Basic Mode and WASM CPU fallback stay active.",
        recommendations: [
          "Enable Hardware Acceleration in browser settings and restart your browser.",
          "Check if your laptop is in extreme battery-saver mode or running inside a headless sandbox.",
          "Use Transformers.js (WASM) or Basic Mode without needing WebGPU.",
        ],
        errorReason: "navigator.gpu.requestAdapter() returned null.",
      };
    }

    const shaderF16Supported = adapter.features.has("shader-f16");
    const info = (adapter as GPUAdapter & {
      info?: {
        vendor?: string;
        architecture?: string;
        device?: string;
        description?: string;
      };
      isFallbackAdapter?: boolean;
    }).info;

    const isFallbackAdapter = Boolean(
      (adapter as GPUAdapter & { isFallbackAdapter?: boolean }).isFallbackAdapter
    );

    const maxStorageBufferBindingSizeMB = Math.round(
      adapter.limits.maxStorageBufferBindingSize / (1024 * 1024)
    );
    const maxBufferSizeMB = Math.round(adapter.limits.maxBufferSize / (1024 * 1024));

    const recommendations: string[] = [];
    if (!shaderF16Supported) {
      recommendations.push(
        "Your GPU does not advertise shader-f16, so KindBean automatically selects q4f32 WebLLM weights for reliable compatibility."
      );
    }
    if (storageAvailableMB !== null && storageAvailableMB < 1500) {
      recommendations.push(
        `Available browser cache space is ~${storageAvailableMB} MB. Choose SmolLM2 360M or Qwen 2.5 0.5B to stay well within storage limits.`
      );
    }
    if (deviceMemoryGB !== null && deviceMemoryGB <= 4) {
      recommendations.push(
        "System memory reported as <= 4 GB. Close unused browser tabs before loading a local model."
      );
    }
    if (recommendations.length === 0) {
      recommendations.push(
        "Your browser and GPU pass all WebGPU checks. Llama 3.2 1B Instruct is recommended for fast local chat."
      );
    }

    return {
      checkedAt: new Date().toISOString(),
      webgpuSupported: true,
      adapterAvailable: true,
      shaderF16Supported,
      isFallbackAdapter,
      gpuVendor: info?.vendor || "Detected WebGPU Adapter",
      gpuArchitecture: info?.architecture || "Standard",
      gpuDescription: info?.description || info?.device || "Hardware WebGPU Device",
      maxStorageBufferBindingSizeMB,
      maxBufferSizeMB,
      deviceMemoryGB,
      hardwareConcurrency,
      storageQuotaMB,
      storageUsageMB,
      storageAvailableMB,
      cacheApiSupported,
      browserName: browser.name,
      browserVersion: browser.version,
      isMobileDevice: browser.isMobile,
      compatibilityLevel: shaderF16Supported ? "optimal" : "compatible-f32",
      headline: shaderF16Supported
        ? "WebGPU Ready with FP16 Acceleration"
        : "WebGPU Ready (FP32 Compatibility Mode)",
      summary: shaderF16Supported
        ? "Your device supports WebGPU and shader-f16, allowing fast 4-bit local LLM inference inside your browser."
        : "Your device supports WebGPU without shader-f16. KindBean will automatically use q4f32 model builds so shaders compile safely.",
      recommendations,
      errorReason: null,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown WebGPU initialization error";
    return {
      checkedAt: new Date().toISOString(),
      webgpuSupported: true,
      adapterAvailable: false,
      shaderF16Supported: false,
      isFallbackAdapter: false,
      gpuVendor: "Error",
      gpuArchitecture: "Unavailable",
      gpuDescription: message,
      maxStorageBufferBindingSizeMB: null,
      maxBufferSizeMB: null,
      deviceMemoryGB,
      hardwareConcurrency,
      storageQuotaMB,
      storageUsageMB,
      storageAvailableMB,
      cacheApiSupported,
      browserName: browser.name,
      browserVersion: browser.version,
      isMobileDevice: browser.isMobile,
      compatibilityLevel: "incompatible",
      headline: "WebGPU hardware probe failed",
      summary:
        "We could not initialize a WebGPU adapter on this browser session. KindBean remains active in Basic Mode and supports WASM or server-side Gemini.",
      recommendations: [
        "Reload the page after checking browser graphics permissions.",
        "Try Basic Mode or Transformers.js (WASM) in AI Engine Setup.",
      ],
      errorReason: message,
    };
  }
}

export async function checkCachedWebLLMModels(
  shaderF16Supported: boolean
): Promise<Record<string, boolean>> {
  const result: Record<string, boolean> = {};
  if (typeof window === "undefined" || !("caches" in window)) {
    return result;
  }
  try {
    const { hasModelInCache } = await import("@mlc-ai/web-llm");
    for (const model of WEBLLM_MODELS) {
      const resolvedId = resolveActualWebLLMModelId(model, shaderF16Supported);
      const candidates = Array.from(
        new Set([resolvedId, model.id, model.f32FallbackId].filter((id): id is string => Boolean(id)))
      );
      let found = false;
      for (const candidateId of candidates) {
        try {
          if (await hasModelInCache(candidateId)) {
            found = true;
            break;
          }
        } catch {
          // Ignore individual cache lookup error
        }
      }
      result[model.id] = found;
    }
  } catch {
    for (const model of WEBLLM_MODELS) {
      result[model.id] = false;
    }
  }
  return result;
}
