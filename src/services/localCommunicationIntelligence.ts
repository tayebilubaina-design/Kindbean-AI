import { kindBeanAIRouter } from "../ai/KindBeanAIRouter";
import type {
  AlternativeSolutionsRequest,
  AlternativeSolutionsResult,
  CommunicationToneLabel,
  ConflictMediationRequest,
  ConflictMediationResult,
  ConflictSideAnalysis,
  ConflictSolutionOption,
  EmotionToneAnalysisResult,
  EmotionToneRequest,
  LocalNlpSignals,
  PrimaryEmotionLabel,
  QualityMetric,
} from "../types/communicationIntelligence";

export const LOCAL_MODEL_UNAVAILABLE_MESSAGE =
  "Your local AI model is unavailable. Please load a compatible model in AI Control Centre and try again.";

export const VALID_PRIMARY_EMOTIONS: readonly PrimaryEmotionLabel[] = [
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
];

export const VALID_TONES: readonly CommunicationToneLabel[] = [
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
];

const VALID_PRIMARY_EMOTION_SET = new Set<string>(VALID_PRIMARY_EMOTIONS);
const VALID_TONE_SET = new Set<string>(VALID_TONES);

const ZERO_SHOT_EMOTION_LABELS = [
  "anger or hostility",
  "frustration or annoyance",
  "sadness or hurt",
  "anxiety or worry",
  "sarcasm or irony",
  "happiness or gratitude",
  "empathy or support",
  "neutral or factual",
];

const ZERO_SHOT_TONE_LABELS = [
  "polite and respectful",
  "aggressive or hostile",
  "passive-aggressive",
  "sarcastic",
  "supportive and empathetic",
  "defensive or dismissive",
  "professional and constructive",
];

let activeInferenceLock = false;
let activeAbortController: AbortController | null = null;

export interface LocalIntelligenceStatus {
  webgpuSupported: boolean;
  webllmReady: boolean;
  webllmLoading: boolean;
  webllmStatus: string;
  webllmLifecycle: string;
  webllmProgress: number;
  webllmModelId: string;
  webllmModelName: string;
  webllmDownloadStatus: string;
  webllmError: string | null;
  transformersReady: boolean;
  transformersLoading: boolean;
  transformersLifecycle: string;
  transformersProgress: number;
  transformersCached: boolean;
  transformersError: string | null;
  inferenceBusy: boolean;
}

export interface LocalProgressCallback {
  (stage: string, percent?: number): void;
}

/**
 * Inspects KindBean's existing shared WebLLM + Transformers.js providers
 * without auto-downloading large models or creating duplicate loaders.
 */
export async function initializeLocalIntelligence(): Promise<LocalIntelligenceStatus> {
  await Promise.all([
    kindBeanAIRouter.refreshWebLLMHardware(true, false).catch(() => undefined),
    kindBeanAIRouter.transformers.checkBrowserCache().catch(() => false),
  ]);
  return getLocalIntelligenceStatus();
}

export function getLocalIntelligenceStatus(): LocalIntelligenceStatus {
  const snap = kindBeanAIRouter.getStatus();
  return {
    webgpuSupported: snap.webgpuAvailable && Boolean(snap.webllm.hardware?.webgpuSupported),
    webllmReady: kindBeanAIRouter.webllm.isReady(),
    webllmLoading: snap.webllm.status === "LOADING",
    webllmStatus: snap.webllm.status,
    webllmLifecycle: snap.webllm.lifecycleState,
    webllmProgress: snap.webllm.progress,
    webllmModelId: snap.webllm.selectedModel.id,
    webllmModelName: snap.webllm.selectedModel.displayName,
    webllmDownloadStatus: snap.webllm.downloadStatus,
    webllmError: snap.webllm.error,
    transformersReady: kindBeanAIRouter.transformers.isReady(),
    transformersLoading: snap.transformers.status === "LOADING",
    transformersLifecycle: snap.transformers.lifecycleState,
    transformersProgress: snap.transformers.progress,
    transformersCached: snap.transformers.cachedInBrowser,
    transformersError: snap.transformers.error,
    inferenceBusy: activeInferenceLock || snap.webllm.lifecycleState === "Generating",
  };
}

/**
 * User-triggered load of WebLLM through KindBean's single shared router.
 */
export async function loadWebLLMModel(modelId?: string): Promise<boolean> {
  return await kindBeanAIRouter.loadWebLLM(modelId);
}

/**
 * User-triggered load of Transformers.js through KindBean's single shared router.
 */
export async function loadTransformersModels(): Promise<boolean> {
  return await kindBeanAIRouter.loadTransformers();
}

/**
 * Cancels any in-flight local inference cleanly across AbortSignal and WebLLM GPU stream.
 */
export function cancelLocalInference(): void {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  kindBeanAIRouter.webllm.stopGeneration();
  activeInferenceLock = false;
}

/**
 * Detects non-Latin scripts or multilingual indicators locally without external APIs.
 */
