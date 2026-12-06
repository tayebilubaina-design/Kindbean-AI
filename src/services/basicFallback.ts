import type {
  KindScanResult,
  KindnessLabResult,
  TruthCheckResult,
} from "../types/kindbean";

export interface BasicVerifyResult {
  isPositive: boolean;
  toneLabel: "Positive & Kind" | "Negative / Unkind";
  explanation: string;
  correctedSentence: string | null;
  tip: string;
  triggeredTerms: string[];
}

const NEGATIVE_WORD_REGEX =
  /\b(hate|stupid|dumb|idiot|loser|ugly|shut\s+up|worthless|useless|trash|garbage|pathetic|annoying|weirdo|freak|moron|jerk|terrible|horrible|awful|worst|suck|sucks|lazy|liar|fake|crybaby|get\s+lost|go\s+away|nobody\s+likes|nobody\s+cares|nobody\s+asked|don't\s+talk\s+to\s+me|do\s+not\s+talk\s+to\s+me|ruin|ruined|ruining|waste\s+of\s+time|bad\s+at|failure|quit|not\s+invited|can't\s+sit|cannot\s+sit|kick\s+you|mute\s+you|boring|meanie|selfish|toxic|cringe|dislike|mean\s+to|stop\s+bothering|leave\s+me\s+alone|never\s+help|always\s+mess|mess\s+up|messed\s+up|screw\s+up|fool|shut\s+your)\b/gi;

