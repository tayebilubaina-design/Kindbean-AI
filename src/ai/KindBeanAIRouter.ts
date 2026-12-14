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

export interface UnifiedAIStatus {
  preferredProvider: PreferredAIProvider;
  autoSwitchEnabled: boolean;
  activeModeLabel: string;
  primaryProviderLabel: string;
  overallStatus: AIProviderStatusCode;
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

export interface UnifiedTruthCheckOutput {
  claimCategory: string;
  availableEvidence: string;
  missingEvidence: string[];
  uncertainty: string;
  explanation: string;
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

  private preferredProvider: PreferredAIProvider = "auto";
  private autoSwitchEnabled = readAutoSwitchSetting();
  private lastError: string | null = null;
  private lastRouterNotice: string | null = null;
  private listeners = new Set<(status: UnifiedAIStatus) => void>();
  private onlineBound = false;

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
    }
    await Promise.all([
      this.webllm.checkHardwareAndCache(),
      this.transformers.checkBrowserCache(),
      this.gemini.initialize(),
    ]);
    this.notify();
  }

  setPreferredProvider(provider: PreferredAIProvider | "auto-local"): void {
    this.preferredProvider = provider === "auto-local" ? "auto" : provider;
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

  async refreshWebLLMHardware(includeCacheScan = true): Promise<void> {
    await this.webllm.checkHardwareAndCache(includeCacheScan);
    this.notify();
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
    needsGenerativeModel: boolean
  ): string | undefined {
    if (chosenProvider === "gemini") return undefined;

    if (this.preferredProvider === "basic") {
      return "Basic Mode selected manually — using Built-in Helper without calling AI models.";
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
    const t = this.transformers.getState();

    if (needsGenerativeModel) {
      if (w.status === "UNAVAILABLE") {
        localStateHints.push("this device does not support WebLLM");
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
        localStateHints.push("WebLLM is not loaded");
      }
    }

    const prefix = geminiReason ? `${geminiReason} ` : "";
    const detail =
      localStateHints.length > 0
        ? `No AI provider is active (${localStateHints.join("; ")}).`
        : "No AI provider is currently available.";
    return `${prefix}${detail} Showing Built-in Non-AI guidance so you can keep using KindBean.`;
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

    const anyLoading = t.status === "LOADING" || w.status === "LOADING";
    const anyReady = g.status === "READY" || w.status === "READY" || t.status === "READY";
    const anyError = g.status === "ERROR" || w.status === "ERROR" || t.status === "ERROR";

    let overallStatus: AIProviderStatusCode = "BASIC MODE";
    if (anyLoading) overallStatus = "LOADING";
    else if (anyReady) overallStatus = "READY";
    else if (anyError) overallStatus = "ERROR";

    let primaryProviderLabel = "Built-in Non-AI Helper";
    if (this.preferredProvider === "basic") {
      primaryProviderLabel = "Built-in Non-AI Helper (Manual)";
    } else if (this.preferredProvider === "webllm" && w.status === "READY") {
      primaryProviderLabel = `WebLLM (${w.selectedModel.displayName})`;
    } else if (this.preferredProvider === "transformers" && t.status === "READY") {
      primaryProviderLabel = "Transformers.js Local";
    } else if (g.status === "READY") {
      primaryProviderLabel = "Google Gemini (Primary AI)";
    } else if (w.status === "READY") {
      primaryProviderLabel = `WebLLM Backup (${w.selectedModel.displayName})`;
    } else if (t.status === "READY") {
      primaryProviderLabel = "Transformers.js Backup (Classification)";
    }

    const activeParts: string[] = [];
    if (g.status === "READY") activeParts.push("Gemini Primary");
    if (t.status === "READY") activeParts.push("Transformers.js");
    if (w.status === "READY") activeParts.push("WebLLM Local");
    const activeModeLabel =
      activeParts.length > 0 ? activeParts.join(" · ") : "Built-in Helper (No AI Model Active)";

    return {
      preferredProvider: this.preferredProvider,
      autoSwitchEnabled: this.autoSwitchEnabled,
      activeModeLabel,
      primaryProviderLabel,
      overallStatus,
      cloudConsentDecision: g.consentDecision,
      isOnline,
      lastRouterNotice: this.lastRouterNotice,
      transformers: t,
      webllm: w,
      gemini: g,
      wasmAvailable: typeof WebAssembly !== "undefined",
      webgpuAvailable: Boolean(w.hardware?.adapterAvailable),
      lastError: this.lastError,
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
            modeUsed: "WebLLM Local Backup",
            fallbackNotice: notice,
            isBasicFallback: false,
          };
        }
      } catch (err) {
        void emitTelemetry({
          category: "ai_failure",
          feature: "kindscan",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: false,
          errorCategory: "inference_error",
          errorMessage: err instanceof Error ? err.message : "KindScan WebLLM failed",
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
    const notice = this.buildFallbackExplanation(geminiReason, chosen, false);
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
        const correctedRaw =
          typeof parsed.correctedSentence === "string" && parsed.correctedSentence.trim().length > 0
            ? parsed.correctedSentence.trim()
            : baselineNoAi.correctedSentence;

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
            : KindSafetyEngine.filterOutput(
                correctedRaw ??
                  "I'd like to share how I feel respectfully so we can work things out."
              ).text,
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
          const correctedRaw =
            typeof parsed.correctedSentence === "string" &&
            parsed.correctedSentence.trim().length > 0
              ? parsed.correctedSentence.trim()
              : baseline.correctedSentence;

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
              : KindSafetyEngine.filterOutput(
                  correctedRaw ??
                    "I'd like to share how I feel respectfully so we can work things out."
                ).text,
            tip: KindSafetyEngine.filterOutput(parsed.tip ?? baseline.tip).text,
            sentimentSignal,
            providerKey: "webllm",
            modeUsed: "WebLLM Local Backup",
            fallbackNotice: notice,
            isBasicFallback: false,
          };
        }
      } catch (err) {
        void emitTelemetry({
          category: "ai_failure",
          feature: "verify_and_earn",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: false,
          errorCategory: "inference_error",
          errorMessage: err instanceof Error ? err.message : "Verify & Earn WebLLM failed",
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
        const correctedRaw =
          typeof parsed.correctedSentence === "string" && parsed.correctedSentence.trim().length > 0
            ? parsed.correctedSentence.trim()
            : baselineNoAi.correctedSentence;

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
            : KindSafetyEngine.filterOutput(
                correctedRaw ??
                  "I'd like to share how I feel respectfully so we can work things out."
              ).text,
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
    const notice = this.buildFallbackExplanation(geminiReason, chosen, false);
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
        friendly: "Please type a short draft first.",
        respectful: "Type or paste a draft message before running Kindness Lab.",
        professional: "No draft message was entered yet.",
        explanation: "Kindness Lab needs a message draft to rewrite.",
        providerKey: "basic",
        modeUsed: "Input Validation",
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
    const order = this.getEffectiveProviderOrder("generation");
    let geminiReason: string | null = null;
    const prompt = `Rewrite this specific student input into three genuinely different, tailored Friendly, Respectful, and Professional options:\n\n${KindSafetyEngine.wrapQuotedData("user_draft", draft)}`;

    // 1. Primary AI: Google Gemini
    if (order.tryGemini && this.preferredProvider !== "webllm") {
      const { parsed, failureMessage } = await this.runGeminiJson<{
        friendly?: string;
        respectful?: string;
        professional?: string;
        explanation?: string;
      }>("kindness_lab", KINDNESS_LAB_SYSTEM_PROMPT, prompt, t0);

      if (parsed?.friendly && parsed?.respectful && parsed?.professional) {
        this.lastRouterNotice = null;
        this.notify();
        return {
          originalText: draft,
          friendly: KindSafetyEngine.filterOutput(parsed.friendly).text,
          respectful: KindSafetyEngine.filterOutput(parsed.respectful).text,
          professional: KindSafetyEngine.filterOutput(parsed.professional).text,
          explanation: KindSafetyEngine.filterOutput(
            parsed.explanation ?? "These versions keep your core message while lowering tension."
          ).text,
          providerKey: "gemini",
          modeUsed: "Google Gemini (Primary)",
          isBasicFallback: false,
        };
      }
      geminiReason = failureMessage;
    }

    // 2. Advanced Local AI Backup: WebLLM (never Transformers.js for generation!)
    if (order.tryWebLLM && this.webllm.isReady()) {
      try {
        const gen = await this.webllm.generate({
          systemInstruction: KINDNESS_LAB_SYSTEM_PROMPT,
          messages: [{ role: "user", content: prompt }],
          maxTokens: 480,
          temperature: 0.6,
        });
        const parsed = KindSafetyEngine.extractJson<{
          friendly?: string;
          respectful?: string;
          professional?: string;
          explanation?: string;
        }>(gen.text);

        void emitTelemetry({
          category: "ai_request",
          feature: "kindness_lab",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: Boolean(parsed),
          fallbackUsed: Boolean(geminiReason),
        });

        if (parsed?.friendly && parsed?.respectful && parsed?.professional) {
          const notice = this.buildFallbackExplanation(geminiReason, "webllm", true);
          this.lastRouterNotice = notice ?? null;
          this.notify();
          return {
            originalText: draft,
            friendly: KindSafetyEngine.filterOutput(parsed.friendly).text,
            respectful: KindSafetyEngine.filterOutput(parsed.respectful).text,
            professional: KindSafetyEngine.filterOutput(parsed.professional).text,
            explanation: KindSafetyEngine.filterOutput(
              parsed.explanation ?? "These versions keep your core message while lowering tension."
            ).text,
            providerKey: "webllm",
            modeUsed: "WebLLM Local Backup",
            fallbackNotice: notice,
            isBasicFallback: false,
          };
        }
      } catch (err) {
        void emitTelemetry({
          category: "ai_failure",
          feature: "kindness_lab",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: false,
          errorCategory: "inference_error",
          errorMessage: err instanceof Error ? err.message : "Rewrite WebLLM failed",
        });
      }
    }

    // If user preferred WebLLM and it wasn't ready, try Gemini when autoSwitchEnabled
    if (order.tryGemini && this.preferredProvider === "webllm") {
      const { parsed, failureMessage } = await this.runGeminiJson<{
        friendly?: string;
        respectful?: string;
        professional?: string;
        explanation?: string;
      }>("kindness_lab", KINDNESS_LAB_SYSTEM_PROMPT, prompt, t0);
      if (parsed?.friendly && parsed?.respectful && parsed?.professional) {
        return {
          originalText: draft,
          friendly: KindSafetyEngine.filterOutput(parsed.friendly).text,
          respectful: KindSafetyEngine.filterOutput(parsed.respectful).text,
          professional: KindSafetyEngine.filterOutput(parsed.professional).text,
          explanation: KindSafetyEngine.filterOutput(
            parsed.explanation ?? "These versions keep your core message while lowering tension."
          ).text,
          providerKey: "gemini",
          modeUsed: "Google Gemini (Fallback)",
          fallbackNotice: "WebLLM is not loaded yet — switched automatically to Google Gemini.",
          isBasicFallback: false,
        };
      }
      geminiReason = failureMessage;
    }

    // 3. Honest Built-in Smart Rules
    const basic = runBasicKindnessRewrite(draft);
    const notice =
      this.preferredProvider === "transformers" && !this.autoSwitchEnabled
        ? "Transformers.js is a classification model and does not rewrite sentences. Showing Built-in Smart Rules."
        : this.buildFallbackExplanation(geminiReason, "basic", true);
    this.lastRouterNotice = notice ?? null;
    this.notify();

    void emitTelemetry({
      category: "ai_request",
      feature: "kindness_lab",
      provider: "basic",
      latencyMs: performance.now() - t0,
      success: true,
      fallbackUsed: Boolean(geminiReason),
    });

    return {
      originalText: basic.originalText,
      friendly: basic.friendly,
      respectful: basic.respectful,
      professional: basic.professional,
      explanation: basic.explanation,
      providerKey: "basic",
      modeUsed: "Built-in Non-AI Smart Rules",
      fallbackNotice: notice,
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

    const safety = KindSafetyEngine.evaluateInput(latest);
    if (!safety.allowedToGenerate) {
      void emitTelemetry({
        category: safety.flagCategory ?? "potentially_harmful_flag",
        feature,
        provider: "safety-engine",
        success: true,
      });
      return {
        text: [
          safety.supportHeading ?? "Please reach out for human support",
          safety.supportMessage ?? "",
          ...(safety.supportResources ?? []).map((r) => `• ${r}`),
        ].join("\n\n"),
        providerKey: "safety",
        modeUsed: "KindSafety Engine",
        isBasicFallback: true,
        stoppedEarly: false,
        adultSupportBanner: {
          heading: safety.supportHeading ?? "Human support recommended",
          message: safety.supportMessage ?? "",
          resources: safety.supportResources ?? [],
        },
      };
    }

    const sysPrompt =
      options.systemInstructionOverride ??
      (options.secretMode ? SECRET_FRIENDS_SYSTEM_PROMPT : EMPATHYBOT_SYSTEM_PROMPT);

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
          modeUsed: "WebLLM Local Backup",
          fallbackNotice: notice,
          isBasicFallback: false,
          stoppedEarly: res.stoppedEarly,
        };
      } catch (err) {
        void emitTelemetry({
          category: "ai_failure",
          feature,
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: false,
          errorCategory: "inference_error",
          errorMessage: err instanceof Error ? err.message : "WebLLM empathy chat failed",
        });
      }
    }

    // If preferred WebLLM wasn't ready and autoSwitch is on, try Gemini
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
            modeUsed: "Google Gemini (Fallback)",
            fallbackNotice: "WebLLM is not loaded yet — switched automatically to Google Gemini.",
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

    // 3. Honest Built-in Non-AI Guide
    const basicText = runBasicChatFallback(latest);
    options.onToken?.(basicText);
    const notice =
      this.preferredProvider === "transformers" && !this.autoSwitchEnabled
        ? "Transformers.js is for classification, not generative conversation. Showing Built-in Guide."
        : this.buildFallbackExplanation(geminiReason, "basic", true);
    this.lastRouterNotice = notice ?? null;
    this.notify();

    void emitTelemetry({
      category: "ai_request",
      feature,
      provider: "basic",
      latencyMs: performance.now() - t0,
      success: true,
      fallbackUsed: Boolean(geminiReason),
    });

    return {
      text: basicText,
      providerKey: "basic",
      modeUsed: "Built-in Non-AI Helper",
      fallbackNotice: notice,
      isBasicFallback: true,
      stoppedEarly: false,
    };
  }

  async analyseClaim(claim: string): Promise<UnifiedTruthCheckOutput> {
    if (!claim.trim()) {
      return {
        claimCategory: "Input Needed",
        availableEvidence: "No statement was entered.",
        missingEvidence: ["Enter a statement or rumor to evaluate."],
        uncertainty: "Cannot evaluate an empty claim.",
        explanation: "Type or paste a claim first so TruthCheck can examine what proof is missing.",
        providerKey: "basic",
        modeUsed: "Input Validation",
        isBasicFallback: true,
      };
    }

    const safety = KindSafetyEngine.evaluateInput(claim);
    if (!safety.allowedToGenerate) {
      return {
        claimCategory: "Paused by Safety Check",
        availableEvidence: "None evaluated.",
        missingEvidence: ["Safety review required."],
        uncertainty: safety.supportMessage ?? "Please talk to a trusted adult.",
        explanation: "KindBean paused checking this input for safety.",
        providerKey: "safety",
        modeUsed: "KindSafety Engine",
        isBasicFallback: true,
      };
    }

    const t0 = performance.now();
    const order = this.getEffectiveProviderOrder("classification");
    let geminiReason: string | null = null;

    // 1. Primary AI: Google Gemini
    if (
      order.tryGemini &&
      this.preferredProvider !== "webllm" &&
      this.preferredProvider !== "transformers"
    ) {
      const prompt = KindSafetyEngine.wrapQuotedData("user_claim", claim);
      const { parsed, failureMessage } = await this.runGeminiJson<{
        claimCategory?: string;
        availableEvidence?: string;
        missingEvidence?: string[];
        uncertainty?: string;
        explanation?: string;
      }>("truthcheck", TRUTHCHECK_SYSTEM_PROMPT, prompt, t0);

      if (parsed?.claimCategory && parsed?.explanation) {
        this.lastRouterNotice = null;
        this.notify();
        return {
          claimCategory: parsed.claimCategory,
          availableEvidence:
            parsed.availableEvidence ?? "No primary source included in the claim.",
          missingEvidence: parsed.missingEvidence ?? [
            "Primary source, date, and corroborating references.",
          ],
          uncertainty:
            parsed.uncertainty ??
            "Unverified — AI models without live primary sources cannot verify breaking claims.",
          explanation: KindSafetyEngine.filterOutput(parsed.explanation).text,
          providerKey: "gemini",
          modeUsed: "Google Gemini (Primary)",
          isBasicFallback: false,
        };
      }
      geminiReason = failureMessage;
    }

    // 2. Transformers.js claim-type classification backup
    let claimHint = "";
    if (order.tryTransformers && this.transformers.isReady()) {
      const res = await this.transformers.classifyLabels(claim, [
        "verifiable factual statement",
        "personal opinion or judgment",
        "unverified social media rumor",
      ]);
      if (res) {
        claimHint = `${res.topLabel} (${Math.round(res.topScore * 100)}%)`;
      }
    }

    // 3. WebLLM local backup
    if (order.tryWebLLM && this.webllm.isReady() && this.preferredProvider !== "transformers") {
      try {
        const prompt = `${KindSafetyEngine.wrapQuotedData("user_claim", claim)}\n${
          claimHint ? `Local classifier hint: ${claimHint}` : ""
        }`;
        const gen = await this.webllm.generate({
          systemInstruction: TRUTHCHECK_SYSTEM_PROMPT,
          messages: [{ role: "user", content: prompt }],
          maxTokens: 480,
          temperature: 0.25,
        });
        const parsed = KindSafetyEngine.extractJson<{
          claimCategory?: string;
          availableEvidence?: string;
          missingEvidence?: string[];
          uncertainty?: string;
          explanation?: string;
        }>(gen.text);

        void emitTelemetry({
          category: "ai_request",
          feature: "truthcheck",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: Boolean(parsed),
          fallbackUsed: Boolean(geminiReason),
        });

        if (parsed?.claimCategory && parsed?.explanation) {
          const notice = this.buildFallbackExplanation(geminiReason, "webllm", true);
          this.lastRouterNotice = notice ?? null;
          this.notify();
          return {
            claimCategory: parsed.claimCategory,
            availableEvidence:
              parsed.availableEvidence ?? "No primary source included in the claim.",
            missingEvidence: parsed.missingEvidence ?? [
              "Primary source, date, and corroborating references.",
            ],
            uncertainty:
              parsed.uncertainty ??
              "Unverified — offline and local AI models cannot check live news.",
            explanation: KindSafetyEngine.filterOutput(parsed.explanation).text,
            providerKey: "webllm",
            modeUsed: "WebLLM Local Backup",
            fallbackNotice: notice,
            isBasicFallback: false,
          };
        }
      } catch (err) {
        void emitTelemetry({
          category: "ai_failure",
          feature: "truthcheck",
          provider: "webllm",
          success: false,
          errorCategory: "inference_error",
          errorMessage: err instanceof Error ? err.message : "TruthCheck WebLLM failed",
        });
      }
    }

    // If preferredProvider was webllm (or transformers unloaded) with autoSwitchEnabled ON, try Gemini
    if (
      order.tryGemini &&
      (this.preferredProvider === "webllm" ||
        (this.preferredProvider === "transformers" && !claimHint))
    ) {
      const prompt = KindSafetyEngine.wrapQuotedData("user_claim", claim);
      const { parsed, failureMessage } = await this.runGeminiJson<{
        claimCategory?: string;
        availableEvidence?: string;
        missingEvidence?: string[];
        uncertainty?: string;
        explanation?: string;
      }>("truthcheck", TRUTHCHECK_SYSTEM_PROMPT, prompt, t0);

      if (parsed?.claimCategory && parsed?.explanation) {
        const notice =
          this.preferredProvider === "transformers"
            ? "Transformers.js is not loaded yet — switched to Google Gemini."
            : "WebLLM is not loaded yet — switched to Google Gemini.";
        this.lastRouterNotice = notice;
        this.notify();
        return {
          claimCategory: parsed.claimCategory,
          availableEvidence:
            parsed.availableEvidence ?? "No primary source included in the claim.",
          missingEvidence: parsed.missingEvidence ?? [
            "Primary source, date, and corroborating references.",
          ],
          uncertainty:
            parsed.uncertainty ??
            "Unverified — AI models without live primary sources cannot verify breaking claims.",
          explanation: KindSafetyEngine.filterOutput(parsed.explanation).text,
          providerKey: "gemini",
          modeUsed: "Google Gemini (Fallback)",
          fallbackNotice: notice,
          isBasicFallback: false,
        };
      }
      geminiReason = failureMessage;
    }

    // 4. Transformers.js + Smart Rules OR Built-in Non-AI Smart Rules
    const basic = runBasicTruthCheck(claim);
    const chosen: ActiveProviderKey = claimHint ? "transformers" : "basic";
    const notice = this.buildFallbackExplanation(geminiReason, chosen, false);
    this.lastRouterNotice = notice ?? null;
    this.notify();

    void emitTelemetry({
      category: "ai_request",
      feature: "truthcheck",
      provider: chosen,
      latencyMs: performance.now() - t0,
      success: true,
      fallbackUsed: Boolean(geminiReason),
    });

    return {
      claimCategory: claimHint ? `Classified: ${claimHint}` : "Unverified Claim",
      availableEvidence: "No verified source link or primary data was provided in the text.",
      missingEvidence: basic.missingEvidence,
      uncertainty: basic.cautionNote,
      explanation: `Facts separated: ${basic.factualClaims.join(" ")} | Opinions separated: ${basic.opinionsDetected.join(" ")}`,
      providerKey: chosen,
      modeUsed: claimHint ? "Transformers.js + Smart Rules" : "Built-in Non-AI Helper",
      fallbackNotice: notice,
      isBasicFallback: !claimHint,
    };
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
          modeUsed: "WebLLM Local Backup",
          fallbackNotice: notice,
          isBasicFallback: false,
        };
      } catch {
        // Fall through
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
          const notice = "WebLLM is not loaded yet — switched automatically to Google Gemini.";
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
    const notice = this.buildFallbackExplanation(geminiReason, "basic", true);
    this.lastRouterNotice = notice ?? null;
    this.notify();
    void emitTelemetry({
      category: "ai_request",
      feature: "kind_stories",
      provider: "basic",
      latencyMs: performance.now() - t0,
      success: true,
      fallbackUsed: Boolean(geminiReason),
    });
    return {
      title: `The Group Chat Pause (${topic})`,
      body: "Maya noticed a screenshot of a classmate's messy art sketch being laughed at in an after-school chat. Her thumb hovered over a laughing emoji just to fit in, then she paused and remembered how embarrassed she felt last semester when someone teased her science presentation.\n\nInstead of piling on, Maya sent a quick private message to her classmate saying she loved the creative idea behind the sketch, and politely steered the group chat back to tomorrow's homework checklist. Two other classmates followed her lead and dropped the joke.\n\nBy choosing a quiet act of courage online, Maya didn't start an argument—she changed the mood of the whole room in thirty seconds.",
      reflectionPrompt: "How can one small message shift the tone of a group chat?",
      providerKey: "basic",
      modeUsed: "Built-in Curated Story",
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