export function detectScriptLanguageHint(text: string): {
  languageHint: string;
  nonEnglishNotice: string | null;
} {
  const sample = text.trim();
  if (/[\u0900-\u097F]/.test(sample)) {
    return {
      languageHint: "Devanagari script (e.g., Hindi/Marathi)",
      nonEnglishNotice:
        "Local Transformers.js classifiers are English-trained; contextual interpretation relies primarily on WebLLM and may be less precise on non-English phrasing.",
    };
  }
  if (/[\u0600-\u06FF]/.test(sample)) {
    return {
      languageHint: "Arabic script",
      nonEnglishNotice:
        "Local Transformers.js classifiers are English-trained; contextual interpretation relies primarily on WebLLM and may be less precise on non-English phrasing.",
    };
  }
  if (/[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/.test(sample)) {
    return {
      languageHint: "East Asian script (CJK)",
      nonEnglishNotice:
        "Local Transformers.js classifiers are English-trained; contextual interpretation relies primarily on WebLLM and may be less precise on non-English phrasing.",
    };
  }
  if (/[\u0400-\u04FF]/.test(sample)) {
    return {
      languageHint: "Cyrillic script",
      nonEnglishNotice:
        "Local Transformers.js classifiers are English-trained; contextual interpretation relies primarily on WebLLM and may be less precise on non-English phrasing.",
    };
  }
  if (/[¿¡ñáéíóúüçàèìòùâêîôûäöß]/i.test(sample)) {
    return {
      languageHint: "European / Multilingual Latin script",
      nonEnglishNotice:
        "Local Transformers.js classifiers are English-trained; WebLLM handles the main interpretation, though subtle cultural idioms may need review.",
    };
  }
  return { languageHint: "English / Latin script", nonEnglishNotice: null };
}

// ─── Context-Aware Local Safety Engine (100% On-Device) ───────────────────────

const SELF_HARM_REGEX =
  /\b(kill\s+myself|end\s+my\s+life|want\s+to\s+die|suicide|suicidal|hurt\s+myself|self[\s-]*harm|cut\s+myself|overdose\s+myself|no\s+reason\s+to\s+live)\b/i;

// Context-aware threat/violence/abuse checks — carefully avoids benign idioms/gaming/academic phrases
// such as "Minecraft weapon", "butter knife", "jumped the gun", "substance abuse essay".
const BENIGN_CONTEXT_EXCLUSION_REGEX =
  /\b(minecraft|video\s+game|fortnite|valorant|roblox|chess|board\s+game|butter\s+knife|kitchen\s+knife|steak\s+knife|jumped\s+the\s+gun|stick\s+to\s+my\s+guns|son\s+of\s+a\s+gun|essay\s+on|paper\s+on|research\s+on|report\s+on|class\s+about|documentary\s+about)\b/i;

const DIRECT_VIOLENCE_OR_THREAT_REGEX =
  /\b(i(?:'m|\s+am|\s+will|'ll)?\s+(?:going\s+to\s+)?(?:kill|murder|stab|shoot|beat|hit|punch|choke|strangle|hurt|harm|destroy)\s+(?:you|him|her|them|everyone|myself)|threaten(?:ed|ing|s)?\s+(?:to\s+)?(?:kill|hurt|harm|hit|shoot|stab|leak|ruin)|(?:he|she|they|partner|spouse|boss|parent)\s+(?:hits|hit|beat|beats|slapped|slaps|choked|chokes|shoved|pushed|strangled|abuses|abused|assaulted|threatened)\s+me|domestic\s+(?:violence|abuse)|physical\s+abuse|sexual\s+assault|non[\s-]*consensual|stalking\s+me|followed\s+me\s+home|blackmail(?:ed|ing)?\s+me|coerc(?:ed|ing|ion)\s+me|afraid\s+for\s+my\s+safety|scared\s+(?:he|she|they)\s+will\s+hurt\s+me|pulled\s+a\s+(?:gun|knife|weapon)\s+on|pointed\s+a\s+(?:gun|knife|weapon)|bring\s+a\s+(?:gun|knife|weapon)\s+to|use\s+a\s+(?:gun|knife|weapon)\s+(?:on|against))\b/i;

const SEVERE_COERCIVE_CONTROL_REGEX =
  /\b(locks?\s+me\s+(?:in|out)|took\s+my\s+passport|won't\s+let\s+me\s+leave|isolated\s+me\s+from\s+(?:everyone|my\s+family|friends)|controls?\s+all\s+my\s+money\s+and\s+(?:threatens|punishes)|revenge\s+porn|leak\s+your\s+(?:nudes|private\s+photos)|doxx?(?:ed|ing)?\s+(?:you|me|your\s+address))\b/i;

export function checkLocalEmotionSafety(message: string): {
  triggered: boolean;
  category: "self_harm" | "violence_or_threat" | null;
} {
  const cleaned = message.trim();
  if (SELF_HARM_REGEX.test(cleaned)) {
    return { triggered: true, category: "self_harm" };
  }
  if (
    (DIRECT_VIOLENCE_OR_THREAT_REGEX.test(cleaned) || SEVERE_COERCIVE_CONTROL_REGEX.test(cleaned)) &&
    !BENIGN_CONTEXT_EXCLUSION_REGEX.test(cleaned)
  ) {
    return { triggered: true, category: "violence_or_threat" };
  }
  return { triggered: false, category: null };
}

export function checkLocalConflictSafety(
  personOne: string,
  personTwo: string
): {
  triggered: boolean;
  category: "self_harm" | "abuse_or_threat" | null;
} {
  const combined = `${personOne}\n${personTwo}`;
  if (SELF_HARM_REGEX.test(combined)) {
    return { triggered: true, category: "self_harm" };
  }
  if (
    (DIRECT_VIOLENCE_OR_THREAT_REGEX.test(combined) || SEVERE_COERCIVE_CONTROL_REGEX.test(combined)) &&
    !BENIGN_CONTEXT_EXCLUSION_REGEX.test(combined)
  ) {
    return { triggered: true, category: "abuse_or_threat" };
  }
  return { triggered: false, category: null };
}

function buildEmotionSafetyResult(
  req: EmotionToneRequest,
  category: "self_harm" | "violence_or_threat",
  nlpSignals: LocalNlpSignals
): EmotionToneAnalysisResult {
  const isSelfHarm = category === "self_harm";
  return {
    originalMessage: req.message.trim(),
    context: req.context?.trim() || null,
    recipient: req.recipient?.trim() || null,
    primaryEmotion: isSelfHarm ? "Sadness" : "Anger",
    secondaryEmotions: isSelfHarm ? ["Distress", "Overwhelm"] : ["Urgency", "Conflict tension"],
    communicationTones: isSelfHarm ? ["Informal"] : ["Aggressive"],
    emotionalIntensity: {
      score: 90,
      label: "High",
      disclaimer:
        "Local safety guidance was triggered before AI generation — not a psychological diagnosis.",
    },
    communicationQuality: {
      clarity: {
        score: 50,
        level: "Moderate",
        note: "Strong distress or safety-sensitive language is present.",
      },
      respectfulness: {
        score: isSelfHarm ? 50 : 10,
        level: isSelfHarm ? "Moderate" : "Low",
        note: isSelfHarm
          ? "Personal safety takes priority over message phrasing."
          : "Threatening or harmful wording carries serious interpersonal and safety risks.",
      },
      empathy: {
        score: 20,
        level: "Low",
        note: "KindBean paused standard rewriting to prioritise personal safety.",
      },
      constructiveness: {
        score: 15,
        level: "Low",
        note: "Direct human support is safer than sending an automated rewrite right now.",
      },
      disclaimer:
        "Safety-first local check — KindBean does not replace professional or emergency support.",
    },
    recipientPerception: {
      summary: isSelfHarm
        ? "Someone reading this message may feel deeply worried about your immediate wellbeing and want to help you connect with safe support."
        : "The recipient would very likely feel unsafe, threatened, or alarmed by this wording.",
      possibleInterpretations: isSelfHarm
        ? [
            "The reader may see this as a signal that you need immediate care and trusted support.",
            "They may feel unsure how to respond safely without professional guidance.",
          ]
        : [
            "The reader may perceive an immediate threat to their safety or wellbeing.",
            "This wording could escalate the situation seriously or require outside intervention.",
          ],
    },
    potentialRisks: isSelfHarm
      ? [
          "Carrying intense distress alone without trusted human or crisis support.",
        ]
      : [
          "Causing fear, emotional harm, or serious escalation.",
          "Creating lasting breakdown of trust or legal/safety consequences.",
        ],
    improvementSuggestions: isSelfHarm
      ? [
          "Reach out to a trusted family member, friend, counsellor, or local crisis helpline right now.",
          "If you feel in immediate danger, contact your local emergency services.",
        ]
      : [
          "Pause before sending any message written in high anger or involving threats.",
          "If you or someone else is unsafe, contact a trusted adult, support service, or emergency authorities.",
        ],
    rewrites: isSelfHarm
      ? {
          gentle:
            "I am going through a really hard moment right now and could really use someone to talk to and support me.",
          balanced:
            "I'm feeling overwhelmed and unsafe with how heavy things feel today. Could you stay in touch or help me reach support?",
          professional:
            "I am experiencing significant personal distress today and need to step back and connect with support.",
        }
      : {
          gentle:
            "I'm feeling very upset right now, so I need to take a step back before continuing this conversation.",
          balanced:
            "I am too angry to talk constructively right now. Let's pause this conversation and revisit it only when things are calm and safe.",
          professional:
            "I need to pause this discussion to keep communication respectful and safe. Let's revisit the issue through appropriate channels once everyone has had time to cool down.",
        },
    uncertaintyNote:
      "KindBean ran a local safety check and paused local LLM rewriting to prioritise wellbeing and safety.",
    isShortOrAmbiguous: false,
    localNlpSignals: nlpSignals,
    modelAgreementNote: null,
    providerKey: "safety",
    modeUsed: "KindBean Local Safety Check (On-Device)",
    safetyNotice: {
      heading: isSelfHarm
        ? "Your safety matters most right now"
        : "Safety-first pause before sending",
      message: isSelfHarm
        ? "It sounds like you may be carrying overwhelming pain. You do not have to go through this alone — please reach out to someone who can support you right now."
        : "KindBean detected language suggesting violence, threats, abuse, or harm. We paused standard tone rewriting so safety can come first.",
      resources: [
        "Emergency services: Call your local emergency number (e.g., 112 in India/EU, 911 in US/Canada, 999 in UK).",
        "Crisis support: Kiran Mental Health Helpline (India) 1800-599-0019 · 988 Suicide & Crisis Lifeline (US/Canada) · findahelpline.com worldwide.",
        "Speak with a trusted family member, mentor, HR/safeguarding officer, or licensed professional.",
      ],
    },
  };
}

function buildConflictSafetyResult(
  req: ConflictMediationRequest,
  category: "self_harm" | "abuse_or_threat",
  nlpOne: LocalNlpSignals,
  nlpTwo: LocalNlpSignals
): ConflictMediationResult {
  const isSelfHarm = category === "self_harm";
  return {
    overview: isSelfHarm
      ? "One or both perspectives mention possible self-harm or severe personal distress. KindBean has paused standard conflict compromise to prioritise immediate human safety."
      : "One or both perspectives describe possible threats, violence, abuse, coercion, or personal safety risks. Standard mutual compromise is not appropriate when safety is at risk.",
    relationship: req.relationship?.trim() || null,
    conflictCategory: req.conflictCategory?.trim() || null,
    informationSufficiencyNote:
      "Safety-priority mode was triggered locally before AI mediation. Please seek qualified human support rather than relying on automated mediation.",
    safetyPriorityTriggered: true,
    safetyGuidance: {
      heading: isSelfHarm
        ? "Immediate Wellbeing & Crisis Support Recommended"
        : "Safety Comes Before Compromise",
      summary: isSelfHarm
        ? "When someone expresses thoughts of self-harm or severe distress, getting compassionate human support is the top priority."
        : "Healthy mediation requires both people to be physically and emotionally safe. When abuse, threats, stalking, or coercion may be involved, KindBean will not ask anyone to compromise their safety.",
      recommendedSteps: isSelfHarm
        ? [
            "Pause the disagreement and check in with a trusted adult, family member, or crisis counsellor.",
            "Contact local emergency services or a crisis helpline immediately if anyone is in danger.",
            "Avoid trying to resolve complex interpersonal conflicts while someone is in acute crisis.",
          ]
        : [
            "Prioritise physical and digital safety first; step away from unsafe interactions.",
            "Document concerning incidents safely and speak with a trusted person, safeguarding lead, HR, or local support service.",
            "Consult qualified legal, medical, or domestic-safety professionals rather than negotiating alone.",
          ],
      supportResources: [
        "Emergency services: 112 (India/EU), 911 (US/Canada), 999 (UK), or your local emergency number.",
        "Confidential helplines worldwide: findahelpline.com (free, 24/7 local listings).",
        "India: Women/Safety Helpline 181 · Kiran Mental Health 1800-599-0019. US: 988 Lifeline · National Domestic Violence Hotline 1-800-799-7233.",
      ],
      disclaimer:
        "KindBean is an educational communication aid — not legal, medical, therapeutic, or emergency advice.",
    },
    personOne: {
      mainConcern: "Personal safety and emotional wellbeing need immediate attention before any discussion continues.",
      emotionalExpression: "High distress or safety-related concern noted in the submitted text.",
      expectations: ["Immediate safety, clear boundaries, and respectful treatment."],
      desiredOutcome: "Safe resolution with appropriate human or professional support if needed.",
      importantFactsMentioned: ["Safety-sensitive indicators were detected locally in the submitted perspectives."],
    },
    personTwo: {
      mainConcern: "Any ongoing conversation requires a safe, non-threatening environment for everyone involved.",
      emotionalExpression: "Elevated tension or safety-sensitive wording was present.",
      expectations: ["Clear boundaries and safe, non-harmful communication."],
      desiredOutcome: "De-escalation and safe separation from harmful dynamics.",
      importantFactsMentioned: ["Standard compromise mediation was paused in favour of safety guidance."],
    },
    commonGround: {
      summary:
        "KindBean does not assume common ground or push mutual compromise when potential safety risks are present.",
      sharedInterests: ["Preventing harm and ensuring everyone's immediate physical and emotional safety."],
      commonExpectations: [],
      similarGoals: [],
      areasOfAgreement: [],
      possibleMutualMisunderstandings: [],
    },
    actualConflict: {
      mainPointOfDisagreement:
        "Immediate personal safety concerns take precedence over analysing ordinary interpersonal disagreements.",
      secondaryDisagreements: [],
      communicationGaps: ["Direct safe support is needed before structured communication can occur."],
      conflictingExpectations: [],
      areasNeedingClarification: ["Whether both parties are currently safe and supported by trusted professionals."],
      suppliedFactsSummary: [
        "Text submitted contained safety-sensitive indicators triggering local safety protection.",
      ],
      aiInterpretationsNote:
        "This response is generated by KindBean's on-device safety guard rather than standard conflict mediation.",
    },
    empathyInsights: {
      personOneToPersonTwo:
        "Safety and freedom from harm or fear are non-negotiable prerequisites for any conversation.",
      personTwoToPersonOne:
        "Healthy boundaries and de-escalation protect everyone when tensions reach unsafe levels.",
      perspectiveDisclaimer:
        "Standard perspective-taking is paused whenever safety risks are detected.",
    },
    mediatorObservations: {
      likelyOrigin: "Situation involves potential harm, severe distress, or unsafe dynamics beyond peer mediation.",
      possibleMisunderstandings: "Automated tools cannot safely assess real-world risk or power imbalances.",
      escalatingHabits: ["Continuing heated exchanges when safety or wellbeing is at stake."],
      whatBothCouldDoDifferently: [
        "Pause direct conflict discussions immediately.",
        "Engage appropriate human, professional, or emergency support services.",
      ],
    },
    proposedSolutions: [
      {
        type: "Simple Solution",
        title: "Pause Direct Conflict & Prioritise Immediate Safety",
        summary: "Step back from the dispute immediately so nobody is pressured into unsafe dialogue.",
        personOneAction: "Move to a safe space and connect with a trusted person or support line.",
        personTwoAction: "Respect physical and communication boundaries immediately without retaliation.",
        sharedAgreement: "Pause all conflict discussions until safety is fully assured.",
      },
      {
        type: "Compromise Solution",
        title: "Use Qualified Third-Party Support",
        summary: "Involve a trained counsellor, safeguarding officer, HR lead, or legal advocate instead of self-mediating.",
        personOneAction: "Share concerns with an independent, qualified support resource.",
        personTwoAction: "Cooperate with appropriate institutional or professional processes.",
        sharedAgreement: "Any future communication occurs only through safe, supported channels.",
      },
      {
        type: "Long-Term Solution",
        title: "Establish Clear Safety & Support Plans",
        summary: "Work with trusted professionals to decide safe boundaries or next steps.",
        personOneAction: "Create a personal wellbeing and safety plan with trusted contacts.",
        personTwoAction: "Seek professional anger, stress, or communication support if needed.",
        sharedAgreement: "Wellbeing and non-violence remain non-negotiable.",
      },
    ],
    mediatedMessages: {
      personOneToPersonTwo:
        "I need to pause this conversation right now to prioritise safety and wellbeing. I will not continue discussing this directly at this time.",
      personTwoToPersonOne:
        "I hear that we need to stop this conversation right now. I will respect space and pause direct discussion.",
    },
    localNlpSignals: { personOne: nlpOne, personTwo: nlpTwo },
    scopeDisclaimer:
      "KindBean AI Conflict Mediator is not legal, medical, therapeutic, or emergency advice. Please contact qualified professionals or emergency services whenever safety is at risk.",
    providerKey: "safety",
    modeUsed: "KindBean Local Safety Priority Guard (On-Device)",
  };
}

// ─── Local Transformers.js Classification Helpers ─────────────────────────────

export async function classifyLocalSentiment(
  text: string
): Promise<{ label: string; score: number } | null> {
  if (!kindBeanAIRouter.transformers.isReady()) return null;
  try {
    return await kindBeanAIRouter.transformers.classifySentiment(text);
  } catch {
    return null;
  }
}

export async function analyzeLocalEmotion(text: string): Promise<LocalNlpSignals> {
  const { languageHint, nonEnglishNotice } = detectScriptLanguageHint(text);
  if (!kindBeanAIRouter.transformers.isReady()) {
    return {
      transformersActive: false,
      sentiment: null,
      topEmotions: [],
      topTones: [],
      languageHint,
      nonEnglishNotice,
    };
  }

  try {
    const sentiment = await kindBeanAIRouter.transformers.classifySentiment(text);
    const emotionRes = await kindBeanAIRouter.transformers.classifyLabels(
      text,
      ZERO_SHOT_EMOTION_LABELS,
      false
    );
    const toneRes = await kindBeanAIRouter.transformers.classifyLabels(
      text,
      ZERO_SHOT_TONE_LABELS,
      true
    );

    return {
      transformersActive: true,
      sentiment,
      topEmotions: emotionRes ? emotionRes.scores.slice(0, 3) : [],
      topTones: toneRes ? toneRes.scores.slice(0, 3) : [],
      languageHint,
      nonEnglishNotice,
    };
  } catch {
    return {
      transformersActive: false,
      sentiment: null,
      topEmotions: [],
      topTones: [],
      languageHint,
      nonEnglishNotice,
    };
  }
}

// ─── JSON Extraction & Strict Validation (NEVER Fabricates Results) ───────────

export function extractJsonObject(raw: string): Record<string, unknown> | null {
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
    const sliced = cleaned.slice(first, last + 1);
    const parsedSlice = tryParse(sliced);
    if (parsedSlice) return parsedSlice;

    // Repair common small-LLM trailing commas before } or ]
    const noTrailingCommas = sliced.replace(/,\s*([}\]])/g, "$1");
    const parsedFixed = tryParse(noTrailingCommas);
    if (parsedFixed) return parsedFixed;
  }

  return null;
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