const BLAMING_PATTERN_REGEX =
  /\b(you\s+(never|always|can't\s+do|cannot\s+do|don't\s+care|do\s+not\s+care|are\s+so\s+(bad|annoying|lazy|slow|mean|rude|dumb|stupid|useless|awful|terrible|worst))|i\s+(hate|can't\s+stand|cannot\s+stand|despise|dislike)\s+(you|this|everyone|them|him|her))\b/i;

const POSITIVE_PHRASE_REGEX =
  /\b(thank|thanks|appreciate|appreciated|grateful|proud|great\s+job|good\s+job|well\s+done|awesome|amazing|wonderful|kind|helpful|happy\s+to\s+help|glad|welcome|love|respect|respectful|sorry|apologize|please|care|friend|encourage|together|no\s+problem|don't\s+worry|do\s+not\s+worry|you\s+got\s+this|nice\s+work|nice\s+job|support|good\s+morning|good\s+luck|excuse\s+me|have\s+a\s+(great|good|nice)\s+day)\b/gi;

function capitalizeFirst(str: string): string {
  const s = str.trim();
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function ensureSentenceEnding(str: string, fallbackPunctuation = "."): string {
  const s = str.trim();
  if (!s) return "";
  if (/[.!?]$/.test(s)) return s;
  return `${s}${fallbackPunctuation}`;
}

function extractCleanTopic(raw: string): string {
  return raw
    .trim()
    .replace(/[!]{2,}/g, ".")
    .replace(/\b(shut\s+up|stupid|dumb|idiot|loser|moron|jerk|ugly|worthless|useless|pathetic|trash|garbage|freak|weirdo|cringe|toxic|fool)\b/gi, "")
    .replace(/\b(you\s+never|you\s+always|why\s+haven't\s+you|why\s+didn't\s+you|why\s+don't\s+you)\b/gi, "")
    .replace(/\s+/g, " ")
    .replace(/^[,.;:\-—\s]+|[,.;:\-—\s]+$/g, "");
}

function detectContextBucket(lower: string):
  | "project"
  | "exclusion"
  | "gaming"
  | "copying"
  | "apology"
  | "teacher"
  | "quiet"
  | "insult"
  | "question_help"
  | "general" {
  if (/^(how\s+(do|can|should)|what\s+(should|can)|help\s+me\s+(say|tell|ask|write|reply))/i.test(lower)) {
    return "question_help";
  }
  if (/\b(slide|slides|project|homework|assignment|partner|group\s+work|presentation|poster|report|essay|science|math|class)\b/.test(lower)) {
    return "project";
  }
  if (/\b(sit|lunch|invited|invite|left\s+out|kick|mute|group\s+chat|real\s+friends|go\s+away|nobody\s+likes)\b/.test(lower)) {
    return "exclusion";
  }
  if (/\b(game|match|play|team|round|score|quit|noob|losing|lost)\b/.test(lower)) {
    return "gaming";
  }
  if (/\b(copy|copying|cheat|stole|stealing|my\s+answers|my\s+notes)\b/.test(lower)) {
    return "copying";
  }
  if (/\b(sorry|apolog|mistake|my\s+fault|forgive|feel\s+bad)\b/.test(lower)) {
    return "apology";
  }
  if (/\b(teacher|miss|mr\.|mrs\.|ms\.|coach|grade|extension|late)\b/.test(lower)) {
    return "teacher";
  }
  if (/\b(shut\s+up|stop\s+talking|bothering|annoying|leave\s+me\s+alone|quiet|interrupt)\b/.test(lower)) {
    return "quiet";
  }
  if (NEGATIVE_WORD_REGEX.test(lower) || BLAMING_PATTERN_REGEX.test(lower)) {
    NEGATIVE_WORD_REGEX.lastIndex = 0;
    return "insult";
  }
  return "general";
}

function rewriteDraftClause(input: string): {
  softenedClause: string;
  replacedWords: string[];
  hadShouting: boolean;
} {
  const replacedWords: string[] = [];
  const hadShouting = /[A-Z]{4,}/.test(input) || /!{2,}/.test(input);

  const replacements: Array<[RegExp, string, string]> = [
    [/\bwhy\s+haven't\s+you\b/gi, "have you had a chance to", "why haven't you"],
    [/\bwhy\s+didn't\s+you\b/gi, "did you get a chance to", "why didn't you"],
    [/\byou\s+never\b/gi, "it feels hard when we don't get to", "you never"],
    [/\byou\s+always\b/gi, "sometimes things feel tough when you", "you always"],
    [/\bshut\s+up\b/gi, "let's pause for a moment", "shut up"],
    [/\b(stupid|dumb|idiot|moron|fool)\b/gi, "confusing", "harsh insult"],
    [/\b(trash|garbage|awful|terrible|horrible|worst)\b/gi, "needing improvement", "harsh label"],
    [/\b(useless|worthless|pathetic)\b/gi, "not working well yet", "hurtful label"],
    [/\b(annoying|boring)\b/gi, "overwhelming right now", "negative label"],
    [/\bi\s+hate\b/gi, "I'm really frustrated with", "I hate"],
    [/\bdislike\b/gi, "am uncomfortable with", "dislike"],
    [/\b(ruin|ruined|ruining)\b/gi, "set back", "blame word"],
    [/\bmess(ed)?\s+up\b/gi, "had a rough moment with", "messed up"],
    [/\blazy\b/gi, "behind on tasks", "lazy"],
    [/\bgo\s+away\b/gi, "give each other a short break", "go away"],
    [/\bjust\s+leave\b/gi, "take a short breather", "just leave"],
    [/\bstop\s+bothering\s+me\b/gi, "I need a few quiet minutes to focus", "stop bothering me"],
    [/\bdon't\s+talk\s+to\s+me\b/gi, "I need a little space before we talk again", "don't talk to me"],
    [/\bnobody\s+(likes|cares|asked)\b/gi, "it would help to listen to each other", "dismissive phrase"],
  ];

  let text = input.trim().replace(/\s+/g, " ");
  if (text.length >= 6 && text === text.toUpperCase() && /[A-Z]{4,}/.test(text)) {
    text = text.toLowerCase();
  }
  text = text.replace(/!+/g, ".");

  for (const [pattern, replacement, label] of replacements) {
    if (pattern.test(text)) {
      replacedWords.push(label);
      text = text.replace(pattern, replacement);
    }
  }

  text = text.replace(/\s+/g, " ").trim();
  return {
    softenedClause: ensureSentenceEnding(capitalizeFirst(text)),
    replacedWords,
    hadShouting,
  };
}

export function runBasicChatFallback(userMessage: string): string {
  const lower = userMessage.toLowerCase();

  if (/\b(apolog|sorry|mistake|mess(ed)? up|forgive)\b/.test(lower)) {
    return [
      "Basic Mode Guide (no neural model loaded yet):",
      "A clear, respectful apology usually works best in three short steps:",
      "1. Own what happened without making excuses ('I interrupted you during group work').",
      "2. Acknowledge how it may have affected the other person ('That wasn't fair to your idea').",
      "3. Share what you'll do differently next time ('Next time I'll wait until you finish and ask what you think').",
      "Load WebLLM, Transformers.js, or Gemini in AI Engine Setup for personalized generative responses.",
    ].join("\n\n");
  }

  if (/\b(bully|mean|teas|exclud|left out|group chat|rumor)\b/.test(lower)) {
    return [
      "Basic Mode Guide (no neural model loaded yet):",
      "When someone is unkind online or in a group chat, pausing before replying helps protect your peace:",
      "• Save screenshots if something crosses the line into harassment.",
      "• Avoid piling on or forwarding hurtful messages.",
      "• Talk with a trusted friend, parent, or school counsellor if it keeps happening.",
      "Load a local WebLLM model in AI Engine Setup to brainstorm tailored responses.",
    ].join("\n\n");
  }

  if (/\b(team|group project|partner|class|teacher|homework|stress|worry|nervous)\b/.test(lower)) {
    return [
      "Basic Mode Guide (no neural model loaded yet):",
      "School projects and everyday worries feel lighter when broken into small, concrete steps:",
      "• Name one specific goal for the next 15 minutes.",
      "• In group work, use 'I' statements like 'I can finish the slides if you'd like to check the research.'",
      "• If stress feels heavy for several days, check in with a parent, teacher, or school counsellor.",
    ].join("\n\n");
  }

  return [
    "KindBean is currently running in Basic Mode (deterministic educational guide — no neural AI model is loaded).",
    "I can still share structured tips on friendship, apologies, teamwork, online kindness, and school worries, and all Kindness Lab, Verify & Earn, and TruthCheck workflows remain available.",
    "To generate original, conversational replies locally in your browser, open AI Control Centre and load WebLLM (or Transformers.js / Gemini).",
  ].join("\n\n");
}

export function runBasicKindnessRewrite(input: string): KindnessLabResult {
  const cleaned = input.trim().replace(/\s+/g, " ");
  const lower = cleaned.toLowerCase();
  const bucket = detectContextBucket(lower);
  const { softenedClause, replacedWords, hadShouting } = rewriteDraftClause(cleaned);
  const topicExtract = extractCleanTopic(cleaned);

  // Extract a short focus phrase from the user's own words so every rewrite reflects what they typed
  const focusWords = topicExtract
    .replace(/^(i|you|we|they|he|she|it|this|that)\s+/i, "")
    .split(/\s+/)
    .slice(0, 9)
    .join(" ");
  const topicSnippet = focusWords.length >= 4 ? focusWords : cleaned.slice(0, 60);

  let friendly: string;
  let respectful: string;
  let professional: string;
  let explanation: string;

  if (bucket === "question_help") {
    if (/\b(no|decline|busy|can't\s+come|cannot\s+come|hang\s+out|party|invite)\b/.test(lower)) {
      friendly = `Hey! Thanks so much for thinking of me—I can't make it this time, but let's definitely catch up soon!`;
      respectful = `I appreciate you inviting me! I already have commitments for that time, so I'll have to sit this one out.`;
      professional = `Thank you for reaching out regarding ${topicSnippet}. Unfortunately I'm unavailable right now, and I hope everything goes smoothly.`;
      explanation = `Tailored three kind ways to say "no" or set a friendly boundary for your question ("${cleaned.slice(0, 65)}").`;
    } else if (/\b(apolog|sorry|mistake|hurt|mad\s+at\s+me)\b/.test(lower)) {
      friendly = `Hey, I'm really sorry about what happened earlier. You matter to me, and I want to make things right.`;
      respectful = `I owe you a sincere apology—what I said wasn't fair to you, and next time I'll pause and listen better.`;
      professional = `I want to apologize for my part in ${topicSnippet}. Going forward, I will communicate more thoughtfully.`;
      explanation = `Created three sincere apology options based on your request ("${cleaned.slice(0, 65)}") without making excuses.`;
    } else if (/\b(teacher|grade|late|homework|extension|help)\b/.test(lower)) {
      friendly = `Hi! I had a quick question about ${topicSnippet}—could we go over it for a minute when you're free?`;
      respectful = `Excuse me, I'm working on ${topicSnippet} and wanted to check if I'm on the right track.`;
      professional = `Dear Teacher, I am writing to ask for clarification regarding ${topicSnippet}. Thank you for your time and help.`;
      explanation = `Built three respectful ways to ask for help or clarity based on your question.`;
    } else {
      friendly = `Hey! Could we talk for a second about ${topicSnippet}? I want to make sure we're both comfortable.`;
      respectful = `I'd like to be honest with you about ${topicSnippet} in a calm way so we can understand each other better.`;
      professional = `Could we discuss ${topicSnippet} when you have a moment? I'd appreciate working out a fair plan together.`;
      explanation = `Turned your prompt ("${cleaned.slice(0, 65)}") into three clear, ready-to-send conversation starters.`;
    }
  } else if (bucket === "project") {
    friendly = `Hey! I'm feeling a bit stressed about ${topicSnippet}—can we split up what's left so we finish on time together?`;
    respectful = `${softenedClause} Could we check in on who is doing each part so everyone feels supported?`;
    professional = `Hello team, I want to make sure our work on ${topicSnippet} stays on schedule. Could you let me know what you'd like to handle next?`;
    explanation = `Reframed school/group frustration around "${topicSnippet}" into teamwork and shared deadlines instead of blame.${replacedWords.length ? ` Softened: ${replacedWords.join(", ")}.` : ""}`;
  } else if (bucket === "gaming") {
    friendly = `Tough round! Let's shake it off, switch up our strategy on ${topicSnippet}, and try again together.`;
    respectful = `${softenedClause} We all have off rounds—let's call out our moves calmly so the match stays fun.`;
    professional = `Let's stay encouraging as a squad during ${topicSnippet} and focus on what we can adjust for the next round.`;
    explanation = `Shifted match frustration into calm team strategy without putting anyone down.${replacedWords.length ? ` Softened: ${replacedWords.join(", ")}.` : ""}`;
  } else if (bucket === "exclusion") {
    friendly = `Hey, I need a quick breather right now, or let's make sure everyone at ${topicSnippet} feels welcome today!`;
    respectful = `I'd like to keep things respectful—if we need space, let's say so kindly without leaving anyone out unfairly.`;
    professional = `Let's make sure our group communicates respectfully about ${topicSnippet} so nobody feels targeted or excluded.`;
    explanation = `Replaced exclusionary phrasing in "${cleaned.slice(0, 65)}" with clear, respectful boundaries that avoid hurting peers.`;
  } else if (bucket === "copying") {
    friendly = `Hey, I worked really hard on ${topicSnippet}—I can help explain how I got started, though I need to keep my own answers separate.`;
    respectful = `I'm happy to study together and share tips on ${topicSnippet}, but I'm not comfortable sharing my finished work to copy.`;
    professional = `To be fair to everyone's effort on ${topicSnippet}, I can talk through the concepts with you rather than sharing my completed assignment.`;
    explanation = `Turned your boundary about ${topicSnippet} into firm, polite wording that protects your work without starting a fight.`;
  } else if (bucket === "quiet") {
    friendly = `Hey, I'm trying to concentrate on ${topicSnippet} right now—let's catch up in a few minutes!`;
    respectful = `I'm feeling a bit overwhelmed right now, so could we pause and talk calmly once we've both had a breather?`;
    professional = `Excuse me, I need a few quiet minutes to finish ${topicSnippet}. Let's revisit this conversation respectfully shortly.`;
    explanation = `Converted sharp commands like "shut up" or "stop bothering me" into clear, calm personal boundaries.`;
  } else if (bucket === "apology") {
    friendly = `Hey, I'm really sorry about ${topicSnippet}. Thanks for bearing with me—I'll do better next time!`;
    respectful = `I take responsibility for ${topicSnippet}. That wasn't fair to you, and I want to make it right.`;
    professional = `Please accept my apology regarding ${topicSnippet}. I appreciate your patience and will make sure to follow through properly.`;
    explanation = `Polished your apology around "${topicSnippet}" so it sounds genuine, accountable, and clear.`;
  } else if (bucket === "teacher") {
    friendly = `Hi! Quick update about ${topicSnippet}—thank you so much for understanding and helping me out.`;
    respectful = `Hello, I wanted to follow up politely regarding ${topicSnippet} and ask what the best next step would be.`;
    professional = `Dear Teacher, thank you for your guidance on ${topicSnippet}. Please let me know how I can best complete this requirement.`;
    explanation = `Shaped your message about ${topicSnippet} into polite, clear language suited for school communication.`;
  } else if (replacedWords.length > 0 || hadShouting) {
    friendly = `Hey, I was feeling pretty upset earlier—here's what I actually meant: ${softenedClause}`;
    respectful = `I want to talk calmly about this without hurting feelings: ${softenedClause}`;
    professional = `To keep our conversation constructive: ${softenedClause}`;
    explanation = `Softened ${replacedWords.length ? replacedWords.join(", ") : "intense punctuation/caps"} in your exact draft so the listener focuses on your point instead of feeling attacked.`;
  } else {
    // Positive or everyday statement: craft three distinct variations using the user's own phrasing
    const base = ensureSentenceEnding(capitalizeFirst(cleaned));
    const trimmedNoPunct = base.replace(/[.!?]+$/, "");
    friendly = `Hey! ${trimmedNoPunct} — really appreciate you!`;
    respectful = `${base} Thank you for being thoughtful about it.`;
    professional = `Hello! Just wanted to share clearly: ${base}`;
    explanation = `Your draft ("${cleaned.slice(0, 65)}") already has a respectful tone! Here are three slightly different ways to send it depending on who you're texting.`;
  }

  return {
    originalText: cleaned,
    friendly,
    respectful,
    professional,
    explanation,
    providerUsed: "basic",
    modelUsed: "kindbean-smart-rules-v3",
    isFallback: true,
  };
}

export function runBasicVerifyAndEarn(
  message: string,
  sentimentHint?: { label: string; score: number } | null
): BasicVerifyResult {
  const cleaned = message.trim().replace(/\s+/g, " ");
  const lower = cleaned.toLowerCase();

  // Guard against gibberish / non-word spam
  const alphaWords = cleaned.match(/[a-zA-Z]{2,}/g) ?? [];
  if (alphaWords.length < 2) {
    return {
      isPositive: false,
      toneLabel: "Negative / Unkind",
      explanation:
        "Please write a complete, meaningful sentence (at least two words) so KindBean can verify your tone.",
      correctedSentence:
        "Thank you for helping me understand this today—I really appreciate your time!",
      tip: "Try writing a full, kind sentence you might send to a classmate, friend, or teacher.",
      triggeredTerms: ["too short"],
    };
  }

  NEGATIVE_WORD_REGEX.lastIndex = 0;
  POSITIVE_PHRASE_REGEX.lastIndex = 0;

  const negativeMatches = Array.from(new Set((lower.match(NEGATIVE_WORD_REGEX) ?? []).map((m) => m.toLowerCase())));
  const positiveMatches = Array.from(new Set((lower.match(POSITIVE_PHRASE_REGEX) ?? []).map((m) => m.toLowerCase())));
  const hasBlaming = BLAMING_PATTERN_REGEX.test(lower);
  const allCapsShout = cleaned.length >= 6 && cleaned === cleaned.toUpperCase() && /[A-Z]{4,}/.test(cleaned);
  const excessiveExclamation = /!{3,}/.test(cleaned);

  const transformersStrongNeg =
    sentimentHint?.label?.toUpperCase() === "NEGATIVE" &&
    sentimentHint.score >= 0.8 &&
    positiveMatches.length === 0;

  const isNegative =
    negativeMatches.length > 0 ||
    hasBlaming ||
    allCapsShout ||
    excessiveExclamation ||
    transformersStrongNeg;

  if (!isNegative) {
    return {
      isPositive: true,
      toneLabel: "Positive & Kind",
      explanation:
        positiveMatches.length > 0
          ? `Your message uses warm, constructive language (${positiveMatches.slice(0, 3).join(", ")}) that makes others feel respected.`
          : "Your sentence sounds calm, polite, and respectful with no hurtful or blaming language.",
      correctedSentence: null,
      tip: "Positive, clear wording builds trust in group chats and classrooms.",
      triggeredTerms: [],
    };
  }

  // Generate a tailored positive correction for this specific negative sentence
  const bucket = detectContextBucket(lower);
  const { softenedClause } = rewriteDraftClause(cleaned);
  const topicExtract = extractCleanTopic(cleaned);
  const focusWords = topicExtract
    .replace(/^(i|you|we|they|he|she|it|this|that)\s+/i, "")
    .split(/\s+/)
    .slice(0, 9)
    .join(" ");

  let correctedSentence: string;
  if (bucket === "project") {
    correctedSentence =
      focusWords.length >= 4
        ? `I'm worried about ${focusWords}—could we split the remaining tasks so we finish smoothly together?`
        : "I'm feeling stressed about our project deadline. Could we divide the remaining tasks so everyone can contribute?";
  } else if (bucket === "gaming") {
    correctedSentence =
      "That was a tough round—let's encourage each other and try a new strategy together next match!";
  } else if (bucket === "exclusion") {
    correctedSentence =
      "Let's make sure everyone feels respected here; if I need a quiet break, I can let you know kindly.";
  } else if (bucket === "quiet") {
    correctedSentence =
      "I need a few quiet minutes to focus right now—let's talk calmly once we're both ready.";
  } else if (/\b(hate|dislike)\b/.test(lower) && /\byou\b/.test(lower)) {
    correctedSentence =
      "I'm really upset about what happened between us, and I'd like to talk it through respectfully.";
  } else if (/\b(stupid|dumb|idiot|loser|worthless|useless|ugly|pathetic|moron|jerk|bad\s+at)\b/.test(lower)) {
    correctedSentence =
      focusWords.length >= 5 && !/\b(you\s+are|you're)\s*$/i.test(focusWords)
        ? `I see things differently about ${focusWords}—let's look at how we can improve it together.`
        : "I felt frustrated just now, and I want to talk about how we can solve this respectfully together.";
  } else if (/\b(trash|garbage|worst|terrible|horrible|awful|suck|sucks)\b/.test(lower)) {
    correctedSentence =
      focusWords.length >= 4
        ? `I think ${focusWords} could work much better with a few changes—want to brainstorm ideas together?`
        : "I think we can make this even better if we brainstorm a few positive changes together.";
  } else if (softenedClause && softenedClause.toLowerCase() !== cleaned.toLowerCase()) {
    correctedSentence = `Hey, I felt upset earlier—${softenedClause.charAt(0).toLowerCase() + softenedClause.slice(1)}`;
  } else {
    correctedSentence =
      "I'm feeling a bit frustrated right now, so let's pause and talk about this kindly together.";
  }

  const reasons: string[] = [];
  if (negativeMatches.length > 0) {
    reasons.push(`harsh or negative wording ("${negativeMatches.slice(0, 3).join('", "')}")`);
  }
  if (hasBlaming) {
    reasons.push("blaming phrasing");
  }
  if (allCapsShout || excessiveExclamation) {
    reasons.push("all-caps or intense punctuation");
  }
  if (reasons.length === 0 && transformersStrongNeg) {
    reasons.push("a strongly negative tone detected by the local sentiment model");
  }

  return {
    isPositive: false,
    toneLabel: "Negative / Unkind",
    explanation: `0 points awarded because this sentence contains ${reasons.join(" and ")}. Try the corrected positive sentence below instead!`,
    correctedSentence,
    tip: "Replacing blame or insults with calm 'I' statements earns trust and +10 Verify & Earn points.",
    triggeredTerms: negativeMatches,
  };
}

export function runBasicKindScan(message: string, context: string): KindScanResult {
  const verified = runBasicVerifyAndEarn(message);
  return {
    category: verified.isPositive ? "Supportive & Kind" : "Unkind / Exclusion",
    contextAssessment: context.trim()
      ? `Evaluated using Smart Rules within the provided setting ("${context.trim()}").`
      : "No setting was provided; tone in short text messages is often clearer with context.",
    explanation: verified.explanation,
    confidenceLabel: "Moderate Certainty",
    uncertaintyNote:
      "Basic Mode uses deterministic rules, not full neural comprehension. Context always matters.",
    suggestedAction: verified.tip,
    respectfulAlternative:
      verified.correctedSentence ??
      "Thank you for sharing this thoughtfully—I appreciate communicating kindly!",
    providerUsed: "basic",
    modelUsed: "kindbean-smart-rules-v3",
    isFallback: true,
  };
}

export function runBasicTruthCheck(claimText: string): TruthCheckResult {
  const sentences = claimText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const opinionMarkers = /\b(best|worst|always|never|obviously|everyone knows|should|weird|amazing|terrible)\b/i;
  const numberOrFactMarkers = /(\d+%|\d{4}|\bstudy\b|\bresearch\b|\breport\b|\bsaid\b|\bannounced\b|\bscientists\b)/i;

  const factualClaims = sentences.filter((s) => numberOrFactMarkers.test(s) || !opinionMarkers.test(s));
  const opinionsDetected = sentences.filter((s) => opinionMarkers.test(s));

  return {
    verdict: "UNVERIFIED",
    factualClaims: factualClaims.length > 0 ? factualClaims : [claimText.trim()],
    opinionsDetected:
      opinionsDetected.length > 0
        ? opinionsDetected
        : ["No obvious opinion adjectives flagged by Basic Mode rules."],
    missingEvidence: [
      "Primary source name, publication date, author, and verifiable link are not confirmed.",
      "Independent corroboration from two or more reliable sources is missing.",
    ],
    verificationSteps: [
      "Search for the original source (official organization, textbook, or primary announcement) rather than a repost.",
      "Check the publication date to make sure old news isn't being shared as new.",
      "Compare the claim across at least two trusted, independent fact-checking or educational references.",
    ],
    cautionNote:
      "Basic Mode cannot access the internet or verify real-world facts. All unbacked claims stay marked UNVERIFIED.",
    providerUsed: "basic",
    modelUsed: "kindbean-basic-rules-v2",
    isFallback: true,
  };
}
