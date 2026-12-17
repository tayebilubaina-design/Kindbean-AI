import type {
  KindScanResult,
  KindnessLabResult,
  TruthCheckResult,
} from "../types/kindbean";
import { assessEmpathySafetyContext } from "../ai/empathyCalibration";

export interface BasicVerifyResult {
  isPositive: boolean;
  toneLabel: "Positive & Kind" | "Negative / Unkind";
  explanation: string;
  correctedSentence: string | null;
  tip: string;
  triggeredTerms: string[];
}

const NEGATIVE_WORD_REGEX =
  /\b(hate|stupid|dumb|idiot|loser|ugly|shut\s+up|worthless|useless|trash|garbage|pathetic|annoying|weirdo|freak|moron|jerk|terrible|horrible|awful|worst|suck|sucks|lazy|liar|lied|lying|betrayed|broke\s+your\s+promise|fake|crybaby|get\s+lost|go\s+away|nobody\s+likes|nobody\s+cares|nobody\s+asked|don't\s+talk\s+to\s+me|do\s+not\s+talk\s+to\s+me|ruin|ruined|ruining|waste\s+of\s+time|bad\s+at|failure|quit|not\s+invited|can't\s+sit|cannot\s+sit|kick\s+you|mute\s+you|boring|meanie|selfish|toxic|cringe|dislike|rude|disrespectful|cruel|nasty|mean\s+to|stop\s+bothering|leave\s+me\s+alone|never\s+help|always\s+mess|mess\s+up|messed\s+up|screw\s+up|fool|shut\s+your)\b/gi;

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

