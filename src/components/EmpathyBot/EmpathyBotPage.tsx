import React, { useEffect, useRef, useState } from "react";
import { Lock, RotateCcw, Send, ShieldAlert, Sparkles, Square } from "lucide-react";
import { kindAIController } from "../../ai/KindAIController";
import { useAppSession } from "../../context/AppSessionContext";
import { CloudAIConsentBanner, ProviderNoticeBanner } from "../AI/AIRouterNotice";

interface BubbleMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  modeUsed?: string;
  fallbackNotice?: string;
}

const STARTERS = [
  "Two friends want me to pick sides. What should I say?",
  "How do I write a sincere apology after snapping in a group chat?",
  "My teammate isn't helping on our project. How can I bring it up politely?",
  "I feel nervous before a big presentation tomorrow.",
];

function createBubbleId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function EmpathyBotPage() {
  const { theme, aiStatus, logLocalGuestActivity } = useAppSession();
  const [secretMode, setSecretMode] = useState(false);
  const [messages, setMessages] = useState<BubbleMessage[]>([]);
  const [input, setInput] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const isPink = theme === "pink-hero";
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";
  const userBubble = isPink ? "bg-pink-600 text-white" : "bg-sky-600 text-white";

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText]);

  const sendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed || isSending) return;

    setErrorMsg(null);
    const userMsg: BubbleMessage = {
      id: createBubbleId(),
      role: "user",
      content: trimmed,
    };

    const next = [...messages, userMsg];
    setMessages(next);
    if (!overrideText) setInput("");
    setIsSending(true);
    setStreamingText("");

    try {
      const res = await kindAIController.generateEmpathyResponse({
        messages: next.map((m) => ({ role: m.role, content: m.content })),
        secretMode,
        onToken: (partial) => setStreamingText(partial),
      });

      setMessages([
        ...next,
        {
          id: createBubbleId(),
          role: "assistant",
          content: res.text || "Let's pause and try again when you're ready.",
          modeUsed: res.modeUsed,
          fallbackNotice: res.fallbackNotice,
        },
      ]);

      logLocalGuestActivity(
        secretMode ? "Secret with Friends" : "EmpathyBot",
        secretMode ? "Used private reflection space" : "Chatted with EmpathyBot",
        "empathybot_used"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setErrorMsg(msg || "KindBean is temporarily unavailable. Please try again.");
    } finally {
      setStreamingText("");
      setIsSending(false);
    }
  };

  const handleReset = async () => {
    kindAIController.stopGeneration();
    await kindAIController.resetConversation();
    setMessages([]);
    setStreamingText("");
    setErrorMsg(null);
  };

  const handleModeToggle = async (nextSecret: boolean) => {
    if (nextSecret === secretMode) return;
    kindAIController.stopGeneration();
    await kindAIController.resetConversation();
    setSecretMode(nextSecret);
    setMessages([]);
    setStreamingText("");
    setErrorMsg(null);
  };

  const handleEnableLocalChat = async () => {
    await kindAIController.loadWebLLM();
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              {secretMode ? "Secret with Friends" : "EmpathyBot"}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
              {secretMode
                ? "A quiet, private space to talk through worries or mistakes. Nothing written here is shared with others or emailed to parents."
                : "Talk through friendship questions, school disagreements, apologies, teamwork, and everyday worries in a kind, respectful space."}
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => void handleModeToggle(false)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                !secretMode ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              EmpathyBot
            </button>
            <button
              type="button"
              onClick={() => void handleModeToggle(true)}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                secretMode ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              <Lock className="h-3 w-3" />
              Secret with Friends
            </button>
          </div>
        </div>

        <CloudAIConsentBanner secretMode={secretMode} />

        {/* Honest on-device WebLLM status & activation banner */}
        {aiStatus.webllm.status === "READY" &&
        (aiStatus.preferredProvider === "basic" ||
          (!aiStatus.autoSwitchEnabled &&
            aiStatus.preferredProvider !== "webllm" &&
            aiStatus.preferredProvider !== "auto")) ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950">
            <span>
              <strong>WebLLM is loaded, but paused by your AI setting:</strong>{" "}
              {aiStatus.webllm.selectedModel.displayName} is ready in GPU memory, while your
              provider setting is currently <strong>{aiStatus.preferredProvider}</strong>.
            </span>
            <button
              type="button"
              onClick={() => kindAIController.setPreferredProvider("webllm")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Use WebLLM Now
            </button>
          </div>
        ) : aiStatus.webllm.status === "READY" ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950">
            <span>
              <strong>Local Neural AI Ready:</strong> {aiStatus.webllm.selectedModel.displayName}{" "}
              is initialized on WebGPU and ready to generate original replies.
            </span>
            <span className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-700">
              {aiStatus.webllm.initializationStatus}
            </span>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
            <div>
              {aiStatus.webllm.status === "LOADING" ? (
                <span>
                  {aiStatus.webllm.lifecycleState === "Downloading"
                    ? `Downloading ${aiStatus.webllm.selectedModel.displayName} (${aiStatus.webllm.progress}%)...`
                    : `Initializing ${aiStatus.webllm.selectedModel.displayName} on WebGPU (${aiStatus.webllm.progress}%)...`}
                </span>
              ) : aiStatus.webllm.status === "ERROR" ? (
                <span className="text-rose-800">
                  <strong>WebLLM error:</strong>{" "}
                  {(aiStatus.webllm.error ?? "Initialization failed.").trim().replace(/\.?$/, ".")}{" "}
                  Active mode: <strong>{aiStatus.primaryProviderLabel}</strong>.
                </span>
              ) : aiStatus.webllm.status === "UNAVAILABLE" ? (
                <span className="text-amber-950">
                  <strong>WebLLM unavailable on this tab:</strong>{" "}
                  {aiStatus.webllm.error ??
                    aiStatus.webllm.hardware?.summary ??
                    "WebGPU is not exposed by this browser."}{" "}
                  Active mode: <strong>{aiStatus.primaryProviderLabel}</strong>.
                </span>
              ) : aiStatus.webllm.downloadStatus === "Cached" ? (
                <span>
                  <strong>{aiStatus.webllm.selectedModel.displayName}</strong> is downloaded &amp;
                  cached on your device, but not initialized into GPU memory yet. Active mode:{" "}
                  <strong>{aiStatus.primaryProviderLabel}</strong>.
                </span>
              ) : (
                <span>
                  Active mode: <strong>{aiStatus.primaryProviderLabel}</strong>. Want an optional
                  offline-capable AI backup? You can download WebLLM in your browser anytime.
                </span>
              )}
            </div>
            {aiStatus.webllm.status === "UNAVAILABLE" && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {aiStatus.webllm.hardware?.webgpuSupported &&
                  aiStatus.webllm.downloadStatus === "Cached" && (
                    <button
                      type="button"
                      onClick={() => void handleEnableLocalChat()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Retry Cached Model
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => void kindAIController.refreshWebLLMHardware(true, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-50 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Recheck WebGPU
                </button>
              </div>
            )}
            {aiStatus.webllm.status !== "LOADING" && aiStatus.webllm.status !== "UNAVAILABLE" && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {aiStatus.webllm.status === "ERROR" &&
                  aiStatus.webllm.selectedModel.id !== "SmolLM2-360M-Instruct-q4f16_1-MLC" && (
                    <button
                      type="button"
                      onClick={() =>
                        void kindAIController.loadWebLLM("SmolLM2-360M-Instruct-q4f16_1-MLC")
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Switch to SmolLM2 360M (Low Memory)
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => void handleEnableLocalChat()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {aiStatus.webllm.status === "ERROR"
                    ? "Retry WebLLM Initialisation"
                    : aiStatus.webllm.downloadStatus === "Cached"
                    ? `Initialise Cached ${aiStatus.webllm.selectedModel.displayName}`
                    : "Turn On Local WebLLM Backup"}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="flex flex-col rounded-3xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-3.5">
          <span className="text-xs font-medium text-slate-500">
            {aiStatus.primaryProviderLabel}
          </span>
          <button
            type="button"
            onClick={() => void handleReset()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New Chat
          </button>
        </div>

        {!aiStatus.isOnline && (
          <div className="px-6 pt-4">
            <ProviderNoticeBanner />
          </div>
        )}

        <div className="max-h-[440px] min-h-[300px] space-y-4 overflow-y-auto px-6 py-5">
          {messages.length === 0 && !streamingText ? (
            <div className="space-y-3 py-4">
              <p className="text-sm font-medium text-slate-700">
                Choose a conversation starter or write anything on your mind:
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {STARTERS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => void sendMessage(starter)}
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left text-xs leading-relaxed text-slate-700 transition-colors hover:bg-slate-100"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-2xl rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === "user"
                        ? userBubble
                        : "border border-slate-200 bg-slate-50 text-slate-900"
                    }`}
                  >
                    {m.content}
                  </div>
                  <span className="mt-1 text-[11px] text-slate-400">
                    {m.role === "user" ? "You" : m.modeUsed ?? "KindBean"}
                  </span>
                  {m.role === "assistant" && m.fallbackNotice && (
                    <span className="mt-0.5 max-w-2xl text-[11px] text-amber-800">
                      {m.fallbackNotice}
                    </span>
                  )}
                </div>
              ))}

              {isSending && (
                <div className="flex flex-col items-start">
                  <div className="max-w-2xl rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                    {streamingText ||
                      (aiStatus.webllm.status === "LOADING"
                        ? `Initializing ${aiStatus.webllm.selectedModel.displayName} into WebGPU (${aiStatus.webllm.progress}%)...`
                        : "Thinking kindly...")}
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={endRef} />
        </div>

        {errorMsg && (
          <div className="mx-6 mb-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="border-t border-slate-100 p-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Write what happened or ask for kind advice..."
              className="w-full resize-none rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
            />
            {isSending ? (
              <button
                type="button"
                onClick={() => kindAIController.stopGeneration()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0"
              >
                <Square className="h-4 w-4 fill-current" />
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 ${primaryBtn}`}
              >
                <Send className="h-4 w-4" />
                Send
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            KindBean is an AI helper, not a human or counsellor. If you&apos;re going through
            something serious, always reach out to a parent, teacher, or trusted adult.
          </p>
        </form>
      </section>
    </div>
  );
}