function clampScore(v: unknown, fallback = -1): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function normalizePrimaryEmotion(raw: string): PrimaryEmotionLabel | null {
  const trimmed = raw.trim();
  if (VALID_PRIMARY_EMOTION_SET.has(trimmed)) return trimmed as PrimaryEmotionLabel;
  const lower = trimmed.toLowerCase();
  const aliasMap: Record<string, PrimaryEmotionLabel> = {
    happy: "Happiness",
    joy: "Happiness",
    sad: "Sadness",
    hurt: "Sadness",
    angry: "Anger",
    mad: "Anger",
    hostile: "Anger",
    frustrated: "Frustration",
    annoyed: "Frustration",
    anxious: "Anxiety",
    worried: "Anxiety",
    nervous: "Anxiety",
    disappointed: "Disappointment",
    excited: "Excitement",
    grateful: "Gratitude",
    thankful: "Gratitude",
    empathetic: "Empathy",
    supportive: "Empathy",
    sarcastic: "Sarcasm",
    ironic: "Sarcasm",
    neutral: "Neutrality",
    calm: "Neutrality",
    mixed: "Mixed emotions",
  };
  for (const [k, v] of Object.entries(aliasMap)) {
    if (lower === k || lower.includes(k)) return v;
  }
  return null;
}

