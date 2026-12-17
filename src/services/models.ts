import type { AIProviderId, HardwareReport, ModelCatalogEntry } from "../types/kindbean";

const VERIFIED_VRAM_MB: Record<string, number> = {
  "Llama-3.2-1B-Instruct-q4f16_1-MLC": 879,
  "Llama-3.2-1B-Instruct-q4f32_1-MLC": 1129,
  "Qwen2.5-1.5B-Instruct-q4f16_1-MLC": 1630,
  "Qwen2.5-1.5B-Instruct-q4f32_1-MLC": 1889,
  "Qwen2.5-0.5B-Instruct-q4f16_1-MLC": 945,
  "Qwen2.5-0.5B-Instruct-q4f32_1-MLC": 1060,
  "SmolLM2-360M-Instruct-q4f16_1-MLC": 376,
  "SmolLM2-360M-Instruct-q4f32_1-MLC": 580,
};

function lookupPrebuiltVram(modelId: string, fallback: number): number {
  return VERIFIED_VRAM_MB[modelId] ?? fallback;
}

export const WEBLLM_MODELS: ModelCatalogEntry[] = [
  {
    id: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
    f32FallbackId: "Llama-3.2-1B-Instruct-q4f32_1-MLC",
    provider: "webllm",
    displayName: "Llama 3.2 1B Instruct (4-bit)",
    parameterSize: "1.24B",
    vramRequiredMB: lookupPrebuiltVram("Llama-3.2-1B-Instruct-q4f16_1-MLC", 879),
    vramF32RequiredMB: lookupPrebuiltVram("Llama-3.2-1B-Instruct-q4f32_1-MLC", 1129),
    estimatedDownloadMB: 720,
    contextWindow: 4096,
    license: "Llama 3.2 Community License",
    languages: "English (primary) + major European languages",
    expectedPerformance: "Fast (~25-55 tok/s on modern laptops); great balance of speed and clarity.",
    recommendedFor: "Recommended default for most laptops and school desktops with WebGPU.",
    supportsStreaming: true,
    runsLocally: true,
    lowResourceFriendly: true,
  },
  {
    id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    f32FallbackId: "Qwen2.5-1.5B-Instruct-q4f32_1-MLC",
    provider: "webllm",
    displayName: "Qwen 2.5 1.5B Instruct (4-bit)",
    parameterSize: "1.54B",
    vramRequiredMB: lookupPrebuiltVram("Qwen2.5-1.5B-Instruct-q4f16_1-MLC", 1630),
    vramF32RequiredMB: lookupPrebuiltVram("Qwen2.5-1.5B-Instruct-q4f32_1-MLC", 1889),
    estimatedDownloadMB: 1020,
    contextWindow: 4096,
    license: "Apache 2.0",
    languages: "Multilingual (29+ languages, strong English)",
    expectedPerformance: "Moderate speed (~18-40 tok/s); strongest structured JSON & rewriting quality.",
    recommendedFor: "Devices with 8 GB+ RAM / >= 2 GB GPU memory wanting richer explanations.",
    supportsStreaming: true,
    runsLocally: true,
    lowResourceFriendly: true,
  },
  {
    id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
    f32FallbackId: "Qwen2.5-0.5B-Instruct-q4f32_1-MLC",
    provider: "webllm",
    displayName: "Qwen 2.5 0.5B Instruct (4-bit)",
    parameterSize: "0.49B",
    vramRequiredMB: lookupPrebuiltVram("Qwen2.5-0.5B-Instruct-q4f16_1-MLC", 945),
    vramF32RequiredMB: lookupPrebuiltVram("Qwen2.5-0.5B-Instruct-q4f32_1-MLC", 1060),
    estimatedDownloadMB: 410,
    contextWindow: 4096,
    license: "Apache 2.0",
    languages: "Multilingual + English",
    expectedPerformance: "Very fast download and generation; simpler reasoning than 1B-1.5B models.",
    recommendedFor: "Lower-memory laptops, Chromebooks, or slower Wi-Fi connections.",
    supportsStreaming: true,
    runsLocally: true,
    lowResourceFriendly: true,
  },
  {
    id: "SmolLM2-360M-Instruct-q4f16_1-MLC",
    f32FallbackId: "SmolLM2-360M-Instruct-q4f32_1-MLC",
    provider: "webllm",
    displayName: "SmolLM2 360M Instruct (4-bit)",
    parameterSize: "360M",
    vramRequiredMB: lookupPrebuiltVram("SmolLM2-360M-Instruct-q4f16_1-MLC", 376),
    vramF32RequiredMB: lookupPrebuiltVram("SmolLM2-360M-Instruct-q4f32_1-MLC", 580),
    estimatedDownloadMB: 260,
    contextWindow: 4096,
    license: "Apache 2.0",
    languages: "English",
    expectedPerformance: "Ultra-fast load and low VRAM (~376 MB); best for simple short replies.",
    recommendedFor: "Strict memory budgets or quick classroom testing.",
    supportsStreaming: true,
    runsLocally: true,
    lowResourceFriendly: true,
  },
];

