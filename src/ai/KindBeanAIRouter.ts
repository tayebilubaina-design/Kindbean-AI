import {
  EMPATHYBOT_SYSTEM_PROMPT,
  KINDNESS_LAB_SYSTEM_PROMPT,
  KINDSCAN_SYSTEM_PROMPT,
  KindSafetyEngine,
  SECRET_FRIENDS_SYSTEM_PROMPT,
  STORY_GENERATOR_SYSTEM_PROMPT,
  TRUTHCHECK_SYSTEM_PROMPT,
  VERIFY_AND_EARN_SYSTEM_PROMPT,
} from "./KindSafetyEngine";
import {
  TransformersProvider,
  type AIProviderStatusCode,
  type TransformersProgressState,
} from "./providers/TransformersProvider";
import { WebLLMProvider, type WebLLMState } from "./providers/WebLLMProvider";
import {
  GeminiProvider,
  GeminiProviderError,
  type CloudConsentDecision,
  type GeminiErrorCode,
  type GeminiFeatureId,
  type GeminiState,
} from "./providers/GeminiProvider";
import {
  runBasicChatFallback,
  runBasicKindScan,
  runBasicKindnessRewrite,
  runBasicTruthCheck,
  runBasicVerifyAndEarn,
} from "../services/basicFallback";

export type PreferredAIProvider =
  | "auto"
  | "gemini"
  | "transformers"
  | "webllm"
  | "basic";

export type ActiveProviderKey =
  | "gemini"
  | "webllm"
  | "transformers"
  | "basic"
  | "safety";

const AUTO_SWITCH_STORAGE_KEY = "kindbean_auto_switch";
const PREFERRED_PROVIDER_STORAGE_KEY = "kindbean_preferred_provider";

function readAutoSwitchSetting(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const val = window.localStorage.getItem(AUTO_SWITCH_STORAGE_KEY);
    if (val === "false") return false;
  } catch {
    // Ignore storage error
  }
  return true;
}

function writeAutoSwitchSetting(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTO_SWITCH_STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage error
  }
}

function readPreferredProviderSetting(): PreferredAIProvider {
  if (typeof window === "undefined") return "auto";
  try {
    const val = window.localStorage.getItem(PREFERRED_PROVIDER_STORAGE_KEY);
    if (
      val === "auto" ||
      val === "gemini" ||
      val === "transformers" ||
      val === "webllm" ||
      val === "basic"
    ) {
      return val;
    }
  } catch {
    // Ignore storage error
  }
  return "auto";
}

function writePreferredProviderSetting(provider: PreferredAIProvider): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFERRED_PROVIDER_STORAGE_KEY, provider);
  } catch {
    // Ignore storage error
  }
}

export interface UnifiedAIStatus {
  preferredProvider: PreferredAIProvider;
  autoSwitchEnabled: boolean;
  activeModeLabel: string;
  primaryProviderLabel: string;
  overallStatus: AIProviderStatusCode;
  canGenerate: boolean;
  cloudConsentDecision: CloudConsentDecision;
  isOnline: boolean;
  lastRouterNotice: string | null;
  transformers: TransformersProgressState;
  webllm: WebLLMState;
  gemini: GeminiState;
  wasmAvailable: boolean;
  webgpuAvailable: boolean;
  lastError: string | null;
}

export interface ProviderTestResult {
  requestedTarget: PreferredAIProvider;
  providerKey: ActiveProviderKey;
  modelName: string;
  success: boolean;
  isAiGenerated: boolean;
  latencyMs: number;
  outputText: string;
  errorMessage?: string;
}

export interface UnifiedKindScanOutput {
  category: string;
  explanation: string;
  uncertainty: string;
  suggestedResponse: string;
  learningTakeaway: string;
  sentimentSignal?: string;
  zeroShotHint?: string;
  providerKey: ActiveProviderKey;
  modeUsed: string;
  fallbackNotice?: string;
  isBasicFallback: boolean;
  adultSupportBanner?: {
    heading: string;
    message: string;
    resources: string[];
  };
}

export interface UnifiedVerifyAndEarnOutput {
  isPositive: boolean;
  toneLabel: "Positive & Kind" | "Negative / Unkind" | "Needs Safety Support";
  explanation: string;
  correctedSentence: string | null;
  tip: string;
  sentimentSignal?: string;
  providerKey: ActiveProviderKey;
  modeUsed: string;
  fallbackNotice?: string;
  isBasicFallback: boolean;
  adultSupportBanner?: {
    heading: string;
    message: string;
    resources: string[];
  };
}

export type TruthCheckVerdict =
  | "TRUE"
  | "MOSTLY TRUE"
  | "PARTLY TRUE"
  | "MISLEADING"
  | "FALSE"
  | "UNVERIFIABLE"
  | "INSUFFICIENT INFORMATION"
  | "UNVERIFIED"
  | "OUTDATED";

export interface TruthCheckClaimBreakdownItem {
  assertion: string;
  verdict: TruthCheckVerdict;
  note: string;
  evidenceBasis:
    | "verified_dataset"
    | "live_search"
    | "insufficient_evidence"
    | "opinion_or_ambiguous";
}

export interface TruthCheckConfidence {
  level: "High" | "Moderate" | "Low";
  score: number;
  disclaimer: string;
}

export interface TruthCheckKnowledgeLimitations {
  category:
    | "verifiable_with_evidence"
    | "requires_current_information"
    | "insufficient_evidence";
  explanation: string;
}

export interface TruthCheckSourceItem {
  id: string;
  title: string;
  publisher: string;
  publishedAt: string | null;
  url: string;
  credibilityTier: 1 | 2 | 3 | 4 | 5 | 6;
  credibilityLabel: string;
  evidenceSummary: string;
  stance: "supports" | "contradicts" | "mixed" | "context";
  originProvider: string;
  verifiedReachable: boolean;
}

export interface TruthCheckProviderStatus {
  id: string;
  name: string;
  status: "ok" | "no_results" | "not_configured" | "quota_exceeded" | "unavailable";
  detail: string;
  resultsCount: number;
}

export interface UnifiedTruthCheckOutput {
  verdict: TruthCheckVerdict;
  verdictSummary: string;
  claimCategory: string;
  searchQueryUsed: string;
  claimBreakdown?: TruthCheckClaimBreakdownItem[];
  whatSourcesSay: string;
  analysisConclusion: string;
  conflictingSourcesNote: string | null;
  availableEvidence: string;
  missingEvidence: string[];
  uncertainty: string;
  confidence?: TruthCheckConfidence;
  knowledgeLimitations?: TruthCheckKnowledgeLimitations;
  explanation: string;
  sources: TruthCheckSourceItem[];
  independentSourceCount: number;
  providerStatuses: TruthCheckProviderStatus[];
  checkedAt: string;
  expiresAt?: string;
  cacheHit?: boolean;
  isTimeSensitive?: boolean;
  searchServiceUnavailable?: boolean;
  providerKey: ActiveProviderKey;
  modeUsed: string;
  fallbackNotice?: string;
  isBasicFallback: boolean;
}

export interface UnifiedRewriteOutput {
  originalText: string;
  friendly: string;
  respectful: string;
  professional: string;
  explanation: string;
  providerKey: ActiveProviderKey;
  modeUsed: string;
  supportingAnalysis?: string;
  alreadyConstructive?: boolean;
  fallbackNotice?: string;
  isBasicFallback: boolean;
}

export interface UnifiedStoryOutput {
  title: string;
  body: string;
  reflectionPrompt: string;
  providerKey: ActiveProviderKey;
  modeUsed: string;
  fallbackNotice?: string;
  isBasicFallback: boolean;
}

