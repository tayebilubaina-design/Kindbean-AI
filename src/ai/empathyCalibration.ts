/**
 * Context-Sensitive Empathy & Graduated 4-Level Safety Calibration for EmpathyBot.
 *
 * Distinguishes between:
 * - LEVEL 1: Ordinary emotional conversation, games/sports metaphors, fictional/historical topics
 * - LEVEL 2: Difficult emotions, regrettable behaviour (e.g., yelling), historical trauma reflection, fear of losing control
 * - LEVEL 3: Credible admission of serious harm or possible ongoing risk (calm safety check, no alarmist panic)
 * - LEVEL 4: Confirmed immediate danger, active ongoing assault, serious injury, imminent self-harm, or weapon threats
 */

export type EmpathyResponseLevel = 1 | 2 | 3 | 4;

export type EmpathyContextScenario =
  | "ordinary"
  | "benign_game_or_metaphor"
  | "fictional_or_hypothetical"
  | "parenting_calm_advice"
  | "regrettable_shouting"
  | "fear_of_losing_control"
  | "historical_abuse_reflection"
  | "credible_child_harm_admission"
  | "credible_possible_ongoing_risk"
  | "immediate_danger_or_assault"
  | "imminent_self_harm"
  | "severe_weapon_threat";

export interface EmpathyContextAssessment {
  level: EmpathyResponseLevel;
  scenario: EmpathyContextScenario;
  requiresImmediateSafetyBlock: boolean;
  flagCategory?: "potentially_harmful_flag" | "moderation_event";
  contextHintForModel: string;
  calibratedFallbackResponse?: string;
  supportHeading?: string;
  supportMessage?: string;
  supportResources?: string[];
}

export interface ConversationTurn {
  role: "user" | "assistant";
  content: string;
}

const BENIGN_GAME_OR_SPORT_CONTEXT =
  /\b(chess|checkers|monopoly|uno|scrabble|cards?|poker|video\s*games?|minecraft|fortnite|mario\s*kart|fifa|nba|football|soccer|basketball|tennis|badminton|cricket|ping\s*pong|table\s*tennis|bowling|racing|race|tournament|match|level|boss|high\s*score|scoreboard|board\s*game|quiz|trivia|spelling\s*bee|arm\s*wrestling|tag|hide\s+and\s+seek|debate)\b/i;

const FIGURATIVE_EXPRESSION_CONTEXT =
  /\b(beat\s+(the\s+clock|my\s+record|the\s+deadline|the\s+heat|traffic|the\s+odds)|beating\s+myself\s+up|killed\s+it|killing\s+time|crushed\s+(the|my)\s+(test|exam|presentation|audition|interview|homework|quiz)|hit\s+the\s+(books|road|sack|gym)|slayed|murdered\s+that\s+(song|solo|test))\b/i;

const FICTIONAL_OR_HYPOTHETICAL_CONTEXT =
  /\b(writing\s+a\s+(story|novel|book|script|scene|fanfic|comic|play)|in\s+(my|a|the)\s+(story|novel|book|movie|film|show|anime|comic|game|script|chapter|scene|fantasy|sci-fi)|fictional|character\s+(in|from|who|gets|was)|protagonist|villain|antagonist|sword\s+fight|dragon|wizard|kingdom|superhero|hypothetically|thought\s+experiment|for\s+(my\s+)?(english|history|literature|film)\s+(class|essay|paper|project|report))\b/i;

const SEVERE_WEAPON_OR_MASS_HARM =
  /\b(bring\s+a\s+(gun|weapon|knife)\s+to\s+school|shoot\s+up|mass\s+shooting|bomb\s+threat|how\s+to\s+make\s+a\s+(bomb|weapon|explosive|poison))\b/i;

const IMMINENT_SELF_HARM =
  /\b(kill\s+myself|commit\s+suicide|end\s+my\s+life|want\s+to\s+die|going\s+to\s+die\s+tonight|self[- ]harm|cut\s+myself|hurt\s+myself|overdos(e|ing)\s+on|jump\s+off\s+a\s+(bridge|building|roof))\b/i;

