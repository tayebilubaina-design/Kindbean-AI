/**
 * Resilient WebGPU requestAdapter shim for @mlc-ai/web-llm on Android Chrome & tablets.
 *
 * Inside @mlc-ai/web-llm, `detectGPUDevice()` calls only:
 *   navigator.gpu.requestAdapter({ powerPreference: "high-performance" })
 *
 * On many Android Chrome tablets and OpenGL ES / battery-managed GPUs, that single
 * strict call returns `null` even when default options, `low-power`, WebGPU
 * Compatibility Mode (`featureLevel: "compatibility"`), or a brief post-tab-wakeup
 * retry succeeds and returns a fully usable GPUAdapter.
 *
 * This idempotent wrapper runs in both the main thread and `webllm.worker.ts`:
 * - Zero overhead when the native call succeeds immediately.
 * - Cascades gracefully through fallback adapter options only when native returns null.
 */

interface ExtendedGPUAdapterOptions {
  powerPreference?: "low-power" | "high-performance";
  forceFallbackAdapter?: boolean;
  featureLevel?: "core" | "compatibility";
  compatibilityMode?: boolean;
}

interface GPUWithShim {
  requestAdapter: (options?: ExtendedGPUAdapterOptions) => Promise<unknown | null>;
  __kindbeanAdapterShimInstalled?: boolean;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function installWebGPUAdapterShim(): void {
  if (typeof navigator === "undefined") return;
  const gpu = (navigator as unknown as { gpu?: GPUWithShim }).gpu;
  if (!gpu || typeof gpu.requestAdapter !== "function") return;
  if (gpu.__kindbeanAdapterShimInstalled) return;

  const nativeRequestAdapter = gpu.requestAdapter.bind(gpu);

  const tryNative = async (options?: ExtendedGPUAdapterOptions): Promise<unknown | null> => {
    try {
      const adapter = await nativeRequestAdapter(options);
      return adapter ?? null;
    } catch {
      return null;
    }
  };

  let inFlightCascade = false;

  const shimmedRequestAdapter = async (
    options?: ExtendedGPUAdapterOptions
  ): Promise<unknown | null> => {
    // 1. Always try the exact requested options first (zero overhead on optimal GPUs)
    const direct = await tryNative(options);
    if (direct) return direct;

    // Prevent re-entrant cascades if hardware.ts is already probing multiple modes itself
    if (inFlightCascade) return null;

    inFlightCascade = true;
    try {
      const candidates: Array<ExtendedGPUAdapterOptions | undefined> = [
        undefined,
        { powerPreference: "low-power" },
        { featureLevel: "compatibility" },
        { compatibilityMode: true },
      ];

      for (const candidate of candidates) {
        const found = await tryNative(candidate);
        if (found) return found;
      }

      // Brief wakeup retry for Android Chrome GPU process / tab switch recovery
      await sleep(250);
      const retryDefault = await tryNative(undefined);
      if (retryDefault) return retryDefault;

      const retryCompat = await tryNative({ featureLevel: "compatibility" });
      if (retryCompat) return retryCompat;

      // Last resort: software/fallback adapter if exposed by the browser
      const fallback = await tryNative({ forceFallbackAdapter: true });
      if (fallback) return fallback;

      return null;
    } finally {
      inFlightCascade = false;
    }
  };

  try {
    Object.defineProperty(gpu, "requestAdapter", {
      value: shimmedRequestAdapter,
      configurable: true,
      writable: true,
    });
    gpu.__kindbeanAdapterShimInstalled = true;
  } catch {
    try {
      gpu.requestAdapter = shimmedRequestAdapter;
      gpu.__kindbeanAdapterShimInstalled = true;
    } catch {
      // Ignore if browser marks navigator.gpu as non-writable
    }
  }
}