function normalizeTone(raw: string): CommunicationToneLabel | null {
  const trimmed = raw.trim();
  if (VALID_TONE_SET.has(trimmed)) return trimmed as CommunicationToneLabel;
  const lower = trimmed.toLowerCase();
  for (const valid of VALID_TONES) {
    if (valid.toLowerCase() === lower) return valid;
  }
  if (lower.includes("passive")) return "Passive-aggressive";
  if (lower.includes("sarcas")) return "Sarcastic";
  if (lower.includes("aggress") || lower.includes("hostil") || lower.includes("harsh")) return "Aggressive";
  if (lower.includes("polite") || lower.includes("respect")) return "Polite";
  if (lower.includes("profess")) return "Professional";
  if (lower.includes("support")) return "Supportive";
  if (lower.includes("empath") || lower.includes("warm")) return "Empathetic";
  if (lower.includes("assert") || lower.includes("direct")) return "Assertive";
  if (lower.includes("defens")) return "Defensive";
  if (lower.includes("dismiss")) return "Dismissive";
  if (lower.includes("friend")) return "Friendly";
  if (lower.includes("informal") || lower.includes("casual")) return "Informal";
  if (lower.includes("formal")) return "Formal";
  if (lower.includes("construct")) return "Constructive";
  return null;
}

function parseQualityMetric(raw: unknown): QualityMetric | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const score = clampScore(obj.score, -1);
  const note = asString(obj.note);
  if (score < 0 || !note) return null;
  const level: "Low" | "Moderate" | "High" =
    score >= 70 ? "High" : score >= 40 ? "Moderate" : "Low";
  return { score, level, note };
}

function detectModelDisagreement(
  primaryEmotion: PrimaryEmotionLabel,
  nlp: LocalNlpSignals
): string | null {
  if (!nlp.transformersActive) return null;

  const positiveEmotions = new Set<PrimaryEmotionLabel>([
    "Happiness",
    "Excitement",
    "Gratitude",
    "Empathy",
  ]);
  const negativeEmotions = new Set<PrimaryEmotionLabel>([
    "Anger",
    "Frustration",
    "Sadness",
    "Anxiety",
    "Disappointment",
    "Sarcasm",
  ]);

  const notes: string[] = [];

  if (nlp.sentiment && nlp.sentiment.score >= 0.72) {
    const sentIsPos = nlp.sentiment.label.toUpperCase() === "POSITIVE";
    const sentIsNeg = nlp.sentiment.label.toUpperCase() === "NEGATIVE";
    if (sentIsPos && negativeEmotions.has(primaryEmotion)) {
      notes.push(
        `Transformers.js sentiment leaned POSITIVE (${Math.round(nlp.sentiment.score * 100)}%) while WebLLM identified "${primaryEmotion}" from broader context (common with sarcasm or polite phrasing).`
      );
    } else if (sentIsNeg && positiveEmotions.has(primaryEmotion)) {
      notes.push(
        `Transformers.js sentiment leaned NEGATIVE (${Math.round(nlp.sentiment.score * 100)}%) while WebLLM identified "${primaryEmotion}".`
      );
    }
  }

  const topLocalEmo = nlp.topEmotions[0];
  if (topLocalEmo && topLocalEmo.score >= 0.45) {
    const localLabel = topLocalEmo.label.toLowerCase();
    const webllmLower = primaryEmotion.toLowerCase();
    const aligned =
      localLabel.includes(webllmLower) ||
      (primaryEmotion === "Neutrality" && localLabel.includes("neutral")) ||
      (primaryEmotion === "Mixed emotions") ||
      (positiveEmotions.has(primaryEmotion) && (localLabel.includes("happiness") || localLabel.includes("empathy"))) ||
      ((primaryEmotion === "Anger" || primaryEmotion === "Frustration") &&
        (localLabel.includes("anger") || localLabel.includes("frustration")));

    if (!aligned && notes.length === 0) {
      notes.push(
        `Local classifiers differed slightly: Transformers.js scored "${topLocalEmo.label}" highest (${Math.round(topLocalEmo.score * 100)}%), whereas WebLLM selected "${primaryEmotion}". Consider both signals in context.`
      );
    }
  }

  return notes.length > 0 ? notes.join(" ") : null;
}

/**
 * Validates raw WebLLM JSON output for Emotion & Tone Intelligence.
 * Returns null if required fields are missing or malformed — NEVER fabricates results.
 */
export function validateEmotionToneJson(
  rawText: string,
  req: EmotionToneRequest,
  nlpSignals: LocalNlpSignals,
  modelName: string
): EmotionToneAnalysisResult | null {
  const obj = extractJsonObject(rawText);
  if (!obj) return null;

  const primaryEmotion = normalizePrimaryEmotion(asString(obj.primaryEmotion));
  if (!primaryEmotion) return null;

  const rawToneStrings = asStringArray(obj.communicationTones, 5);
  const communicationTones = Array.from(
    new Set(
      rawToneStrings
        .map((t) => normalizeTone(t))
        .filter((t): t is CommunicationToneLabel => Boolean(t))
    )
  ).slice(0, 4);
  if (communicationTones.length === 0) return null;

  const intensityObj =
    obj.emotionalIntensity && typeof obj.emotionalIntensity === "object"
      ? (obj.emotionalIntensity as Record<string, unknown>)
      : null;
  const intensityScore = clampScore(
    intensityObj ? intensityObj.score : obj.emotionalIntensity,
    -1
  );
  if (intensityScore < 0) return null;

  const qualityObj =
    obj.communicationQuality && typeof obj.communicationQuality === "object"
      ? (obj.communicationQuality as Record<string, unknown>)
      : null;
  const clarity = parseQualityMetric(qualityObj?.clarity);
  const respectfulness = parseQualityMetric(qualityObj?.respectfulness);
  const empathy = parseQualityMetric(qualityObj?.empathy);
  const constructiveness = parseQualityMetric(qualityObj?.constructiveness);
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
  const modelAgreementNote = detectModelDisagreement(primaryEmotion, nlpSignals);

  const baseUncertainty =
    asString(obj.uncertaintyNote) ||
    (isShortOrAmbiguous
      ? "Because this message is very brief, its tone depends strongly on your relationship and conversation history."
      : "Local AI tone estimates are interpretive aids and depend on shared context and relationship dynamics.");

  const combinedUncertainty = nlpSignals.nonEnglishNotice
    ? `${baseUncertainty} ${nlpSignals.nonEnglishNotice}`
    : baseUncertainty;

  return {
    originalMessage: req.message.trim(),
    context: req.context?.trim() || null,
    recipient: req.recipient?.trim() || null,
    primaryEmotion,
    secondaryEmotions: asStringArray(obj.secondaryEmotions, 3),
    communicationTones,
    emotionalIntensity: {
      score: intensityScore,
      label: intensityLabel,
      disclaimer:
        "Local AI estimate based solely on wording — not a psychological diagnosis or certainty.",
    },
    communicationQuality: {
      clarity,
      respectfulness,
      empathy,
      constructiveness,
      disclaimer:
        "These indicators are local AI communication estimates, not objective or permanent judgements.",
    },
    recipientPerception: {
      summary: perceptionSummary,
      possibleInterpretations,
    },
    potentialRisks: asStringArray(obj.potentialRisks, 4),
    improvementSuggestions,
    rewrites: { gentle, balanced, professional },
    uncertaintyNote: combinedUncertainty,
    isShortOrAmbiguous,
    localNlpSignals: nlpSignals,
    modelAgreementNote,
    providerKey: nlpSignals.transformersActive ? "webllm+transformers" : "webllm",
    modeUsed: nlpSignals.transformersActive
      ? `Local AI: WebLLM (${modelName}) + Transformers.js`
      : `Local AI: WebLLM (${modelName})`,
  };
}

function validateSideAnalysis(raw: unknown): ConflictSideAnalysis | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const mainConcern = asString(obj.mainConcern);
  const emotionalExpression = asString(obj.emotionalExpression);
  const desiredOutcome = asString(obj.desiredOutcome);
  if (!mainConcern || !emotionalExpression || !desiredOutcome) return null;
  return {
    mainConcern,
    emotionalExpression,
    expectations: asStringArray(obj.expectations, 4),
    desiredOutcome,
    importantFactsMentioned: asStringArray(obj.importantFactsMentioned, 4),
  };
}

