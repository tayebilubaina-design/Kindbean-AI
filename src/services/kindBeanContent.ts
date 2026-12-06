export interface DailyQuote {
  quote: string;
  reflection: string;
}

export interface KindnessChallenge {
  id: string;
  title: string;
  description: string;
  points: number;
}

export interface AchievementBadge {
  points: number;
  title: string;
  description: string;
}

export interface KindStory {
  id: string;
  category: string;
  readTime: string;
  title: string;
  summary: string;
  paragraphs: string[];
  takeaway: string;
}

const DAILY_QUOTES: DailyQuote[] = [
  {
    quote: "Pause for five seconds before hitting send—kindness often lives in the second draft.",
    reflection:
      "When a message feels urgent or frustrating, giving yourself a quick pause helps you reply clearly without escalating the moment.",
  },
  {
    quote: "A small encouraging reply can change the whole mood of a group chat.",
    reflection:
      "You do not need a long speech to stand up for someone online—sometimes a single friendly comment shifts the room.",
  },
  {
    quote: "Curiosity asks for context before jumping to conclusions.",
    reflection:
      "Short texts leave out voice tone and facial expressions. Checking what someone meant prevents unnecessary misunderstandings.",
  },
  {
    quote: "Think before you share: popular posts are not always verified facts.",
    reflection:
      "Looking for original sources and missing details keeps rumors from spreading at school or online.",
  },
];

export function getTodaysQuote(): DailyQuote {
  const dayIndex = new Date().getDate() % DAILY_QUOTES.length;
  return DAILY_QUOTES[dayIndex];
}

export const KINDNESS_CHALLENGES: KindnessChallenge[] = [
  {
    id: "encourage-teammate",
    title: "Send an Encouraging Note",
    description:
      "Thank a classmate or teammate for one specific thing they did well today.",
    points: 10,
  },
  {
    id: "pause-verify",
    title: "Pause & Verify Before Sharing",
    description:
      "Check one post or rumor for missing evidence before repeating or forwarding it.",
    points: 10,
  },
  {
    id: "calm-rewrite",
    title: "Rewrite a Tense Draft",
    description:
      "Use calm, clear wording when bringing up a disagreement with a friend or group.",
    points: 10,
  },
  {
    id: "include-someone",
    title: "Include Someone Quiet",
    description:
      "Invite someone who has been left out of a chat or activity to share their idea.",
    points: 10,
  },
];

export const ACHIEVEMENT_BADGES: AchievementBadge[] = [
  {
    points: 100,
    title: "Kind Sprout",
    description: "Started building thoughtful, respectful habits online.",
  },
  {
    points: 200,
    title: "Empathy Ally",
    description: "Consistently looks for context and supportive replies.",
  },
  {
    points: 300,
    title: "Truth Explorer",
    description: "Separates facts from opinions before sharing claims.",
  },
  {
    points: 400,
    title: "Peace Builder",
    description: "Turns tense moments into calm, respectful teamwork.",
  },
  {
    points: 500,
    title: "KindBean Legend",
    description: "Role model for empathy, honesty, and digital citizenship.",
  },
];

export const CURATED_STORIES: KindStory[] = [
  {
    id: "group-chat-pause",
    category: "Group Chats",
    readTime: "2 min read",
    title: "The Thirty-Second Shift",
    summary:
      "How one calm message stopped an awkward joke from turning into pile-on teasing.",
    paragraphs: [
      "During an evening study chat, someone posted an unflattering screenshot of Leo's messy science poster. A couple of laughing emojis popped up right away, and Nina felt pressured to join in so she wouldn't seem awkward.",
      "Instead, Nina took a breath and thought about how terrible she would feel in Leo's shoes. She sent Leo a quick private message saying his volcano diagram idea was super creative, then asked a genuine question in the group chat about tomorrow's rubric.",
      "The teasing stopped immediately because nobody wanted to keep laughing once the conversation moved forward. Leo messaged Nina back later just to say thanks—it had saved his whole night.",
    ],
    takeaway:
      "You don't have to start an argument to stand up for someone—redirecting a chat kindly can change the mood fast.",
  },
  {
    id: "exam-rumor",
    category: "TruthCheck",
    readTime: "2 min read",
    title: "The Snow-Day Rumor",
    summary:
      "Why checking a primary source saved a whole homeroom from showing up unprepared.",
    paragraphs: [
      "A cropped screenshot claiming Friday's math quiz was postponed started bouncing around Grade 8 chats on Thursday afternoon. Half the class stopped studying immediately.",
      "Before closing his notebook, Tariq noticed the screenshot had no date, no teacher signature, and came from a forwarded meme account. He checked the official school portal and saw the quiz was still on.",
      "Tariq shared a polite heads-up in his study group with a link to the official announcement. A few friends groaned at first, then thanked him the next morning when the quiz started right on time.",
    ],
    takeaway:
      "Screenshots can be cropped or outdated—always check an official source before acting on a rumor.",
  },
  {
    id: "missed-deadline-team",
    category: "Teamwork",
    readTime: "2 min read",
    title: "The Missing Slides",
    summary:
      "Turning a frustrated draft message into an honest, helpful conversation with a teammate.",
    paragraphs: [
      "With their history slides due at 8 AM, Priya saw two blank pages still waiting on her partner Sam. Her first draft text said: 'Why haven't you done anything yet? You're going to ruin our grade!'",
      "Before pressing send, Priya realized yelling over text wouldn't get the slides built faster. She rewrote it: 'Hey Sam, our presentation is tomorrow morning and slides 4–5 are still blank. Is everything okay? Let's split what's left tonight so we finish on time.'",
      "Sam replied five minutes later—his home Wi-Fi had gone out, and he had been writing notes offline on his phone. Together they finished the deck in twenty minutes.",
    ],
    takeaway:
      "Asking calmly for clarity solves problems much faster than assuming someone doesn't care.",
  },
];
