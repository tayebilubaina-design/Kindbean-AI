import type { AIProviderStatusCode, ModelLifecycleState } from "./TransformersProvider";

export type GeminiFeatureId =
  | "verify_and_earn"
  | "kindscan"
  | "kindness_lab"
  | "truthcheck"
  | "empathybot"
  | "secret_friends"
  | "kind_stories"
  | "custom";

export type GeminiErrorCode =
  | "QUOTA_EXCEEDED"
  | "RATE_LIMITED"
  | "INVALID_KEY"
  | "MODEL_NOT_FOUND"
  | "NETWORK_ERROR"
  | "SERVER_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "NETWORK_OFFLINE"
  | "NOT_CONFIGURED"
  | "CONSENT_REQUIRED"
  | "BAD_REQUEST"
  | "UNEXPECTED_RESPONSE"
  | "SAFETY_BLOCKED";

export type CloudConsentDecision = "unset" | "granted" | "declined";

const CONSENT_STORAGE_KEY = "kindbean_cloud_ai_consent";

export class GeminiProviderError extends Error {
  readonly code: GeminiErrorCode;
  readonly errorCategory: string;
  readonly retryAfterSec: number;

  constructor(
    code: GeminiErrorCode,
    message: string,
    retryAfterSec = 0,
    errorCategory?: string
  ) {
    super(message);
    this.name = "GeminiProviderError";
    this.code = code;
    this.retryAfterSec = retryAfterSec;
    this.errorCategory = errorCategory ?? code.toLowerCase();
  }
}

export interface GeminiState {
  status: AIProviderStatusCode;
  lifecycleState: ModelLifecycleState;
  enabled: boolean;
  consentDecision: CloudConsentDecision;
  serverConnected: boolean;
  serverConfigured: boolean;
  apiAvailable: boolean;
  modelName: string;
  cooldownUntil: number;
  cooldownRemainingSec: number;
  lastErrorCode: GeminiErrorCode | null;
  lastErrorCategory: string | null;
  lastErrorMessage: string | null;
  detail: string;
}

function readStoredConsent(): CloudConsentDecision {
  if (typeof window === "undefined") return "unset";
  try {
    const val = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (val === "granted" || val === "declined") return val;
  } catch {
    // Ignore storage restriction
  }
  return "unset";
}

function saveStoredConsent(decision: CloudConsentDecision): void {
  if (typeof window === "undefined") return;
  try {
    if (decision === "unset") {
      window.localStorage.removeItem(CONSENT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, decision);
    }
  } catch {
    // Ignore storage restriction
  }
}

export class GeminiProvider {
  private serverConnected = false;
  private serverConfigured = false;
  private consentDecision: CloudConsentDecision = readStoredConsent();
  private abortController: AbortController | null = null;
  private modelName = "gemini-4-hydrogen";
  private cooldownUntil = 0;
  private lastErrorCode: GeminiErrorCode | null = null;
  private lastErrorCategory: string | null = null;
  private lastErrorMessage: string | null = null;

