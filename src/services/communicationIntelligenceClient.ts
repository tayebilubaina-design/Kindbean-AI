import { kindBeanAIRouter } from "../ai/KindBeanAIRouter";
import type {
  AlternativeSolutionsRequest,
  AlternativeSolutionsResult,
  CommunicationToneLabel,
  ConflictMediationRequest,
  ConflictMediationResult,
  ConflictSolutionOption,
  EmotionToneAnalysisResult,
  EmotionToneRequest,
  PrimaryEmotionLabel,
  QualityMetric,
} from "../types/communicationIntelligence";

const REQUEST_TIMEOUT_MS = 35_000;

const VALID_PRIMARY_EMOTIONS = new Set<PrimaryEmotionLabel>([
  "Happiness",
  "Sadness",
  "Anger",
  "Frustration",
  "Anxiety",
  "Disappointment",
  "Excitement",
  "Gratitude",
  "Empathy",
  "Sarcasm",
  "Neutrality",
  "Mixed emotions",
]);

const VALID_TONES = new Set<CommunicationToneLabel>([
  "Polite",
  "Professional",
  "Aggressive",
  "Passive-aggressive",
  "Sarcastic",
  "Supportive",
  "Empathetic",
  "Assertive",
  "Defensive",
  "Dismissive",
  "Friendly",
  "Formal",
  "Informal",
  "Constructive",
]);

interface ApiPayload<T> {
  ok?: boolean;
  result?: T;
  error?: string;
  errorCode?: string;
  fallbackAllowed?: boolean;
}

function createCombinedSignal(externalSignal?: AbortSignal): {
  signal: AbortSignal;
  cleanup: () => void;
  wasTimedOut: () => boolean;
} {
  const controller = new AbortController();
  let timedOut = false;

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    wasTimedOut: () => timedOut,
    cleanup: () => {
      window.clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    },
  };
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first !== -1 && last > first) {
    return tryParse(cleaned.slice(first, last + 1));
  }
  return null;
}

function clampScore(v: unknown, fallback = 50): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function asStringArray(v: unknown, max = 6): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim())
    .slice(0, max);
}

function parseLocalQualityMetric(raw: unknown): QualityMetric | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const score = clampScore(obj.score, -1);
  if (score < 0) return null;
  const note = asString(obj.note);
  if (!note) return null;
  const level: "Low" | "Moderate" | "High" =
    score >= 70 ? "High" : score >= 40 ? "Moderate" : "Low";
  return { score, level, note };
}

