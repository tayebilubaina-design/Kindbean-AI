import type { AIProviderStatusCode } from "./TransformersProvider";

export type GeminiErrorCode =
  | "QUOTA_EXCEEDED"
  | "RATE_LIMITED"
  | "INVALID_KEY"
  | "MODEL_NOT_FOUND"
  | "SERVICE_UNAVAILABLE"
  | "NETWORK_OFFLINE"
  | "NOT_CONFIGURED"
  | "CONSENT_REQUIRED";

export type CloudConsentDecision = "unset" | "granted" | "declined";

const CONSENT_STORAGE_KEY = "kindbean_cloud_ai_consent";

export class GeminiProviderError extends Error {
  readonly code: GeminiErrorCode;
  readonly retryAfterSec: number;

  constructor(code: GeminiErrorCode, message: string, retryAfterSec = 0) {
    super(message);
    this.name = "GeminiProviderError";
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}

export interface GeminiState {
  status: AIProviderStatusCode;
  enabled: boolean;
  consentDecision: CloudConsentDecision;
  serverConfigured: boolean;
  modelName: string;
  cooldownUntil: number;
  cooldownRemainingSec: number;
  lastErrorCode: GeminiErrorCode | null;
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
  private serverConfigured = false;
  private consentDecision: CloudConsentDecision = readStoredConsent();
  private abortController: AbortController | null = null;
  private modelName = "gemini-4-hydrogen";
  private cooldownUntil = 0;
  private lastErrorCode: GeminiErrorCode | null = null;
  private lastErrorMessage: string | null = null;

  async initialize(): Promise<boolean> {
    try {
      const res = await fetch("/api/health");
      const data = (await res.json()) as {
        geminiAvailable?: boolean;
        geminiModel?: string;
        geminiCooldownRemainingSec?: number;
        geminiCooldownReason?: "QUOTA_EXCEEDED" | "RATE_LIMITED" | null;
      };
      this.serverConfigured = Boolean(data.geminiAvailable);
      if (data.geminiModel) {
        this.modelName = data.geminiModel;
      }
      if (typeof data.geminiCooldownRemainingSec === "number" && data.geminiCooldownRemainingSec > 0) {
        this.cooldownUntil = Date.now() + data.geminiCooldownRemainingSec * 1000;
        this.lastErrorCode = data.geminiCooldownReason ?? "QUOTA_EXCEEDED";
        this.lastErrorMessage =
          this.lastErrorCode === "RATE_LIMITED"
            ? "Gemini rate limit pause is active. KindBean is using backup AI."
            : "Gemini quota exceeded. KindBean paused Gemini calls to avoid repeated errors.";
      }
      return this.serverConfigured;
    } catch {
      this.serverConfigured = false;
      return false;
    }
  }

  setConsent(decision: CloudConsentDecision): void {
    this.consentDecision = decision;
    saveStoredConsent(decision);
    if (decision === "granted" && this.lastErrorCode === "CONSENT_REQUIRED") {
      this.lastErrorCode = null;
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
        (this.lastErrorCode === "QUOTA_EXCEEDED" || this.lastErrorCode === "RATE_LIMITED")
      ) {
        this.cooldownUntil = 0;
        this.lastErrorCode = null;
        this.lastErrorMessage = null;
      }
      return false;
    }
    return true;
  }

  async resetCooldown(): Promise<boolean> {
    this.cooldownUntil = 0;
    this.lastErrorCode = null;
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
    if (!this.serverConfigured) return false;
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
    let detail = "";

    if (!this.serverConfigured) {
      status = "UNAVAILABLE";
      detail = "Server GEMINI_API_KEY is not configured — using local AI or built-in helper.";
    } else if (this.consentDecision === "declined") {
      status = "BASIC MODE";
      detail = "Paused by your privacy choice — keeping text local or in Built-in Helper.";
    } else if (this.consentDecision === "unset") {
      status = "BASIC MODE";
      detail = "Available as Primary AI once you allow sending tool text to Gemini on the server.";
    } else if (isOffline) {
      status = "UNAVAILABLE";
      detail = "Internet connection lost — switched automatically to local backup AI.";
    } else if (inCooldown || this.lastErrorCode) {
      status = "ERROR";
      detail =
        this.lastErrorMessage ??
        "Gemini temporarily paused after an error — using backup AI.";
    } else {
      status = "READY";
      detail = `Primary AI ready via secure server proxy (${this.modelName}).`;
    }

    return {
      status,
      enabled: this.consentDecision === "granted" && this.serverConfigured,
      consentDecision: this.consentDecision,
      serverConfigured: this.serverConfigured,
      modelName: this.modelName,
      cooldownUntil: this.cooldownUntil,
      cooldownRemainingSec,
      lastErrorCode: isOffline ? "NETWORK_OFFLINE" : this.lastErrorCode,
      lastErrorMessage: isOffline
        ? "Internet connection lost. Local AI and Built-in Helper still work offline."
        : this.lastErrorMessage,
      detail,
    };
  }