  async initialize(): Promise<boolean> {
    try {
      let data: {
        serverConnected?: boolean;
        configured?: boolean;
        available?: boolean;
        model?: string;
        cooldownRemainingSec?: number;
        cooldownReason?:
          | "QUOTA_EXCEEDED"
          | "RATE_LIMITED"
          | "INVALID_KEY"
          | "MODEL_NOT_FOUND"
          | null;
        lastErrorCategory?: string | null;
        lastErrorMessage?: string | null;
      } | null = null;

      const aiStatusRes = await fetch("/api/ai/status", { cache: "no-store" }).catch(() => null);
      if (aiStatusRes?.ok) {
        const body = (await aiStatusRes.json()) as { gemini?: typeof data };
        if (body?.gemini) {
          data = body.gemini;
        }
      }

      if (!data) {
        const healthRes = await fetch("/api/health", { cache: "no-store" });
        if (!healthRes.ok) {
          this.serverConnected = false;
          this.serverConfigured = false;
          return false;
        }
        const h = (await healthRes.json()) as {
          geminiServerConnected?: boolean;
          geminiAvailable?: boolean;
          geminiApiReady?: boolean;
          geminiModel?: string;
          geminiCooldownRemainingSec?: number;
          geminiCooldownReason?:
            | "QUOTA_EXCEEDED"
            | "RATE_LIMITED"
            | "INVALID_KEY"
            | "MODEL_NOT_FOUND"
            | null;
          geminiLastErrorCategory?: string | null;
          geminiLastErrorMessage?: string | null;
        };
        data = {
          serverConnected: h.geminiServerConnected,
          configured: h.geminiAvailable,
          available: h.geminiApiReady,
          model: h.geminiModel,
          cooldownRemainingSec: h.geminiCooldownRemainingSec,
          cooldownReason: h.geminiCooldownReason,
          lastErrorCategory: h.geminiLastErrorCategory,
          lastErrorMessage: h.geminiLastErrorMessage,
        };
      }

      this.serverConnected = data.serverConnected ?? true;
      this.serverConfigured = Boolean(data.configured);
      if (data.model) {
        this.modelName = data.model;
      }
      if (typeof data.cooldownRemainingSec === "number" && data.cooldownRemainingSec > 0) {
        this.cooldownUntil = Date.now() + data.cooldownRemainingSec * 1000;
        this.lastErrorCode = data.cooldownReason ?? "QUOTA_EXCEEDED";
        this.lastErrorCategory =
          data.lastErrorCategory ??
          (this.lastErrorCode === "RATE_LIMITED" ? "rate_limited" : "quota_exceeded");
        this.lastErrorMessage =
          data.lastErrorMessage ??
          (this.lastErrorCode === "RATE_LIMITED"
            ? "Gemini rate limit pause is active. KindBean is using backup AI."
            : "Gemini quota exceeded. KindBean paused Gemini calls to avoid repeated errors.");
      } else if (data.lastErrorCategory && this.serverConfigured && data.lastErrorMessage) {
        this.lastErrorCategory = data.lastErrorCategory;
        this.lastErrorMessage = data.lastErrorMessage;
      } else if (this.serverConfigured && !data.lastErrorCategory) {
        this.cooldownUntil = 0;
        this.lastErrorCode = null;
        this.lastErrorCategory = null;
        this.lastErrorMessage = null;
      }
      return this.serverConfigured;
    } catch {
      this.serverConnected = false;
      this.serverConfigured = false;
      this.lastErrorCategory = "network_error";
      this.lastErrorMessage = "Cannot reach KindBean backend server.";
      return false;
    }
  }

  setConsent(decision: CloudConsentDecision): void {
    this.consentDecision = decision;
    saveStoredConsent(decision);
    if (decision === "granted" && this.lastErrorCode === "CONSENT_REQUIRED") {
      this.lastErrorCode = null;
      this.lastErrorCategory = null;
      this.lastErrorMessage = null;
    }
  }

  setEnabled(value: boolean): void {
    this.setConsent(value ? "granted" : "declined");
  }

  getConsentDecision(): CloudConsentDecision {
    return this.consentDecision;
  }

  isInCooldown(): boolean {
    if (this.cooldownUntil <= Date.now()) {
      if (
        this.cooldownUntil > 0 &&
        (this.lastErrorCode === "QUOTA_EXCEEDED" ||
          this.lastErrorCode === "RATE_LIMITED" ||
          this.lastErrorCode === "INVALID_KEY" ||
          this.lastErrorCode === "MODEL_NOT_FOUND")
      ) {
        this.cooldownUntil = 0;
        this.lastErrorCode = null;
        this.lastErrorCategory = null;
        this.lastErrorMessage = null;
      }
      return false;
    }
    return true;
  }

  async resetCooldown(): Promise<boolean> {
    this.cooldownUntil = 0;
    this.lastErrorCode = null;
    this.lastErrorCategory = null;
    this.lastErrorMessage = null;
    try {
      await fetch("/api/gemini/reset-cooldown", { method: "POST" });
    } catch {
      // Ignore network errors
    }
    return this.initialize();
  }

  isConfigured(): boolean {
    return this.serverConfigured;
  }

  isReady(): boolean {
    if (!this.serverConnected || !this.serverConfigured) return false;
    if (this.consentDecision !== "granted") return false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
    if (this.isInCooldown()) return false;
    return true;
  }

