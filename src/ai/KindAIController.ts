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
import { GeminiProvider, type GeminiState } from "./providers/GeminiProvider";
import {
  runBasicChatFallback,
  runBasicKindScan,
  runBasicKindnessRewrite,
  runBasicTruthCheck,
  runBasicVerifyAndEarn,
} from "../services/basicFallback";

export type PreferredAIProvider = "auto-local" | "webllm" | "transformers" | "gemini" | "basic";

export interface UnifiedAIStatus {
  preferredProvider: PreferredAIProvider;
  activeModeLabel: string;
  overallStatus: AIProviderStatusCode;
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
  modeUsed: string;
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
  modeUsed: string;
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
  modeUsed: string;
  isBasicFallback: boolean;
}

export interface UnifiedRewriteOutput {
  originalText: string;
  friendly: string;
  respectful: string;
  professional: string;
  explanation: string;
  modeUsed: string;
  isBasicFallback: boolean;
}

export interface UnifiedStoryOutput {
  title: string;
  body: string;
  reflectionPrompt: string;
  modeUsed: string;
  isBasicFallback: boolean;
}

async function emitTelemetry(payload: {
  category: string;
  provider: string;
  latencyMs?: number;
  success?: boolean;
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

export class KindAIController {
  readonly transformers = new TransformersProvider();
  readonly webllm = new WebLLMProvider();
  readonly gemini = new GeminiProvider();

  private preferredProvider: PreferredAIProvider = "auto-local";
  private lastError: string | null = null;
  private listeners = new Set<(status: UnifiedAIStatus) => void>();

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
    await Promise.all([this.webllm.checkHardwareAndCache(), this.gemini.initialize()]);
    this.notify();
  }

  setPreferredProvider(provider: PreferredAIProvider): void {
    this.preferredProvider = provider;
    if (provider === "gemini") {
      this.gemini.setEnabled(true);
    } else if (provider === "basic") {
      this.gemini.setEnabled(false);
    }
    this.notify();
  }

  async loadWebLLM(modelId?: string): Promise<boolean> {
    if (modelId) {
      this.webllm.selectModel(modelId);
    }
    // Never load multiple heavy models simultaneously when tight on memory: unload Transformers first if switching exclusively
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

  enableGemini(enabled: boolean): void {
    this.gemini.setEnabled(enabled);
    if (enabled) {
      this.preferredProvider = "gemini";
    } else if (this.preferredProvider === "gemini") {
      this.preferredProvider = "auto-local";
    }
    this.notify();
  }

  getStatus(): UnifiedAIStatus {
    const t = this.transformers.getState();
    const w = this.webllm.getState();
    const g = this.gemini.getState();

    const anyLoading = t.status === "LOADING" || w.status === "LOADING";
    const anyReady = w.status === "READY" || t.status === "READY" || g.status === "READY";
    const anyError = w.status === "ERROR" || t.status === "ERROR";

    let overallStatus: AIProviderStatusCode = "BASIC MODE";
    if (anyLoading) overallStatus = "LOADING";
    else if (anyReady) overallStatus = "READY";
    else if (anyError) overallStatus = "ERROR";

    const activeParts: string[] = [];
    if (w.status === "READY") activeParts.push("WebLLM Local");
    if (t.status === "READY") activeParts.push("Transformers.js Local");
    if (g.status === "READY") activeParts.push("Cloud AI");
    const activeModeLabel =
      activeParts.length > 0 ? activeParts.join(" + ") : "Basic Mode (Built-in Rules)";

    return {
      preferredProvider: this.preferredProvider,
      activeModeLabel,
      overallStatus,
      transformers: t,
      webllm: w,
      gemini: g,
      wasmAvailable: typeof WebAssembly !== "undefined",
      webgpuAvailable: Boolean(w.hardware?.adapterAvailable),
      lastError: this.lastError,
    };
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
    const safety = KindSafetyEngine.evaluateInput(message);
    if (!safety.allowedToGenerate) {
      void emitTelemetry({
        category: safety.flagCategory ?? "potentially_harmful_flag",
        provider: "safety-engine",
        success: true,
      });
      return {
        category: "Potentially Concerning Language",
        explanation: safety.supportMessage ?? "Please reach out to a trusted adult.",
        uncertainty: "Automated checks cannot evaluate your full real-life situation.",
        suggestedResponse: "Take a pause and talk with a parent, teacher, or school counsellor.",
        learningTakeaway: "You never have to handle difficult situations alone.",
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
    let sentimentSignal: string | undefined;
    let zeroShotHint: string | undefined;

    // Route 1: Transformers.js for fast local sentiment & tone classification
    if (this.transformers.isReady()) {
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

    // Route 2: WebLLM (or optional Gemini if explicitly enabled) for contextual explanation
    const canGenerateText =
      (this.preferredProvider !== "basic" && this.webllm.isReady()) ||
      (this.preferredProvider === "gemini" && this.gemini.isReady());

    if (canGenerateText) {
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
        const gen =
          this.preferredProvider === "gemini" && this.gemini.isReady()
            ? await this.gemini.generate({
                systemInstruction: KINDSCAN_SYSTEM_PROMPT,
                messages: [{ role: "user", content: prompt }],
                jsonMode: true,
              })
            : await this.webllm.generate({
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
          provider: this.preferredProvider === "gemini" ? "gemini" : "webllm",
          latencyMs: performance.now() - t0,
          success: true,
        });

        if (parsed?.category && parsed?.explanation) {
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
              parsed.learningTakeaway ?? "Tone in short text messages is easy to misread without voice or body language."
            ).text,
            sentimentSignal,
            zeroShotHint,
            modeUsed: this.preferredProvider === "gemini" ? "Cloud AI" : "Local AI (WebLLM)",
            isBasicFallback: false,
          };
        }
      } catch (err) {
        void emitTelemetry({
          category: "ai_failure",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: false,
          errorMessage: err instanceof Error ? err.message : "KindScan generation failed",
        });
      }
    }

    // Honest Basic Mode Fallback (enriched with Transformers.js signals if loaded)
    const fallback = runBasicKindScan(message, contextText);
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
      modeUsed: sentimentSignal ? "Transformers.js + Basic Mode" : "Basic Mode",
      isBasicFallback: !sentimentSignal,
    };
  }

  async verifyAndCorrectMessage(message: string): Promise<UnifiedVerifyAndEarnOutput> {
    const safety = KindSafetyEngine.evaluateInput(message);
    if (!safety.allowedToGenerate) {
      void emitTelemetry({
        category: safety.flagCategory ?? "potentially_harmful_flag",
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
    let sentiment: { label: string; score: number } | null = null;
    let sentimentSignal: string | undefined;

    if (this.transformers.isReady()) {
      sentiment = await this.transformers.classifySentiment(message);
      if (sentiment) {
        sentimentSignal = `${sentiment.label} (${Math.round(sentiment.score * 100)}% local score)`;
      }
    }

    const baseline = runBasicVerifyAndEarn(message, sentiment);

    const canGenerateText =
      (this.preferredProvider !== "basic" && this.webllm.isReady()) ||
      (this.preferredProvider === "gemini" && this.gemini.isReady());

    if (canGenerateText) {
      const prompt = [
        "Verify whether this student sentence is positive/kind or negative/unkind, and correct it if negative:",
        KindSafetyEngine.wrapQuotedData("user_message", message),
        sentimentSignal ? `Local sentiment hint: ${sentimentSignal}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      try {
        const gen =
          this.preferredProvider === "gemini" && this.gemini.isReady()
            ? await this.gemini.generate({
                systemInstruction: VERIFY_AND_EARN_SYSTEM_PROMPT,
                messages: [{ role: "user", content: prompt }],
                jsonMode: true,
              })
            : await this.webllm.generate({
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
          provider: this.preferredProvider === "gemini" ? "gemini" : "webllm",
          latencyMs: performance.now() - t0,
          success: true,
        });

        if (typeof parsed?.isPositive === "boolean" && parsed?.explanation) {
          // Never allow blatant rule-detected insults/slurs to pass as positive
          const finalPositive =
            baseline.triggeredTerms.length > 0 ? false : parsed.isPositive;
          const correctedRaw =
            typeof parsed.correctedSentence === "string" &&
            parsed.correctedSentence.trim().length > 0
              ? parsed.correctedSentence.trim()
              : baseline.correctedSentence;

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
            modeUsed: this.preferredProvider === "gemini" ? "Cloud AI" : "Local AI (WebLLM)",
            isBasicFallback: false,
          };
        }
      } catch (err) {
        void emitTelemetry({
          category: "ai_failure",
          provider: this.preferredProvider === "gemini" ? "gemini" : "webllm",
          latencyMs: performance.now() - t0,
          success: false,
          errorMessage: err instanceof Error ? err.message : "Verify & Earn generation failed",
        });
      }
    }

    return {
      isPositive: baseline.isPositive,
      toneLabel: baseline.toneLabel,
      explanation: baseline.explanation,
      correctedSentence: baseline.correctedSentence,
      tip: baseline.tip,
      sentimentSignal,
      modeUsed: sentimentSignal ? "Transformers.js + Smart Rules" : "Basic Mode (Smart Rules)",
      isBasicFallback: !sentimentSignal,
    };
  }

  async rewriteMessage(draft: string): Promise<UnifiedRewriteOutput> {
    const safety = KindSafetyEngine.evaluateInput(draft);
    if (!safety.allowedToGenerate) {
      return {
        originalText: draft,
        friendly: "Please pause before sending this message.",
        respectful: safety.supportMessage ?? "Talk with a trusted adult if something feels unsafe.",
        professional: "KindBean cannot rewrite harmful or unsafe drafts.",
        explanation: "Safety checks paused rewriting for this input.",
        modeUsed: "KindSafety Engine",
        isBasicFallback: true,
      };
    }

    const t0 = performance.now();
    if (
      (this.preferredProvider === "gemini" && this.gemini.isReady()) ||
      (this.preferredProvider !== "basic" && this.webllm.isReady())
    ) {
      try {
        const prompt = `Rewrite this specific student input into three genuinely different, tailored Friendly, Respectful, and Professional options:\n\n${KindSafetyEngine.wrapQuotedData("user_draft", draft)}`;
        const gen =
          this.preferredProvider === "gemini" && this.gemini.isReady()
            ? await this.gemini.generate({
                systemInstruction: KINDNESS_LAB_SYSTEM_PROMPT,
                messages: [{ role: "user", content: prompt }],
                jsonMode: true,
              })
            : await this.webllm.generate({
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
          provider: this.preferredProvider === "gemini" ? "gemini" : "webllm",
          latencyMs: performance.now() - t0,
          success: true,
        });

        if (parsed?.friendly && parsed?.respectful && parsed?.professional) {
          return {
            originalText: draft,
            friendly: KindSafetyEngine.filterOutput(parsed.friendly).text,
            respectful: KindSafetyEngine.filterOutput(parsed.respectful).text,
            professional: KindSafetyEngine.filterOutput(parsed.professional).text,
            explanation: KindSafetyEngine.filterOutput(
              parsed.explanation ?? "These versions keep your core message while lowering tension."
            ).text,
            modeUsed: this.preferredProvider === "gemini" ? "Cloud AI" : "Local AI (WebLLM)",
            isBasicFallback: false,
          };
        }
      } catch (err) {
        void emitTelemetry({
          category: "ai_failure",
          provider: "webllm",
          success: false,
          errorMessage: err instanceof Error ? err.message : "Rewrite failed",
        });
      }
    }

    const basic = runBasicKindnessRewrite(draft);
    return {
      originalText: basic.originalText,
      friendly: basic.friendly,
      respectful: basic.respectful,
      professional: basic.professional,
      explanation: basic.explanation,
      modeUsed: "Basic Mode",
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
    modeUsed: string;
    isBasicFallback: boolean;
    stoppedEarly: boolean;
    adultSupportBanner?: { heading: string; message: string; resources: string[] };
  }> {
    const latest = [...options.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const safety = KindSafetyEngine.evaluateInput(latest);
    if (!safety.allowedToGenerate) {
      void emitTelemetry({
        category: safety.flagCategory ?? "potentially_harmful_flag",
        provider: "safety-engine",
        success: true,
      });
      return {
        text: [
          safety.supportHeading ?? "Please reach out for human support",
          safety.supportMessage ?? "",
          ...(safety.supportResources ?? []).map((r) => `• ${r}`),
        ].join("\n\n"),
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
    if (this.preferredProvider === "gemini" && this.gemini.isReady()) {
      try {
        const res = await this.gemini.generate({
          systemInstruction: sysPrompt,
          messages: options.messages,
          onToken: options.onToken,
        });
        void emitTelemetry({
          category: "ai_request",
          provider: "gemini",
          latencyMs: performance.now() - t0,
          success: true,
        });
        const checked = KindSafetyEngine.filterOutput(res.text);
        return {
          text: checked.text,
          modeUsed: "Cloud AI",
          isBasicFallback: false,
          stoppedEarly: res.stoppedEarly,
        };
      } catch (err) {
        void emitTelemetry({
          category: "ai_failure",
          provider: "gemini",
          success: false,
          errorMessage: err instanceof Error ? err.message : "Gemini empathy chat failed",
        });
      }
    }

    if (this.preferredProvider !== "basic" && this.webllm.isReady()) {
      try {
        const res = await this.webllm.generate({
          systemInstruction: sysPrompt,
          messages: options.messages,
          onToken: options.onToken,
        });
        void emitTelemetry({
          category: "ai_request",
          provider: "webllm",
          latencyMs: performance.now() - t0,
          success: true,
        });
        const checked = KindSafetyEngine.filterOutput(res.text);
        return {
          text: checked.text,
          modeUsed: "Local AI (WebLLM)",
          isBasicFallback: false,
          stoppedEarly: res.stoppedEarly,
        };
      } catch (err) {
        void emitTelemetry({
          category: "ai_failure",
          provider: "webllm",
          success: false,
          errorMessage: err instanceof Error ? err.message : "WebLLM empathy chat failed",
        });
      }
    }

    const basicText = runBasicChatFallback(latest);
    options.onToken?.(basicText);
    return {
      text: basicText,
      modeUsed: "Basic Mode",
      isBasicFallback: true,
      stoppedEarly: false,
    };
  }

  async analyseClaim(claim: string): Promise<UnifiedTruthCheckOutput> {
    const safety = KindSafetyEngine.evaluateInput(claim);
    if (!safety.allowedToGenerate) {
      return {
        claimCategory: "Paused by Safety Check",
        availableEvidence: "None evaluated.",
        missingEvidence: ["Safety review required."],
        uncertainty: safety.supportMessage ?? "Please talk to a trusted adult.",
        explanation: "KindBean paused checking this input for safety.",
        modeUsed: "KindSafety Engine",
        isBasicFallback: true,
      };
    }

    const t0 = performance.now();
    let claimHint = "";
    if (this.transformers.isReady()) {
      const res = await this.transformers.classifyLabels(claim, [
        "verifiable factual statement",
        "personal opinion or judgment",
        "unverified social media rumor",
      ]);
      if (res) {
        claimHint = `Local classifier hint: ${res.topLabel} (${Math.round(res.topScore * 100)}%)`;
      }
    }

    if (
      (this.preferredProvider === "gemini" && this.gemini.isReady()) ||
      (this.preferredProvider !== "basic" && this.webllm.isReady())
    ) {
      try {
        const prompt = `${KindSafetyEngine.wrapQuotedData("user_claim", claim)}\n${claimHint}`;
        const gen =
          this.preferredProvider === "gemini" && this.gemini.isReady()
            ? await this.gemini.generate({
                systemInstruction: TRUTHCHECK_SYSTEM_PROMPT,
                messages: [{ role: "user", content: prompt }],
                jsonMode: true,
              })
            : await this.webllm.generate({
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
          provider: this.preferredProvider === "gemini" ? "gemini" : "webllm",
          latencyMs: performance.now() - t0,
          success: true,
        });

        if (parsed?.claimCategory && parsed?.explanation) {
          return {
            claimCategory: parsed.claimCategory,
            availableEvidence: parsed.availableEvidence ?? "No primary source included in the claim.",
            missingEvidence: parsed.missingEvidence ?? ["Primary source, date, and corroborating references."],
            uncertainty:
              parsed.uncertainty ??
              "Unverified — offline and local AI models cannot check live news.",
            explanation: KindSafetyEngine.filterOutput(parsed.explanation).text,
            modeUsed: this.preferredProvider === "gemini" ? "Cloud AI" : "Local AI (WebLLM)",
            isBasicFallback: false,
          };
        }
      } catch (err) {
        void emitTelemetry({
          category: "ai_failure",
          provider: "webllm",
          success: false,
          errorMessage: err instanceof Error ? err.message : "TruthCheck failed",
        });
      }
    }

    const basic = runBasicTruthCheck(claim);
    return {
      claimCategory: claimHint ? claimHint.replace("Local classifier hint: ", "") : "Unverified Claim",
      availableEvidence: "No verified source link or primary data was provided in the text.",
      missingEvidence: basic.missingEvidence,
      uncertainty: basic.cautionNote,
      explanation: `Facts separated: ${basic.factualClaims.join(" ")} | Opinions separated: ${basic.opinionsDetected.join(" ")}`,
      modeUsed: claimHint ? "Transformers.js + Basic Mode" : "Basic Mode",
      isBasicFallback: !claimHint,
    };
  }

  async generateStory(topic: string): Promise<UnifiedStoryOutput> {
    if (this.webllm.isReady()) {
      try {
        const res = await this.webllm.generate({
          systemInstruction: STORY_GENERATOR_SYSTEM_PROMPT,
          messages: [
            {
              role: "user",
              content: `Write a short Grade-8 kindness & digital citizenship story about: ${topic}`,
            },
          ],
          maxTokens: 420,
          temperature: 0.7,
        });
        const checked = KindSafetyEngine.filterOutput(res.text);
        return {
          title: `KindBean Story: ${topic}`,
          body: checked.text,
          reflectionPrompt: "What would you do in this character's shoes?",
          modeUsed: "Local AI (WebLLM)",
          isBasicFallback: false,
        };
      } catch {
        // Fall through to curated story
      }
    }

    return {
      title: `The Group Chat Pause (${topic})`,
      body: "Maya noticed a screenshot of a classmate's messy art sketch being laughed at in an after-school chat. Her thumb hovered over a laughing emoji just to fit in, then she paused and remembered how embarrassed she felt last semester when someone teased her science presentation.\n\nInstead of piling on, Maya sent a quick private message to her classmate saying she loved the creative idea behind the sketch, and politely steered the group chat back to tomorrow's homework checklist. Two other classmates followed her lead and dropped the joke.\n\nBy choosing a quiet act of courage online, Maya didn't start an argument—she changed the mood of the whole room in thirty seconds.",
      reflectionPrompt: "How can one small message shift the tone of a group chat?",
      modeUsed: "Built-in Curated Story",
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

export const kindAIController = new KindAIController();