function parseLocalEmotionTone(
  rawText: string,
  req: EmotionToneRequest
): EmotionToneAnalysisResult | null {
  const obj = extractJsonObject(rawText);
  if (!obj) return null;

  const rawPrimary = asString(obj.primaryEmotion) as PrimaryEmotionLabel;
  const primaryEmotion: PrimaryEmotionLabel = VALID_PRIMARY_EMOTIONS.has(rawPrimary)
    ? rawPrimary
    : "Neutrality";

  const rawTones = asStringArray(obj.communicationTones, 4).filter((t): t is CommunicationToneLabel =>
    VALID_TONES.has(t as CommunicationToneLabel)
  );
  if (rawTones.length === 0) return null;

  const intensityObj =
    obj.emotionalIntensity && typeof obj.emotionalIntensity === "object"
      ? (obj.emotionalIntensity as Record<string, unknown>)
      : null;
  const intensityScore = clampScore(intensityObj?.score, -1);
  if (intensityScore < 0) return null;

  const qualityObj =
    obj.communicationQuality && typeof obj.communicationQuality === "object"
      ? (obj.communicationQuality as Record<string, unknown>)
      : null;
  const clarity = parseLocalQualityMetric(qualityObj?.clarity);
  const respectfulness = parseLocalQualityMetric(qualityObj?.respectfulness);
  const empathy = parseLocalQualityMetric(qualityObj?.empathy);
  const constructiveness = parseLocalQualityMetric(qualityObj?.constructiveness);
  if (!clarity || !respectfulness || !empathy || !constructiveness) return null;

  const perceptionObj =
    obj.recipientPerception && typeof obj.recipientPerception === "object"
      ? (obj.recipientPerception as Record<string, unknown>)
      : null;
  const perceptionSummary = asString(perceptionObj?.summary);
  const possibleInterpretations = asStringArray(perceptionObj?.possibleInterpretations, 4);
  if (!perceptionSummary || possibleInterpretations.length === 0) return null;

  const rewritesObj =
    obj.rewrites && typeof obj.rewrites === "object"
      ? (obj.rewrites as Record<string, unknown>)
      : null;
  const gentle = asString(rewritesObj?.gentle);
  const balanced = asString(rewritesObj?.balanced);
  const professional = asString(rewritesObj?.professional);
  if (!gentle || !balanced || !professional) return null;

  const improvementSuggestions = asStringArray(obj.improvementSuggestions, 3);
  if (improvementSuggestions.length === 0) return null;

  const intensityLabel: "Low" | "Moderate" | "Elevated" | "High" =
    intensityScore >= 75
      ? "High"
      : intensityScore >= 50
      ? "Elevated"
      : intensityScore >= 25
      ? "Moderate"
      : "Low";

  const wordCount = req.message.trim().split(/\s+/).filter(Boolean).length;
  const isShortOrAmbiguous = wordCount <= 5 || req.message.trim().length <= 24;

  return {
    originalMessage: req.message.trim(),
    context: req.context?.trim() || null,
    recipient: req.recipient?.trim() || null,
    primaryEmotion,
    secondaryEmotions: asStringArray(obj.secondaryEmotions, 3),
    communicationTones: rawTones,
    emotionalIntensity: {
      score: intensityScore,
      label: intensityLabel,
      disclaimer:
        "AI estimate based solely on wording — not a psychological diagnosis or certainty.",
    },
    communicationQuality: {
      clarity,
      respectfulness,
      empathy,
      constructiveness,
      disclaimer:
        "These indicators are AI communication estimates, not objective or permanent judgements.",
    },
    recipientPerception: {
      summary: perceptionSummary,
      possibleInterpretations,
    },
    potentialRisks: asStringArray(obj.potentialRisks, 4),
    improvementSuggestions,
    rewrites: { gentle, balanced, professional },
    uncertaintyNote:
      asString(obj.uncertaintyNote) ||
      (isShortOrAmbiguous
        ? "Because this message is very brief, its tone depends strongly on your relationship and conversation history."
        : "Tone interpretation can vary based on shared context and relationship dynamics."),
    isShortOrAmbiguous,
    providerKey: "webllm",
    modeUsed: "WebLLM On-Device AI (Local Backup)",
  };
}

function parseLocalSolutions(raw: unknown): ConflictSolutionOption[] | null {
  if (!Array.isArray(raw) || raw.length < 3) return null;
  const expectedTypes: ConflictSolutionOption["type"][] = [
    "Simple Solution",
    "Compromise Solution",
    "Long-Term Solution",
  ];
  const out: ConflictSolutionOption[] = [];
  for (let i = 0; i < 3; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const obj = item as Record<string, unknown>;
    const title = asString(obj.title);
    const summary = asString(obj.summary);
    const personOneAction = asString(obj.personOneAction);
    const personTwoAction = asString(obj.personTwoAction);
    const sharedAgreement = asString(obj.sharedAgreement);
    if (!title || !summary || !personOneAction || !personTwoAction || !sharedAgreement) {
      return null;
    }
    out.push({
      type: expectedTypes[i],
      title,
      summary,
      personOneAction,
      personTwoAction,
      sharedAgreement,
    });
  }
  return out;
}

async function postJson<T>(
  url: string,
  payload: unknown,
  externalSignal?: AbortSignal
): Promise<
  | { ok: true; data: T }
  | { ok: false; error: string; fallbackAllowed: boolean; aborted: boolean }