  getState(): GeminiState {
    const inCooldown = this.isInCooldown();
    const cooldownRemainingSec = inCooldown
      ? Math.max(1, Math.ceil((this.cooldownUntil - Date.now()) / 1000))
      : 0;
    const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;

    let status: AIProviderStatusCode = "BASIC MODE";
    let lifecycleState: ModelLifecycleState = "Unavailable";
    let detail = "";

    if (!this.serverConnected) {
      status = "UNAVAILABLE";
      lifecycleState = "Unavailable";
      detail = "Server connection unavailable — using local AI or Built-in Helper.";
    } else if (!this.serverConfigured) {
      status = "UNAVAILABLE";
      lifecycleState = "Not installed";
      detail = "Server GEMINI_API_KEY is not configured — using local AI or built-in helper.";
    } else if (isOffline) {
      status = "UNAVAILABLE";
      lifecycleState = "Unavailable";
      detail = "Internet connection lost — switched automatically to local backup AI.";
    } else if (inCooldown || this.lastErrorCode) {
      status = "ERROR";
      lifecycleState = "Failed";
      detail =
        this.lastErrorMessage ??
        "Gemini temporarily paused after an error — using backup AI.";
    } else if (this.consentDecision === "declined") {
      status = "BASIC MODE";
      lifecycleState = "Unavailable";
      detail = "Paused by your privacy choice — keeping text local or in Built-in Helper.";
    } else if (this.consentDecision === "unset") {
      status = "BASIC MODE";
      lifecycleState = "Unavailable";
      detail = "Server API key is configured — click Allow Google Gemini to enable cloud replies.";
    } else {
      status = "READY";
      lifecycleState = "Ready";
      detail = `Primary AI ready via Central KindBean AI Service (${this.modelName}).`;
    }

    const apiAvailable =
      this.serverConnected &&
      this.serverConfigured &&
      !isOffline &&
      !inCooldown &&
      this.lastErrorCode !== "INVALID_KEY";

    return {
      status,
      lifecycleState,
      enabled: this.consentDecision === "granted" && this.serverConfigured,
      consentDecision: this.consentDecision,
      serverConnected: this.serverConnected,
      serverConfigured: this.serverConfigured,
      apiAvailable,
      modelName: this.modelName,
      cooldownUntil: this.cooldownUntil,
      cooldownRemainingSec,
      lastErrorCode: isOffline ? "NETWORK_OFFLINE" : this.lastErrorCode,
      lastErrorCategory: isOffline ? "network_error" : this.lastErrorCategory,
      lastErrorMessage: isOffline
        ? "Internet connection lost. Local AI and Built-in Helper still work offline."
        : this.lastErrorMessage,
      detail,
    };
  }

  private recordFailure(
    code: GeminiErrorCode,
    message: string,
    retryAfterSec = 0,
    errorCategory?: string
  ): void {
    this.lastErrorCode = code;
    this.lastErrorCategory = errorCategory ?? code.toLowerCase();
    this.lastErrorMessage = message;
    if (code === "QUOTA_EXCEEDED") {
      this.cooldownUntil = Date.now() + Math.max(60, retryAfterSec || 600) * 1000;
    } else if (code === "RATE_LIMITED") {
      this.cooldownUntil = Date.now() + Math.max(30, retryAfterSec || 60) * 1000;
    } else if (code === "INVALID_KEY" || code === "MODEL_NOT_FOUND") {
      this.cooldownUntil = Date.now() + 120_000;
    } else if (code === "SERVICE_UNAVAILABLE" || code === "NETWORK_ERROR") {
      this.cooldownUntil = Date.now() + 20_000;
    }
  }

