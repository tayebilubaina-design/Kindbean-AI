import type { AIProviderStatusCode } from "./TransformersProvider";

export interface GeminiState {
  status: AIProviderStatusCode;
  enabled: boolean;
  serverConfigured: boolean;
  modelName: string;
  detail: string;
}

export class GeminiProvider {
  private serverConfigured = false;
  private enabled = false;
  private abortController: AbortController | null = null;
  private modelName = "gemini-4-hydrogen";

  async initialize(): Promise<boolean> {
    try {
      const res = await fetch("/api/health");
      const data = (await res.json()) as {
        geminiAvailable?: boolean;
        geminiModel?: string;
      };
      this.serverConfigured = Boolean(data.geminiAvailable);
      if (data.geminiModel) {
        this.modelName = data.geminiModel;
      }
      return this.serverConfigured;
    } catch {
      this.serverConfigured = false;
      return false;
    }
  }

  setEnabled(value: boolean): void {
    this.enabled = value && this.serverConfigured;
  }

  isReady(): boolean {
    return this.enabled && this.serverConfigured;
  }

  getState(): GeminiState {
    return {
      status: !this.serverConfigured
        ? "UNAVAILABLE"
        : this.enabled
        ? "READY"
        : "BASIC MODE",
      enabled: this.enabled,
      serverConfigured: this.serverConfigured,
      modelName: this.modelName,
      detail: !this.serverConfigured
        ? "Disabled — no server API key configured."
        : this.enabled
        ? "Cloud server proxy enabled by user."
        : "Server key available, currently disabled to keep inference local.",
    };
  }

  async generate(options: {
    systemInstruction: string;
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    jsonMode?: boolean;
    onToken?: (partialText: string) => void;
  }): Promise<{ text: string; stoppedEarly: boolean; modelId: string }> {
    if (!this.isReady()) {
      throw new Error("Gemini cloud provider is disabled.");
    }

    const controller = new AbortController();
    this.abortController = controller;
    let accumulated = "";

    try {
      const response = await fetch("/api/gemini/chat", {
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

      if (!response.ok) {
        throw new Error("Cloud AI is temporarily unavailable.");
      }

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
              const parsed = JSON.parse(payload) as { text?: string; error?: string };
              if (parsed.error) throw new Error(parsed.error);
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
    this.enabled = false;
  }
}