> {
  const { signal, cleanup, wasTimedOut } = createCombinedSignal(externalSignal);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });

    const parsed = (await response.json().catch(() => null)) as ApiPayload<T> | null;

    if (!response.ok || !parsed?.ok || !parsed.result) {
      return {
        ok: false,
        error:
          parsed?.error ||
          (response.status === 429
            ? "KindBean AI is receiving many requests right now. Please wait a few seconds and try again."
            : "KindBean AI could not complete this analysis right now. Please try again."),
        fallbackAllowed: Boolean(parsed?.fallbackAllowed),
        aborted: false,
      };
    }

    return { ok: true, data: parsed.result };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      if (wasTimedOut()) {
        return {
          ok: false,
          error: "The AI analysis took longer than expected and timed out. Please try again.",
          fallbackAllowed: true,
          aborted: false,
        };
      }
      return {
        ok: false,
        error: "Request cancelled.",
        fallbackAllowed: false,
        aborted: true,
      };
    }

    return {
      ok: false,
      error: "Could not reach KindBean's AI server. Check your internet connection and try again.",
      fallbackAllowed: true,
      aborted: false,
    };
  } finally {
    cleanup();
  }
}

/**
 * Logical service: analyzeEmotionAndTone()
 * Uses KindBean's backend Gemini service first; falls back to WebLLM on-device AI
 * only when cloud AI is unavailable/declined AND WebLLM is genuinely loaded and returns valid JSON.
 * Never fabricates fake analysis results.
 */