export function runBasicChatFallback(
  userMessage: string,
  recentHistory: Array<{ role: "user" | "assistant"; content: string }> = []
): string {
  const cleaned = userMessage.trim().replace(/\s+/g, " ");
  const lower = cleaned.toLowerCase();
  const previousUserTurns = recentHistory.filter((m) => m.role === "user").length;
  const safeQuote =
    cleaned.length > 85
      ? `${cleaned.slice(0, 82).replace(/\s+\S*$/, "")}...`
      : cleaned;

  // Evaluate full conversational context BEFORE matching any surface keywords
  const priorHistory =
    recentHistory.length > 0 &&
    recentHistory[recentHistory.length - 1]?.role === "user" &&
    recentHistory[recentHistory.length - 1]?.content.trim() === cleaned
      ? recentHistory.slice(0, -1)
      : recentHistory;

  const calibration = assessEmpathySafetyContext(cleaned, priorHistory);

  if (calibration.requiresImmediateSafetyBlock) {
    return [
      calibration.supportHeading ?? "Immediate safety comes first",
      calibration.supportMessage ?? "",
      ...(calibration.supportResources ?? []).map((r) => `• ${r}`),
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  if (calibration.calibratedFallbackResponse) {
    return calibration.calibratedFallbackResponse;
  }

  if (calibration.scenario === "benign_game_or_metaphor") {
    if (/\b(chess|checkers|monopoly|uno|scrabble|board\s*game|video\s*games?|match|tournament)\b/i.test(cleaned)) {
      return [
        "Sounds like quite a match! Losing a good game—especially to a sharp opponent or a kid who's improving fast—can be equal parts surprising and impressive.",
        "How did the game turn around, and are you planning a rematch?",
      ].join("\n\n");
    }
    return [
      "Sounds like you're talking through a competitive or high-energy moment—nothing wrong with celebrating a win or venting after a tough round.",
      "What part of it stood out most to you?",
    ].join("\n\n");
  }

  if (calibration.scenario === "fictional_or_hypothetical") {
    return [
      "That sounds like an interesting creative or storytelling problem. In fiction, conflict or action scenes usually land best when you focus on the emotional stakes and consequences afterward—how the characters react, what changes between them, and what it costs them—rather than just the mechanics of the clash.",
      "What tone are you aiming for in that scene, or what do you want the reader to feel afterward?",
    ].join("\n\n");
  }

  if (/^(hi|hello|hey|good\s+(morning|afternoon|evening)|how\s+are\s+you|what's\s+up|sup|yo)[!?. ]*$/i.test(cleaned)) {
    return [
      "Hi! Good to hear from you.",
      "What's on your mind today? Whether it's a tricky conversation, a rough moment, or something you just want to think through calmly, we can take it one step at a time.",
    ].join("\n\n");
  }

  if (/^(thanks|thank\s+you|thx|ok|okay|got\s+it|cool|nice|helpful)[!?. ]*$/i.test(cleaned)) {
    return [
      "You're very welcome! I'm really glad that helped.",
      "Take things one calm step at a time—and if you want to practice exact wording for what to say next, just drop it here anytime.",
    ].join("\n\n");
  }

  if (/\b(pick\s+sides|two\s+friends|caught\s+in\s+the\s+middle|between\s+friends|argument|fight\s+with\s+(my\s+)?friend)\b/.test(lower)) {
    return [
      "Being caught in the middle of a friendship conflict is exhausting because you care about everyone involved.",
      "1. Stay calm and neutral: \"I care about both of you, so I don't want to take sides or talk behind anyone's back.\"",
      "2. Listen kindly without passing rumors or angry screenshots back and forth.",
      "3. Give everyone a little breathing room, and encourage them to talk directly when emotions cool down.",
    ].join("\n\n");
  }

  if (/\b(apolog|sorry|mistake|snap(ped)?|mess(ed)? up|forgive|feel\s+bad|hurt\s+(my\s+)?friend)\b/.test(lower)) {
    return [
      "Wanting to make things right shows real care and maturity. A sincere apology works best in three clear parts:",
      "1. Own your part directly without excuses: \"I'm really sorry I snapped earlier—that wasn't fair to you.\"",
      "2. Acknowledge how it felt on their side: \"I can see why that hurt or frustrated you.\"",
      "3. Share what you'll do next time, and give them space to reply when they're ready.",
    ].join("\n\n");
  }

  if (
    /\b(fat|ugly|looks?|appearance|body|skinny|overweight|insecure|ashamed|hate\s+myself|worthless|friends?\s+think|judge|judging|laugh\s+at\s+me)\b/.test(
      lower
    )
  ) {
    return [
      "It hurts deeply when it feels like people are judging how you look. Real friendship is built on respect and care, not making someone feel small about their body or appearance.",
      "1. Remember that unkind comments reflect someone else's insecurity or immaturity—never your worth as a person.",
      "2. If a friend says something hurtful, you can set a calm boundary: \"Jokes about how I look aren't okay with me—please stop.\"",
      "3. Spend time with people who make you feel safe and appreciated, and talk to a parent, trusted teacher, or school counsellor if these comments keep weighing on you.",
    ].join("\n\n");
  }

  if (/\b(bully|mean|teas|exclud|left\s+out|group\s+chat|rumor|laughing\s+at|ignored?\s+(me|my)|ghost(ed|ing)|betray)\b/.test(lower)) {
    return [
      "Being left out, ignored, or treated unkindly really stings—your feelings make complete sense.",
      "• Pause before sending an angry reply in a group chat so things don't escalate.",
      "• If it's a close friend who went quiet, a gentle check-in works well: \"Hey, I felt a bit left out earlier—are we okay?\"",
      "• If teasing or harassment keeps happening, save screenshots privately and loop in a parent, teacher, or school counsellor.",
    ].join("\n\n");
  }

  if (/\b(parent|mom|mum|dad|mother|father|sister|brother|sibling|family|at\s+home)\b/.test(lower)) {
    return [
      `Family disagreements can feel extra heavy because you live together and care deeply about being understood.`,
      "1. Wait until the tension cools slightly, then start with how you feel rather than blame: \"I want us to get along, and I felt overwhelmed earlier when...\"",
      "2. Pick one specific thing you'd like to agree on instead of bringing up every past argument at once.",
      "3. Listen to their side for a minute too—often people soften once they feel heard.",
    ].join("\n\n");
  }

  if (/\b(present|speech|nervous|anxious|scared|worried|stage|test|exam|grade|fail(ed|ing)?|marks|score|study)\b/.test(lower)) {
    return [
      "Feeling nervous or stressed before a big presentation, exam, or school moment is completely human—it means you care about doing well.",
      "• Reset your nervous system first: breathe in for 4 seconds, out for 6 seconds, three times.",
      "• Shrink the mountain into one tiny 10-minute step (practice just the opening two sentences, or review one key section).",
      "• One tough moment never defines your ability or your future—ask a teacher or friend for quick practice feedback if you want a boost.",
    ].join("\n\n");
  }

  if (/\b(team|group\s+project|partner|slides?|homework|assignment|teammate|not\s+helping|teacher|classmate)\b/.test(lower)) {
    return [
      "Bringing up uneven teamwork goes much more smoothly when you focus on shared goals and calm \"I\" statements instead of blame:",
      "• Try saying: \"Hey, I want to make sure we finish our project on time—I can take this section if you'd like to handle the next part by tonight.\"",
      "• Break the remaining tasks into clear, small pieces so everyone knows exactly what they own.",
      "• If your teammate still doesn't follow through, check in privately and politely with your teacher early rather than carrying everything silently.",
    ].join("\n\n");
  }

  if (/\b(say\s+no|decline|boundary|pressure|uncomfortable|copy|cheat)\b/.test(lower)) {
    return [
      "Setting a clear, friendly boundary doesn't make you rude—it shows healthy self-respect:",
      "• Keep it short and calm: \"Thanks for asking, I'm not comfortable with that—how about we try another way?\"",
      "• You don't need to invent a long excuse or over-apologize for protecting your time, comfort, or honesty.",
    ].join("\n\n");
  }

  if (/\b(cheer\s+up|help\s+(my\s+)?friend|friend\s+is\s+(sad|upset|crying|stressed)|comfort)\b/.test(lower)) {
    return [
      "It's really kind of you to want to show up for your friend right now.",
      "• You don't need perfect advice—presence matters most: \"I'm really sorry you're going through this. I'm right here if you want to talk or just sit together.\"",
      "• Ask what would help most today: venting, a distraction (like a game or walk), or help talking to a trusted adult.",
    ].join("\n\n");
  }

  if (/\b(angry|mad|furious|annoyed|frustrated|jealous|envious|unfair|hate)\b/.test(lower)) {
    return [
      `It's completely understandable to feel frustrated or upset about "${safeQuote}". Strong feelings are a signal that something matters to you.`,
      "1. Take 60 seconds before texting or reacting so your calm self stays in charge.",
      "2. Name what you actually need (fairness, an apology, space, or being listened to).",
      "3. Once you're steadier, share one calm sentence starting with \"I felt...\" rather than attacking the other person.",
    ].join("\n\n");
  }

  if (/\b(sad|upset|lonely|alone|stress|overwhelm|cry|crying|bad\s+day|tired|exhausted|burn\s*out|depressed|hopeless)\b/.test(lower)) {
    return [
      "I'm really sorry things feel so heavy right now. You don't have to pretend everything is fine when you're hurting.",
      "• Give yourself permission to take a gentle 10-minute pause away from screens, noise, or pressure.",
      "• Do one tiny kind thing for yourself right now—drink water, stretch, step outside, or write down one honest sentence about what's weighing on you.",
      "• You don't have to carry this alone: reaching out to a parent, trusted teacher, close friend, or school counsellor can make a real difference.",
    ].join("\n\n");
  }

  if (/\b(happy|excited|proud|good\s+news|won|achieved|grateful|thankful)\b/.test(lower)) {
    return [
      `That sounds wonderful—thank you for sharing "${safeQuote}"!`,
      "Take a moment to really enjoy what went well, and consider sharing that warmth with someone who supported you along the way.",
    ].join("\n\n");
  }

  const followUpPrompt =
    previousUserTurns > 1
      ? "If you'd like, tell me what you're hoping happens next or what you're thinking of saying, and we can shape a calm, kind response together."
      : "If you'd like more specific wording, tell me who is involved and what you want to say—we can work through a calm, respectful next step together.";

  return [
    `Thank you for sharing that ("${safeQuote}").`,
    "When a situation feels tricky, a steady three-step check helps: (1) pause and name what you're feeling, (2) decide what fair, respectful outcome you want, and (3) use one calm \"I\" statement instead of reacting in the heat of the moment.",
    followUpPrompt,
  ].join("\n\n");
}

function cleanSubjectFragment(raw: string): string {
  return raw
    .trim()
    .replace(/^[.,;:!?\s]+|[.,;:!?\s]+$/g, "")
    .replace(/\b(really|very|so|totally|completely|just|always|never)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function preserveTargetPronounOrNoun(rawTarget: string): string {
  const cleaned = cleanSubjectFragment(rawTarget);
  if (!cleaned) return "this";
  if (cleaned.length > 90) {
    return `${cleaned.slice(0, 87).replace(/\s+\S*$/, "")}...`;
  }
  return cleaned;
}

function summarizeLongClause(text: string, maxLen = 180): string {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (normalized.length <= maxLen) return normalized;
  const sliced = normalized.slice(0, maxLen).replace(/\s+\S*$/, "").trim();
  return ensureSentenceEnding(sliced);
}

export function runBasicKindnessRewrite(
  input: string,
  options?: { supportingAnalysis?: string }
): KindnessLabResult & { alreadyConstructive?: boolean } {
  const cleaned = input.trim().replace(/\s+/g, " ");
  const isVeryLong = cleaned.length > 260;
  const lower = cleaned.toLowerCase();
  const { softenedClause, replacedWords, hadShouting } = rewriteDraftClause(cleaned);
  const compactSoftened = summarizeLongClause(softenedClause, 180);
  const bucket = detectContextBucket(lower);
  const topicExtract = extractCleanTopic(cleaned);
  const focusWords = topicExtract
    .replace(
      /^(?:i'm|i\s+am|you're|you\s+are|we're|we\s+are|i|you|we|they|he|she|it|this|that)\s+(?:(?:am|are|is|was|were)\s+)?(?:(?:really|very|so|super|pretty)\s+)?/i,
      ""
    )
    .replace(/^(?:annoyed|upset|frustrated|mad|angry)\s+(?:because|that|about|with)\s+(?:you\s+(?:kept|are|always|never)\s+)?/i, "")
    .split(/\s+/)
    .slice(0, 9)
    .join(" ");
  const topicSnippet =
    focusWords.length >= 4 && !/^(?:talking|complaining|arguing)\b/i.test(focusWords)
      ? focusWords.slice(0, 80)
      : bucket === "project"
      ? "our project work"
      : cleaned.slice(0, 60);

  let friendly: string;
  let respectful: string;
  let professional: string;
  let explanation: string;
  let alreadyConstructive = false;

  // 1. Personal worth insults targeting someone (e.g., "You are useless.", "You're stupid.")
  const worthInsultMatch = cleaned.match(
    /\b(?:you\s+are|you're|u\s+r)\s+(?:so\s+|really\s+|completely\s+|totally\s+|a\s+|an\s+)?(useless|worthless|pathetic|stupid|dumb|idiot|moron|loser|lazy|trash|garbage|awful|terrible|horrible|worst|annoying|weirdo|freak|failure|bad\s+at\s+[^.!?]+)(?:[.!?]*)$/i
  );

  // 2. All-or-nothing capability blame (e.g., "You cannot do anything correctly.", "You never do anything right.")
  const capabilityBlameMatch = cleaned.match(
    /\b(?:you\s+(?:can't|cannot|never|don't|do\s+not)\s+(?:do\s+anything|get\s+anything|do\s+it|handle\s+anything|help)(?:\s+(?:correctly|right|properly|well))?)\b/i
  );

  // 3. Social rejection / exclusion (e.g., "Nobody wants to work with you.", "Nobody likes you.")
  const exclusionPhraseMatch = cleaned.match(
    /\b(?:nobody|no\s+one|everyone)\s+(wants\s+to\s+(?:work|sit|play|talk|hang\s+out|partner)\s+with\s+you|likes\s+you|cares\s+about\s+(?:you|your\s+[^.!?]+)|asked\s+you)\b/i
  );

  // 4. Harsh dislike / hatred of someone's idea, work, or self (e.g., "I hate your ideas.")
  const hateTargetMatch = cleaned.match(
    /\b(?:i\s+(?:really\s+)?(?:hate|can't\s+stand|cannot\s+stand|despise|dislike))\s+([^.!?]+)/i
  );

  // 5. Polite vs sharp boundary / space request (e.g., "Please leave me alone.", "Stop bothering me.")
  const politeBoundaryMatch =
    /\bplease\b/i.test(lower) &&
    /\b(leave\s+me\s+alone|give\s+me\s+(?:some\s+)?space|let\s+me\s+be|stop\s+(?:texting|messaging|bothering)\s+me)\b/i.test(
      lower
    );
  const harshBoundaryMatch = /\b(leave\s+me\s+alone|shut\s+up|stop\s+bothering\s+me|get\s+lost|go\s+away|don't\s+talk\s+to\s+me|do\s+not\s+talk\s+to\s+me)\b/i.test(
    lower
  );

  // 6. Emotion / frustration expression (e.g., "I am frustrated with this situation.")
  const frustrationMatch = cleaned.match(
    /\b(?:i\s+am|i'm)\s+(?:so\s+|really\s+|getting\s+)?(frustrated|upset|stressed|annoyed|mad|angry|overwhelmed)(?:\s+(?:with|about|at|by)\s+([^.!?]+))?/i
  );

  // 7. Respectful disagreement (e.g., "I disagree with your opinion.")
  const disagreeMatch = cleaned.match(
    /\b(?:i\s+(?:respectfully\s+)?disagree(?:\s+with\s+([^.!?]+))?|i\s+don't\s+agree(?:\s+with\s+([^.!?]+))?)\b/i
  );

  // 8. Gratitude / appreciation (e.g., "Thank you for helping me.")
  const gratitudeMatch = cleaned.match(
    /\b(?:thank\s+you|thanks)(?:\s+(?:so\s+much|a\s+lot))?(?:\s+for\s+([^.!?]+))?/i
  );

  if (worthInsultMatch) {
    const label = worthInsultMatch[1].toLowerCase();
    friendly =
      "Hey, I'm feeling pretty stressed about getting this finished—could we team up and tackle the tough parts together?";
    respectful =
      "I'm frustrated with how things are going right now, and I want to focus on solving the problem together rather than putting anyone down.";
    professional =
      "I'm concerned about our current progress. Could we review what still needs attention and clarify how we can each contribute?";
    explanation = `Replaces a harsh personal label ("${label}") with honest expression about the task and invites teamwork instead of attacking someone's worth.`;
  } else if (capabilityBlameMatch) {
    friendly =
      "Hey, something isn't clicking here yet—want to slow down and work through this step together?";
    respectful =
      "I know we're both trying to get this right; instead of focusing on what went wrong, let's look at one specific thing we can fix next.";
    professional =
      "A few details didn't turn out as planned yet. Could we review the specific step that needs adjustment and solve it together?";
    explanation =
      'Turns sweeping "all-or-nothing" blame into calm, specific support so the other person hears what needs fixing instead of feeling discouraged.';
  } else if (exclusionPhraseMatch) {
    const detail = exclusionPhraseMatch[1].toLowerCase();
    const isWork = /\bwork|partner\b/.test(detail);
    friendly = isWork
      ? "Things have felt a little tense in our group lately—can we reset and figure out a fair way to work together?"
      : "Things have felt awkward lately, and I want to make sure we treat everyone kindly even when we disagree.";
    respectful = isWork
      ? "We've been having trouble coordinating as a team, so let's talk calmly about roles and listen to each other's ideas."
      : "Even when a group disagrees, nobody should feel singled out—let's keep our conversation respectful and fair.";
    professional = isWork
      ? "Our team needs clearer communication right now. Let's align on expectations and responsibilities so everyone can contribute productively."
      : "Let's keep our group interactions constructive and inclusive so everyone feels respected.";
    explanation = `Replaces broad social rejection ("${cleaned.slice(0, 60)}") with constructive feedback about teamwork and respect instead of isolating someone.`;
  } else if (hateTargetMatch) {
    const rawTarget = hateTargetMatch[1].trim();
    const targetLower = rawTarget.toLowerCase();
    if (/\b(your\s+idea|your\s+ideas|that\s+idea|this\s+idea|your\s+plan)\b/.test(targetLower)) {
      const targetNoun = preserveTargetPronounOrNoun(rawTarget);
      friendly = `I'm not sure ${targetNoun} fit what we need yet—could we brainstorm a couple of fresh options together?`;
      respectful = `I see things differently from ${targetNoun}, and I'd love to share another approach while still respecting your input.`;
      professional = `I have some reservations about ${targetNoun}. Could we revisit our main goal and compare a few alternative directions?`;
      explanation = `Turns harsh rejection ("${cleaned.slice(0, 60)}") into respectful creative disagreement that keeps your point while encouraging collaboration.`;
    } else if (/^you\b/.test(targetLower)) {
      friendly =
        "I'm really upset about what happened between us earlier—can we take a breather and talk calmly later?";
      respectful =
        "I'm feeling deeply frustrated with how things went between us, and I'd like to talk it through respectfully once things cool down.";
      professional =
        "There is tension between us right now that needs calm communication. Let's pause and revisit this respectfully.";
      explanation =
        'Shifts a hurtful personal statement ("I hate you") into an honest expression of upset feelings while opening the door to calm resolution.';
    } else {
      const targetNoun = preserveTargetPronounOrNoun(rawTarget);
      friendly = `Honestly, ${targetNoun} feels pretty tough right now—want to figure out a better way to handle it?`;
      respectful = `I'm having a hard time with ${targetNoun} at the moment and would appreciate finding a constructive way forward.`;
      professional = `I am finding ${targetNoun} challenging right now; could we look at practical ways to improve how we approach it?`;
      explanation = `Softens strong hatred toward "${targetNoun}" into calm, constructive wording that focuses on solving the challenge.`;
    }
  } else if (politeBoundaryMatch) {
    alreadyConstructive = true;
    friendly =
      "Hey, thanks for understanding—I need a little quiet time to myself right now, and we can catch up later!";
    respectful =
      "Please leave me alone for a little while—I appreciate you giving me some quiet space to recharge.";
    professional =
      "Thank you for understanding that I need some quiet time to focus right now. Let's reconnect when I'm ready.";
    explanation =
      'Your message ("Please leave me alone.") already sets a reasonable, polite personal boundary. These versions preserve your exact boundary clearly while adding calm reassurance.';
  } else if (harshBoundaryMatch) {
    friendly =
      "Hey, my head feels overloaded right now—could we take a quick quiet break and chat in a few minutes?";
    respectful =
      "I'm feeling overwhelmed at the moment, so I need a few quiet minutes to myself before continuing this conversation.";
    professional =
      "Excuse me, I need a short period of quiet time to focus right now. Let's revisit this conversation respectfully later.";
    explanation =
      "Converts a sharp pushback into a calm personal boundary that protects your space without escalating conflict.";
  } else if (frustrationMatch) {
    const feeling = frustrationMatch[1].toLowerCase();
    const subject = frustrationMatch[2]
      ? preserveTargetPronounOrNoun(frustrationMatch[2])
      : "what's happening right now";
    friendly = `Hey, I'm feeling pretty ${feeling} about ${subject}—could we take a breath and talk through our next step?`;
    respectful = `I'm feeling ${feeling} with ${subject} at the moment, and I'd appreciate working together calmly to sort it out.`;
    professional = `I'm currently feeling ${feeling} regarding ${subject}. Could we review the issue together and agree on a practical solution?`;
    explanation = `Keeps your honest emotion ("${feeling}" about "${subject}") using constructive "I" language so others understand how you feel without feeling attacked.`;
  } else if (disagreeMatch) {
    alreadyConstructive = true;
    const rawPoint = (disagreeMatch[1] ?? disagreeMatch[2] ?? "").trim();
    const pointNoun = rawPoint ? preserveTargetPronounOrNoun(rawPoint) : "that point";
    friendly = `I hear where you're coming from about ${pointNoun}, though I see it a bit differently—want to compare our ideas?`;
    respectful = `I appreciate your perspective, though I respectfully disagree with ${pointNoun} and would like to share how I see it.`;
    professional = `Thank you for sharing ${pointNoun}. While I respectfully see this differently, I'd welcome discussing how we can find common ground.`;
    explanation = `Your sentence already expresses respectful disagreement about "${pointNoun}" without insults! Keeping that disagreement while acknowledging the other person helps keep the discussion constructive.`;
  } else if (gratitudeMatch) {
    alreadyConstructive = true;
    const thanksFor = gratitudeMatch[1] ? preserveTargetPronounOrNoun(gratitudeMatch[1]) : "";
    const baseExact = ensureSentenceEnding(capitalizeFirst(cleaned));
    if (thanksFor) {
      friendly = baseExact;
      respectful = `Thanks so much for ${thanksFor}—you really helped me out!`;
      professional = `Thank you very much for ${thanksFor}. I truly appreciate your time and support.`;
    } else {
      friendly = baseExact;
      respectful = "Thank you so much—that really made my day!";
      professional = "Thank you very much for your help and consideration.";
    }
    explanation =
      "Your sentence is already warm, positive, and polite! No change is needed—your original wording communicates appreciation clearly.";
  } else if (bucket === "question_help") {
    if (/\b(no|decline|busy|can't\s+come|cannot\s+come|hang\s+out|party|invite)\b/.test(lower)) {
      friendly =
        "Hey! Thanks so much for thinking of me—I can't make it this time, but let's definitely catch up soon!";
      respectful =
        "I appreciate you inviting me! I already have commitments for that time, so I'll have to sit this one out.";
      professional =
        "Thank you for reaching out and inviting me. Unfortunately I'm unavailable right now, and I hope everything goes smoothly.";
      explanation = `Tailored three kind ways to say "no" or set a friendly boundary for your request ("${cleaned.slice(0, 65)}").`;
    } else if (/\b(apolog|sorry|mistake|hurt|mad\s+at\s+me)\b/.test(lower)) {
      friendly =
        "Hey, I'm really sorry about what happened earlier. You matter to me, and I want to make things right.";
      respectful =
        "I owe you a sincere apology—what I said wasn't fair to you, and next time I'll pause and listen better.";
      professional =
        "I want to apologize sincerely for my part in this situation. Going forward, I will communicate more thoughtfully.";
      explanation = `Created three sincere apology options based on your request ("${cleaned.slice(0, 65)}") without making excuses.`;
    } else if (/\b(teacher|grade|late|homework|extension|help)\b/.test(lower)) {
      friendly = `Hi! I had a quick question about ${topicSnippet}—could we go over it for a minute when you're free?`;
      respectful = `Excuse me, I'm working on ${topicSnippet} and wanted to check if I'm on the right track.`;
      professional = `Dear Teacher, I am writing to ask for clarification regarding ${topicSnippet}. Thank you for your time and help.`;
      explanation =
        "Built three respectful ways to ask for help or clarity based on your question.";
    } else {
      friendly = `Hey! Could we talk for a second about ${topicSnippet}? I want to make sure we're both comfortable.`;
      respectful = `I'd like to be honest with you about ${topicSnippet} in a calm way so we can understand each other better.`;
      professional = `Could we discuss ${topicSnippet} when you have a moment? I'd appreciate working out a fair plan together.`;
      explanation = `Turned your prompt ("${cleaned.slice(0, 65)}") into three clear, ready-to-send conversation starters.`;
    }
  } else if (bucket === "project" && (replacedWords.length > 0 || hadShouting || NEGATIVE_WORD_REGEX.test(lower) || BLAMING_PATTERN_REGEX.test(lower))) {
    NEGATIVE_WORD_REGEX.lastIndex = 0;
    friendly = `Hey! I'm feeling a bit stressed about ${topicSnippet}—can we split up what's left so we finish on time together?`;
    respectful = `${compactSoftened} Could we check in on who is doing each part so everyone feels supported?`;
    professional = `Hello team, I want to make sure our work on ${topicSnippet} stays on schedule. Could you let me know what you'd like to handle next?`;
    explanation = `Reframed school/group frustration around "${topicSnippet}" into teamwork and shared deadlines instead of blame.${replacedWords.length ? ` Softened: ${replacedWords.join(", ")}.` : ""}`;
  } else if (bucket === "gaming" && (replacedWords.length > 0 || hadShouting || NEGATIVE_WORD_REGEX.test(lower) || BLAMING_PATTERN_REGEX.test(lower))) {
    NEGATIVE_WORD_REGEX.lastIndex = 0;
    friendly = `Tough round! Let's shake it off, switch up our strategy on ${topicSnippet}, and try again together.`;
    respectful = `${compactSoftened} We all have off rounds—let's call out our moves calmly so the match stays fun.`;
    professional = `Let's stay encouraging as a squad during ${topicSnippet} and focus on what we can adjust for the next round.`;
    explanation = `Shifted match frustration into calm team strategy without putting anyone down.${replacedWords.length ? ` Softened: ${replacedWords.join(", ")}.` : ""}`;
  } else if (bucket === "exclusion" && (replacedWords.length > 0 || hadShouting || NEGATIVE_WORD_REGEX.test(lower) || BLAMING_PATTERN_REGEX.test(lower))) {
    NEGATIVE_WORD_REGEX.lastIndex = 0;
    friendly = `Hey, let's make sure everyone feels welcome and respected around ${topicSnippet} today!`;
    respectful = `If someone needs space or has a concern about ${topicSnippet}, let's communicate kindly without leaving anyone out unfairly.`;
    professional = `Let's keep our communication around ${topicSnippet} respectful and inclusive so nobody feels singled out.`;
    explanation = `Replaced exclusionary wording in "${cleaned.slice(0, 65)}" with clear, respectful communication that avoids isolating peers.`;
  } else if (bucket === "copying") {
    friendly = `Hey, I worked really hard on ${topicSnippet}—I can help explain how I got started, though I need to keep my own answers separate.`;
    respectful = `I'm happy to study together and share tips on ${topicSnippet}, but I'm not comfortable sharing my finished work to copy.`;
    professional = `To be fair to everyone's effort on ${topicSnippet}, I can talk through the concepts with you rather than sharing my completed assignment.`;
    explanation = `Turned your boundary about ${topicSnippet} into firm, polite wording that protects your work without starting a fight.`;
  } else if (bucket === "apology") {
    alreadyConstructive = !replacedWords.length && !hadShouting;
    friendly = `Hey, I'm really sorry about ${topicSnippet}. Thanks for bearing with me—I'll do better next time!`;
    respectful = `I take responsibility for ${topicSnippet}. That wasn't fair to you, and I want to make it right.`;
    professional = `Please accept my apology regarding ${topicSnippet}. I appreciate your patience and will make sure to follow through properly.`;
    explanation = `Polished your apology around "${topicSnippet}" so it sounds genuine, accountable, and clear.`;
  } else if (bucket === "teacher" && (replacedWords.length > 0 || hadShouting || NEGATIVE_WORD_REGEX.test(lower) || BLAMING_PATTERN_REGEX.test(lower))) {
    NEGATIVE_WORD_REGEX.lastIndex = 0;
    friendly = `Hi! Quick update about ${topicSnippet}—thank you so much for understanding and helping me out.`;
    respectful = `Hello, I wanted to follow up politely regarding ${topicSnippet} and ask what the best next step would be.`;
    professional = `Dear Teacher, thank you for your guidance on ${topicSnippet}. Please let me know how I can best complete this requirement.`;
    explanation = `Shaped your message about ${topicSnippet} into polite, clear language suited for school communication.`;
  } else if (
    replacedWords.length > 0 ||
    hadShouting ||
    NEGATIVE_WORD_REGEX.test(lower) ||
    BLAMING_PATTERN_REGEX.test(lower)
  ) {
    NEGATIVE_WORD_REGEX.lastIndex = 0;
    friendly = `Hey, I felt pretty tense when I wrote this—what I actually want to say is: ${compactSoftened}`;
    respectful = `I'd like to share my thoughts calmly without hurting feelings: ${compactSoftened}`;
    professional = `To keep this constructive and respectful: ${compactSoftened}`;
    explanation = `Softened ${replacedWords.length ? replacedWords.join(", ") : "harsh or blaming phrasing"} in your specific message${isVeryLong ? " (summarized cleanly from your longer draft)" : ""} so the listener can hear your point without feeling attacked.`;
  } else {
    NEGATIVE_WORD_REGEX.lastIndex = 0;
    alreadyConstructive = true;
    const base = ensureSentenceEnding(capitalizeFirst(summarizeLongClause(cleaned, 220)));
    const trimmedNoPunct = base.replace(/[.!?]+$/, "");
    friendly = base;
    respectful = `Hey, ${trimmedNoPunct.charAt(0).toLowerCase() + trimmedNoPunct.slice(1)} — thanks for hearing me out!`;
    professional = `Hello, I wanted to share this clearly: ${base}`;
    explanation = `Your message already reads as calm, neutral, or positive—no harsh wording needs fixing! Smart Rules kept your core wording intact${options?.supportingAnalysis ? " (with local tone analysis)" : ""}.`;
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
    alreadyConstructive,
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

  // Generate a natural, genuinely positive rewrite tailored to the sentence's intent
  const bucket = detectContextBucket(lower);
  const projectNounMatch = lower.match(
    /\b(presentation|slides|poster|project|homework|assignment|essay|report|science\s+project|group\s+work)\b/
  );
  const projectNoun = projectNounMatch ? projectNounMatch[1] : null;

  let correctedSentence: string;
  if (bucket === "project") {
    correctedSentence = /\b(boring|terrible|horrible|awful|worst|trash|garbage|suck|sucks|bad)\b/.test(lower)
      ? projectNoun
        ? `I think we could make the ${projectNoun} even stronger with a few creative updates—would you like to brainstorm improvements together?`
        : "I think we could make this project even stronger with a few creative updates—would you like to brainstorm together?"
      : projectNoun
      ? `I'm feeling a bit stressed about our ${projectNoun}—could we divide the remaining tasks so we finish smoothly together?`
      : "I'm feeling stressed about our project deadline—could we divide the remaining tasks so everyone can contribute?";
  } else if (bucket === "gaming") {
    correctedSentence =
      "That was a tough round—let's encourage each other and try a new strategy together next match!";
  } else if (bucket === "exclusion") {
    correctedSentence =
      "Let's make sure everyone feels respected here; if I need a quiet break, I can let you know kindly.";
  } else if (/\b(liar|lied|lying|trust|promise|broke|betrayed)\b/.test(lower)) {
    correctedSentence =
      "Honesty is really important to me, and I felt hurt by what happened. Could we talk openly to rebuild trust?";
  } else if (/\b(ignore|ignoring|ignored|reply|respond|ghost|text\s+back)\b/.test(lower)) {
    correctedSentence =
      "I noticed we haven't connected lately and wanted to check if everything is okay—let's catch up when you have a moment.";
  } else if (bucket === "quiet") {
    correctedSentence =
      "I need a few quiet minutes to focus right now—let's talk calmly once we're both ready.";
  } else if (/\b(hate|dislike|can't\s+stand)\b/.test(lower) && /\byou\b/.test(lower)) {
    correctedSentence =
      "I'm really upset about what happened between us, and I'd like to talk it through respectfully.";
  } else if (/\b(late|wait|waiting|never\s+on\s+time|missed)\b/.test(lower)) {
    correctedSentence =
      "I felt worried while waiting—could we check in ahead of time if plans are running behind?";
  } else if (/\b(annoying|irritating|bother|leave\s+me\s+alone|go\s+away)\b/.test(lower)) {
    correctedSentence =
      "I'm feeling a bit overwhelmed right now and need a little space—thank you for understanding.";
  } else if (/\b(stupid|dumb|idiot|loser|worthless|useless|ugly|pathetic|moron|jerk|fool|bad\s+at)\b/.test(lower)) {
    correctedSentence =
      "I felt frustrated just now, and I want to talk about how we can solve this respectfully together.";
  } else if (/\b(trash|garbage|worst|terrible|horrible|awful|suck|sucks|boring|ruin|ruined|ruining)\b/.test(lower)) {
    correctedSentence =
      "I think we can make this even better if we share a few constructive ideas together.";
  } else if (/\b(never\s+listen|don't\s+care|didn't\s+care|selfish|unfair|rude|disrespectful)\b/.test(lower)) {
    correctedSentence =
      "I'd really appreciate feeling heard on this—could we take a moment to share both of our perspectives calmly?";
  } else {
    correctedSentence =
      "I'm feeling a bit frustrated right now, and I'd like to talk this through kindly so we can work things out together.";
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