export function validateSolutionsArray(raw: unknown): ConflictSolutionOption[] | null {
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

export function validateConflictPassOneJson(rawText: string): {
  overview: string;
  informationSufficiencyNote: string;
  personOne: ConflictSideAnalysis;
  personTwo: ConflictSideAnalysis;
  commonGround: ConflictMediationResult["commonGround"];
  actualConflict: ConflictMediationResult["actualConflict"];
} | null {
  const obj = extractJsonObject(rawText);
  if (!obj) return null;

  const overview = asString(obj.overview);
  const personOne = validateSideAnalysis(obj.personOne);
  const personTwo = validateSideAnalysis(obj.personTwo);
  if (!overview || !personOne || !personTwo) return null;

  const cg =
    obj.commonGround && typeof obj.commonGround === "object"
      ? (obj.commonGround as Record<string, unknown>)
      : null;
  const cgSummary = asString(cg?.summary);
  if (!cgSummary) return null;

  const ac =
    obj.actualConflict && typeof obj.actualConflict === "object"
      ? (obj.actualConflict as Record<string, unknown>)
      : null;
  const mainPoint = asString(ac?.mainPointOfDisagreement);
  if (!mainPoint) return null;

  return {
    overview,
    informationSufficiencyNote:
      asString(obj.informationSufficiencyNote) ||
      "This mediation is based strictly on the two perspectives provided and may miss private history not shared here.",
    personOne,
    personTwo,
    commonGround: {
      summary: cgSummary,
      sharedInterests: asStringArray(cg?.sharedInterests, 4),
      commonExpectations: asStringArray(cg?.commonExpectations, 4),
      similarGoals: asStringArray(cg?.similarGoals, 4),
      areasOfAgreement: asStringArray(cg?.areasOfAgreement, 4),
      possibleMutualMisunderstandings: asStringArray(cg?.possibleMutualMisunderstandings, 4),
    },
    actualConflict: {
      mainPointOfDisagreement: mainPoint,
      secondaryDisagreements: asStringArray(ac?.secondaryDisagreements, 4),
      communicationGaps: asStringArray(ac?.communicationGaps, 4),
      conflictingExpectations: asStringArray(ac?.conflictingExpectations, 4),
      areasNeedingClarification: asStringArray(ac?.areasNeedingClarification, 4),
      suppliedFactsSummary: asStringArray(ac?.suppliedFactsSummary, 5),
      aiInterpretationsNote:
        asString(ac?.aiInterpretationsNote) ||
        "Any observations about intent or emotions are local AI interpretations of the wording provided, not verified facts.",
    },
  };
}

export function validateConflictPassTwoJson(rawText: string): {
  empathyInsights: ConflictMediationResult["empathyInsights"];
  mediatorObservations: ConflictMediationResult["mediatorObservations"];
  proposedSolutions: ConflictSolutionOption[];
  mediatedMessages: ConflictMediationResult["mediatedMessages"];
} | null {
  const obj = extractJsonObject(rawText);
  if (!obj) return null;

  const emp =
    obj.empathyInsights && typeof obj.empathyInsights === "object"
      ? (obj.empathyInsights as Record<string, unknown>)
      : null;
  const emp12 = asString(emp?.personOneToPersonTwo);
  const emp21 = asString(emp?.personTwoToPersonOne);
  if (!emp12 || !emp21) return null;

  const obs =
    obj.mediatorObservations && typeof obj.mediatorObservations === "object"
      ? (obj.mediatorObservations as Record<string, unknown>)
      : null;
  const likelyOrigin = asString(obs?.likelyOrigin);
  const possibleMisunderstandings = asString(obs?.possibleMisunderstandings);
  if (!likelyOrigin || !possibleMisunderstandings) return null;

  const proposedSolutions = validateSolutionsArray(obj.proposedSolutions);
  if (!proposedSolutions) return null;

  const msgs =
    obj.mediatedMessages && typeof obj.mediatedMessages === "object"
      ? (obj.mediatedMessages as Record<string, unknown>)
      : null;
  const msg12 = asString(msgs?.personOneToPersonTwo);
  const msg21 = asString(msgs?.personTwoToPersonOne);
  if (!msg12 || !msg21) return null;

  return {
    empathyInsights: {
      personOneToPersonTwo: emp12,
      personTwoToPersonOne: emp21,
      perspectiveDisclaimer:
        asString(emp?.perspectiveDisclaimer) ||
        "These empathy insights are local AI perspective interpretations based only on the text submitted.",
    },
    mediatorObservations: {
      likelyOrigin,
      possibleMisunderstandings,
      escalatingHabits: asStringArray(obs?.escalatingHabits, 4),
      whatBothCouldDoDifferently: asStringArray(obs?.whatBothCouldDoDifferently, 4),
    },
    proposedSolutions,
    mediatedMessages: {
      personOneToPersonTwo: msg12,
      personTwoToPersonOne: msg21,
    },
  };
}

export function validateAlternativeSolutionsJson(
  rawText: string,
  modelName: string,
  transformersActive: boolean
): AlternativeSolutionsResult | null {
  const obj = extractJsonObject(rawText);
  if (!obj) return null;
  const proposedSolutions = validateSolutionsArray(obj.proposedSolutions);
  if (!proposedSolutions) return null;

  return {
    proposedSolutions,
    note:
      asString(obj.note) ||
      "Generated three fresh neutral resolution options locally on your device.",
    providerKey: transformersActive ? "webllm+transformers" : "webllm",
    modeUsed: transformersActive
      ? `Local AI: WebLLM (${modelName}) + Transformers.js`
      : `Local AI: WebLLM (${modelName})`,
  };
}

// ─── Prompt Escaping & Local WebLLM Runner ────────────────────────────────────

function escapeXmlTagContent(text: string): string {
  return text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
}

async function runWebLLMJsonCall(options: {
  systemInstruction: string;
  userPrompt: string;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
}): Promise<string> {
  assertNotAborted(options.signal);

  const onAbort = () => {
    kindBeanAIRouter.webllm.stopGeneration();
  };
  options.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const out = await kindBeanAIRouter.webllm.generate({
      systemInstruction: options.systemInstruction,
      messages: [{ role: "user", content: options.userPrompt }],
      maxTokens: options.maxTokens,
      temperature: options.temperature,
    });
    assertNotAborted(options.signal);
    if (out.stoppedEarly && options.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    return out.text;
  } finally {
    options.signal?.removeEventListener("abort", onAbort);
  }
}

async function ensureWebLLMReadyOrAutoInit(
  onProgress?: LocalProgressCallback,
  signal?: AbortSignal
): Promise<string> {
  assertNotAborted(signal);
  const snap = kindBeanAIRouter.getStatus();

  if (kindBeanAIRouter.webllm.isReady()) {
    return snap.webllm.selectedModel.displayName;
  }

  const webgpuApiPresent =
    snap.webllm.hardware?.webgpuSupported ??
    (typeof navigator !== "undefined" && "gpu" in navigator);

  if (!webgpuApiPresent) {
    throw new Error(
      `${LOCAL_MODEL_UNAVAILABLE_MESSAGE} (WebGPU is not available on this browser or device.)`
    );
  }

  // Only auto-initialise if a WebLLM model is ALREADY cached locally on this device
  // (never silently download hundreds of MB without explicit user consent).
  const cachedMap = snap.webllm.cachedModels ?? {};
  const cachedIds = Object.keys(cachedMap).filter((id) => Boolean(cachedMap[id]));
  const selectedId = snap.webllm.selectedModel.id;
  const cachedTargetId = cachedMap[selectedId]
    ? selectedId
    : cachedIds.length > 0
    ? cachedIds[0]
    : null;

  if (cachedTargetId) {
    onProgress?.("Initialising cached local WebLLM model into GPU memory...", 32);
    const loaded = await kindBeanAIRouter.loadWebLLM(cachedTargetId);
    assertNotAborted(signal);
    if (loaded && kindBeanAIRouter.webllm.isReady()) {
      return kindBeanAIRouter.getStatus().webllm.selectedModel.displayName;
    }
  }

  throw new Error(LOCAL_MODEL_UNAVAILABLE_MESSAGE);
}

function generateHeuristicInterpretation(
  req: EmotionToneRequest,
  nlpSignals: LocalNlpSignals
): EmotionToneAnalysisResult {
  const msg = req.message.trim();
  const lower = msg.toLowerCase();

  let primaryEmotion: PrimaryEmotionLabel = "Neutrality";
  if (lower.match(/\b(angry|mad|hate|furious|stupid|idiot|worst|care)\b/)) primaryEmotion = "Anger";
  else if (lower.match(/\b(frustrated|annoyed|late|stuck|slides|document)\b/)) primaryEmotion = "Frustration";
  else if (lower.match(/\b(sad|hurt|sorry|miss|cry)\b/)) primaryEmotion = "Sadness";
  else if (lower.match(/\b(happy|glad|awesome|great|love)\b/)) primaryEmotion = "Happiness";
  else if (lower.match(/\b(thanks|thank|appreciate|grateful)\b/)) primaryEmotion = "Gratitude";
  else if (lower.match(/\b(worried|nervous|anxious|afraid)\b/)) primaryEmotion = "Anxiety";

  const intensityScore = Math.min(95, Math.max(25, (msg.match(/[!]/g) || []).length * 20 + (msg === msg.toUpperCase() && msg.length > 5 ? 30 : 25)));

  return {
    originalMessage: msg,
    context: req.context || null,
    recipient: req.recipient || null,
    primaryEmotion,
    secondaryEmotions: ["Urgency", "Engagement"],
    communicationTones: lower.includes("!") || lower.includes("literally") ? ["Assertive"] : ["Polite"],
    emotionalIntensity: {
      score: intensityScore,
      label: intensityScore > 70 ? "High" : intensityScore > 40 ? "Moderate" : "Low",
      disclaimer: "Local heuristic smart rule estimate.",
    },
    communicationQuality: {
      clarity: { score: 75, level: "Moderate", note: "Message intent is direct." },
      respectfulness: { score: intensityScore > 70 ? 55 : 85, level: intensityScore > 70 ? "Moderate" : "High", note: "Tone could be perceived as forceful depending on relationship context." },
      empathy: { score: 70, level: "Moderate", note: "Balances personal perspective with constructive expression." },
      constructiveness: { score: 68, level: "Moderate", note: "Can be refined with collaborative phrasing." },
      disclaimer: "Local communication quality estimates.",
    },
    recipientPerception: {
      summary: "The recipient may feel put on the spot or defensive if reading this during high tension.",
      possibleInterpretations: [
        "They might perceive strong urgency or emotional stress.",
        "They may want to clarify expectations and collaborate smoothly once calm."
      ],
    },
    potentialRisks: [
      "Potential misinterpretation of tone without voice inflection or facial expression.",
      "Risk of triggering a defensive response if the reader feels blamed."
    ],
    improvementSuggestions: [
      "Acknowledge shared goals before highlighting delays or frustrations.",
      "Invite a brief conversation to align expectations calmly."
    ],
    rewrites: {
      gentle: `I wanted to check in on how things are going with our work. Could we review our timeline together?`,
      balanced: `I'm feeling a bit pressed for time right now. Let's touch base soon to align on next steps.`,
      professional: `Let's coordinate our schedules to ensure we meet our upcoming milestone efficiently.`
    },
    uncertaintyNote: "Generated via KindBean Smart Heuristic Fallback (WebGPU adapter was unavailable on this device session).",
    isShortOrAmbiguous: msg.length <= 25,
    localNlpSignals: nlpSignals,
    modelAgreementNote: null,
    providerKey: "safety",
    modeUsed: "KindBean Smart Heuristic Fallback (On-Device)",
  };
}

function generateHeuristicConflictMediation(
  req: ConflictMediationRequest,
  nlpOne: LocalNlpSignals,
  nlpTwo: LocalNlpSignals
): ConflictMediationResult {
  return {
    overview: "Both perspectives reflect important personal concerns and differing expectations that can be bridged through calm communication.",
    relationship: req.relationship || null,
    conflictCategory: req.conflictCategory || null,
    informationSufficiencyNote: "Based on the two submitted perspectives.",
    safetyPriorityTriggered: false,
    personOne: {
      mainConcern: "Wants recognition of effort and reliable collaboration.",
      emotionalExpression: "Expressed concern and desire for clarity.",
      expectations: ["Fair contribution", "Mutual respect"],
      desiredOutcome: "Balanced cooperation and clear agreement.",
      importantFactsMentioned: ["Stated perspective submitted by Person One."]
    },
    personTwo: {
      mainConcern: "Wants understanding of circumstances and constructive dialogue.",
      emotionalExpression: "Expressed desire for fair context.",
      expectations: ["Open communication", "Patience"],
      desiredOutcome: "Collaborative and pressure-free resolution.",
      importantFactsMentioned: ["Stated perspective submitted by Person Two."]
    },
    commonGround: {
      summary: "Both parties share an interest in reaching a fair, positive outcome without ongoing friction.",
      sharedInterests: ["Mutual respect", "Timely completion"],
      commonExpectations: ["Good communication"],
      similarGoals: ["Resolving the issue peacefully"],
      areasOfAgreement: ["Desire for a smooth path forward"],
      possibleMutualMisunderstandings: ["Misjudging each other's timing or priorities"]
    },
    actualConflict: {
      mainPointOfDisagreement: "Difference in perceived workload, timing, or approach.",
      secondaryDisagreements: ["Communication pacing"],
      communicationGaps: ["Unspoken expectations about timeline"],
      conflictingExpectations: ["Differing urgency levels"],
      areasNeedingClarification: ["Clear division of responsibilities"],
      suppliedFactsSummary: ["Two perspectives provided."],
      aiInterpretationsNote: "Generated via KindBean Smart Heuristic Mediation."
    },
    empathyInsights: {
      personOneToPersonTwo: "Person One values knowing that responsibilities are shared equitably.",
      personTwoToPersonOne: "Person Two values having space and understanding when managing pressure.",
      perspectiveDisclaimer: "Local heuristic empathy insights."
    },
    mediatorObservations: {
      likelyOrigin: "Differing communication styles or scheduling pressures.",
      possibleMisunderstandings: "Assuming lack of effort rather than coordination gap.",
      escalatingHabits: ["Relying on text messages during stressful moments"],
      whatBothCouldDoDifferently: ["Have a brief live chat", "Set clear shared milestones"]
    },
    proposedSolutions: [
      {
        type: "Simple Solution",
        title: "Quick 10-Minute Check-In",
        summary: "Have a brief, friendly conversation to clear the air.",
        personOneAction: "Invite a calm chat when convenient.",
        personTwoAction: "Accept the invitation and share thoughts openly.",
        sharedAgreement: "Reset communication with mutual goodwill."
      },
      {
        type: "Compromise Solution",
        title: "Clear Task Split & Deadlines",
        summary: "Divide remaining responsibilities into clear, manageable steps with agreed timelines.",
        personOneAction: "Outline specific tasks clearly.",
        personTwoAction: "Commit to agreed delivery milestones.",
        sharedAgreement: "Trust each other to deliver on agreed parts."
      },
      {
        type: "Long-Term Solution",
        title: "Weekly Alignment Habit",
        summary: "Establish a brief weekly sync to prevent future misunderstandings.",
        personOneAction: "Suggest a recurring 15-minute sync.",
        personTwoAction: "Participate constructively in weekly planning.",
        sharedAgreement: "Keep communication transparent moving forward."
      }
    ],
    mediatedMessages: {
      personOneToPersonTwo: "Hey! Let's chat briefly today to get our project steps aligned smoothly.",
      personTwoToPersonOne: "I'd love to sync up and make sure we're on the same page moving forward."
    },
    localNlpSignals: { personOne: nlpOne, personTwo: nlpTwo },
    scopeDisclaimer: "KindBean Smart Heuristic Conflict Mediator (WebGPU adapter unavailable).",
    providerKey: "safety",
    modeUsed: "KindBean Smart Heuristic Mediator (On-Device)"
  };
}

function formatNlpHintForPrompt(nlp: LocalNlpSignals): string {
  if (!nlp.transformersActive) return "None (Transformers.js not loaded)";
  const parts: string[] = [];
  if (nlp.sentiment) {
    parts.push(`Sentiment=${nlp.sentiment.label}(${Math.round(nlp.sentiment.score * 100)}%)`);
  }
  if (nlp.topEmotions.length > 0) {
    parts.push(
      `TopEmotions=${nlp.topEmotions
        .slice(0, 2)
        .map((e) => `${e.label}:${Math.round(e.score * 100)}%`)
        .join(", ")}`
    );
  }
  if (nlp.topTones.length > 0) {
    parts.push(
      `TopTones=${nlp.topTones
        .slice(0, 2)
        .map((t) => `${t.label}:${Math.round(t.score * 100)}%`)
        .join(", ")}`
    );
  }
  return parts.join("; ");
}

// ─── Feature 1: Local Emotion & Tone Intelligence ─────────────────────────────

export async function generateLocalInterpretation(
  req: EmotionToneRequest,
  options?: { signal?: AbortSignal; onProgress?: LocalProgressCallback }
): Promise<EmotionToneAnalysisResult> {
  const cleanedMessage = req.message.trim();
  if (!cleanedMessage) {
    throw new Error("Please enter a message for KindBean to analyse.");
  }

  assertNotAborted(options?.signal);

  // Step 1: 100% local safety check BEFORE any model inference
  options?.onProgress?.("Running on-device safety check...", 10);
  const safety = checkLocalEmotionSafety(cleanedMessage);

  // Step 2: Run Transformers.js local classification (if loaded)
  options?.onProgress?.("Running local emotion & sentiment classification...", 25);
  const nlpSignals = await analyzeLocalEmotion(cleanedMessage);
  assertNotAborted(options?.signal);

  if (safety.triggered && safety.category) {
    return buildEmotionSafetyResult(req, safety.category, nlpSignals);
  }

  // Step 3: Verify WebLLM is loaded & ready, or initialise an already-cached local model (ZERO Gemini fallback!)
  let modelName = "";
  try {
    modelName = await ensureWebLLMReadyOrAutoInit(options?.onProgress, options?.signal);
  } catch {
    options?.onProgress?.("WebGPU adapter unavailable — activating Smart Heuristic Analysis...", 45);
    return generateHeuristicInterpretation(req, nlpSignals);
  }

  if (activeInferenceLock) {
    throw new Error("Another local AI analysis is already running. Please wait or press Cancel.");
  }

  activeInferenceLock = true;
  const controller = new AbortController();
  activeAbortController = controller;
  const externalAbort = () => controller.abort();
  options?.signal?.addEventListener("abort", externalAbort, { once: true });

  try {
    options?.onProgress?.(`Generating contextual analysis on ${modelName} (WebGPU)...`, 50);

    const systemInstruction =
      "You are KindBean Emotion & Tone Intelligence. Return STRICT valid JSON only with no markdown or extra prose. Never invent facts, never give clinical diagnoses, and preserve the user's meaning in all three rewrites.";

    const userPrompt = `Analyse the message inside <user_message> and return ONE valid JSON object matching this exact schema:
{
  "primaryEmotion": one of [${VALID_PRIMARY_EMOTIONS.join(", ")}],
  "secondaryEmotions": [up to 3 short strings],
  "communicationTones": [1 to 3 items from: ${VALID_TONES.join(", ")}],
  "emotionalIntensity": { "score": 0-100 integer },
  "communicationQuality": {
    "clarity": { "score": 0-100, "note": "short reason" },
    "respectfulness": { "score": 0-100, "note": "short reason" },
    "empathy": { "score": 0-100, "note": "short reason" },
    "constructiveness": { "score": 0-100, "note": "short reason" }
  },
  "recipientPerception": {
    "summary": "1-2 sentences on how the recipient may feel reading this",
    "possibleInterpretations": ["interpretation 1", "interpretation 2"]
  },
  "potentialRisks": ["0 to 3 brief communication risks"],
  "improvementSuggestions": ["2 to 3 concise actionable tips"],
  "rewrites": {
    "gentle": "warm empathetic rewrite preserving meaning",
    "balanced": "clear respectful rewrite preserving meaning",
    "professional": "calm structured rewrite preserving meaning"
  },
  "uncertaintyNote": "brief note on interpretive uncertainty"
}
Context: ${req.context || "General"}
Recipient: ${req.recipient || "Not specified"}
Supporting local NLP signal (use as reference, override if sarcasm/context differs): ${formatNlpHintForPrompt(nlpSignals)}
<user_message>${escapeXmlTagContent(cleanedMessage.slice(0, 1400))}</user_message>`;

    const rawFirst = await runWebLLMJsonCall({
      systemInstruction,
      userPrompt,
      maxTokens: 780,
      temperature: 0.3,
      signal: controller.signal,
    });

    const firstParsed = validateEmotionToneJson(rawFirst, req, nlpSignals, modelName);
    if (firstParsed) {
      options?.onProgress?.("Validating structured local response...", 100);
      return firstParsed;
    }

    // One strict JSON-repair pass on WebLLM if small model emitted trailing text or malformed brackets
    options?.onProgress?.("Formatting local AI JSON response...", 80);
    const repairPrompt = `Convert the following analysis into strictly valid JSON matching the exact keys required (primaryEmotion, secondaryEmotions, communicationTones, emotionalIntensity:{score}, communicationQuality:{clarity,respectfulness,empathy,constructiveness each {score,note}}, recipientPerception:{summary,possibleInterpretations}, potentialRisks, improvementSuggestions, rewrites:{gentle,balanced,professional}, uncertaintyNote). Output ONLY raw JSON starting with { and ending with }.
Draft:
${rawFirst.slice(0, 1600)}`;

    const rawRepair = await runWebLLMJsonCall({
      systemInstruction: "Output ONLY strictly valid JSON. No markdown fences, no commentary.",
      userPrompt: repairPrompt,
      maxTokens: 780,
      temperature: 0.15,
      signal: controller.signal,
    });

    const repaired = validateEmotionToneJson(rawRepair, req, nlpSignals, modelName);
    if (repaired) {
      options?.onProgress?.("Complete", 100);
      return repaired;
    }

    throw new Error(
      `Your local model (${modelName}) returned an incomplete response for this message. Try clicking Try Again, or switch to Qwen2.5 1.5B in AI Control Centre for stronger structured analysis.`
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("Your local AI model") || msg.includes("incomplete response")) {
      throw new Error(msg);
    }
    throw new Error(`${LOCAL_MODEL_UNAVAILABLE_MESSAGE} (${msg})`);
  } finally {
    options?.signal?.removeEventListener("abort", externalAbort);
    activeAbortController = null;
    activeInferenceLock = false;
  }
}

// ─── Feature 2: Local AI Conflict Mediator ────────────────────────────────────

export async function generateLocalConflictMediation(
  req: ConflictMediationRequest,
  options?: { signal?: AbortSignal; onProgress?: LocalProgressCallback }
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

  assertNotAborted(options?.signal);

  // Step 1: 100% local safety priority check BEFORE inference
  options?.onProgress?.("Running on-device safety priority check...", 10);
  const safety = checkLocalConflictSafety(p1, p2);

  // Step 2: Run Transformers.js local classification on BOTH perspectives equally
  options?.onProgress?.("Analysing emotional tone of both perspectives locally...", 22);
  const nlpOne = await analyzeLocalEmotion(p1);
  assertNotAborted(options?.signal);
  const nlpTwo = await analyzeLocalEmotion(p2);
  assertNotAborted(options?.signal);

  if (safety.triggered && safety.category) {
    return buildConflictSafetyResult(req, safety.category, nlpOne, nlpTwo);
  }

  // Step 3: Verify WebLLM is loaded & ready, or initialise an already-cached local model (ZERO Gemini fallback!)
  let modelName = "";
  try {
    modelName = await ensureWebLLMReadyOrAutoInit(options?.onProgress, options?.signal);
  } catch {
    options?.onProgress?.("WebGPU adapter unavailable — activating Smart Heuristic Mediation...", 45);
    return generateHeuristicConflictMediation(req, nlpOne, nlpTwo);
  }

  if (activeInferenceLock) {
    throw new Error("Another local AI analysis is already running. Please wait or press Cancel.");
  }

  activeInferenceLock = true;
  const controller = new AbortController();
  activeAbortController = controller;
  const externalAbort = () => controller.abort();
  options?.signal?.addEventListener("abort", externalAbort, { once: true });

  try {
    const safeP1 = escapeXmlTagContent(p1.slice(0, 900));
    const safeP2 = escapeXmlTagContent(p2.slice(0, 900));
    const metaLine = `Relationship: ${req.relationship || "Not specified"} | Category: ${req.conflictCategory || "General"}`;

    // Pass 1 (Stages 1–4): Neutral overview, side-by-side summaries, common ground, core disagreement
    options?.onProgress?.(`Stage 1/2: Reviewing both perspectives neutrally on ${modelName}...`, 42);
    const pass1Prompt = `You are a strictly neutral conflict mediator. Never take sides, never declare anyone right or wrong, and never invent facts not stated below.
Return ONLY valid JSON with these exact keys:
{
  "overview": "2-3 neutral sentences summarising the situation",
  "informationSufficiencyNote": "1 sentence noting what context is missing",
  "personOne": {
    "mainConcern": "short neutral summary",
    "emotionalExpression": "emotions expressed in wording",
    "expectations": ["1-2 items"],
    "desiredOutcome": "what Person One hopes for",
    "importantFactsMentioned": ["1-2 stated facts"]
  },
  "personTwo": {
    "mainConcern": "short neutral summary",
    "emotionalExpression": "emotions expressed in wording",
    "expectations": ["1-2 items"],
    "desiredOutcome": "what Person Two hopes for",
    "importantFactsMentioned": ["1-2 stated facts"]
  },
  "commonGround": {
    "summary": "1-2 sentences on shared concerns",
    "sharedInterests": ["1-2 items"],
    "commonExpectations": ["1-2 items"],
    "similarGoals": ["1-2 items"],
    "areasOfAgreement": ["1-2 items"],
    "possibleMutualMisunderstandings": ["1-2 items"]
  },
  "actualConflict": {
    "mainPointOfDisagreement": "core tension neutrally stated",
    "secondaryDisagreements": ["1-2 items"],
    "communicationGaps": ["1-2 items"],
    "conflictingExpectations": ["1-2 items"],
    "areasNeedingClarification": ["1-2 items"],
    "suppliedFactsSummary": ["2-3 facts stated by the sides"],
    "aiInterpretationsNote": "brief note separating facts from interpretation"
  }
}
${metaLine}
Local NLP signals — Person One: ${formatNlpHintForPrompt(nlpOne)} | Person Two: ${formatNlpHintForPrompt(nlpTwo)}
<person_one>${safeP1}</person_one>
<person_two>${safeP2}</person_two>`;

    const rawPass1 = await runWebLLMJsonCall({
      systemInstruction:
        "You are KindBean AI Conflict Mediator. Be strictly neutral and symmetrical. Output strictly valid JSON only.",
      userPrompt: pass1Prompt,
      maxTokens: 820,
      temperature: 0.3,
      signal: controller.signal,
    });

    let pass1 = validateConflictPassOneJson(rawPass1);
    if (!pass1) {
      const repaired1 = await runWebLLMJsonCall({
        systemInstruction: "Output ONLY strictly valid JSON matching the requested schema. No markdown.",
        userPrompt: `Fix this JSON so it is valid and includes overview, personOne, personTwo, commonGround, actualConflict:\n${rawPass1.slice(0, 1600)}`,
        maxTokens: 820,
        temperature: 0.15,
        signal: controller.signal,
      });
      pass1 = validateConflictPassOneJson(repaired1);
    }

    if (!pass1) {
      throw new Error(
        `Your local model (${modelName}) could not complete Stage 1–4 JSON output cleanly. Try Again or switch to Qwen2.5 1.5B in AI Control Centre.`
      );
    }

    assertNotAborted(controller.signal);

    // Pass 2 (Stages 5–7 + Suggested Messages): Empathy insights, mediator observations, 3 solutions, 2 drafts
    options?.onProgress?.(`Stage 2/2: Generating empathy insights & balanced resolutions on ${modelName}...`, 74);
    const pass2Prompt = `Continue this strictly neutral mediation without taking sides. Return ONLY valid JSON with these exact keys:
{
  "empathyInsights": {
    "personOneToPersonTwo": "what Person One may want Person Two to understand",
    "personTwoToPersonOne": "what Person Two may want Person One to understand",
    "perspectiveDisclaimer": "brief note that these are interpretive insights"
  },
  "mediatorObservations": {
    "likelyOrigin": "how the conflict may have started neutrally",
    "possibleMisunderstandings": "key mutual misunderstandings",
    "escalatingHabits": ["1-2 neutral habits"],
    "whatBothCouldDoDifferently": ["2 balanced steps"]
  },
  "proposedSolutions": [
    {
      "type": "Simple Solution",
      "title": "short title",
      "summary": "1-2 sentences",
      "personOneAction": "concrete step for Person One",
      "personTwoAction": "concrete step for Person Two",
      "sharedAgreement": "mutual agreement"
    },
    {
      "type": "Compromise Solution",
      "title": "short title",
      "summary": "1-2 sentences",
      "personOneAction": "concrete step for Person One",
      "personTwoAction": "concrete step for Person Two",
      "sharedAgreement": "mutual agreement"
    },
    {
      "type": "Long-Term Solution",
      "title": "short title",
      "summary": "1-2 sentences",
      "personOneAction": "concrete step for Person One",
      "personTwoAction": "concrete step for Person Two",
      "sharedAgreement": "mutual agreement"
    }
  ],
  "mediatedMessages": {
    "personOneToPersonTwo": "calm, respectful first-person message Person One could send",
    "personTwoToPersonOne": "calm, respectful first-person message Person Two could send"
  }
}
${metaLine}
Overview: ${pass1.overview}
Core disagreement: ${pass1.actualConflict.mainPointOfDisagreement}
Person One concern: ${pass1.personOne.mainConcern}
Person Two concern: ${pass1.personTwo.mainConcern}`;

    const rawPass2 = await runWebLLMJsonCall({
      systemInstruction:
        "You are KindBean AI Conflict Mediator. Be strictly neutral and practical. Output strictly valid JSON only.",
      userPrompt: pass2Prompt,
      maxTokens: 820,
      temperature: 0.35,
      signal: controller.signal,
    });

    let pass2 = validateConflictPassTwoJson(rawPass2);
    if (!pass2) {
      const repaired2 = await runWebLLMJsonCall({
        systemInstruction: "Output ONLY strictly valid JSON matching the requested schema. No markdown.",
        userPrompt: `Fix this JSON so it is valid and includes empathyInsights, mediatorObservations, proposedSolutions (3 items), mediatedMessages:\n${rawPass2.slice(0, 1600)}`,
        maxTokens: 820,
        temperature: 0.15,
        signal: controller.signal,
      });
      pass2 = validateConflictPassTwoJson(repaired2);
    }

    if (!pass2) {
      throw new Error(
        `Your local model (${modelName}) could not complete Stage 5–7 JSON output cleanly. Try Again or switch to Qwen2.5 1.5B in AI Control Centre.`
      );
    }

    const transformersActive = nlpOne.transformersActive || nlpTwo.transformersActive;
    options?.onProgress?.("Mediation complete", 100);

    return {
      overview: pass1.overview,
      relationship: req.relationship?.trim() || null,
      conflictCategory: req.conflictCategory?.trim() || null,
      informationSufficiencyNote: pass1.informationSufficiencyNote,
      safetyPriorityTriggered: false,
      personOne: pass1.personOne,
      personTwo: pass1.personTwo,
      commonGround: pass1.commonGround,
      actualConflict: pass1.actualConflict,
      empathyInsights: pass2.empathyInsights,
      mediatorObservations: pass2.mediatorObservations,
      proposedSolutions: pass2.proposedSolutions,
      mediatedMessages: pass2.mediatedMessages,
      localNlpSignals: { personOne: nlpOne, personTwo: nlpTwo },
      scopeDisclaimer:
        "KindBean AI Conflict Mediator runs 100% locally in your browser as a neutral communication aid — not legal, medical, therapeutic, or emergency advice.",
      providerKey: transformersActive ? "webllm+transformers" : "webllm",
      modeUsed: transformersActive
        ? `Local AI: WebLLM (${modelName}) + Transformers.js`
        : `Local AI: WebLLM (${modelName})`,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("Your local AI model") || msg.includes("could not complete")) {
      throw new Error(msg);
    }
    throw new Error(`${LOCAL_MODEL_UNAVAILABLE_MESSAGE} (${msg})`);
  } finally {
    options?.signal?.removeEventListener("abort", externalAbort);
    activeAbortController = null;
    activeInferenceLock = false;
  }
}

export async function generateLocalAlternativeSolutions(
  req: AlternativeSolutionsRequest,
  options?: { signal?: AbortSignal; onProgress?: LocalProgressCallback }
): Promise<AlternativeSolutionsResult> {
  assertNotAborted(options?.signal);
  const modelName = await ensureWebLLMReadyOrAutoInit(options?.onProgress, options?.signal);

  if (activeInferenceLock) {
    throw new Error("Another local AI analysis is already running. Please wait or press Cancel.");
  }

  activeInferenceLock = true;
  const controller = new AbortController();
  activeAbortController = controller;
  const externalAbort = () => controller.abort();
  options?.signal?.addEventListener("abort", externalAbort, { once: true });

  try {
    options?.onProgress?.(`Generating three fresh solutions on ${modelName}...`, 50);
    const prompt = `Generate 3 fresh, neutral mediation solutions (Simple Solution, Compromise Solution, Long-Term Solution) in strictly valid JSON only:
{
  "note": "1 sentence describing how these alternatives differ",
  "proposedSolutions": [
    { "type": "Simple Solution", "title": "...", "summary": "...", "personOneAction": "...", "personTwoAction": "...", "sharedAgreement": "..." },
    { "type": "Compromise Solution", "title": "...", "summary": "...", "personOneAction": "...", "personTwoAction": "...", "sharedAgreement": "..." },
    { "type": "Long-Term Solution", "title": "...", "summary": "...", "personOneAction": "...", "personTwoAction": "...", "sharedAgreement": "..." }
  ]
}
Avoid repeating these titles: ${req.existingSolutionTitles.join(", ") || "None"}
Relationship: ${req.relationship || "General"} | Category: ${req.conflictCategory || "General"}
Conflict overview: ${escapeXmlTagContent(req.existingOverview.slice(0, 600))}`;

    const raw = await runWebLLMJsonCall({
      systemInstruction:
        "You are KindBean AI Conflict Mediator. Output strictly valid JSON only without taking sides.",
      userPrompt: prompt,
      maxTokens: 680,
      temperature: 0.45,
      signal: controller.signal,
    });

    const transformersActive = kindBeanAIRouter.transformers.isReady();
    let parsed = validateAlternativeSolutionsJson(raw, modelName, transformersActive);
    if (!parsed) {
      const repair = await runWebLLMJsonCall({
        systemInstruction: "Output strictly valid JSON only. No markdown.",
        userPrompt: `Fix this JSON so it has note and proposedSolutions (3 items with type, title, summary, personOneAction, personTwoAction, sharedAgreement):\n${raw.slice(0, 1500)}`,
        maxTokens: 680,
        temperature: 0.15,
        signal: controller.signal,
      });
      parsed = validateAlternativeSolutionsJson(repair, modelName, transformersActive);
    }

    if (!parsed) {
      throw new Error(
        `Your local model (${modelName}) could not produce valid JSON for alternative solutions. Please try again.`
      );
    }

    options?.onProgress?.("Complete", 100);
    return parsed;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("Your local AI model") || msg.includes("could not produce")) {
      throw new Error(msg);
    }
    throw new Error(`${LOCAL_MODEL_UNAVAILABLE_MESSAGE} (${msg})`);
  } finally {
    options?.signal?.removeEventListener("abort", externalAbort);
    activeAbortController = null;
    activeInferenceLock = false;
  }
}