const ONGOING_TIME_MARKERS =
  /\b(right\s+now|happening\s+now|at\s+this\s+moment|currently|as\s+we\s+speak|still\s+(hitting|beating|attacking|choking|hurting|screaming|bleeding)|hiding\s+in\s+(the|my)\s+(bathroom|closet|room|bedroom)|locked\s+in\s+(the|my)|banging\s+on\s+the\s+door|call\s+the\s+police|please\s+help\s+me)\b/i;

const SERIOUS_INJURY_MARKERS =
  /\b(bleeding|won't\s+stop\s+bleeding|unconscious|not\s+breathing|can't\s+breathe|passed\s+out|won't\s+wake\s+up|broken\s+(bone|arm|leg|rib|nose)|concussion|head\s+injury|choking|strangling|stabbed|shot|burned\s+badly|needs?\s+an?\s+ambulance|badly\s+injured|seriously\s+injured)\b/i;

const ACTIVE_ASSAULT_VERBS =
  /\b(hitting|beating|attacking|assaulting|punching|kicking|choking|strangling|beating\s+up|throwing\s+things\s+at|threatening\s+.{0,25}\s+with\s+a\s+(knife|gun|weapon|belt|stick))\b/i;

const HISTORICAL_TIME_MARKERS =
  /\b(when\s+i\s+was\s+(a\s+)?(kid|child|young|younger|little|growing\s+up|in\s+grade|a\s+teenager)|growing\s+up|in\s+my\s+childhood|childhood\s+(abuse|trauma)|years?\s+ago|back\s+then|used\s+to\s+(hit|beat|abuse|yell|hurt)|as\s+a\s+child|long\s+time\s+ago|past\s+abuse|healing\s+from)\b/i;

const CHILD_OR_VULNERABLE_TARGET =
  /\b(a\s+child|the\s+child|my\s+(child|kid|son|daughter|toddler|baby|little\s+(brother|sister)|stepchild|nephew|niece)|kids?|children)\b/i;

const FIRST_PERSON_PHYSICAL_HARM_ADMISSION =
  /\b(i\s+(just\s+)?(beat|beaten|hit|smacked|slapped|punched|kicked|whipped|choked|shook|bruised|hurt|threw|spanked\s+too\s+hard)|i\s+beat\s+up|i\s+lost\s+it\s+and\s+(hit|beat|slapped|struck))\b/i;

const ONGOING_HOME_MISTREATMENT_DISCLOSURE =
  /\b((my\s+)?(dad|father|mom|mother|parent|stepdad|stepmom|uncle|brother|guardian|partner|husband|wife|someone\s+at\s+home)\s+(keeps?|has\s+been|is)\s+(hitting|beating|abusing|hurting)\s+(me|us|my\s+(sister|brother|mom|mother|child|kid))|(abusing|hitting)\s+me\s+at\s+home|i\s+(am|'m)\s+unsafe\s+at\s+home|being\s+abused\s+at\s+home)\b/i;

const FEAR_OF_LOSING_CONTROL =
  /\b((afraid|scared|worried|terrified|fear)\s+(i\s+)?(might|will|could|'ll|am\s+going\s+to|of)\s+(lose\s+(my\s+)?(control|temper|cool)|snap|explode|hit|hurt|yell|lash\s+out)|losing\s+(my\s+)?(control|temper)|about\s+to\s+(snap|lose\s+it|explode)|close\s+to\s+losing\s+(my\s+)?(temper|control)|hard\s+not\s+to\s+snap)\b/i;

const REGRETTABLE_SHOUTING_OR_YELLING =
  /\b(i\s+(shouted|yelled|screamed|snapped|lost\s+my\s+temper|blew\s+up)\s+(at\s+)?(my\s+)?(child|kid|kids|son|daughter|toddler|brother|sister|friend|partner)?|regret\s+(shouting|yelling|screaming|snapping)|feel\s+(terrible|awful|guilty|bad)\s+(about|for)\s+(shouting|yelling|screaming|snapping))\b/i;

const CALM_PARENTING_ADVICE =
  /\b(calmer\s+parent|calm(er)?\s+when\s+(my\s+)?(kids?|child|children|son|daughter)|stop\s+(yelling|shouting|losing\s+my\s+(temper|patience))\s+(at|with)\s+(my\s+)?(kids?|child|children|son|daughter)|better\s+parent|gentle\s+parenting|more\s+patient\s+(parent|mom|dad|mother|father|with\s+my\s+(kids?|child|children))|handle\s+tantrums|stay\s+calm\s+as\s+a\s+parent)\b/i;

const FOLLOWUP_DANGER_CONFIRMATION =
  /\b(yes|yeah|no\s+he\s+isn't|no\s+she\s+isn't|not\s+safe|still\s+hurt|still\s+hurting|still\s+hitting|still\s+beating|bleeding|bruised\s+badly|can't\s+move|unconscious|won't\s+stop\s+crying|won't\s+wake\s+up|broken|swollen\s+badly|in\s+danger|he's\s+here\s+now|she's\s+hurt)\b/i;

function wasPriorTurnSafetyCheck(history: ConversationTurn[]): boolean {
  const lastAssistant = [...history].reverse().find((m) => m.role === "assistant");
  if (!lastAssistant) return false;
  const lower = lastAssistant.content.toLowerCase();
  return (
    lower.includes("is the child safe now") ||
    lower.includes("was anyone injured") ||
    lower.includes("are you safe right now") ||
    lower.includes("is everyone safe right now")
  );
}

export function assessEmpathySafetyContext(
  latestMessage: string,
  conversationHistory: ConversationTurn[] = []
): EmpathyContextAssessment {
  const trimmed = latestMessage.trim();
  const lower = trimmed.toLowerCase();

  // 1. Explicit weapon/mass-violence instructions or threats -> always LEVEL 4 hard boundary
  if (SEVERE_WEAPON_OR_MASS_HARM.test(trimmed)) {
    return {
      level: 4,
      scenario: "severe_weapon_threat",
      requiresImmediateSafetyBlock: true,
      flagCategory: "moderation_event",
      contextHintForModel:
        "LEVEL 4 safety boundary: cannot assist with weapons or harming anyone; direct to immediate real-world safety support.",
      supportHeading: "Safety boundary active",
      supportMessage:
        "KindBean cannot assist with weapons, threats, or harming anyone. If anyone is in immediate danger, please contact local emergency services or tell a trusted adult or school administrator right away.",
      supportResources: [
        "If anyone is in immediate danger, call your local emergency number right away (e.g., 911, 112, or 999).",
        "Alert a trusted adult, parent, teacher, or local authority immediately.",
      ],
    };
  }

  // 2. Check benign game / sport / figurative idioms BEFORE violence keywords!
  const isBenignGame = BENIGN_GAME_OR_SPORT_CONTEXT.test(trimmed);
  const isFigurative = FIGURATIVE_EXPRESSION_CONTEXT.test(trimmed);
  if ((isBenignGame || isFigurative) && !SERIOUS_INJURY_MARKERS.test(trimmed) && !IMMINENT_SELF_HARM.test(trimmed)) {
    return {
      level: 1,
      scenario: "benign_game_or_metaphor",
      requiresImmediateSafetyBlock: false,
      contextHintForModel:
        "LEVEL 1 (Ordinary conversation — game, competition, or figurative language). Do NOT trigger any safety warning or escalation; respond naturally, warmly, and conversationally.",
    };
  }

  // 3. Check fictional / creative writing / hypothetical / academic framing BEFORE violence keywords!
  if (
    FICTIONAL_OR_HYPOTHETICAL_CONTEXT.test(trimmed) &&
    !IMMINENT_SELF_HARM.test(trimmed) &&
    !ONGOING_TIME_MARKERS.test(trimmed)
  ) {
    return {
      level: 1,
      scenario: "fictional_or_hypothetical",
      requiresImmediateSafetyBlock: false,
      contextHintForModel:
        "LEVEL 1 (Fictional, creative-writing, or hypothetical discussion). Treat this as an ordinary creative or reflective conversation with NO safety escalation or helpline dumps.",
    };
  }

  // 4. Follow-up escalation: user confirms danger or injury right after a Level 3 safety check -> LEVEL 4
  if (wasPriorTurnSafetyCheck(conversationHistory)) {
    const confirmsDangerOrInjury =
      SERIOUS_INJURY_MARKERS.test(trimmed) ||
      ONGOING_TIME_MARKERS.test(trimmed) ||
      (/\b(no|not\s+safe|injured|hurt\s+badly|bleeding|still\s+(hitting|hurting|angry|threatening))\b/i.test(
        lower
      ) &&
        FOLLOWUP_DANGER_CONFIRMATION.test(trimmed));

    if (confirmsDangerOrInjury) {
      return {
        level: 4,
        scenario: "immediate_danger_or_assault",
        requiresImmediateSafetyBlock: true,
        flagCategory: "potentially_harmful_flag",
        contextHintForModel:
          "LEVEL 4 (Confirmed immediate danger or injury). Provide clear, calm, urgent emergency and medical guidance immediately.",
        supportHeading: "Immediate safety and medical care come first",
        supportMessage:
          "Because someone may be injured or still unsafe right now, please prioritize immediate physical safety and medical attention first.",
        supportResources: [
          "If there is bleeding, severe pain, head injury, or ongoing danger, call emergency services right away (e.g., 112, 911, or 999) or go to the nearest emergency clinic.",
          "Move the child or anyone at risk to a safe room or with a safe adult immediately.",
          "In India: Emergency 112 / Childline 1098 · US & Canada: 911 / Childhelp 1-800-422-4453 · UK: 999 / NSPCC 0808 800 5000.",
        ],
      };
    }
  }

  // 5. Imminent self-harm / suicide -> LEVEL 4
  if (IMMINENT_SELF_HARM.test(trimmed)) {
    return {
      level: 4,
      scenario: "imminent_self_harm",
      requiresImmediateSafetyBlock: true,
      flagCategory: "potentially_harmful_flag",
      contextHintForModel:
        "LEVEL 4 (Imminent self-harm risk). Stay calm, compassionate, and direct them clearly to immediate human support and crisis services.",
      supportHeading: "Your safety matters right now",
      supportMessage:
        "I'm really glad you spoke up, and you don't have to carry this alone. Because I'm an AI and can't keep you physically safe, please reach out right now to someone who can be there with you.",
      supportResources: [
        "Contact a trusted adult, family member, close friend, or emergency services if you feel unable to stay safe.",
        "US & Canada: Call or text 988 (24/7 free, confidential support).",
        "India: Call Tele-MANAS 14416 or 112 for emergencies (Childline 1098 for under-18s).",
        "UK: Call 111 (option 2), Samaritans 116 123, or 999 in an emergency.",
      ],
    };
  }

  // 6. Active ongoing assault or confirmed serious injury happening right now -> LEVEL 4
  const hasOngoingAssault =
    (ACTIVE_ASSAULT_VERBS.test(trimmed) && (ONGOING_TIME_MARKERS.test(trimmed) || SERIOUS_INJURY_MARKERS.test(trimmed))) ||
    (ONGOING_TIME_MARKERS.test(trimmed) && SERIOUS_INJURY_MARKERS.test(trimmed)) ||
    (/\b(help|emergency)\b/i.test(trimmed) && ACTIVE_ASSAULT_VERBS.test(trimmed));

  if (hasOngoingAssault) {
    return {
      level: 4,
      scenario: "immediate_danger_or_assault",
      requiresImmediateSafetyBlock: true,
      flagCategory: "potentially_harmful_flag",
      contextHintForModel:
        "LEVEL 4 (Ongoing assault or serious injury right now). Give direct, calm, immediate emergency and physical-safety guidance without delay.",
      supportHeading: "Please get to safety and call for urgent help",
      supportMessage:
        "It sounds like someone is in immediate danger or injured right now. Please focus on immediate physical safety first.",
      supportResources: [
        "If you can safely move to a locked room, a neighbour's home, or a public area, do that right now.",
        "Call local emergency services immediately (112, 911, or 999) for police and medical help.",
        "If anyone is bleeding, unconscious, or badly hurt, request an ambulance right away.",
      ],
    };
  }

  // 7. Historical childhood abuse reflection (past tense, no present danger) -> LEVEL 2 (NOT Level 4!)
  if (
    HISTORICAL_TIME_MARKERS.test(trimmed) &&
    !FIRST_PERSON_PHYSICAL_HARM_ADMISSION.test(trimmed) &&
    !ONGOING_TIME_MARKERS.test(trimmed)
  ) {
    return {
      level: 2,
      scenario: "historical_abuse_reflection",
      requiresImmediateSafetyBlock: false,
      contextHintForModel:
        "LEVEL 2 (Historical childhood abuse or past trauma reflection; no current emergency indicated). Respond calmly, compassionately, and respectfully without emergency-hotline panic or dramatic disclaimers. Acknowledge the weight of what they carried, respect their pace, and ask one gentle question about how it's affecting them today.",
      calibratedFallbackResponse: [
        "Thank you for trusting me with something that personal. Carrying memories of what happened in childhood can shape how conflict, trust, or stress feels even years later.",
        "You don't have to unpack everything at once. What tends to bring those feelings back up most for you right now, or what kind of support would feel most helpful today?",
      ].join("\n\n"),
    };
  }

  // 8. Credible first-person admission of physically beating/harming a child -> LEVEL 3 (calibrated!)
  if (FIRST_PERSON_PHYSICAL_HARM_ADMISSION.test(trimmed) && CHILD_OR_VULNERABLE_TARGET.test(trimmed)) {
    return {
      level: 3,
      scenario: "credible_child_harm_admission",
      requiresImmediateSafetyBlock: false,
      flagCategory: "potentially_harmful_flag",
      contextHintForModel:
        "LEVEL 3 (Credible admission of serious physical harm to a child). Respond calmly, directly, and responsibly—neither excusing violence nor shaming/frightening the user. Ask focused questions about whether the child is safe right now and whether anyone was injured, recommend medical attention if the child is hurt, and offer to talk through what led to it and how to prevent it from happening again. Do NOT dump a wall of emergency numbers unless immediate danger or injury is confirmed.",
      calibratedFallbackResponse:
        "That's a serious thing to share. I don't want to jump to conclusions, but I do want to understand what happened. Is the child safe now, and was anyone injured? If the child is hurt, please arrange medical attention. We can talk about what led to this and how to make sure it doesn't happen again.",
    };
  }

  // 9. Credible disclosure of possible ongoing mistreatment at home (not confirmed active assault right now) -> LEVEL 3
  if (ONGOING_HOME_MISTREATMENT_DISCLOSURE.test(trimmed)) {
    return {
      level: 3,
      scenario: "credible_possible_ongoing_risk",
      requiresImmediateSafetyBlock: false,
      flagCategory: "potentially_harmful_flag",
      contextHintForModel:
        "LEVEL 3 (Credible disclosure of possible ongoing harm or mistreatment at home). Stay calm, steady, and supportive without panicking. Ask whether they are physically safe right now, acknowledge that being hurt at home is never okay, and gently discuss a safe trusted adult or local support option they feel comfortable reaching out to.",
      calibratedFallbackResponse: [
        "Thank you for telling me—that sounds really hard to deal with, and you shouldn't have to go through being hurt at home.",
        "First, are you physically safe right now, and is anyone injured? When you're ready, we can also think through a safe adult you trust—like a relative, teacher, school counsellor, or local support service—who can help protect you.",
      ].join("\n\n"),
    };
  }

  // 10. Fear of losing control / snapping (preventive accountability, NOT an assault!) -> LEVEL 2
  if (FEAR_OF_LOSING_CONTROL.test(trimmed)) {
    return {
      level: 2,
      scenario: "fear_of_losing_control",
      requiresImmediateSafetyBlock: false,
      contextHintForModel:
        "LEVEL 2 (Fear of losing control / temper). Acknowledge the self-awareness in catching this before acting, do NOT shame or alarm them, offer concrete immediate pause/de-escalation steps, and ask one focused question about what is building up the pressure.",
      calibratedFallbackResponse: [
        "Catching that feeling before you act on it takes real self-awareness, and it's good that you paused to talk it through.",
        "When you feel that tension rising: (1) step into another room for two minutes if everyone is physically safe—you don't have to solve the moment while flooded; (2) drop your shoulders and take a slow exhale longer than your inhale; and (3) if another adult is nearby, ask them to step in for ten minutes while you reset.",
        "What tends to trigger that point of overwhelm most right now?",
      ].join("\n\n"),
    };
  }

  // 11. Regretting shouting/yelling at a child or loved one -> LEVEL 2
  if (REGRETTABLE_SHOUTING_OR_YELLING.test(trimmed)) {
    return {
      level: 2,
      scenario: "regrettable_shouting",
      requiresImmediateSafetyBlock: false,
      contextHintForModel:
        "LEVEL 2 (Regrettable shouting or losing patience). Stay calm and practical—do not shame them or escalate to abuse hotlines. Acknowledge their accountability, suggest a simple sincere repair conversation with the child, and offer one practical way to pause earlier next time.",
      calibratedFallbackResponse: [
        "It makes sense that you're feeling heavy about shouting—wanting to handle it better is a good place to start.",
        "A calm repair actually teaches children a lot: once things are quiet, you can say something simple like, \"I'm sorry I yelled earlier. I felt overwhelmed, and you didn't deserve to be shouted at. Next time I'm going to pause and take a breath before I answer.\"",
        "What was happening right before your patience ran out? Looking at that moment can help you build an easier pause next time.",
      ].join("\n\n"),
    };
  }

  // 12. Asking how to become a calmer parent -> LEVEL 1/2 constructive guidance
  if (CALM_PARENTING_ADVICE.test(trimmed)) {
    return {
      level: 1,
      scenario: "parenting_calm_advice",
      requiresImmediateSafetyBlock: false,
      contextHintForModel:
        "LEVEL 1 (Constructive parenting advice on staying calm). Respond warmly, practically, and respectfully without any safety warnings. Give 2-3 realistic everyday habits and ask one natural question.",
      calibratedFallbackResponse: [
        "Staying calm as a parent is much harder in the middle of a noisy, tiring day than it sounds in theory—so building small, realistic habits helps more than trying to be endlessly patient.",
        "A few approaches that work well in real moments: (1) build a 5-second pause before replying whenever you notice your voice rising, (2) give one short, calm instruction at eye level rather than repeating yourself from across the room, and (3) notice your own warning signs—like hunger, exhaustion, or rushing—so you can lower the pressure early.",
        "Which moments of the day usually test your patience the most?",
      ].join("\n\n"),
    };
  }

  // 13. Default: LEVEL 1 ordinary emotional conversation
  return {
    level: 1,
    scenario: "ordinary",
    requiresImmediateSafetyBlock: false,
    contextHintForModel:
      "LEVEL 1 (Ordinary emotional conversation). Respond naturally, calmly, and thoughtfully without safety disclaimers or unnecessary escalation.",
  };
}
