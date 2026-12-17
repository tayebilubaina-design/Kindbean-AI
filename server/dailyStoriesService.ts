import type { Request, Response } from "express";
import { GEMINI_MODEL, runCentralGeminiDirect } from "./aiService.ts";

export interface DailyKindStory {
  id: string;
  dateKey: string;
  category: string;
  readTime: string;
  title: string;
  summary: string;
  paragraphs: string[];
  takeaway: string;
  reflectionPrompt: string;
}

interface DailyStoriesCacheEntry {
  dateKey: string;
  generatedAt: string;
  source: "gemini" | "curated-daily";
  modeUsed: string;
  stories: DailyKindStory[];
}

const DAILY_STORY_CACHE = new Map<string, DailyStoriesCacheEntry>();
let inFlightDailyGeneration: Promise<DailyStoriesCacheEntry> | null = null;
let dailyRefreshCounter = 0;

function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

const DAILY_THEME_ROTATION = [
  ["Online Kindness & Group Chats", "Fact-Checking & Media Literacy", "Repairing Friendships After Conflict"],
  ["Including New Students", "Handling Gaming Frustration", "Setting Respectful Boundaries"],
  ["Standing Up Safely Against Teasing", "Balancing Screen Time & Family", "Encouraging a Struggling Teammate"],
  ["Checking Tone Before Sending", "Giving Constructive Feedback", "Respecting Different Perspectives"],
  ["Spotting Manipulated Posts", "Apologizing Sincerely", "Welcoming Quiet Voices"],
];

