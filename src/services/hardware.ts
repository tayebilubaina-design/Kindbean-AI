import type { HardwareReport } from "../types/kindbean";
import { WEBLLM_MODELS, resolveActualWebLLMModelId } from "./models";

const WEBGPU_VERIFIED_STORAGE_KEY = "kindbean_webgpu_previously_verified";

let inFlightHardwareCheck: Promise<HardwareReport> | null = null;

export function hasPreviouslyVerifiedWebGPU(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(WEBGPU_VERIFIED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function markWebGPUVerified(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WEBGPU_VERIFIED_STORAGE_KEY, "1");
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

function detectBrowser(): { name: string; version: string; isMobile: boolean } {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const navAny = typeof navigator !== "undefined"
    ? (navigator as Navigator & {
        userAgentData?: { mobile?: boolean; platform?: string };
        maxTouchPoints?: number;
      })
    : undefined;

  const uaDataMobile = Boolean(navAny?.userAgentData?.mobile);
  const uaDataAndroid = /android/i.test(navAny?.userAgentData?.platform ?? "");
  const touchPoints = typeof navAny?.maxTouchPoints === "number" ? navAny.maxTouchPoints : 0;
  const isCoarsePointer =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  // Android tablets in Chrome frequently send a Linux x86_64 Desktop Site UA;
  // combining touch points + coarse pointer + Linux/Chrome catches Android tablets reliably.
  const looksLikeTouchTablet =
    touchPoints >= 2 &&
    isCoarsePointer &&
    (/Linux|Android|Macintosh/i.test(ua) || !/Windows NT/i.test(ua));

  const isMobile =
    /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua) ||
    uaDataMobile ||
    uaDataAndroid ||
    looksLikeTouchTablet;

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
  if (inFlightHardwareCheck) {
    return await inFlightHardwareCheck;
  }

  inFlightHardwareCheck = performHardwareCompatibilityCheck().finally(() => {
    inFlightHardwareCheck = null;
  });
  return await inFlightHardwareCheck;
}

async function performHardwareCompatibilityCheck(): Promise<HardwareReport> {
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

  const isSecureContext = typeof window !== "undefined" ? Boolean(window.isSecureContext) : true;
  let isEmbeddedIframe = false;
  if (typeof window !== "undefined") {
    try {
      isEmbeddedIframe = window.self !== window.top;
    } catch {
      isEmbeddedIframe = true;
    }
  }

  const webgpuSupported = Boolean(nav?.gpu);

  if (!webgpuSupported || !nav?.gpu) {
    const browserLabel = `${browser.name}${browser.version ? ` ${browser.version}` : ""}`;
    const iframeHint = isEmbeddedIframe
      ? " You are viewing KindBean inside an embedded preview frame, which often hides WebGPU — open the app URL directly in a full Chrome or Edge tab."
      : "";
    const secureHint = !isSecureContext
      ? " This page is not running over HTTPS (secure context), which browsers require for WebGPU."
      : "";
    const mobileHint = browser.isMobile
      ? " On mobile, WebGPU requires up-to-date Chrome on Android (iOS Safari/Chrome currently do not expose WebGPU to web pages)."
      : "";

    return {
      checkedAt: new Date().toISOString(),
      webgpuSupported: false,
      adapterAvailable: false,
      shaderF16Supported: false,
      isFallbackAdapter: false,
      gpuVendor: "Unavailable",
      gpuArchitecture: "Unavailable",
      gpuDescription: `navigator.gpu is not exposed by ${browserLabel}`,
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
      headline: isEmbeddedIframe
        ? "WebGPU is hidden inside this embedded preview"
        : "WebGPU is not available in this browser",
      summary: `WebLLM needs browser WebGPU (navigator.gpu) to run local AI models.${iframeHint}${secureHint}${mobileHint}`,
      recommendations: [
        ...(isEmbeddedIframe
          ? [
              "Open the KindBean app link directly in a standalone Chrome 113+ or Edge 113+ tab (outside the preview frame).",
            ]
          : []),
        ...(browser.isMobile
          ? [
              "Use the latest Google Chrome on Android with WebGPU enabled (note: iPhone/iPad browsers do not support WebGPU yet).",
            ]
          : [
              "Use Google Chrome 113+ or Microsoft Edge 113+ with Hardware Acceleration turned on.",
            ]),
        "Note that WebLLM downloads are stored per website URL — switching between preview and live URLs requires downloading on that URL.",
      ],
      errorReason: isEmbeddedIframe
        ? `navigator.gpu is unavailable in this embedded preview frame (${browserLabel}). Open KindBean directly in a full Chrome/Edge tab.`
        : !isSecureContext
        ? "WebGPU requires HTTPS (secure context)."
        : `navigator.gpu is undefined in ${browserLabel}. WebLLM requires a WebGPU-enabled browser (Chrome 113+ / Edge 113+).`,
    };
  }

  try {
    let adapter: GPUAdapter | null = null;
    let usedCompatibilityMode = false;
    let usedFallbackFlag = false;

    const hardwareAttempts: Array<{
      options?: GPURequestAdapterOptions & {
        featureLevel?: string;
        compatibilityMode?: boolean;
      };
      isCompat?: boolean;
    }> = [
      { options: undefined },
      { options: { powerPreference: "low-power" } },
      { options: { powerPreference: "high-performance" } },
      // Chrome 135+ & 120-134 Android WebGPU Compatibility Mode (OpenGL ES 3.1 / Vulkan fallback)
      { options: { featureLevel: "compatibility" }, isCompat: true },
      { options: { compatibilityMode: true }, isCompat: true },
    ];

    const passBackoffsMs = [0, 300, 650];
    for (let pass = 0; pass < passBackoffsMs.length && !adapter; pass++) {
      if (passBackoffsMs[pass] > 0) {
        // Escalating backoff lets Android Chrome finish waking/restarting its GPU process
        await new Promise((resolve) => setTimeout(resolve, passBackoffsMs[pass]));
      }
      for (const attempt of hardwareAttempts) {
        try {
          adapter = attempt.options
            ? await nav.gpu.requestAdapter(attempt.options as GPURequestAdapterOptions)
            : await nav.gpu.requestAdapter();
          if (adapter) {
            usedCompatibilityMode = Boolean(attempt.isCompat);
            break;
          }
        } catch {
          // Try next adapter preference option
        }
      }
    }

    // Last-resort check: request browser fallback adapter (e.g. when Chrome temporarily demotes
    // hardware WebGPU after a GPU watchdog reset)
    if (!adapter) {
      try {
        adapter = await nav.gpu.requestAdapter({ forceFallbackAdapter: true });
        if (adapter) {
          usedFallbackFlag = true;
        }
      } catch {
        // Ignore if forceFallbackAdapter is unsupported
      }
    }

    if (!adapter) {
      const previouslyWorked = hasPreviouslyVerifiedWebGPU();
      const mobileRecoveryHint = browser.isMobile
        ? " On Android Chrome, this often happens right after a GPU memory crash or tab sleep — tap Initialise Cached Model or Recheck Compatibility, or close & reopen Chrome if it persists."
        : previouslyWorked
        ? " WebGPU worked on this device earlier — this is usually a temporary Chrome GPU process reset. Tap Initialise Cached Model to retry directly, or close & reopen Chrome."
        : "";
      const iframeRecoveryHint = isEmbeddedIframe
        ? " Because KindBean is running inside an embedded preview frame, try opening the app link directly in a full Chrome/Edge tab."
        : "";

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
        headline: previouslyWorked
          ? "WebGPU GPU adapter is temporarily busy or resetting"
          : "WebGPU found, but your browser did not grant a GPU adapter",
        summary: `Your browser exposes WebGPU, but requestAdapter() returned null.${mobileRecoveryHint}${iframeRecoveryHint}`,
        recommendations: [
          ...(isEmbeddedIframe
            ? ["Open the app URL directly in a full Chrome or Edge tab instead of the embedded preview frame."]
            : []),
          ...(browser.isMobile || previouslyWorked
            ? [
                "Tap Initialise Cached Model or Recheck Compatibility to re-request the GPU adapter.",
                "If Chrome's GPU process was reset after heavy memory use, fully close Chrome from Recent Apps, reopen it, and select SmolLM2 360M (Low Memory).",
              ]
            : [
                "Enable Hardware Acceleration in browser settings and restart your browser.",
                "Disable extreme battery-saver mode and tap Recheck Compatibility.",
              ]),
        ],
        errorReason: browser.isMobile || previouslyWorked
          ? "Chrome temporarily returned null from requestAdapter() (common on Android/tablets after a GPU memory reset). Tap Initialise Cached Model or Recheck Compatibility — if it still fails, fully close & reopen Chrome and use SmolLM2 360M."
          : isEmbeddedIframe
          ? "requestAdapter() returned null inside the embedded preview frame. Open the app directly in a full Chrome/Edge tab and tap Recheck WebGPU."
          : "navigator.gpu.requestAdapter() returned null. Enable Hardware Acceleration, restart your browser, and tap Recheck WebGPU.",
      };
    }

    markWebGPUVerified();

    const shaderF16Supported = adapter.features.has("shader-f16");
    const adapterWithMeta = adapter as GPUAdapter & {
      info?: {
        vendor?: string;
        architecture?: string;
        device?: string;
        description?: string;
        isFallbackAdapter?: boolean;
      };
      isFallbackAdapter?: boolean;
    };
    const info = adapterWithMeta.info;

    const isFallbackAdapter = Boolean(
      adapterWithMeta.isFallbackAdapter || info?.isFallbackAdapter || usedFallbackFlag
    );

    const maxStorageBufferBindingSizeMB = Math.round(
      adapter.limits.maxStorageBufferBindingSize / (1024 * 1024)
    );
    const maxBufferSizeMB = Math.round(adapter.limits.maxBufferSize / (1024 * 1024));

    const recommendations: string[] = [];
    if (isFallbackAdapter) {
      recommendations.push(
        "Chrome granted a fallback WebGPU adapter. Use SmolLM2 360M for fastest load and lower memory usage, or restart Chrome to restore hardware GPU acceleration."
      );
    } else if (usedCompatibilityMode) {
      recommendations.push(
        "WebGPU is active in Compatibility Mode on this device. SmolLM2 360M or Qwen 2.5 0.5B is recommended for reliable local inference."
      );
    }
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
    if (browser.isMobile || (deviceMemoryGB !== null && deviceMemoryGB <= 4)) {
      recommendations.push(
        "Mobile/tablet browser detected. SmolLM2 360M (~260 MB) is recommended to prevent Chrome GPU memory resets."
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
      gpuArchitecture: info?.architecture || (usedCompatibilityMode ? "Compatibility" : "Standard"),
      gpuDescription:
        info?.description ||
        info?.device ||
        (isFallbackAdapter
          ? "Fallback WebGPU Adapter"
          : usedCompatibilityMode
          ? "WebGPU Compatibility Adapter"
          : "Hardware WebGPU Device"),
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
      headline: isFallbackAdapter
        ? "WebGPU Ready (Fallback Adapter)"
        : usedCompatibilityMode
        ? "WebGPU Ready (Compatibility Mode)"
        : shaderF16Supported
        ? "WebGPU Ready with FP16 Acceleration"
        : "WebGPU Ready (FP32 Compatibility Mode)",
      summary: isFallbackAdapter
        ? "Your browser granted a fallback WebGPU adapter. Smaller models like SmolLM2 360M work best."
        : shaderF16Supported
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
  for (const model of WEBLLM_MODELS) {
    result[model.id] = false;
  }
  if (typeof window === "undefined" || !("caches" in window)) {
    return result;
  }
  try {
    // Fast-path: check browser Cache Storage keys before dynamically importing the heavy @mlc-ai/web-llm bundle
    const cacheKeys = await window.caches.keys().catch(() => [] as string[]);
    const hasWebLLMCache = cacheKeys.some((k) => /webllm/i.test(k));
    if (!hasWebLLMCache) {
      return result;
    }

    const { hasModelInCache } = await import("@mlc-ai/web-llm");
    await Promise.all(
      WEBLLM_MODELS.map(async (model) => {
        const resolvedId = resolveActualWebLLMModelId(model, shaderF16Supported);
        const candidates = Array.from(
          new Set(
            [resolvedId, model.id, model.f32FallbackId].filter((id): id is string => Boolean(id))
          )
        );
        const hits = await Promise.all(
          candidates.map(async (candidateId) => {
            try {
              return Boolean(await hasModelInCache(candidateId));
            } catch {
              return false;
            }
          })
        );
        result[model.id] = hits.some(Boolean);
      })
    );
  } catch {
    // Keep default false map on cache API errors
  }
  return result;
}