  async generate(options: {
    feature?: GeminiFeatureId;
    systemInstruction: string;
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    jsonMode?: boolean;
    onToken?: (partialText: string) => void;
  }): Promise<{ text: string; stoppedEarly: boolean; modelId: string }> {
    if (!this.serverConnected) {
      throw new GeminiProviderError(
        "SERVER_ERROR",
        "KindBean server connection is unavailable.",
        0,
        "server_error"
      );
    }
    if (!this.serverConfigured) {
      throw new GeminiProviderError(
        "NOT_CONFIGURED",
        "Gemini API is not configured on the server.",
        0,
        "not_configured"
      );
    }
    if (this.consentDecision !== "granted") {
      throw new GeminiProviderError(
        "CONSENT_REQUIRED",
        "Please allow External Gemini AI first before sending input to Gemini.",
        0,
        "consent_required"
      );
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw new GeminiProviderError(
        "NETWORK_OFFLINE",
        "Internet connection lost. Using offline local AI or built-in helper instead.",
        0,
        "network_error"
      );
    }
    if (this.isInCooldown()) {
      const remaining = Math.max(1, Math.ceil((this.cooldownUntil - Date.now()) / 1000));
      throw new GeminiProviderError(
        this.lastErrorCode ?? "QUOTA_EXCEEDED",
        this.lastErrorMessage ??
          `Gemini cooldown active (${remaining}s remaining). Using backup AI.`,
        remaining,
        this.lastErrorCategory ?? "quota_exceeded"
      );
    }

    const controller = new AbortController();
    this.abortController = controller;
    let accumulated = "";

    try {
      let response: Response;
      try {
        response = await fetch("/api/ai/execute", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            feature: options.feature ?? "custom",
            messages: options.messages,
            systemInstruction: options.systemInstruction,
            stream: !options.jsonMode,
            jsonMode: Boolean(options.jsonMode),
          }),
        });
      } catch (networkErr) {
        if (controller.signal.aborted) {
          return { text: "", stoppedEarly: true, modelId: this.modelName };
        }
        const isOfflineNow = typeof navigator !== "undefined" && navigator.onLine === false;
        const code: GeminiErrorCode = isOfflineNow ? "NETWORK_OFFLINE" : "NETWORK_ERROR";
        const msg = isOfflineNow
          ? "Internet connection lost while reaching Gemini."
          : networkErr instanceof Error
          ? `Could not reach KindBean AI Service (${networkErr.message}).`
          : "Gemini API is currently unreachable.";
        this.recordFailure(code, msg, 0, "network_error");
        throw new GeminiProviderError(code, msg, 0, "network_error");
      }

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as {
          errorCode?: GeminiErrorCode;
          errorCategory?: string;
          retryAfterSec?: number;
          error?: string;
        };
        const code: GeminiErrorCode =
          errPayload.errorCode ??
          (response.status === 429
            ? "QUOTA_EXCEEDED"
            : response.status === 403
            ? "INVALID_KEY"
            : response.status >= 500
            ? "SERVER_ERROR"
            : "SERVICE_UNAVAILABLE");
        const msg =
          errPayload.error ??
          (code === "QUOTA_EXCEEDED"
            ? "Gemini quota exceeded. KindBean switched to backup AI."
            : "Gemini API is temporarily unavailable.");
        this.recordFailure(code, msg, errPayload.retryAfterSec ?? 0, errPayload.errorCategory);
        throw new GeminiProviderError(
          code,
          msg,
          errPayload.retryAfterSec ?? 0,
          errPayload.errorCategory
        );
      }

      this.lastErrorCode = null;
      this.lastErrorCategory = null;
      this.lastErrorMessage = null;

      const contentType = response.headers.get("content-type") ?? "";
      if (options.jsonMode || contentType.includes("application/json")) {
        const data = (await response.json()) as { text?: string };
        accumulated = data.text ?? "";
      } else if (response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done || controller.signal.aborted) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (payload === "[DONE]") break;
            try {
              const parsed = JSON.parse(payload) as {
                text?: string;
                error?: string;
                errorCode?: GeminiErrorCode;
                errorCategory?: string;
              };
              if (parsed.error) {
                const code = parsed.errorCode ?? "SERVICE_UNAVAILABLE";
                this.recordFailure(code, parsed.error, 0, parsed.errorCategory);
                throw new GeminiProviderError(code, parsed.error, 0, parsed.errorCategory);
              }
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

      return {
        text: accumulated.trim(),
        stoppedEarly: controller.signal.aborted,
        modelId: this.modelName,
      };
    } finally {
      this.abortController = null;
    }
  }

  stopGeneration(): void {
    this.abortController?.abort();
  }

  unload(): void {
    this.abortController?.abort();
  }
}