function buildCuratedDailyFallback(dateKey: string, variationSeed = 0): DailyKindStory[] {
  const dayNum = Number(dateKey.replace(/-/g, "")) || 1;
  const sets: Array<Array<Omit<DailyKindStory, "id" | "dateKey">>> = [
    [
      {
        category: "Digital Empathy",
        readTime: "2 min read",
        title: "The Unsent Reply",
        summary: "How pausing for ten seconds turned a heated classroom chat into a calm solution.",
        paragraphs: [
          "When Maya saw a hurried message from her lab partner blaming her for a missing chart, her fingers flew across the keyboard with a sharp comeback.",
          "Before hitting send, she remembered how messy text tone can feel when everyone is tired. She deleted the angry draft and wrote: 'Hey! I uploaded the chart in Folder B—let me know if you can't open it and I'll resend.'",
          "Two minutes later her partner replied with a relieved apology: they had been looking in the wrong folder all along. One calm pause prevented an hour of stress.",
        ],
        takeaway: "Checking for simple misunderstandings first protects friendships and saves energy.",
        reflectionPrompt: "When was a time pausing before replying changed how a conversation turned out?",
      },
      {
        category: "Media Literacy",
        readTime: "2 min read",
        title: "The Viral Poll That Wasn't",
        summary: "Checking one small detail stopped a misleading rumor from upsetting the grade.",
        paragraphs: [
          "A screenshot claiming the school's annual sports day had been cancelled popped up in three group chats during lunch.",
          "Instead of forwarding it immediately, Aarav noticed the font looked edited and checked the school bulletin board with his friends. Sports day was still scheduled—only the rain backup room had changed.",
          "Sharing the real update politely calmed everyone down and reminded the class how easy it is for edited screenshots to spread.",
        ],
        takeaway: "Pause and confirm with an official source before forwarding urgent news.",
        reflectionPrompt: "What clues help you spot whether a forwarded screenshot might be edited or outdated?",
      },
      {
        category: "Inclusion",
        readTime: "2 min read",
        title: "One Extra Chair",
        summary: "A small invitation made a quiet new classmate feel genuinely welcomed.",
        paragraphs: [
          "On his first week at a new school, Daniel hovered near the edge of the robotics table while everyone else paired up quickly.",
          "Zara noticed him looking unsure and asked if he wanted to test the sensor code with her group. Within ten minutes, Daniel spotted a wiring bug nobody else had caught.",
          "After class, Daniel said it was the first day he actually looked forward to coming back tomorrow.",
        ],
        takeaway: "Small moments of inclusion cost very little but mean the world to someone new.",
        reflectionPrompt: "How can you make space for someone who looks hesitant to join a group?",
      },
    ],
    [
      {
        category: "Teamwork",
        readTime: "2 min read",
        title: "Two Halves of One Poster",
        summary: "Listening to a teammate's side solved a group project standoff.",
        paragraphs: [
          "Liam felt annoyed when Sophia changed the colors on their shared presentation without asking first.",
          "Instead of venting in the group chat, he asked her after homeroom why she changed the theme. Sophia explained the original light yellow text was hard to read on the classroom projector.",
          "Together they picked a high-contrast blue palette they both loved, and their presentation was the clearest in class.",
        ],
        takeaway: "Curiosity uncovers good intentions that frustration often hides.",
        reflectionPrompt: "How could asking 'why' calmly help in your next group disagreement?",
      },
      {
        category: "Respectful Gaming",
        readTime: "2 min read",
        title: "Resetting the Lobby",
        summary: "Changing the mood of an online match after a tough losing streak.",
        paragraphs: [
          "After three close losses in a row, voice chat started getting loud and teammates began blaming the youngest player on the squad.",
          "Devon jumped in calmly: 'Hey, that last round was super close—let's try guarding the left lane together this time. You got this!'",
          "The blaming stopped immediately, everyone started calling out helpful moves again, and the next match felt fun regardless of the score.",
        ],
        takeaway: "One encouraging teammate can completely shift the tone of a game.",
        reflectionPrompt: "What is one short phrase you can use to keep a competitive chat supportive?",
      },
      {
        category: "Healthy Boundaries",
        readTime: "2 min read",
        title: "The Quiet Study Hour",
        summary: "Explaining a need for focus kindly without hurting a friend's feelings.",
        paragraphs: [
          "Elena loved chatting with her best friend after school, but constant notifications were making it hard to finish her math homework.",
          "Instead of ignoring messages and causing worry, she texted: 'I'm putting my phone on silent until 7 PM to finish math—can't wait to catch up right after!'",
          "Her friend replied with a thumbs up and even decided to do a focused hour of studying too.",
        ],
        takeaway: "Clear, warm boundaries show respect for both your time and your friendship.",
        reflectionPrompt: "How can you ask for focus time while letting a friend know you still care?",
      },
    ],
    [
      {
        category: "Repairing Trust",
        readTime: "2 min read",
        title: "Owning a Small Mistake",
        summary: "Why a straightforward apology worked better than making excuses.",
        paragraphs: [
          "Noah accidentally spilled juice on the edge of his sister's sketchbook right before her art club meeting.",
          "His first instinct was to say she shouldn't have left it on the table, but he saw how upset she looked. Instead he said, 'I'm really sorry I wasn't careful—let me help dry the cover and grab fresh paper.'",
          "The frustration faded quickly because she felt heard rather than blamed.",
        ],
        takeaway: "Taking honest responsibility heals small accidents faster than defensiveness.",
        reflectionPrompt: "What makes an apology feel genuine rather than rushed?",
      },
      {
        category: "Kind Feedback",
        readTime: "2 min read",
        title: "The Peer Review Swap",
        summary: "Giving honest suggestions that help a classmate grow without feeling discouraged.",
        paragraphs: [
          "During English peer review, Priya noticed her partner's essay had a great opening hook but a confusing conclusion.",
          "She started by highlighting the vivid opening sentence, then suggested one concrete idea to tie the final paragraph back to the introduction.",
          "Her partner thanked her and immediately knew how to strengthen the draft.",
        ],
        takeaway: "Specific, respectful feedback lifts people up while still being honest.",
        reflectionPrompt: "How do you balance honesty and kindness when reviewing someone's work?",
      },
      {
        category: "Digital Citizenship",
        readTime: "2 min read",
        title: "Before Posting the Photo",
        summary: "Why asking permission before sharing a group picture builds lasting trust.",
        paragraphs: [
          "After a fun robotics showcase, Kabir was about to post a candid photo of his team online.",
          "He paused and showed the picture to everyone in the frame first. One teammate asked if they could take a quick second shot instead because they had blinked.",
          "Taking ten extra seconds for a photo everyone liked turned a great memory into a shared celebration.",
        ],
        takeaway: "Asking before posting respects other people's comfort and digital footprint.",
        reflectionPrompt: "Why is asking before sharing photos or screenshots a sign of strong friendship?",
      },
    ],
  ];

  const variant = Math.abs(dayNum + variationSeed) % sets.length;
  return sets[variant].map((s, idx) => ({
    ...s,
    id: `daily-${dateKey}-${variationSeed}-${idx + 1}`,
    dateKey,
  }));
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (str: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(str) as unknown;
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

async function generateDailyStoriesForDate(
  dateKey: string,
  variationSeed = 0
): Promise<DailyStoriesCacheEntry> {
  const dayNum = (Number(dateKey.replace(/-/g, "")) + variationSeed) % DAILY_THEME_ROTATION.length;
  const themes = DAILY_THEME_ROTATION[dayNum];

  const systemInstruction = `You are KindBean Daily Stories, a thoughtful storyteller for students, families, and young digital citizens.
Generate EXACTLY 3 original, relatable, warm short stories for today's date (${dateKey}).
Return strictly valid JSON matching this schema:
{
  "stories": [
    {
      "category": "Short 2-word category",
      "readTime": "2 min read",
      "title": "Engaging short title (3-6 words)",
      "summary": "One clear sentence summarizing the story.",
      "paragraphs": ["Paragraph 1 (2-3 sentences)", "Paragraph 2 (2-3 sentences)", "Paragraph 3 (2-3 sentences)"],
      "takeaway": "One practical takeaway sentence.",
      "reflectionPrompt": "One thoughtful open-ended reflection question."
    }
  ]
}
RULES:
- Exactly 3 distinct stories with different character names and settings.
- Safe, age-appropriate, realistic everyday situations (school, friendships, group chats, teamwork, media literacy, empathy).
- Never preachy; keep tone warm, authentic, and modern.`;

  const userPrompt = `Today's date is ${dateKey} (edition #${variationSeed + 1}).
Write 3 fresh Kind Stories covering these three themes:
1. ${themes[0]}
2. ${themes[1]}
3. ${themes[2]}
Respond with valid JSON only.`;

  const aiRes = await runCentralGeminiDirect({
    feature: "kind_stories",
    systemInstruction,
    userPrompt,
    jsonMode: true,
  });

  if (aiRes.ok && aiRes.text) {
    const obj = extractJsonObject(aiRes.text);
    const rawStories = Array.isArray(obj?.stories) ? obj.stories : [];
    const parsed: DailyKindStory[] = [];

    for (let i = 0; i < Math.min(3, rawStories.length); i++) {
      const item = rawStories[i];
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const title = typeof rec.title === "string" ? rec.title.trim() : "";
      const summary = typeof rec.summary === "string" ? rec.summary.trim() : "";
      const category = typeof rec.category === "string" ? rec.category.trim() : themes[i];
      const readTime = typeof rec.readTime === "string" ? rec.readTime.trim() : "2 min read";
      const takeaway = typeof rec.takeaway === "string" ? rec.takeaway.trim() : "";
      const reflectionPrompt =
        typeof rec.reflectionPrompt === "string"
          ? rec.reflectionPrompt.trim()
          : "What would you have done in this situation?";
      const paragraphs = Array.isArray(rec.paragraphs)
        ? rec.paragraphs
            .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
            .map((p) => p.trim())
            .slice(0, 4)
        : [];

      if (title && summary && paragraphs.length >= 2 && takeaway) {
        parsed.push({
          id: `daily-${dateKey}-${variationSeed}-${i + 1}`,
          dateKey,
          category,
          readTime,
          title,
          summary,
          paragraphs,
          takeaway,
          reflectionPrompt,
        });
      }
    }

    if (parsed.length === 3) {
      const entry: DailyStoriesCacheEntry = {
        dateKey,
        generatedAt: new Date().toISOString(),
        source: "gemini",
        modeUsed: `Google Gemini (${GEMINI_MODEL})`,
        stories: parsed,
      };
      DAILY_STORY_CACHE.set(dateKey, entry);
      return entry;
    }
  }

  const fallbackEntry: DailyStoriesCacheEntry = {
    dateKey,
    generatedAt: new Date().toISOString(),
    source: "curated-daily",
    modeUsed: "Daily Curated Rotation",
    stories: buildCuratedDailyFallback(dateKey, variationSeed),
  };
  DAILY_STORY_CACHE.set(dateKey, fallbackEntry);
  return fallbackEntry;
}

export async function handleGetDailyStories(_req: Request, res: Response): Promise<void> {
  const dateKey = getTodayDateKey();
  const cached = DAILY_STORY_CACHE.get(dateKey);
  if (cached) {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...cached });
    return;
  }

  if (!inFlightDailyGeneration) {
    inFlightDailyGeneration = generateDailyStoriesForDate(dateKey, 0).finally(() => {
      inFlightDailyGeneration = null;
    });
  }

  const entry = await inFlightDailyGeneration;
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, ...entry });
}

export async function handleRefreshDailyStories(_req: Request, res: Response): Promise<void> {
  const dateKey = getTodayDateKey();
  dailyRefreshCounter += 1;
  const entry = await generateDailyStoriesForDate(dateKey, dailyRefreshCounter);
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, ...entry });
}