export async function analyzeEmotionAndTone(
  req: EmotionToneRequest,
  signal?: AbortSignal
): Promise<EmotionToneAnalysisResult> {
  const cleanedMessage = req.message.trim();
  if (!cleanedMessage) {
    throw new Error("Please enter a message for KindBean to analyse.");
  }

  const aiSnap = kindBeanAIRouter.getStatus();
  const cloudAllowed = aiSnap.cloudConsentDecision !== "declined" && aiSnap.isOnline;

  if (cloudAllowed) {
    const serverRes = await postJson<EmotionToneAnalysisResult>(
      "/api/intelligence/emotion-tone",
      {
        message: cleanedMessage,
        context: req.context ?? "",
        recipient: req.recipient ?? "",
      },
      signal
    );

    if (serverRes.ok) {
      return serverRes.data;
    }

    if (serverRes.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    if (!serverRes.fallbackAllowed || !kindBeanAIRouter.webllm.isReady()) {
      throw new Error(serverRes.error);
    }
  }

  // Genuine local WebLLM backup only if loaded and ready
  if (kindBeanAIRouter.webllm.isReady()) {
    const localPrompt = `Return ONLY valid JSON for Emotion & Tone Intelligence.
Message: ${cleanedMessage}
Context: ${req.context || "Not specified"}
Recipient: ${req.recipient || "Not specified"}
JSON keys required: primaryEmotion, secondaryEmotions (array), communicationTones (array), emotionalIntensity {score}, communicationQuality {clarity:{score,note}, respectfulness:{score,note}, empathy:{score,note}, constructiveness:{score,note}}, recipientPerception {summary, possibleInterpretations}, potentialRisks (array), improvementSuggestions (array), rewrites {gentle, balanced, professional}, uncertaintyNote.`;

    try {
      const localOut = await kindBeanAIRouter.webllm.generate({
        systemInstruction:
          "You are KindBean Emotion & Tone Intelligence. Respond with strictly valid JSON only, preserving original meaning without inventing facts.",
        messages: [{ role: "user", content: localPrompt }],
        temperature: 0.35,
        maxTokens: 700,
      });

      if (localOut.text) {
        const validated = parseLocalEmotionTone(localOut.text, req);
        if (validated) {
          return validated;
        }
      }
    } catch {
      // Fall through to clean error below
    }

    throw new Error(
      "On-device AI could not produce a complete structured analysis for this message. Please enable Google Gemini in AI Control Centre or try again."
    );
  }

  throw new Error(
    aiSnap.cloudConsentDecision === "declined"
      ? "Cloud AI is currently turned off and no on-device model is loaded. Enable Gemini AI or load WebLLM in AI Control Centre to run this analysis."
      : "KindBean AI is currently unavailable. Please check your connection or AI Control Centre and try again."
  );
}

/**
 * Logical service: mediateConflict()
 * Calls KindBean's backend Conflict Mediator endpoint with strict neutral JSON validation.
 */
export async function mediateConflict(
  req: ConflictMediationRequest,
  signal?: AbortSignal
): Promise<ConflictMediationResult> {
  const p1 = req.personOnePerspective.trim();
  const p2 = req.personTwoPerspective.trim();

  if (!p1) {
    throw new Error("Please share your side of the story before requesting mediation.");
  }
  if (!p2) {
    throw new Error(
      "Please enter the other person's perspective so KindBean can mediate neutrally between both sides."
    );
  }

  const aiSnap = kindBeanAIRouter.getStatus();
  if (aiSnap.cloudConsentDecision === "declined") {
    throw new Error(
      "AI Conflict Mediator requires Google Gemini AI for deep neutral multi-stage analysis. You can enable Gemini AI in AI Control Centre."
    );
  }

  const serverRes = await postJson<ConflictMediationResult>(
    "/api/mediation/analyze",
    {
      personOnePerspective: p1,
      personTwoPerspective: p2,
      relationship: req.relationship ?? "",
      conflictCategory: req.conflictCategory ?? "",
    },
    signal
  );

  if (serverRes.ok) {
    return serverRes.data;
  }

  if (serverRes.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  throw new Error(serverRes.error);
}

/**
 * Logical service: generateAlternativeSolutions()
 * Generates three fresh alternative solutions using existing mediation context.
 */
export async function generateAlternativeSolutions(
  req: AlternativeSolutionsRequest,
  signal?: AbortSignal
): Promise<AlternativeSolutionsResult> {
  const aiSnap = kindBeanAIRouter.getStatus();
  if (aiSnap.cloudConsentDecision === "declined") {
    if (kindBeanAIRouter.webllm.isReady()) {
      try {
        const localOut = await kindBeanAIRouter.webllm.generate({
          systemInstruction: "Return valid JSON only for KindBean AI Conflict Mediator.",
          messages: [
            {
              role: "user",
              content: `Generate 3 fresh neutral mediation solutions (Simple Solution, Compromise Solution, Long-Term Solution) in valid JSON: { "note": "...", "proposedSolutions": [{ "type": "...", "title": "...", "summary": "...", "personOneAction": "...", "personTwoAction": "...", "sharedAgreement": "..." }] }. Avoid repeating: ${req.existingSolutionTitles.join(", ")}. Overview: ${req.existingOverview}`,
            },
          ],
          temperature: 0.45,
          maxTokens: 650,
        });

        if (localOut.text) {
          const parsed = extractJsonObject(localOut.text);
          const sols = parseLocalSolutions(parsed?.proposedSolutions);
          if (sols) {
            return {
              proposedSolutions: sols,
              note:
                asString(parsed?.note) ||
                "Fresh alternative solutions generated locally using your existing mediation context.",
              providerKey: "webllm",
              modeUsed: "WebLLM On-Device AI (Local Backup)",
            };
          }
        }
      } catch {
        // Fall through to clean error below
      }
    }

    throw new Error(
      "Enable Gemini AI in AI Control Centre to generate alternative mediation solutions."
    );
  }

  const serverRes = await postJson<AlternativeSolutionsResult>(
    "/api/mediation/alternatives",
    req,
    signal
  );

  if (serverRes.ok) {
    return serverRes.data;
  }

  if (serverRes.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  throw new Error(serverRes.error);
}