export const TRANSFORMERS_MODELS: ModelCatalogEntry[] = [
  {
    id: "onnx-community/SmolLM2-360M-Instruct",
    provider: "transformers",
    displayName: "SmolLM2 360M ONNX (WebGPU / WASM)",
    parameterSize: "360M",
    vramRequiredMB: 480,
    estimatedDownloadMB: 340,
    contextWindow: 2048,
    license: "Apache 2.0",
    languages: "English",
    expectedPerformance: "Runs on WebGPU or falls back to CPU WASM when WebGPU is absent.",
    recommendedFor: "Browsers without WebGPU that still want local ONNX generation.",
    supportsStreaming: true,
    runsLocally: true,
    lowResourceFriendly: true,
  },
  {
    id: "onnx-community/Qwen2.5-0.5B-Instruct",
    provider: "transformers",
    displayName: "Qwen 2.5 0.5B ONNX (WebGPU / WASM)",
    parameterSize: "0.49B",
    vramRequiredMB: 680,
    estimatedDownloadMB: 520,
    contextWindow: 2048,
    license: "Apache 2.0",
    languages: "Multilingual + English",
    expectedPerformance: "Slower on CPU WASM (~4-10 tok/s), smooth on WebGPU.",
    recommendedFor: "Higher quality ONNX fallback on devices with >= 4 GB RAM.",
    supportsStreaming: true,
    runsLocally: true,
    lowResourceFriendly: true,
  },
];

export const GEMINI_MODELS: ModelCatalogEntry[] = [
  {
    id: "gemini-4-hydrogen",
    provider: "gemini",
    displayName: "Gemini 4 Hydrogen (Cloud Server Proxy)",
    parameterSize: "Cloud",
    vramRequiredMB: 0,
    estimatedDownloadMB: 0,
    contextWindow: 128000,
    license: "Google Gemini API Terms",
    languages: "Multilingual",
    expectedPerformance: "Fast cloud inference via server-side route when GEMINI_API_KEY is configured.",
    recommendedFor: "Devices unable to run local weights or when deeper reasoning is needed.",
    supportsStreaming: true,
    runsLocally: false,
    lowResourceFriendly: true,
  },
];

export const BASIC_MODE_MODEL: ModelCatalogEntry = {
  id: "kindbean-basic-rules-v2",
  provider: "basic",
  displayName: "KindBean Basic Mode (Rule-Based Helper)",
  parameterSize: "0 MB (No Neural Weights)",
  vramRequiredMB: 0,
  estimatedDownloadMB: 0,
  contextWindow: 0,
  license: "Built-in Educational Logic",
  languages: "English",
  expectedPerformance: "Instant offline deterministic guidance without generative neural inference.",
  recommendedFor: "Always-available baseline while local models download or when WebGPU is unavailable.",
  supportsStreaming: false,
  runsLocally: true,
  lowResourceFriendly: true,
};

export function getModelsForProvider(provider: AIProviderId): ModelCatalogEntry[] {
  switch (provider) {
    case "webllm":
      return WEBLLM_MODELS;
    case "transformers":
      return TRANSFORMERS_MODELS;
    case "gemini":
      return GEMINI_MODELS;
    case "basic":
      return [BASIC_MODE_MODEL];
  }
}

export function resolveActualWebLLMModelId(
  entry: ModelCatalogEntry,
  shaderF16Supported: boolean
): string {
  if (!shaderF16Supported && entry.f32FallbackId) {
    return entry.f32FallbackId;
  }
  return entry.id;
}

export function isOfficialWebLLMModel(modelId: string): boolean {
  return modelId in VERIFIED_VRAM_MB;
}

export function recommendWebLLMModel(hardware: HardwareReport | null): ModelCatalogEntry {
  if (!hardware) {
    return WEBLLM_MODELS[0];
  }

  const memGB = hardware.deviceMemoryGB ?? 8;
  const maxBufferMB = hardware.maxStorageBufferBindingSizeMB ?? 1024;
  const storageAvailMB = hardware.storageAvailableMB ?? 4096;

  // Mobile phones and tablets have stricter browser WebGPU memory limits;
  // SmolLM2 360M (~376 MB VRAM) avoids GPUDevice loss / OOM crashes.
  if (hardware.isMobileDevice || memGB <= 4 || maxBufferMB < 600 || storageAvailMB < 900) {
    return WEBLLM_MODELS[3]; // SmolLM2-360M
  }

  if (storageAvailMB < 1400) {
    return WEBLLM_MODELS[2]; // Qwen2.5-0.5B
  }

  if (memGB >= 8 && maxBufferMB >= 1024 && storageAvailMB >= 2500) {
    return WEBLLM_MODELS[0]; // Llama-3.2-1B-Instruct (fast & balanced default)
  }

  return WEBLLM_MODELS[2]; // Qwen2.5-0.5B for mid-tier desktops
}
