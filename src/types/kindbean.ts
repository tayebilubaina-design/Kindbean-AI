export type AIProviderId = "webllm" | "transformers" | "gemini" | "basic";

export type EngineStatus =
  | "idle"
  | "downloading"
  | "loading"
  | "ready"
  | "generating"
  | "error"
  | "unavailable";

export interface HardwareReport {
  checkedAt: string;
  webgpuSupported: boolean;
  adapterAvailable: boolean;
  shaderF16Supported: boolean;
  isFallbackAdapter: boolean;
  gpuVendor: string;
  gpuArchitecture: string;
  gpuDescription: string;
  maxStorageBufferBindingSizeMB: number | null;
  maxBufferSizeMB: number | null;
  deviceMemoryGB: number | null;
  hardwareConcurrency: number | null;
  storageQuotaMB: number | null;
  storageUsageMB: number | null;
  storageAvailableMB: number | null;
  cacheApiSupported: boolean;
  browserName: string;
  browserVersion: string;
  isMobileDevice: boolean;
  compatibilityLevel: "optimal" | "compatible-f32" | "incompatible";
  headline: string;
  summary: string;
  recommendations: string[];
  errorReason: string | null;
}

export interface ModelCatalogEntry {
  id: string;
  f32FallbackId?: string;
  provider: AIProviderId;
  displayName: string;
  parameterSize: string;
  vramRequiredMB: number;
  vramF32RequiredMB?: number;
  estimatedDownloadMB: number;
  contextWindow: number;
  license: string;
  languages: string;
  expectedPerformance: string;
  recommendedFor: string;
  supportsStreaming: boolean;
  runsLocally: boolean;
  lowResourceFriendly: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  providerUsed: AIProviderId;
  modelUsed: string;
  isFallback?: boolean;
  safetyNotice?: string;
  stoppedEarly?: boolean;
  statsText?: string;
}

export interface KindnessLabResult {
  originalText: string;
  friendly: string;
  respectful: string;
  professional: string;
  explanation: string;
  providerUsed: AIProviderId;
  modelUsed: string;
  isFallback: boolean;
  safetyWarning?: string;
}

export interface KindScanResult {
  category:
    | "Supportive & Kind"
    | "Neutral / Everyday"
    | "Ambiguous / Needs Context"
    | "Frustrated or Teasing"
    | "Unkind / Exclusion"
    | "Hostile / Potential Bullying";
  contextAssessment: string;
  explanation: string;
  confidenceLabel: "Low Certainty" | "Moderate Certainty" | "Higher Certainty";
  uncertaintyNote: string;
  suggestedAction: string;
  respectfulAlternative: string;
  safetyBanner?: string;
  providerUsed: AIProviderId;
  modelUsed: string;
  isFallback: boolean;
}

export interface TruthCheckResult {
  verdict: "UNVERIFIED" | "OPINION / MIXED" | "NEEDS PRIMARY SOURCE";
  factualClaims: string[];
  opinionsDetected: string[];
  missingEvidence: string[];
  verificationSteps: string[];
  cautionNote: string;
  providerUsed: AIProviderId;
  modelUsed: string;
  isFallback: boolean;
}

export interface TestCaseResult {
  id: string;
  title: string;
  category: string;
  status: "idle" | "running" | "passed" | "warning" | "failed";
  detail: string;
  durationMs?: number;
}
