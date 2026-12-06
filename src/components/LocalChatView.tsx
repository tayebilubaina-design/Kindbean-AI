import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
  Trash2,
} from "lucide-react";
import { useAIProvider } from "../context/AIProviderContext";
import {
  KINDBEAN_CHAT_SYSTEM_PROMPT,
  checkAgeAppropriateOutput,
  runSafetyPrecheck,
  type SafetyPrecheckResult,
} from "../services/safety";
import type { ChatMessage } from "../types/kindbean";

interface LocalChatViewProps {
  onOpenEngineSetup: () => void;
}

const SUGGESTED_QUESTIONS = [
  {
    topic: "Friendship",
    prompt: "Two of my close friends stopped talking to each other and want me to pick a side. What can I say?",
  },
  {
    topic: "Apologies",
    prompt: "I accidentally shared an embarrassing photo in our group chat and my friend is upset. How do I apologize sincerely?",
  },
  {
    topic: "Teamwork",
    prompt: "In our Grade 8 science project, one teammate isn't replying to messages. How can I bring it up respectfully?",
  },
  {
    topic: "Online Kindness",
    prompt: "Someone left a mean comment under a classmate's art post. What's a safe, supportive way to respond?",
  },
  {
    topic: "Everyday Worries",
    prompt: "I feel nervous before presenting in front of class tomorrow. Can you share two calm prep steps?",
  },
];