  private recordFailure(code: GeminiErrorCode, message: string, retryAfterSec = 0): void {
    this.lastErrorCode = code;
    this.lastErrorMessage = message;
    if (code === "QUOTA_EXCEEDED") {
      this.cooldownUntil = Date.now() + Math.max(60, retryAfterSec || 600) * 1000;
    } else if (code === "RATE_LIMITED") {
      this.cooldownUntil = Date.now() + Math.max(30, retryAfterSec || 60) * 1000;
    } else if (code === "INVALID_KEY" || code === "MODEL_NOT_FOUND") {
      this.cooldownUntil = Date.now() + 120_000;
    } else if (code === "SERVICE_UNAVAILABLE") {
      this.cooldownUntil = Date.now() + 20_000;
    }
  }

  async generate(options: {
    systemInstruction: string;
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    jsonMode?: boolean;
    onToken?: (partialText: string) => void;
  }): Promise<{ text: string; stoppedEarly: boolean; modelId: string }> {
    if (!this.serverConfigured) {
      throw new GeminiProviderError(
        "NOT_CONFIGURED",
        "Gemini API is not configured on the server."
      );
    }
    if (this.consentDecision !== "granted") {
      throw new GeminiProviderError(
        "CONSENT_REQUIRED",
        "Please allow External Gemini AI first before sending input to Gemini."
      );
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw new GeminiProviderError(
        "NETWORK_OFFLINE",
        "Internet connection lost. Using offline local AI or built-in helper instead."
      );
    }
    if (this.isInCooldown()) {
      const remaining = Math.max(1, Math.ceil((this.cooldownUntil - Date.now()) / 1000));
      throw new GeminiProviderError(
        this.lastErrorCode ?? "QUOTA_EXCEEDED",
        this.lastErrorMessage ??
          `Gemini cooldown active (${remaining}s remaining). Using backup AI.`,
        remaining
      );
    }

    const controller = new AbortController();
    this.abortController = controller;
    let accumulated = "";

    try {
      let response: Response;
      try {
        response = await fetch("/api/gemini/chat", {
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
      } catch (networkErr) {
        if (controller.signal.aborted) {
          return { text: "", stoppedEarly: true, modelId: this.modelName };
        }
        const isOfflineNow = typeof navigator !== "undefined" && navigator.onLine === false;
        const code: GeminiErrorCode = isOfflineNow ? "NETWORK_OFFLINE" : "SERVICE_UNAVAILABLE";
        const msg = isOfflineNow
          ? "Internet connection lost while reaching Gemini."
          : networkErr instanceof Error
          ? `Could not reach Gemini server route (${networkErr.message}).`
          : "Gemini API is currently unreachable.";
        this.recordFailure(code, msg);
        throw new GeminiProviderError(code, msg);
      }

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as {
          errorCode?: GeminiErrorCode;
          retryAfterSec?: number;
          error?: string;
        };
        const code: GeminiErrorCode =
          errPayload.errorCode ??
          (response.status === 429
            ? "QUOTA_EXCEEDED"
            : response.status === 403
            ? "INVALID_KEY"
            : "SERVICE_UNAVAILABLE");
        const msg =
          errPayload.error ??
          (code === "QUOTA_EXCEEDED"
            ? "Gemini quota exceeded. KindBean switched to backup AI."
            : "Gemini API is temporarily unavailable.");
        this.recordFailure(code, msg, errPayload.retryAfterSec ?? 0);
        throw new GeminiProviderError(code, msg, errPayload.retryAfterSec ?? 0);
      }

      this.lastErrorCode = null;
      this.lastErrorMessage = null;

      if (options.jsonMode) {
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
              };
              if (parsed.error) {
                const code = parsed.errorCode ?? "SERVICE_UNAVAILABLE";
                this.recordFailure(code, parsed.error);
                throw new GeminiProviderError(code, parsed.error);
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