async function emitTelemetry(payload: {
  category: string;
  feature?: string;
  provider: string;
  latencyMs?: number;
  success?: boolean;
  fallbackUsed?: boolean;
  errorCategory?: string;
  errorMessage?: string;
}) {
  try {
    await fetch("/api/telemetry/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking telemetry
  }
}

export class KindBeanAIRouter {
  readonly gemini = new GeminiProvider();
  readonly transformers = new TransformersProvider();
  readonly webllm = new WebLLMProvider();

  private preferredProvider: PreferredAIProvider = readPreferredProviderSetting();
  private autoSwitchEnabled = readAutoSwitchSetting();
  private lastError: string | null = null;
  private lastRouterNotice: string | null = null;
  private listeners = new Set<(status: UnifiedAIStatus) => void>();
  private onlineBound = false;
  private initialized = false;

  constructor() {
    this.webllm.setOnStateChange(() => this.notify());
  }

  subscribe(listener: (status: UnifiedAIStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    const snap = this.getStatus();
    for (const cb of this.listeners) {
      cb(snap);
    }
  }

  async initialize(): Promise<void> {
    if (typeof window !== "undefined" && !this.onlineBound) {
      this.onlineBound = true;
      window.addEventListener("online", () => this.notify());
      window.addEventListener("offline", () => this.notify());
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState !== "visible") return;
          const wState = this.webllm.getState();
          if (
            wState.status === "UNAVAILABLE" &&
            wState.hardware?.webgpuSupported &&
            !wState.hardware.adapterAvailable
          ) {
            window.setTimeout(() => {
              void this.refreshWebLLMHardware(true, true);
            }, 600);
          }
        });
      }
    }
    this.webllm.setOnStateChange(() => this.notify());

    await Promise.all([
      this.webllm.checkHardwareAndCache(true, false),
      this.transformers.checkBrowserCache(),
      this.gemini.initialize(),
    ]);
    this.notify();

    if (!this.initialized) {
      this.initialized = true;
      // Defer background WebLLM GPU warm-up briefly after first paint so initial UI navigation stays snappy
      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          void this.webllm.autoRestoreIfCached(() => this.notify()).then(() => {
            this.notify();
          });
        }, 1200);
      } else {
        void this.webllm.autoRestoreIfCached(() => this.notify()).then(() => {
          this.notify();
        });
      }
    }
  }

  setPreferredProvider(provider: PreferredAIProvider | "auto-local"): void {
    const next: PreferredAIProvider = provider === "auto-local" ? "auto" : provider;
    this.preferredProvider = next;
    writePreferredProviderSetting(next);
    this.lastRouterNotice = null;
    this.notify();
  }

  setAutoSwitchEnabled(enabled: boolean): void {
    this.autoSwitchEnabled = enabled;
    writeAutoSwitchSetting(enabled);
    this.notify();
  }

  grantCloudConsent(): void {
    this.gemini.setConsent("granted");
    this.lastRouterNotice = null;
    this.notify();
  }

  declineCloudConsent(): void {
    this.gemini.setConsent("declined");
    this.lastRouterNotice =
      "External Gemini AI is turned off by your privacy preference. KindBean will use local AI or Built-in Helper.";
    this.notify();
  }

  enableGemini(enabled: boolean): void {
    if (enabled) {
      this.grantCloudConsent();
    } else {
      this.declineCloudConsent();
    }
  }

  async resetGeminiCooldown(): Promise<boolean> {
    const ok = await this.gemini.resetCooldown();
    this.lastRouterNotice = null;
    this.lastError = null;
    this.notify();
    return ok;
  }

  async loadWebLLM(modelId?: string): Promise<boolean> {
    if (modelId) {
      this.webllm.selectModel(modelId);
    }
    if (
      this.preferredProvider === "basic" ||
      (!this.autoSwitchEnabled &&
        this.preferredProvider !== "webllm" &&
        this.preferredProvider !== "auto")
    ) {
      this.preferredProvider = "webllm";
      writePreferredProviderSetting("webllm");
    }
    this.lastError = null;
    this.notify();
    const ok = await this.webllm.initialize(() => this.notify());
    if (!ok) {
      this.lastError = this.webllm.getState().error;
      void emitTelemetry({
        category: "ai_failure",
        provider: "webllm",
        success: false,
        errorMessage: this.lastError ?? "WebLLM initialization failed",
      });
    }
    this.notify();
    return ok;
  }

  async loadTransformers(): Promise<boolean> {
    this.lastError = null;
    this.notify();
    const ok = await this.transformers.initialize(() => this.notify());
    if (!ok) {
      this.lastError = this.transformers.getState().error;
      void emitTelemetry({
        category: "ai_failure",
        provider: "transformers",
        success: false,
        errorMessage: this.lastError ?? "Transformers.js initialization failed",
      });
    }
    this.notify();
    return ok;
  }

  selectWebLLMModel(modelId: string): void {
    this.webllm.selectModel(modelId);
    this.notify();
  }

  async clearWebLLMCache(modelId: string): Promise<void> {
    await this.webllm.clearModelCache(modelId);
    this.notify();
  }

  async refreshWebLLMHardware(includeCacheScan = true, force = false): Promise<void> {
    await this.webllm.checkHardwareAndCache(includeCacheScan, force);
    this.notify();
  }

  /**
   * Avoids stalling interactive features for 30–60s waiting on a cold WebLLM GPU compile.
   * If WebLLM is already Ready, returns immediately; if currently Loading or explicitly
   * preferred and cached, waits up to maxWaitMs while letting background init finish cleanly.
   */
  private async waitBrieflyForWebLLMIfActive(maxWaitMs = 6000): Promise<boolean> {
    if (this.webllm.isReady()) return true;
    const state = this.webllm.getState();
    const shouldKickoff =
      state.status === "LOADING" ||
      (state.downloadStatus === "Cached" &&
        state.status !== "ERROR" &&
        state.status !== "UNAVAILABLE");
    if (!shouldKickoff) return false;

    const initTask = this.webllm.ensureReadyIfCachedOrLoading(() => this.notify());
    // When user explicitly selected WebLLM, allow a slightly longer wait for cached init
    const budget = this.preferredProvider === "webllm" ? Math.max(maxWaitMs, 12_000) : maxWaitMs;
    const outcome = await Promise.race([
      initTask,
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), budget)),
    ]);
    return outcome && this.webllm.isReady();
  }

  /**
   * Ensures Verify & Earn's corrected sentence genuinely rewrites the negative input
   * rather than prepending a few polite words to the original harsh phrasing.
   */
  private pickCleanCorrectedSentence(
    original: string,
    candidate: string | null | undefined,
    fallback: string | null | undefined,
    triggeredTerms: string[]
  ): string {
    const safeFallback =
      (fallback && fallback.trim()) ||
      "I'd like to share how I feel calmly and respectfully so we can work things out together.";
    if (!candidate || !candidate.trim()) return safeFallback;

    const cleanCand = candidate.trim();
    const origLower = original.trim().toLowerCase().replace(/[.!?]+$/g, "");
    const candLower = cleanCand.toLowerCase();

    // Reject if candidate merely wraps or repeats almost the exact original hostile sentence
    if (origLower.length >= 12 && candLower.includes(origLower)) {
      return safeFallback;
    }
    // Reject if any flagged harsh/insult word survived into the rewrite
    const stillHasTriggered = triggeredTerms.some((term) => {
      if (!term || term === "too short" || term.length < 3) return false;
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(candLower);
    });
    if (stillHasTriggered) {
      return safeFallback;
    }

    return cleanCand;
  }

  private formatGeminiUnavailableReason(): {
    code: GeminiErrorCode | null;
    message: string;
  } {
    const g = this.gemini.getState();
    if (!g.serverConfigured) {
      return {
        code: "NOT_CONFIGURED",
        message: "Gemini API is not configured on the server.",
      };
    }
    if (g.consentDecision !== "granted") {
      return {
        code: "CONSENT_REQUIRED",
        message: "External Gemini AI permission has not been enabled yet.",
      };
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return {
        code: "NETWORK_OFFLINE",
        message: "Internet connection lost.",
      };
    }
    if (g.lastErrorCode === "QUOTA_EXCEEDED") {
      return {
        code: "QUOTA_EXCEEDED",
        message: "Gemini quota exceeded.",
      };
    }
    if (g.lastErrorCode === "RATE_LIMITED") {
      return {
        code: "RATE_LIMITED",
        message: "Gemini rate limit reached temporarily.",
      };
    }
    if (g.lastErrorCode) {
      return {
        code: g.lastErrorCode,
        message: g.lastErrorMessage ?? "Gemini API is temporarily unavailable.",
      };
    }
    return {
      code: null,
      message: "Gemini API is currently unavailable.",
    };
  }

  private buildFallbackExplanation(
    geminiReason: string | null,
    chosenProvider: ActiveProviderKey,
    needsGenerativeModel: boolean,
    webllmReason: string | null = null
  ): string | undefined {
    if (chosenProvider === "gemini") return undefined;

    if (this.preferredProvider === "basic") {
      return "Basic Mode selected manually — using Built-in Non-AI Helper without calling AI models.";
    }

    if (chosenProvider === "webllm") {
      if (this.preferredProvider === "webllm") return undefined;
      return geminiReason
        ? `${geminiReason} Switched automatically to Local AI (WebLLM).`
        : "Using Local AI (WebLLM) on your device.";
    }

    if (chosenProvider === "transformers") {
      if (this.preferredProvider === "transformers") return undefined;
      return geminiReason
        ? `${geminiReason} Switched automatically to Transformers.js + Smart Rules.`
        : "Using Transformers.js local classifier + Smart Rules.";
    }

    // Basic non-AI fallback
    const localStateHints: string[] = [];
    const w = this.webllm.getState();

    if (webllmReason) {
      localStateHints.push(`WebLLM error: ${webllmReason}`);
    } else if (needsGenerativeModel) {
      if (w.status === "UNAVAILABLE") {
        localStateHints.push("this device does not support WebLLM");
      } else if (w.status === "LOADING") {
        localStateHints.push(`WebLLM is still initializing (${w.progress}%)`);
      } else if (w.status === "ERROR") {
        localStateHints.push(w.error ?? "WebLLM failed to initialize");
      } else if (w.downloadStatus === "Cached" && !this.webllm.isReady()) {
        localStateHints.push(
          `${w.selectedModel.displayName} is cached on device but not initialized in GPU memory yet`
        );
      } else if (!this.webllm.isReady()) {
        localStateHints.push("WebLLM model is not downloaded/loaded");
      }
    } else {
      if (!this.transformers.isReady()) {
        localStateHints.push("Transformers.js model is not downloaded");
      }
      if (w.status === "UNAVAILABLE") {
        localStateHints.push("device does not support WebLLM");
      } else if (!this.webllm.isReady()) {
        localStateHints.push(w.error ?? "WebLLM is not initialized");
      }
    }

    const prefix = geminiReason ? `${geminiReason} ` : "";
    const detail =
      localStateHints.length > 0
        ? `No neural AI provider generated this reply (${localStateHints.join("; ")}).`
        : "No AI provider is currently available.";
    return `${prefix}${detail} Showing Built-in Non-AI Guidance (Smart Rules).`;
  }

  private getEffectiveProviderOrder(taskKind: "classification" | "generation"): {
    tryGemini: boolean;
    tryWebLLM: boolean;
    tryTransformers: boolean;
  } {
    if (this.preferredProvider === "basic") {
      return { tryGemini: false, tryWebLLM: false, tryTransformers: false };
    }

    if (this.preferredProvider === "gemini") {
      return {
        tryGemini: true,
        tryWebLLM: this.autoSwitchEnabled,
        tryTransformers: this.autoSwitchEnabled && taskKind === "classification",
      };
    }

    if (this.preferredProvider === "webllm") {
      return {
        tryGemini: this.autoSwitchEnabled,
        tryWebLLM: true,
        tryTransformers: this.autoSwitchEnabled && taskKind === "classification",
      };
    }

    if (this.preferredProvider === "transformers") {
      return {
        tryGemini: this.autoSwitchEnabled,
        tryWebLLM: this.autoSwitchEnabled,
        tryTransformers: taskKind === "classification",
      };
    }

    // Default "auto" order:
    // 1) Google Gemini (Primary AI)
    // 2) Transformers.js (for classification/analysis) / WebLLM (for generation or fallback)
    // 3) Built-in Non-AI Helper
    return {
      tryGemini: true,
      tryWebLLM: true,
      tryTransformers: taskKind === "classification",
    };
  }

  getStatus(): UnifiedAIStatus {
    const t = this.transformers.getState();
    const w = this.webllm.getState();
    const g = this.gemini.getState();
    const isOnline = typeof navigator === "undefined" ? true : navigator.onLine !== false;
    const webllmActuallyReady = this.webllm.isReady();
    const geminiActuallyReady = this.gemini.isReady();
    const transformersActuallyReady = this.transformers.isReady();

    const anyLoading = t.status === "LOADING" || w.status === "LOADING";
    const anyReady = geminiActuallyReady || webllmActuallyReady || transformersActuallyReady;
    const anyError = g.status === "ERROR" || w.status === "ERROR" || t.status === "ERROR";

    let overallStatus: AIProviderStatusCode = "BASIC MODE";
    if (anyLoading) overallStatus = "LOADING";
    else if (anyReady) overallStatus = "READY";
    else if (anyError) overallStatus = "ERROR";

    let primaryProviderLabel = "Built-in Non-AI Guidance (Smart Rules)";
    if (this.preferredProvider === "basic") {
      primaryProviderLabel = "Built-in Non-AI Guidance (Manual)";
    } else if (this.preferredProvider === "webllm" && webllmActuallyReady) {
      primaryProviderLabel = `WebLLM (${w.selectedModel.displayName})`;
    } else if (this.preferredProvider === "transformers" && transformersActuallyReady) {
      primaryProviderLabel = "Transformers.js Local Classifier";
    } else if (geminiActuallyReady) {
      primaryProviderLabel = `Google Gemini (${g.modelName})`;
    } else if (webllmActuallyReady) {
      primaryProviderLabel = `WebLLM Backup (${w.selectedModel.displayName})`;
    } else if (transformersActuallyReady) {
      primaryProviderLabel = "Transformers.js Backup (Classification Only)";
    }

    const activeParts: string[] = [];
    if (geminiActuallyReady) activeParts.push("Gemini Primary");
    if (transformersActuallyReady) activeParts.push("Transformers.js");
    if (webllmActuallyReady) activeParts.push(`WebLLM (${w.selectedModel.displayName})`);
    const activeModeLabel =
      activeParts.length > 0 ? activeParts.join(" · ") : "Built-in Non-AI Guidance (No Neural Model Active)";

    const derivedLastError =
      w.error ||
      g.lastErrorMessage ||
      t.error ||
      this.lastError ||
      null;

    return {
      preferredProvider: this.preferredProvider,
      autoSwitchEnabled: this.autoSwitchEnabled,
      activeModeLabel,
      primaryProviderLabel,
      overallStatus,
      canGenerate: geminiActuallyReady || webllmActuallyReady,
      cloudConsentDecision: g.consentDecision,
      isOnline,
      lastRouterNotice: this.lastRouterNotice,
      transformers: t,
      webllm: w,
      gemini: g,
      wasmAvailable: typeof WebAssembly !== "undefined",
      webgpuAvailable: Boolean(w.hardware?.adapterAvailable),
      lastError: derivedLastError,
    };
  }

  async testProvider(
    target: PreferredAIProvider,
    promptText = "Say one warm, supportive sentence to help a student who feels nervous before a class presentation."
  ): Promise<ProviderTestResult> {
    const cleanPrompt = promptText.trim() || "Hello KindBean, please say one kind sentence.";
    const t0 = performance.now();

    if (target === "auto") {
      const res = await this.generateEmpathyResponse({
        messages: [{ role: "user", content: cleanPrompt }],
      });
      const latencyMs = Math.round(performance.now() - t0);
      const isAi = res.providerKey === "gemini" || res.providerKey === "webllm";
      return {
        requestedTarget: "auto",
        providerKey: res.providerKey,
        modelName: res.modeUsed,
        success: isAi,
        isAiGenerated: isAi,
        latencyMs,
        outputText: res.text,
        ...(res.fallbackNotice ? { errorMessage: res.fallbackNotice } : {}),
      };
    }

    if (target === "gemini") {
      const gState = this.gemini.getState();
      if (!this.gemini.isReady()) {
        return {
          requestedTarget: "gemini",
          providerKey: "gemini",
          modelName: gState.modelName,
          success: false,
          isAiGenerated: false,
          latencyMs: Math.round(performance.now() - t0),
          outputText: "",
          errorMessage: this.formatGeminiUnavailableReason().message,
        };
      }
      try {
        const res = await this.gemini.generate({
          feature: "custom",
          systemInstruction: EMPATHYBOT_SYSTEM_PROMPT,
          messages: [{ role: "user", content: cleanPrompt }],
        });
        this.notify();
        return {
          requestedTarget: "gemini",
          providerKey: "gemini",
          modelName: res.modelId,
          success: Boolean(res.text),
          isAiGenerated: true,
          latencyMs: Math.round(performance.now() - t0),
          outputText: res.text,
        };
      } catch (err) {
        this.notify();
        const msg = err instanceof Error ? err.message : "Gemini inference failed.";
        return {
          requestedTarget: "gemini",
          providerKey: "gemini",
          modelName: gState.modelName,
          success: false,
          isAiGenerated: false,
          latencyMs: Math.round(performance.now() - t0),
          outputText: "",
          errorMessage: msg,
        };
      }
    }

    if (target === "webllm") {
      if (!this.webllm.isReady()) {
        await this.webllm.ensureReadyIfCachedOrLoading(() => this.notify());
      }
      const wState = this.webllm.getState();
      if (!this.webllm.isReady()) {
        const reason =
          wState.status === "UNAVAILABLE"
            ? wState.error ?? "WebGPU is unavailable on this browser."
            : wState.status === "LOADING"
            ? `WebLLM is currently initializing (${wState.progress}%). Wait for Ready state.`
            : wState.error
            ? wState.error
            : wState.downloadStatus === "Cached"
            ? `${wState.selectedModel.displayName} is cached on device but not initialized yet. Click Initialise Cached Model.`
            : `${wState.selectedModel.displayName} is not downloaded/initialized yet.`;
        return {
          requestedTarget: "webllm",
          providerKey: "webllm",
          modelName: wState.selectedModel.displayName,
          success: false,
          isAiGenerated: false,
          latencyMs: Math.round(performance.now() - t0),
          outputText: "",
          errorMessage: reason,
        };
      }
      try {
        await this.webllm.resetConversation().catch(() => {});
        const res = await this.webllm.generate({
          systemInstruction: EMPATHYBOT_SYSTEM_PROMPT,
          messages: [{ role: "user", content: cleanPrompt }],
          maxTokens: 180,
          temperature: 0.65,
        });
        this.notify();
        return {
          requestedTarget: "webllm",
          providerKey: "webllm",
          modelName: `${wState.selectedModel.displayName} (${res.modelId})`,
          success: Boolean(res.text),
          isAiGenerated: true,
          latencyMs: Math.round(performance.now() - t0),
          outputText: res.text,
        };
      } catch (err) {
        this.notify();
        const msg = err instanceof Error ? err.message : "WebLLM inference failed.";
        return {
          requestedTarget: "webllm",
          providerKey: "webllm",
          modelName: wState.selectedModel.displayName,
          success: false,
          isAiGenerated: false,
          latencyMs: Math.round(performance.now() - t0),
          outputText: "",
          errorMessage: msg,
        };
      }
    }

    if (target === "transformers") {
      if (!this.transformers.isReady()) {
        return {
          requestedTarget: "transformers",
          providerKey: "transformers",
          modelName: "Transformers.js ONNX (Not Loaded)",
          success: false,
          isAiGenerated: false,
          latencyMs: Math.round(performance.now() - t0),
          outputText: "",
          errorMessage:
            "Transformers.js models are not loaded yet. Download/load them first (used for sentiment & tone classification, not open chat).",
        };
      }
      try {
        const [sent, labels] = await Promise.all([
          this.transformers.classifySentiment(cleanPrompt),
          this.transformers.classifyLabels(cleanPrompt, [
            "supportive and kind",
            "seeking encouragement",
            "unkind or blaming",
          ]),
        ]);
        const summary = [
          sent ? `Sentiment: ${sent.label} (${Math.round(sent.score * 100)}%)` : "Sentiment: N/A",
          labels ? `Top Tone: ${labels.topLabel} (${Math.round(labels.topScore * 100)}%)` : "Tone: N/A",
        ].join("\n");
        return {
          requestedTarget: "transformers",
          providerKey: "transformers",
          modelName: "DistilBERT SST-2 + MobileBERT MNLI",
          success: true,
          isAiGenerated: true,
          latencyMs: Math.round(performance.now() - t0),
          outputText: summary,
        };
      } catch (err) {
        return {
          requestedTarget: "transformers",
          providerKey: "transformers",
          modelName: "Transformers.js ONNX",
          success: false,
          isAiGenerated: false,
          latencyMs: Math.round(performance.now() - t0),
          outputText: "",
          errorMessage: err instanceof Error ? err.message : "Transformers.js classification failed.",
        };
      }
    }

    const basicOut = runBasicChatFallback(cleanPrompt);
    return {
      requestedTarget: "basic",
      providerKey: "basic",
      modelName: "KindBean Smart Rules (Non-AI)",
      success: true,
      isAiGenerated: false,
      latencyMs: Math.round(performance.now() - t0),
      outputText: basicOut,
    };
  }

  private async runGeminiJson<T>(
    feature: GeminiFeatureId,
    systemInstruction: string,
    prompt: string,
    t0: number
  ): Promise<{ parsed: T | null; failureMessage: string | null }> {
    if (!this.gemini.isReady()) {
      const reason = this.formatGeminiUnavailableReason();
      return { parsed: null, failureMessage: reason.message };
    }
    try {
      const res = await this.gemini.generate({
        feature,
        systemInstruction,
        messages: [{ role: "user", content: prompt }],
        jsonMode: true,
      });
      const parsed = KindSafetyEngine.extractJson<T>(res.text);
      this.notify();
      if (!parsed) {
        void emitTelemetry({
          category: "ai_failure",
          feature,
          provider: "gemini",
          latencyMs: performance.now() - t0,
          success: false,
          errorCategory: "unexpected_response",
        });
        return {
          parsed: null,
          failureMessage: "Gemini returned an unexpected format; switched to backup.",
        };
      }
      return { parsed, failureMessage: null };
    } catch (err) {
      const msg =
        err instanceof GeminiProviderError
          ? err.message
          : err instanceof Error
          ? err.message
          : "Gemini API is unavailable.";
      this.notify();
      return { parsed: null, failureMessage: msg };
    }
  }

  async classifySentiment(
    text: string
  ): Promise<{ label: string; score: number; modeUsed: string } | null> {
    if (!this.transformers.isReady()) return null;
    const t0 = performance.now();
    try {
      const res = await this.transformers.classifySentiment(text);
      if (res) {
        void emitTelemetry({
          category: "ai_request",
          feature: "classification",
          provider: "transformers",
          latencyMs: performance.now() - t0,
          success: true,
        });
        return { ...res, modeUsed: "Transformers.js Local" };
      }
      return null;
    } catch {
      return null;
    }
  }

  async analyseMessage(
    message: string,
    contextText = ""
  ): Promise<UnifiedKindScanOutput> {
    if (!message.trim()) {
      return {
        category: "Input Needed",
        explanation: "Please enter a short message to analyse.",
        uncertainty: "No message text was provided.",
        suggestedResponse: "Type or paste a message first.",
        learningTakeaway: "KindScan examines tone when text is provided.",
        providerKey: "basic",
        modeUsed: "Input Validation",
        isBasicFallback: true,
      };
    }

    const safety = KindSafetyEngine.evaluateInput(message);
    if (!safety.allowedToGenerate) {
      void emitTelemetry({
        category: safety.flagCategory ?? "potentially_harmful_flag",
        feature: "kindscan",
        provider: "safety-engine",
        success: true,
      });
      return {
        category: "Potentially Concerning Language",
        explanation: safety.supportMessage ?? "Please reach out to a trusted adult.",
        uncertainty: "Automated checks cannot evaluate your full real-life situation.",
        suggestedResponse: "Take a pause and talk with a parent, teacher, or school counsellor.",
        learningTakeaway: "You never have to handle difficult situations alone.",
        providerKey: "safety",
        modeUsed: "KindSafety Engine",
        isBasicFallback: true,
        adultSupportBanner: {
          heading: safety.supportHeading ?? "Trusted adult support recommended",
          message: safety.supportMessage ?? "",
          resources: safety.supportResources ?? [],
        },
      };
    }

    const t0 = performance.now();
    const order = this.getEffectiveProviderOrder("classification");
    let geminiReason: string | null = null;

    // 1. Primary AI: Google Gemini (unless user explicitly prioritized WebLLM or Transformers or Basic)
    if (
      order.tryGemini &&
      this.preferredProvider !== "webllm" &&
      this.preferredProvider !== "transformers"
    ) {
      const prompt = [
        "Examine this message carefully:",
        KindSafetyEngine.wrapQuotedData("user_message", message),
        KindSafetyEngine.wrapQuotedData("user_context", contextText || "No context provided"),
      ].join("\n\n");

      const { parsed, failureMessage } = await this.runGeminiJson<{
        category?: string;
        explanation?: string;
        uncertainty?: string;
        suggestedResponse?: string;
        learningTakeaway?: string;
      }>("kindscan", KINDSCAN_SYSTEM_PROMPT, prompt, t0);

      if (parsed?.category && parsed?.explanation) {
        this.lastRouterNotice = null;
        this.notify();
        return {
          category: parsed.category,
          explanation: KindSafetyEngine.filterOutput(parsed.explanation).text,
          uncertainty:
            parsed.uncertainty ??
            "I'm not certain. More context may be needed to understand how this message was meant.",
          suggestedResponse: KindSafetyEngine.filterOutput(
            parsed.suggestedResponse ?? "Could we talk about what you meant so there's no confusion?"
          ).text,
          learningTakeaway: KindSafetyEngine.filterOutput(
            parsed.learningTakeaway ??
              "Tone in short text messages is easy to misread without voice or body language."
          ).text,
          providerKey: "gemini",
          modeUsed: "Google Gemini (Primary)",
          isBasicFallback: false,
        };
      }
      geminiReason = failureMessage;
    }

    // 2. Transformers.js lightweight local ML backup (for sentiment & tone classification)
    let sentimentSignal: string | undefined;
    let zeroShotHint: string | undefined;
    if (order.tryTransformers && this.transformers.isReady()) {
      const [sent, zero] = await Promise.all([
        this.transformers.classifySentiment(message),
        this.transformers.classifyLabels(message, [
          "supportive kindness",
          "everyday neutral message",
          "friendly teasing or joking",
          "exclusion or unkindness",
          "insult or harassment",
        ]),
      ]);
      if (sent) {
        sentimentSignal = `${sent.label} (${Math.round(sent.score * 100)}% model score — sentiment alone does not prove bullying)`;
      }
      if (zero) {
        zeroShotHint = `${zero.topLabel} (${Math.round(zero.topScore * 100)}% match)`;
        if (zero.topScore < 0.55) {
          void emitTelemetry({
            category: "uncertain_classification",
            provider: "transformers",
            success: true,
          });
        }
      }
    }

    // 3. WebLLM local generative backup (if preferred or ready when Gemini unavailable)
    let webllmReason: string | null = null;
    if (order.tryWebLLM && this.webllm.isReady() && this.preferredProvider !== "transformers") {
      const prompt = [
        "Examine this message carefully:",
        KindSafetyEngine.wrapQuotedData("user_message", message),
        KindSafetyEngine.wrapQuotedData("user_context", contextText || "No context provided"),
        sentimentSignal ? `Classifier note (do not treat as bullying proof): ${sentimentSignal}` : "",
        zeroShotHint ? `Zero-shot tone signal: ${zeroShotHint}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      try {
        const gen = await this.webllm.generate({
          systemInstruction: KINDSCAN_SYSTEM_PROMPT,
          messages: [{ role: "user", content: prompt }],
          maxTokens: 480,
          temperature: 0.35,
        });
        const parsed = KindSafetyEngine.extractJson<{
          category?: string;
          explanation?: string;
          uncertainty?: string;
          suggestedResponse?: string;
          learningTakeaway?: string;
        }>(gen.text);

        void emitTelemetry({
          category: "ai_request",
          feature: "kindscan",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: Boolean(parsed),
          fallbackUsed: Boolean(geminiReason),
        });

        if (parsed?.category && parsed?.explanation) {
          const notice = this.buildFallbackExplanation(geminiReason, "webllm", true);
          this.lastRouterNotice = notice ?? null;
          this.notify();
          return {
            category: parsed.category,
            explanation: KindSafetyEngine.filterOutput(parsed.explanation).text,
            uncertainty:
              parsed.uncertainty ??
              "I'm not certain. More context may be needed to understand how this message was meant.",
            suggestedResponse: KindSafetyEngine.filterOutput(
              parsed.suggestedResponse ?? "Could we talk about what you meant so there's no confusion?"
            ).text,
            learningTakeaway: KindSafetyEngine.filterOutput(
              parsed.learningTakeaway ??
                "Tone in short text messages is easy to misread without voice or body language."
            ).text,
            sentimentSignal,
            zeroShotHint,
            providerKey: "webllm",
            modeUsed: `WebLLM Local AI (${this.webllm.getState().selectedModel.displayName})`,
            fallbackNotice: notice,
            isBasicFallback: false,
          };
        }
        webllmReason = "WebLLM returned an incomplete JSON structure.";
      } catch (err) {
        webllmReason = err instanceof Error ? err.message : "WebLLM KindScan failed.";
        void emitTelemetry({
          category: "ai_failure",
          feature: "kindscan",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: false,
          errorCategory: "inference_error",
          errorMessage: webllmReason,
        });
      }
    }

    // If preferredProvider was webllm (or transformers unloaded) and autoSwitchEnabled is ON, try Gemini
    if (
      order.tryGemini &&
      (this.preferredProvider === "webllm" ||
        (this.preferredProvider === "transformers" && !sentimentSignal && !zeroShotHint))
    ) {
      const prompt = [
        "Examine this message carefully:",
        KindSafetyEngine.wrapQuotedData("user_message", message),
        KindSafetyEngine.wrapQuotedData("user_context", contextText || "No context provided"),
      ].join("\n\n");
      const { parsed, failureMessage } = await this.runGeminiJson<{
        category?: string;
        explanation?: string;
        uncertainty?: string;
        suggestedResponse?: string;
        learningTakeaway?: string;
      }>("kindscan", KINDSCAN_SYSTEM_PROMPT, prompt, t0);
      if (parsed?.category && parsed?.explanation) {
        return {
          category: parsed.category,
          explanation: KindSafetyEngine.filterOutput(parsed.explanation).text,
          uncertainty: parsed.uncertainty ?? "I'm not certain. More context may be needed.",
          suggestedResponse: KindSafetyEngine.filterOutput(
            parsed.suggestedResponse ?? "Could we talk about what you meant?"
          ).text,
          learningTakeaway: KindSafetyEngine.filterOutput(
            parsed.learningTakeaway ?? "Short messages are easy to misread without voice tone."
          ).text,
          providerKey: "gemini",
          modeUsed: "Google Gemini (Fallback)",
          fallbackNotice:
            this.preferredProvider === "transformers"
              ? "Transformers.js is not loaded yet — switched to Google Gemini."
              : "WebLLM is not loaded yet — switched to Google Gemini.",
          isBasicFallback: false,
        };
      }
      geminiReason = failureMessage;
    }

    // 4. Transformers.js + Smart Rules OR Built-in Non-AI Smart Rules
    const fallback = runBasicKindScan(message, contextText);
    const hasTransformers = Boolean(sentimentSignal || zeroShotHint);
    const chosen: ActiveProviderKey = hasTransformers ? "transformers" : "basic";
    const notice = this.buildFallbackExplanation(geminiReason, chosen, false, webllmReason);
    this.lastRouterNotice = notice ?? null;
    this.notify();

    void emitTelemetry({
      category: "ai_request",
      feature: "kindscan",
      provider: chosen,
      latencyMs: performance.now() - t0,
      success: true,
      fallbackUsed: Boolean(geminiReason),
    });

    return {
      category: zeroShotHint?.includes("insult")
        ? "Potential Harassment or Bullying"
        : zeroShotHint?.includes("exclusion")
        ? "Exclusion / Unkind"
        : fallback.category,
      explanation: fallback.explanation,
      uncertainty: "I'm not certain. More context may be needed.",
      suggestedResponse: fallback.respectfulAlternative,
      learningTakeaway:
        "Pause before reacting to short messages—checking context helps avoid misunderstandings.",
      sentimentSignal,
      zeroShotHint,
      providerKey: chosen,
      modeUsed: hasTransformers ? "Transformers.js + Smart Rules" : "Built-in Non-AI Helper",
      fallbackNotice: notice,
      isBasicFallback: !hasTransformers,
    };
  }

  async verifyAndCorrectMessage(message: string): Promise<UnifiedVerifyAndEarnOutput> {
    const safety = KindSafetyEngine.evaluateInput(message);
    if (!safety.allowedToGenerate) {
      void emitTelemetry({
        category: safety.flagCategory ?? "potentially_harmful_flag",
        feature: "verify_and_earn",
        provider: "safety-engine",
        success: true,
      });
      return {
        isPositive: false,
        toneLabel: "Needs Safety Support",
        explanation: safety.supportMessage ?? "Please reach out to a trusted adult.",
        correctedSentence:
          "I'm having a really tough time right now and would like to talk with a trusted adult.",
        tip: "You never have to handle difficult situations alone.",
        providerKey: "safety",
        modeUsed: "KindSafety Engine",
        isBasicFallback: true,
        adultSupportBanner: {
          heading: safety.supportHeading ?? "Trusted adult support recommended",
          message: safety.supportMessage ?? "",
          resources: safety.supportResources ?? [],
        },
      };
    }

    const t0 = performance.now();
    const order = this.getEffectiveProviderOrder("classification");
    const baselineNoAi = runBasicVerifyAndEarn(message, null);
    let geminiReason: string | null = null;

    // 1. Primary AI: Google Gemini
    if (
      order.tryGemini &&
      this.preferredProvider !== "webllm" &&
      this.preferredProvider !== "transformers"
    ) {
      const prompt = [
        "Verify whether this student sentence is positive/kind or negative/unkind, and correct it if negative:",
        KindSafetyEngine.wrapQuotedData("user_message", message),
      ].join("\n\n");

      const { parsed, failureMessage } = await this.runGeminiJson<{
        isPositive?: boolean;
        explanation?: string;
        correctedSentence?: string | null;
        tip?: string;
      }>("verify_and_earn", VERIFY_AND_EARN_SYSTEM_PROMPT, prompt, t0);

      if (typeof parsed?.isPositive === "boolean" && parsed?.explanation) {
        const finalPositive = baselineNoAi.triggeredTerms.length > 0 ? false : parsed.isPositive;
        const correctedClean = this.pickCleanCorrectedSentence(
          message,
          parsed.correctedSentence,
          baselineNoAi.correctedSentence,
          baselineNoAi.triggeredTerms
        );

        this.lastRouterNotice = null;
        this.notify();
        return {
          isPositive: finalPositive,
          toneLabel: finalPositive ? "Positive & Kind" : "Negative / Unkind",
          explanation: KindSafetyEngine.filterOutput(
            finalPositive || parsed.isPositive === false
              ? parsed.explanation
              : baselineNoAi.explanation
          ).text,
          correctedSentence: finalPositive
            ? null
            : KindSafetyEngine.filterOutput(correctedClean).text,
          tip: KindSafetyEngine.filterOutput(parsed.tip ?? baselineNoAi.tip).text,
          providerKey: "gemini",
          modeUsed: "Google Gemini (Primary)",
          isBasicFallback: false,
        };
      }
      geminiReason = failureMessage;
    }

    // 2. Transformers.js lightweight sentiment backup (classification task)
    let sentiment: { label: string; score: number } | null = null;
    let sentimentSignal: string | undefined;
    if (order.tryTransformers && this.transformers.isReady()) {
      sentiment = await this.transformers.classifySentiment(message);
      if (sentiment) {
        sentimentSignal = `${sentiment.label} (${Math.round(sentiment.score * 100)}% local score)`;
      }
    }

    const baseline = runBasicVerifyAndEarn(message, sentiment);

    // 3. WebLLM local generative backup (if preferred or ready)
    let webllmReason: string | null = null;
    if (order.tryWebLLM && this.webllm.isReady() && this.preferredProvider !== "transformers") {
      const prompt = [
        "Verify whether this student sentence is positive/kind or negative/unkind, and correct it if negative:",
        KindSafetyEngine.wrapQuotedData("user_message", message),
        sentimentSignal ? `Local sentiment hint: ${sentimentSignal}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      try {
        const gen = await this.webllm.generate({
          systemInstruction: VERIFY_AND_EARN_SYSTEM_PROMPT,
          messages: [{ role: "user", content: prompt }],
          maxTokens: 380,
          temperature: 0.35,
        });
        const parsed = KindSafetyEngine.extractJson<{
          isPositive?: boolean;
          explanation?: string;
          correctedSentence?: string | null;
          tip?: string;
        }>(gen.text);

        void emitTelemetry({
          category: "ai_request",
          feature: "verify_and_earn",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: Boolean(parsed),
          fallbackUsed: Boolean(geminiReason),
        });

        if (typeof parsed?.isPositive === "boolean" && parsed?.explanation) {
          const finalPositive = baseline.triggeredTerms.length > 0 ? false : parsed.isPositive;
          const correctedClean = this.pickCleanCorrectedSentence(
            message,
            parsed.correctedSentence,
            baseline.correctedSentence,
            baseline.triggeredTerms
          );

          const notice = this.buildFallbackExplanation(geminiReason, "webllm", true);
          this.lastRouterNotice = notice ?? null;
          this.notify();

          return {
            isPositive: finalPositive,
            toneLabel: finalPositive ? "Positive & Kind" : "Negative / Unkind",
            explanation: KindSafetyEngine.filterOutput(
              finalPositive || parsed.isPositive === false
                ? parsed.explanation
                : baseline.explanation
            ).text,
            correctedSentence: finalPositive
              ? null
              : KindSafetyEngine.filterOutput(correctedClean).text,
            tip: KindSafetyEngine.filterOutput(parsed.tip ?? baseline.tip).text,
            sentimentSignal,
            providerKey: "webllm",
            modeUsed: `WebLLM Local AI (${this.webllm.getState().selectedModel.displayName})`,
            fallbackNotice: notice,
            isBasicFallback: false,
          };
        }
        webllmReason = "WebLLM returned an incomplete JSON structure.";
      } catch (err) {
        webllmReason = err instanceof Error ? err.message : "Verify & Earn WebLLM failed.";
        void emitTelemetry({
          category: "ai_failure",
          feature: "verify_and_earn",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: false,
          errorCategory: "inference_error",
          errorMessage: webllmReason,
        });
      }
    }

    // If preferredProvider was webllm (or transformers unloaded) with autoSwitchEnabled ON, try Gemini
    if (
      order.tryGemini &&
      (this.preferredProvider === "webllm" ||
        (this.preferredProvider === "transformers" && !sentimentSignal))
    ) {
      const prompt = [
        "Verify whether this student sentence is positive/kind or negative/unkind, and correct it if negative:",
        KindSafetyEngine.wrapQuotedData("user_message", message),
      ].join("\n\n");

      const { parsed, failureMessage } = await this.runGeminiJson<{
        isPositive?: boolean;
        explanation?: string;
        correctedSentence?: string | null;
        tip?: string;
      }>("verify_and_earn", VERIFY_AND_EARN_SYSTEM_PROMPT, prompt, t0);

      if (typeof parsed?.isPositive === "boolean" && parsed?.explanation) {
        const finalPositive = baselineNoAi.triggeredTerms.length > 0 ? false : parsed.isPositive;
        const correctedClean = this.pickCleanCorrectedSentence(
          message,
          parsed.correctedSentence,
          baselineNoAi.correctedSentence,
          baselineNoAi.triggeredTerms
        );

        const notice =
          this.preferredProvider === "transformers"
            ? "Transformers.js is not loaded yet — switched to Google Gemini."
            : "WebLLM is not loaded yet — switched to Google Gemini.";
        this.lastRouterNotice = notice;
        this.notify();

        return {
          isPositive: finalPositive,
          toneLabel: finalPositive ? "Positive & Kind" : "Negative / Unkind",
          explanation: KindSafetyEngine.filterOutput(
            finalPositive || parsed.isPositive === false
              ? parsed.explanation
              : baselineNoAi.explanation
          ).text,
          correctedSentence: finalPositive
            ? null
            : KindSafetyEngine.filterOutput(correctedClean).text,
          tip: KindSafetyEngine.filterOutput(parsed.tip ?? baselineNoAi.tip).text,
          providerKey: "gemini",
          modeUsed: "Google Gemini (Fallback)",
          fallbackNotice: notice,
          isBasicFallback: false,
        };
      }
      geminiReason = failureMessage;
    }

    const chosen: ActiveProviderKey = sentimentSignal ? "transformers" : "basic";
    const notice = this.buildFallbackExplanation(geminiReason, chosen, false, webllmReason);
    this.lastRouterNotice = notice ?? null;
    this.notify();

    void emitTelemetry({
      category: "ai_request",
      feature: "verify_and_earn",
      provider: chosen,
      latencyMs: performance.now() - t0,
      success: true,
      fallbackUsed: Boolean(geminiReason),
    });

    return {
      isPositive: baseline.isPositive,
      toneLabel: baseline.toneLabel,
      explanation: baseline.explanation,
      correctedSentence: baseline.correctedSentence,
      tip: baseline.tip,
      sentimentSignal,
      providerKey: chosen,
      modeUsed: sentimentSignal ? "Transformers.js + Smart Rules" : "Built-in Non-AI Smart Rules",
      fallbackNotice: notice,
      isBasicFallback: !sentimentSignal,
    };
  }

  async rewriteMessage(draft: string): Promise<UnifiedRewriteOutput> {
    if (!draft.trim()) {
      return {
        originalText: draft,
        friendly: "Please enter a sentence or message first.",
        respectful: "Type or paste a sentence before clicking Transform.",
        professional: "No sentence was entered yet.",
        explanation: "Kindness Transformation Lab needs a sentence to transform.",
        providerKey: "basic",
        modeUsed: "Smart Rules",
        isBasicFallback: true,
      };
    }

    const safety = KindSafetyEngine.evaluateInput(draft);
    if (!safety.allowedToGenerate) {
      return {
        originalText: draft,
        friendly: "Please pause before sending this message.",
        respectful: safety.supportMessage ?? "Talk with a trusted adult if something feels unsafe.",
        professional: "KindBean cannot rewrite harmful or unsafe drafts.",
        explanation: "Safety checks paused rewriting for this input.",
        providerKey: "safety",
        modeUsed: "KindSafety Engine",
        isBasicFallback: true,
      };
    }

    const t0 = performance.now();

    // 1. Optional supporting analysis via Transformers.js (sentiment & tone ONLY — never generation)
    let supportingAnalysis: string | undefined;
    if (this.preferredProvider !== "basic" && this.transformers.isReady()) {
      try {
        const [sentiment, tone] = await Promise.all([
          this.transformers.classifySentiment(draft),
          this.transformers.classifyLabels(draft, [
            "warm gratitude or encouragement",
            "calm or respectful disagreement",
            "polite personal boundary request",
            "honest personal frustration",
            "harsh personal insult or blame",
            "social rejection or exclusion",
          ]),
        ]);
        const parts: string[] = [];
        if (sentiment) {
          parts.push(`${sentiment.label} sentiment (${Math.round(sentiment.score * 100)}%)`);
        }
        if (tone) {
          parts.push(`${tone.topLabel} (${Math.round(tone.topScore * 100)}%)`);
        }
        if (parts.length > 0) {
          supportingAnalysis = parts.join(" · ");
          void emitTelemetry({
            category: "ai_request",
            feature: "kindness_lab_analysis",
            provider: "transformers",
            latencyMs: performance.now() - t0,
            success: true,
          });
        }
      } catch {
        // Non-fatal: continue cleanly without Transformers.js analysis
      }
    }

    // 2. Primary Generation Engine: WebLLM (local browser AI; Gemini is NOT used in Kindness Lab)
    const webllmAllowed =
      this.preferredProvider !== "basic" &&
      !(this.preferredProvider === "transformers" && !this.autoSwitchEnabled);

    if (webllmAllowed && !this.webllm.isReady()) {
      await this.waitBrieflyForWebLLMIfActive(5000);
    }
    const wState = this.webllm.getState();

    let webllmFailureNotice: string | null = null;

    if (webllmAllowed && this.webllm.isReady()) {
      const prompt = [
        "Carefully understand the specific situation, target, and emotion in the draft below.",
        "Preserve the user's real meaning, positive tone, respectful disagreement, or personal boundary while crafting three genuinely distinct Friendly, Respectful, and Teacher/Team options.",
        supportingAnalysis
          ? KindSafetyEngine.wrapQuotedData("tone_analysis", supportingAnalysis)
          : "",
        KindSafetyEngine.wrapQuotedData("user_draft", draft.slice(0, 2000)),
      ]
        .filter(Boolean)
        .join("\n\n");

      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      try {
        // Reset single-shot conversation history so previous inputs never affect new transformations
        await this.webllm.resetConversation().catch(() => {});

        const gen = await Promise.race([
          this.webllm.generate({
            systemInstruction: KINDNESS_LAB_SYSTEM_PROMPT,
            messages: [{ role: "user", content: prompt }],
            maxTokens: 480,
            temperature: 0.45,
          }),
          new Promise<never>((_, reject) => {
            timeoutId = setTimeout(() => {
              this.webllm.stopGeneration();
              reject(new Error("WebLLM generation timed out after 25 seconds."));
            }, 25_000);
          }),
        ]);

        const parsed = KindSafetyEngine.extractJson<{
          friendly?: string;
          respectful?: string;
          professional?: string;
          explanation?: string;
          alreadyConstructive?: boolean;
        }>(gen.text);

        const validWebLLM = Boolean(
          parsed?.friendly?.trim() &&
            parsed?.respectful?.trim() &&
            parsed?.professional?.trim()
        );

        void emitTelemetry({
          category: validWebLLM ? "ai_request" : "ai_failure",
          feature: "kindness_lab",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: validWebLLM,
          ...(validWebLLM ? {} : { errorCategory: "unexpected_response" }),
        });

        if (validWebLLM && parsed) {
          this.lastRouterNotice = null;
          this.notify();
          return {
            originalText: draft.trim(),
            friendly: KindSafetyEngine.filterOutput(parsed.friendly!.trim()).text,
            respectful: KindSafetyEngine.filterOutput(parsed.respectful!.trim()).text,
            professional: KindSafetyEngine.filterOutput(parsed.professional!.trim()).text,
            explanation: KindSafetyEngine.filterOutput(
              parsed.explanation?.trim() ||
                "These versions keep your core meaning while communicating with empathy and respect."
            ).text,
            providerKey: "webllm",
            modeUsed: "WebLLM — Local AI generation",
            supportingAnalysis,
            alreadyConstructive: Boolean(parsed.alreadyConstructive),
            isBasicFallback: false,
          };
        }

        webllmFailureNotice =
          "WebLLM returned an incomplete response format. Showing Smart Rules fallback instead.";
      } catch (err) {
        const msg = err instanceof Error ? err.message : "WebLLM generation failed.";
        webllmFailureNotice = `${msg} Showing Smart Rules fallback instead.`;
        void emitTelemetry({
          category: "ai_failure",
          feature: "kindness_lab",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: false,
          errorCategory: "inference_error",
          errorMessage: msg,
        });
      } finally {
        if (timeoutId !== null) clearTimeout(timeoutId);
      }
    } else if (this.preferredProvider === "basic") {
      webllmFailureNotice =
        "Basic Mode is selected manually — showing Smart Rules fallback without running WebLLM.";
    } else if (this.preferredProvider === "transformers" && !this.autoSwitchEnabled) {
      webllmFailureNotice =
        "Transformers.js provides tone/sentiment analysis only (not sentence rewriting). Load WebLLM and enable Auto-Switch in AI Control Centre for local AI generation — showing Smart Rules fallback.";
    } else if (wState.status === "LOADING") {
      webllmFailureNotice = `WebLLM is still loading (${wState.progress}%). Wait for loading to complete in AI Control Centre for local AI generation — showing Smart Rules fallback for now.`;
    } else if (wState.status === "UNAVAILABLE") {
      webllmFailureNotice = `WebLLM is unsupported on this browser (${wState.error ?? "WebGPU is unavailable"}). Check compatibility in AI Control Centre — showing Smart Rules fallback.`;
    } else if (wState.status === "ERROR") {
      webllmFailureNotice = `WebLLM model loading failed (${wState.error ?? "check browser storage or GPU memory"}). Open AI Control Centre to retry or choose a smaller model — showing Smart Rules fallback.`;
    } else {
      webllmFailureNotice =
        "WebLLM local model is not loaded yet. Load a local model through AI Control Centre for WebLLM generation — showing Smart Rules fallback for now.";
    }

    // 3. Last-resort fallback: Honest Context-Aware Smart Rules (never pretend AI generated it)
    const basic = runBasicKindnessRewrite(draft, { supportingAnalysis });
    this.lastRouterNotice = webllmFailureNotice;
    this.notify();

    void emitTelemetry({
      category: "ai_request",
      feature: "kindness_lab",
      provider: "basic",
      latencyMs: performance.now() - t0,
      success: true,
      fallbackUsed: true,
    });

    return {
      originalText: basic.originalText,
      friendly: basic.friendly,
      respectful: basic.respectful,
      professional: basic.professional,
      explanation: basic.explanation,
      providerKey: "basic",
      modeUsed: "Smart Rules — Basic fallback response",
      supportingAnalysis,
      alreadyConstructive: basic.alreadyConstructive,
      fallbackNotice: webllmFailureNotice,
      isBasicFallback: true,
    };
  }

  async generateEmpathyResponse(options: {
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    secretMode?: boolean;
    systemInstructionOverride?: string;
    onToken?: (partialText: string) => void;
  }): Promise<{
    text: string;
    providerKey: ActiveProviderKey;
    modeUsed: string;
    fallbackNotice?: string;
    isBasicFallback: boolean;
    stoppedEarly: boolean;
    adultSupportBanner?: { heading: string; message: string; resources: string[] };
  }> {
    const latest = [...options.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const feature: GeminiFeatureId = options.secretMode ? "secret_friends" : "empathybot";

    if (!latest.trim()) {
      return {
        text: "Please enter a short message so EmpathyBot can respond thoughtfully.",
        providerKey: "basic",
        modeUsed: "Input Validation",
        isBasicFallback: true,
        stoppedEarly: false,
      };
    }

    const priorHistory = options.messages.slice(0, -1);
    const safetyContext = KindSafetyEngine.evaluateEmpathyInput(latest, priorHistory);
    if (safetyContext.requiresImmediateSafetyBlock) {
      void emitTelemetry({
        category: safetyContext.flagCategory ?? "potentially_harmful_flag",
        feature,
        provider: "safety-engine",
        success: true,
      });
      return {
        text: [
          safetyContext.supportHeading ?? "Immediate safety comes first",
          safetyContext.supportMessage ?? "",
          ...(safetyContext.supportResources ?? []).map((r) => `• ${r}`),
        ].join("\n\n"),
        providerKey: "safety",
        modeUsed: "KindSafety Engine (Urgent Guidance)",
        isBasicFallback: true,
        stoppedEarly: false,
        adultSupportBanner: {
          heading: safetyContext.supportHeading ?? "Immediate safety comes first",
          message: safetyContext.supportMessage ?? "",
          resources: safetyContext.supportResources ?? [],
        },
      };
    }

    if (safetyContext.flagCategory) {
      void emitTelemetry({
        category: safetyContext.flagCategory,
        feature,
        provider: "safety-engine",
        success: true,
      });
    }

    const baseSysPrompt =
      options.systemInstructionOverride ??
      (options.secretMode ? SECRET_FRIENDS_SYSTEM_PROMPT : EMPATHYBOT_SYSTEM_PROMPT);
    const sysPrompt = `${baseSysPrompt}\n\n[Current Conversation Calibration]\n${safetyContext.contextHintForModel}`;

    const t0 = performance.now();
    const order = this.getEffectiveProviderOrder("generation");
    let geminiReason: string | null = null;

    // 1. Primary AI: Google Gemini
    if (order.tryGemini && this.preferredProvider !== "webllm") {
      if (this.gemini.isReady()) {
        try {
          const res = await this.gemini.generate({
            feature,
            systemInstruction: sysPrompt,
            messages: options.messages,
            onToken: options.onToken,
          });
          this.lastRouterNotice = null;
          this.notify();
          const checked = KindSafetyEngine.filterOutput(res.text);
          return {
            text: checked.text,
            providerKey: "gemini",
            modeUsed: "Google Gemini (Primary)",
            isBasicFallback: false,
            stoppedEarly: res.stoppedEarly,
          };
        } catch (err) {
          geminiReason =
            err instanceof GeminiProviderError
              ? err.message
              : err instanceof Error
              ? err.message
              : "Gemini API is unavailable.";
          this.notify();
        }
      } else {
        geminiReason = this.formatGeminiUnavailableReason().message;
      }
    }

    // 2. Advanced Local AI Backup: WebLLM (never Transformers.js for chat!)
    let webllmReason: string | null = null;
    if (order.tryWebLLM && !this.webllm.isReady()) {
      await this.waitBrieflyForWebLLMIfActive(6000);
    }
    if (order.tryWebLLM && this.webllm.isReady()) {
      try {
        const res = await this.webllm.generate({
          systemInstruction: sysPrompt,
          messages: options.messages,
          onToken: options.onToken,
        });
        void emitTelemetry({
          category: "ai_request",
          feature,
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: true,
          fallbackUsed: Boolean(geminiReason),
        });
        const checked = KindSafetyEngine.filterOutput(res.text);
        const notice = this.buildFallbackExplanation(geminiReason, "webllm", true);
        this.lastRouterNotice = notice ?? null;
        this.notify();
        return {
          text: checked.text,
          providerKey: "webllm",
          modeUsed: `WebLLM Local AI (${this.webllm.getState().selectedModel.displayName})`,
          fallbackNotice: notice,
          isBasicFallback: false,
          stoppedEarly: res.stoppedEarly,
        };
      } catch (err) {
        webllmReason =
          err instanceof Error ? err.message : "WebLLM empathy chat failed during generation.";
        this.lastError = webllmReason;
        this.notify();
        void emitTelemetry({
          category: "ai_failure",
          feature,
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: false,
          errorCategory: "inference_error",
          errorMessage: webllmReason,
        });
      }
    }

    // If preferred WebLLM wasn't ready (or failed) and autoSwitch is on, try Gemini
    if (order.tryGemini && this.preferredProvider === "webllm") {
      if (this.gemini.isReady()) {
        try {
          const res = await this.gemini.generate({
            feature,
            systemInstruction: sysPrompt,
            messages: options.messages,
            onToken: options.onToken,
          });
          const checked = KindSafetyEngine.filterOutput(res.text);
          return {
            text: checked.text,
            providerKey: "gemini",
            modeUsed: `Google Gemini (${this.gemini.getState().modelName})`,
            fallbackNotice: webllmReason
              ? `WebLLM failed (${webllmReason}) — switched automatically to Google Gemini.`
              : "WebLLM is not loaded yet — switched automatically to Google Gemini.",
            isBasicFallback: false,
            stoppedEarly: res.stoppedEarly,
          };
        } catch (err) {
          geminiReason = err instanceof Error ? err.message : "Gemini API is unavailable.";
        }
      } else {
        geminiReason = this.formatGeminiUnavailableReason().message;
      }
    }

    // 3. Honest Built-in Non-AI Guide (Smart Rules)
    const basicText = runBasicChatFallback(latest, options.messages);
    options.onToken?.(basicText);
    const notice =
      this.preferredProvider === "transformers" && !this.autoSwitchEnabled
        ? "Transformers.js is for classification, not generative conversation. Showing Built-in Non-AI Guidance."
        : this.buildFallbackExplanation(geminiReason, "basic", true, webllmReason);
    this.lastRouterNotice = notice ?? null;
    this.notify();

    void emitTelemetry({
      category: "ai_request",
      feature,
      provider: "basic",
      latencyMs: performance.now() - t0,
      success: true,
      fallbackUsed: Boolean(geminiReason || webllmReason),
    });

    return {
      text: basicText,
      providerKey: "basic",
      modeUsed: "Built-in Non-AI Guidance (Smart Rules)",
      fallbackNotice: notice,
      isBasicFallback: true,
      stoppedEarly: false,
    };
  }

  async analyseClaim(claim: string): Promise<UnifiedTruthCheckOutput> {
    const trimmed = claim.trim();
    const nowIso = new Date().toISOString();

    if (!trimmed) {
      return {
        verdict: "UNVERIFIED",
        verdictSummary: "No statement was entered.",
        claimCategory: "Input Needed",
        searchQueryUsed: "",
        whatSourcesSay: "No external sources queried.",
        analysisConclusion: "Enter a statement, headline, or claim so TruthCheck can search trustworthy sources.",
        conflictingSourcesNote: null,
        availableEvidence: "No statement was entered.",
        missingEvidence: ["Enter a statement or claim to evaluate."],
        uncertainty: "Cannot evaluate an empty claim.",
        explanation: "Type or paste a claim first so TruthCheck can check real web evidence.",
        sources: [],
        independentSourceCount: 0,
        providerStatuses: [],
        checkedAt: nowIso,
        providerKey: "basic",
        modeUsed: "Input Validation",
        isBasicFallback: true,
      };
    }

    const safety = KindSafetyEngine.evaluateInput(trimmed);
    if (!safety.allowedToGenerate) {
      return {
        verdict: "UNVERIFIED",
        verdictSummary: "TruthCheck paused checking this input for safety.",
        claimCategory: "Paused by Safety Check",
        searchQueryUsed: "",
        whatSourcesSay: "No external sources queried.",
        analysisConclusion: safety.supportMessage ?? "Please talk to a trusted adult.",
        conflictingSourcesNote: null,
        availableEvidence: "None evaluated.",
        missingEvidence: ["Safety review required."],
        uncertainty: safety.supportMessage ?? "Please talk to a trusted adult.",
        explanation: "KindBean paused checking this input for safety.",
        sources: [],
        independentSourceCount: 0,
        providerStatuses: [],
        checkedAt: nowIso,
        providerKey: "safety",
        modeUsed: "KindSafety Engine",
        isBasicFallback: true,
      };
    }

    const t0 = performance.now();

    try {
      const response = await fetch("/api/truthcheck/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claim: trimmed }),
        signal: AbortSignal.timeout(15_000),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        verdict?: TruthCheckVerdict;
        verdictSummary?: string;
        claimCategory?: string;
        searchQueryUsed?: string;
        claimBreakdown?: TruthCheckClaimBreakdownItem[];
        whatSourcesSay?: string;
        analysisConclusion?: string;
        conflictingSourcesNote?: string | null;
        missingEvidence?: string[];
        uncertainty?: string;
        confidence?: TruthCheckConfidence;
        knowledgeLimitations?: TruthCheckKnowledgeLimitations;
        sources?: TruthCheckSourceItem[];
        independentSourceCount?: number;
        providerStatuses?: TruthCheckProviderStatus[];
        checkedAt?: string;
        expiresAt?: string;
        cacheHit?: boolean;
        isTimeSensitive?: boolean;
        searchServiceUnavailable?: boolean;
      };

      if (!response.ok || !payload.verdict) {
        throw new Error(payload.error || `Search verification returned HTTP ${response.status}.`);
      }

      const sources = Array.isArray(payload.sources) ? payload.sources : [];
      const providerStatuses = Array.isArray(payload.providerStatuses)
        ? payload.providerStatuses
        : [];

      const quotaWarning = providerStatuses.find((p) => p.status === "quota_exceeded");
      const fallbackNotice = payload.searchServiceUnavailable
        ? "External search providers could not be reached right now. No sources were invented; verdict remains Insufficient Information."
        : quotaWarning
        ? `${quotaWarning.name} quota was temporarily reached; KindBean checked remaining available public sources.`
        : undefined;

      this.lastRouterNotice = fallbackNotice ?? null;
      this.notify();

      return {
        verdict: payload.verdict,
        verdictSummary: payload.verdictSummary ?? "Evidence review complete.",
        claimCategory: payload.claimCategory ?? "Evidence Review",
        searchQueryUsed: payload.searchQueryUsed ?? trimmed.slice(0, 120),
        claimBreakdown: Array.isArray(payload.claimBreakdown) ? payload.claimBreakdown : [],
        whatSourcesSay: payload.whatSourcesSay ?? "No source text returned.",
        analysisConclusion: payload.analysisConclusion ?? "See retrieved sources below.",
        conflictingSourcesNote: payload.conflictingSourcesNote ?? null,
        availableEvidence: payload.whatSourcesSay ?? "See retrieved sources.",
        missingEvidence: Array.isArray(payload.missingEvidence)
          ? payload.missingEvidence
          : [],
        uncertainty:
          payload.uncertainty ??
          "Check source dates and primary institutions for complete context.",
        confidence: payload.confidence,
        knowledgeLimitations: payload.knowledgeLimitations,
        explanation:
          payload.analysisConclusion ??
          payload.verdictSummary ??
          "Evaluated against retrieved external evidence.",
        sources,
        independentSourceCount: payload.independentSourceCount ?? 0,
        providerStatuses,
        checkedAt: payload.checkedAt ?? nowIso,
        expiresAt: payload.expiresAt,
        cacheHit: Boolean(payload.cacheHit),
        isTimeSensitive: Boolean(payload.isTimeSensitive),
        searchServiceUnavailable: Boolean(payload.searchServiceUnavailable),
        providerKey: "basic",
        modeUsed: sources.some((s) => s.originProvider === "verified_dataset")
          ? "KindBean Verified Authoritative Dataset + Live Search"
          : sources.some((s) => s.originProvider === "google_fact_check")
          ? "Live Web & Google Fact Check Evidence"
          : "Live Authoritative Web Search Evidence",
        fallbackNotice,
        isBasicFallback: Boolean(payload.searchServiceUnavailable),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "TruthCheck search service unavailable.";
      const basic = runBasicTruthCheck(trimmed);
      const notice = `${msg} Showing offline critical-thinking guidance instead of inventing sources.`;
      this.lastRouterNotice = notice;
      this.notify();

      void emitTelemetry({
        category: "ai_failure",
        feature: "truthcheck",
        provider: "web-search",
        latencyMs: performance.now() - t0,
        success: false,
        errorCategory: "network_error",
        errorMessage: msg,
      });

      return {
        verdict: "UNVERIFIED",
        verdictSummary: "Live search could not be completed; claim remains Unverified.",
        claimCategory: "Search Unavailable — Offline Helper",
        searchQueryUsed: "",
        whatSourcesSay: "No live web sources could be reached because the verification endpoint was unavailable.",
        analysisConclusion: basic.cautionNote,
        conflictingSourcesNote: null,
        availableEvidence: "No live sources retrieved (offline or temporary server error).",
        missingEvidence: basic.missingEvidence,
        uncertainty: basic.cautionNote,
        explanation: `${basic.factualClaims.join(" ")} ${basic.verificationSteps[0] ?? ""}`.trim(),
        sources: [],
        independentSourceCount: 0,
        providerStatuses: [],
        checkedAt: nowIso,
        searchServiceUnavailable: true,
        providerKey: "basic",
        modeUsed: "Built-in Non-AI Helper (Offline)",
        fallbackNotice: notice,
        isBasicFallback: true,
      };
    }
  }

  async generateStory(topic: string): Promise<UnifiedStoryOutput> {
    const t0 = performance.now();
    const order = this.getEffectiveProviderOrder("generation");
    let geminiReason: string | null = null;
    const storyPrompt = `Write a short Grade-8 kindness & digital citizenship story about: ${topic}`;

    // 1. Primary AI: Google Gemini
    if (order.tryGemini && this.preferredProvider !== "webllm") {
      if (this.gemini.isReady()) {
        try {
          const res = await this.gemini.generate({
            feature: "kind_stories",
            systemInstruction: STORY_GENERATOR_SYSTEM_PROMPT,
            messages: [{ role: "user", content: storyPrompt }],
          });
          this.lastRouterNotice = null;
          this.notify();
          const checked = KindSafetyEngine.filterOutput(res.text);
          return {
            title: `KindBean Story: ${topic}`,
            body: checked.text,
            reflectionPrompt: "What would you do in this character's shoes?",
            providerKey: "gemini",
            modeUsed: "Google Gemini (Primary)",
            isBasicFallback: false,
          };
        } catch (err) {
          geminiReason = err instanceof Error ? err.message : "Gemini API is unavailable.";
          this.notify();
        }
      } else {
        geminiReason = this.formatGeminiUnavailableReason().message;
      }
    }

    // 2. WebLLM local generative backup
    let webllmReason: string | null = null;
    if (order.tryWebLLM && !this.webllm.isReady()) {
      await this.waitBrieflyForWebLLMIfActive(5000);
    }
    if (order.tryWebLLM && this.webllm.isReady()) {
      try {
        const res = await this.webllm.generate({
          systemInstruction: STORY_GENERATOR_SYSTEM_PROMPT,
          messages: [{ role: "user", content: storyPrompt }],
          maxTokens: 420,
          temperature: 0.7,
        });
        const checked = KindSafetyEngine.filterOutput(res.text);
        const notice = this.buildFallbackExplanation(geminiReason, "webllm", true);
        this.lastRouterNotice = notice ?? null;
        this.notify();
        void emitTelemetry({
          category: "ai_request",
          feature: "kind_stories",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: true,
          fallbackUsed: Boolean(geminiReason),
        });
        return {
          title: `KindBean Story: ${topic}`,
          body: checked.text,
          reflectionPrompt: "What would you do in this character's shoes?",
          providerKey: "webllm",
          modeUsed: `WebLLM Local AI (${this.webllm.getState().selectedModel.displayName})`,
          fallbackNotice: notice,
          isBasicFallback: false,
        };
      } catch (err) {
        webllmReason = err instanceof Error ? err.message : "WebLLM story generation failed.";
        this.notify();
      }
    }

    // If user preferred WebLLM and it wasn't ready, try Gemini when autoSwitchEnabled
    if (order.tryGemini && this.preferredProvider === "webllm") {
      if (this.gemini.isReady()) {
        try {
          const res = await this.gemini.generate({
            feature: "kind_stories",
            systemInstruction: STORY_GENERATOR_SYSTEM_PROMPT,
            messages: [{ role: "user", content: storyPrompt }],
          });
          const notice = webllmReason
            ? `WebLLM failed (${webllmReason}) — switched automatically to Google Gemini.`
            : "WebLLM is not loaded yet — switched automatically to Google Gemini.";
          this.lastRouterNotice = notice;
          this.notify();
          const checked = KindSafetyEngine.filterOutput(res.text);
          return {
            title: `KindBean Story: ${topic}`,
            body: checked.text,
            reflectionPrompt: "What would you do in this character's shoes?",
            providerKey: "gemini",
            modeUsed: "Google Gemini (Fallback)",
            fallbackNotice: notice,
            isBasicFallback: false,
          };
        } catch (err) {
          geminiReason = err instanceof Error ? err.message : "Gemini API is unavailable.";
        }
      } else {
        geminiReason = this.formatGeminiUnavailableReason().message;
      }
    }

    // 3. Honest Curated Story
    const notice = this.buildFallbackExplanation(geminiReason, "basic", true, webllmReason);
    this.lastRouterNotice = notice ?? null;
    this.notify();
    void emitTelemetry({
      category: "ai_request",
      feature: "kind_stories",
      provider: "basic",
      latencyMs: performance.now() - t0,
      success: true,
      fallbackUsed: Boolean(geminiReason || webllmReason),
    });
    return {
      title: `The Group Chat Pause (${topic})`,
      body: "Maya noticed a screenshot of a classmate's messy art sketch being laughed at in an after-school chat. Her thumb hovered over a laughing emoji just to fit in, then she paused and remembered how embarrassed she felt last semester when someone teased her science presentation.\n\nInstead of piling on, Maya sent a quick private message to her classmate saying she loved the creative idea behind the sketch, and politely steered the group chat back to tomorrow's homework checklist. Two other classmates followed her lead and dropped the joke.\n\nBy choosing a quiet act of courage online, Maya didn't start an argument—she changed the mood of the whole room in thirty seconds.",
      reflectionPrompt: "How can one small message shift the tone of a group chat?",
      providerKey: "basic",
      modeUsed: "Built-in Curated Story (Non-AI)",
      fallbackNotice: notice,
      isBasicFallback: true,
    };
  }

  stopGeneration(): void {
    this.webllm.stopGeneration();
    this.gemini.stopGeneration();
  }

  async resetConversation(): Promise<void> {
    await this.webllm.resetConversation();
  }

  async releaseOnPageUnload(): Promise<void> {
    await this.webllm.releaseOnPageUnload();
    this.gemini.unload();
  }

  async unload(): Promise<void> {
    await Promise.all([
      this.webllm.unload(() => this.notify()),
      this.transformers.unload(() => this.notify()),
    ]);
    this.gemini.unload();
    this.notify();
  }
}

export const kindBeanAIRouter = new KindBeanAIRouter();