export function LocalChatView({ onOpenEngineSetup }: LocalChatViewProps) {
  const {
    hardware,
    activeLoadedProvider,
    activeLoadedModelId,
    selectedProvider,
    status,
    progress,
    progressText,
    isGenerativeReady,
    loadSelectedProvider,
    generateCompletion,
    stopGeneration,
    resetEngineSession,
  } = useAIProvider();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streamingReply, setStreamingReply] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [safetyAlert, setSafetyAlert] = useState<SafetyPrecheckResult | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingReply]);

  const sendMessage = async (textOverride?: string) => {
    const raw = (textOverride ?? input).trim();
    if (!raw || isSending) return;

    setChatError(null);
    const precheck = runSafetyPrecheck(raw);

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: raw,
      createdAt: Date.now(),
      providerUsed: activeLoadedProvider ?? "basic",
      modelUsed: activeLoadedModelId ?? "kindbean-basic-rules-v2",
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textOverride) setInput("");

    if (!precheck.safeToSendToModel) {
      setSafetyAlert(precheck);
      const supportReply: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: [
          precheck.bannerTitle ?? "Please reach out for human support",
          precheck.bannerMessage ?? "",
          ...(precheck.supportResources ?? []).map((r) => `• ${r}`),
        ].join("\n\n"),
        createdAt: Date.now(),
        providerUsed: "basic",
        modelUsed: "kindbean-safety-guardrail",
        isFallback: true,
        safetyNotice: "Human-support recommendation displayed.",
      };
      setMessages([...nextHistory, supportReply]);
      return;
    }

    setSafetyAlert(precheck.promptInjectionDetected ? precheck : null);
    setIsSending(true);
    setStreamingReply("");

    try {
      const output = await generateCompletion({
        systemInstruction: KINDBEAN_CHAT_SYSTEM_PROMPT,
        messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        maxTokens: 550,
        temperature: 0.65,
        onToken: (partial) => {
          setStreamingReply(partial);
        },
      });

      const checked = checkAgeAppropriateOutput(output.text);
      const assistantMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: checked.safeText || "No response was generated before stopping.",
        createdAt: Date.now(),
        providerUsed: output.providerUsed,
        modelUsed: output.modelUsed,
        isFallback: output.isFallback,
        stoppedEarly: output.stoppedEarly,
        safetyNotice: checked.notice,
        statsText: output.statsText,
      };
      setMessages([...nextHistory, assistantMsg]);
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : "Could not generate a response."
      );
    } finally {
      setStreamingReply("");
      setIsSending(false);
    }
  };

  const handleRegenerate = async () => {
    if (isSending || messages.length === 0) return;
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === "user");
    if (lastUserIdx === -1) return;
    const actualIdx = messages.length - 1 - lastUserIdx;
    const truncated = messages.slice(0, actualIdx + 1);
    setMessages(truncated);
    setIsSending(true);
    setStreamingReply("");
    setChatError(null);

    try {
      const output = await generateCompletion({
        systemInstruction: KINDBEAN_CHAT_SYSTEM_PROMPT,
        messages: truncated.map((m) => ({ role: m.role, content: m.content })),
        maxTokens: 550,
        temperature: 0.72,
        onToken: (partial) => setStreamingReply(partial),
      });
      const checked = checkAgeAppropriateOutput(output.text);
      setMessages([
        ...truncated,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: checked.safeText,
          createdAt: Date.now(),
          providerUsed: output.providerUsed,
          modelUsed: output.modelUsed,
          isFallback: output.isFallback,
          stoppedEarly: output.stoppedEarly,
          safetyNotice: checked.notice,
          statsText: output.statsText,
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Regeneration failed.");
    } finally {
      setStreamingReply("");
      setIsSending(false);
    }
  };

  const handleNewConversation = async () => {
    if (isSending) stopGeneration();
    setMessages([]);
    setStreamingReply("");
    setSafetyAlert(null);
    setChatError(null);
    await resetEngineSession();
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard blocked in restricted iframe.
    }
  };

  const isLocalNeuralRunning =
    (activeLoadedProvider === "webllm" || activeLoadedProvider === "transformers") &&
    isGenerativeReady;
  const isDownloading = status === "downloading" || status === "loading";

  return (
    <div className="space-y-6">
      {/* Studio Header / Onboarding Split */}
      <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>KindBean Local Chat</span>
              <span aria-hidden="true">·</span>
              <span>
                {isLocalNeuralRunning
                  ? `Running Locally (${activeLoadedModelId})`
                  : activeLoadedProvider === "gemini" && isGenerativeReady
                  ? "Running via Server Gemini Proxy"
                  : "Basic Mode Active (No Local Model Loaded Yet)"}
              </span>
            </div>

            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Private, kind communication guidance right inside your browser
            </h1>

            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600">
              Talk through friendship dilemmas, group-project teamwork, sincere apologies, online
              kindness, and everyday school worries. When WebLLM is loaded, every word stays on your
              own device—no external inference API or Gemini key required.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
            {!isLocalNeuralRunning && (
              <button
                type="button"
                disabled={isDownloading || (selectedProvider === "webllm" && hardware?.compatibilityLevel === "incompatible")}
                onClick={() => {
                  if (selectedProvider === "webllm" || selectedProvider === "transformers") {
                    void loadSelectedProvider();
                  } else {
                    onOpenEngineSetup();
                  }
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                {isDownloading
                  ? `Loading Model (${progress}%)`
                  : selectedProvider === "webllm" && hardware?.compatibilityLevel === "incompatible"
                  ? "WebGPU Unavailable"
                  : "Load Local WebLLM Model"}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenEngineSetup}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Configure Provider & Hardware
            </button>

            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Lock className="h-3.5 w-3.5 text-emerald-700" />
              Session chats are private and never uploaded in local mode
            </span>
          </div>

          {isDownloading && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between text-xs text-slate-700">
                <span className="truncate pr-3">{progressText}</span>
                <span className="font-mono font-semibold tabular-nums">{progress}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-emerald-600 transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 lg:col-span-5">
          {!heroImgFailed ? (
            <img
              src="/src/assets/images/kindbean_studio_hero_1796388405831.jpg"
              alt="Minimalist plant sprout beside a student laptop on a sunlit desk"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="h-56 w-full object-cover lg:h-full"
            />
          ) : (
            <div className="flex h-56 w-full flex-col items-center justify-center bg-gradient-to-br from-emerald-50 via-slate-50 to-sky-50 p-6 text-center lg:h-full">
              <span className="font-display text-base font-semibold text-slate-800">
                KindBean 2.0 Local Workspace
              </span>
              <span className="mt-1 text-xs text-slate-500">
                Browser-native WebGPU conversational studio
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Main Chat Console */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        {/* Chat Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">Session Thread</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{messages.length} messages</span>
            <span aria-hidden="true">·</span>
            <span>
              {isLocalNeuralRunning
                ? "Local AI Active"
                : activeLoadedProvider === "gemini" && isGenerativeReady
                ? "Gemini Server Active"
                : "Basic Mode (Rule Helper)"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleNewConversation()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              New Chat
            </button>
            <button
              type="button"
              onClick={() => void handleNewConversation()}
              disabled={messages.length === 0 && !isSending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
            <button
              type="button"
              onClick={() => void resetEngineSession()}
              disabled={!isLocalNeuralRunning}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              title="Reset KV cache memory in the loaded local model"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Memory
            </button>
          </div>
        </div>

        {/* Safety Alert Banner */}
        {safetyAlert && (
          <div
            className={`mx-5 mt-4 rounded-xl border p-4 text-xs ${
              safetyAlert.requiresHumanSupportBanner
                ? "border-red-200 bg-red-50 text-red-950"
                : "border-amber-200 bg-amber-50 text-amber-950"
            }`}
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">{safetyAlert.bannerTitle}</p>
                <p className="mt-1 leading-relaxed">{safetyAlert.bannerMessage}</p>
              </div>
            </div>
          </div>
        )}

        {/* Messages Area */}
        <div className="max-h-[460px] min-h-[300px] space-y-4 overflow-y-auto px-5 py-5">
          {messages.length === 0 && !streamingReply ? (
            <div className="py-4">
              <p className="text-sm font-medium text-slate-800">
                Try a conversation starter (or write your own question below):
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {SUGGESTED_QUESTIONS.map((item) => (
                  <button
                    key={item.topic}
                    type="button"
                    onClick={() => void sendMessage(item.prompt)}
                    className="flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left transition-colors hover:border-emerald-300 hover:bg-emerald-50/40"
                  >
                    <span className="text-xs font-semibold text-emerald-800">
                      {item.topic}
                    </span>
                    <span className="mt-1 text-xs leading-relaxed text-slate-700">
                      {item.prompt}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg, idx) => {
                const isLastAssistant =
                  msg.role === "assistant" && idx === messages.length - 1;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === "user" ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`max-w-3xl rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        msg.role === "user"
                          ? "bg-slate-900 text-white"
                          : "border border-slate-200 bg-slate-50 text-slate-900"
                      }`}
                    >
                      {msg.content}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{msg.role === "user" ? "You" : "KindBean"}</span>
                      {msg.role === "assistant" && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11px]">{msg.modelUsed}</span>
                          {msg.statsText && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{msg.statsText}</span>
                            </>
                          )}
                          {msg.stoppedEarly && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700">Stopped early</span>
                            </>
                          )}
                          {msg.isFallback && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700">Basic Mode fallback</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copy
                              </>
                            )}
                          </button>
                          {isLastAssistant && !isSending && (
                            <>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={() => void handleRegenerate()}
                                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Regenerate
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              {isSending && (
                <div className="flex flex-col items-start">
                  <div className="max-w-3xl rounded-2xl border border-emerald-200 bg-emerald-50/40 px-4 py-3 text-sm leading-relaxed text-slate-900 whitespace-pre-wrap">
                    {streamingReply || "Generating response locally..."}
                  </div>
                  <div className="mt-1.5 text-xs text-slate-500">
                    KindBean · Streaming output
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={threadEndRef} />
        </div>

        {chatError && (
          <div className="mx-5 mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{chatError}</span>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="border-t border-slate-200 p-4"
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
              placeholder="Ask about friendship, school teamwork, apologies, digital kindness, or everyday worries..."
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
            />
            <div className="flex items-center gap-2 shrink-0">
              {isSending ? (
                <button
                  type="button"
                  onClick={stopGeneration}
                  className="inline-flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap shrink-0"
                >
                  <Square className="h-4 w-4 fill-current" />
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
                >
                  <Send className="h-4 w-4" />
                  Send
                </button>
              )}
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Reminder: KindBean is an AI educational tool, not a human friend or professional counsellor.
            For serious personal or safety concerns, always talk with a trusted adult.
          </p>
        </form>
      </section>
    </div>
  );
}
