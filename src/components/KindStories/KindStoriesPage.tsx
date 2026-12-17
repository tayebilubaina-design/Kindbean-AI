import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, CalendarDays, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { kindAIController, type UnifiedStoryOutput } from "../../ai/KindAIController";
import { useAppSession } from "../../context/AppSessionContext";
import { CURATED_STORIES, type KindStory } from "../../services/kindBeanContent";
import { CloudAIConsentBanner, ProviderNoticeBanner } from "../AI/AIRouterNotice";

interface DailyStoryItem extends KindStory {
  dateKey: string;
  reflectionPrompt?: string;
}

const STORY_TOPICS = [
  "Standing up kindly in a group chat",
  "Fact-checking a rumor before sharing",
  "Apologizing after a team disagreement",
];

function formatDisplayDate(dateKey: string): string {
  const parsed = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function KindStoriesPage() {
  const { theme, aiStatus, logLocalGuestActivity } = useAppSession();
  const [dailyStories, setDailyStories] = useState<DailyStoryItem[]>([]);
  const [dailyDateKey, setDailyDateKey] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [dailyModeUsed, setDailyModeUsed] = useState<string>("");
  const [loadingDaily, setLoadingDaily] = useState(true);
  const [refreshingDaily, setRefreshingDaily] = useState(false);
  const [dailyError, setDailyError] = useState<string | null>(null);

  const [selectedStory, setSelectedStory] = useState<KindStory & { reflectionPrompt?: string }>(
    CURATED_STORIES[0]
  );
  const [customStory, setCustomStory] = useState<UnifiedStoryOutput | null>(null);
  const [loadingStory, setLoadingStory] = useState(false);
  const [storyError, setStoryError] = useState<string | null>(null);

  const isPink = theme === "pink-hero";
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";

  const loadDailyStories = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      setRefreshingDaily(true);
    } else {
      setLoadingDaily(true);
    }
    setDailyError(null);

    try {
      const response = await fetch(
        forceRefresh ? "/api/stories/daily/refresh" : "/api/stories/daily",
        {
          method: forceRefresh ? "POST" : "GET",
          headers: { "Content-Type": "application/json" },
        }
      );
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        dateKey?: string;
        modeUsed?: string;
        stories?: DailyStoryItem[];
      } | null;

      if (response.ok && data?.ok && Array.isArray(data.stories) && data.stories.length > 0) {
        setDailyStories(data.stories);
        if (data.dateKey) setDailyDateKey(data.dateKey);
        if (data.modeUsed) setDailyModeUsed(data.modeUsed);
        setSelectedStory(data.stories[0]);
        setCustomStory(null);
      } else {
        setDailyError("Could not load today's 3 daily stories right now. Classic stories remain ready below.");
      }
    } catch {
      setDailyError("Could not load today's 3 daily stories right now. Classic stories remain ready below.");
    } finally {
      setLoadingDaily(false);
      setRefreshingDaily(false);
    }
  }, []);

  useEffect(() => {
    void loadDailyStories(false);
  }, [loadDailyStories]);

  const handleOpenStory = (story: KindStory & { reflectionPrompt?: string }) => {
    setSelectedStory(story);
    setCustomStory(null);
    logLocalGuestActivity("Kind Stories", `Read "${story.title}"`, "story_read");
  };

  const handleGenerateStory = async (topic: string) => {
    setLoadingStory(true);
    setStoryError(null);
    try {
      const story = await kindAIController.generateStory(topic);
      setCustomStory(story);
      logLocalGuestActivity("Kind Stories", `Explored story on ${topic}`, "story_read");
    } catch (err) {
      setStoryError(
        err instanceof Error
          ? err.message
          : "Could not generate a bonus story right now. Please try again."
      );
    } finally {
      setLoadingStory(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Kind Stories</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
              Three fresh stories generated every day, plus classic digital citizenship stories
              about navigating group chats, friendships, rumors, and standing up safely for others.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingDaily || refreshingDaily}
            onClick={() => void loadDailyStories(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60"
          >
            {refreshingDaily ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>{refreshingDaily ? "Generating 3 New Stories..." : "Generate 3 New Daily Stories"}</span>
          </button>
        </div>

        {/* Today's 3 Daily Stories */}
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <CalendarDays className="h-4 w-4 text-slate-600" />
              <span>Today&apos;s 3 Daily Stories · {formatDisplayDate(dailyDateKey)}</span>
            </div>
            {dailyModeUsed && (
              <span className="text-[11px] text-slate-500">{dailyModeUsed}</span>
            )}
          </div>

          {dailyError && (
            <p className="mt-2 text-xs text-amber-800">{dailyError}</p>
          )}

          {loadingDaily ? (
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-28 animate-pulse rounded-2xl border border-slate-100 bg-slate-100/80"
                />
              ))}
            </div>
          ) : (
            dailyStories.length > 0 && (
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                {dailyStories.map((story) => {
                  const active = !customStory && selectedStory.id === story.id;
                  return (
                    <button
                      key={story.id}
                      type="button"
                      onClick={() => handleOpenStory(story)}
                      className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-colors ${
                        active
                          ? isPink
                            ? "border-pink-400 bg-pink-50/50"
                            : "border-sky-400 bg-sky-50/50"
                          : "border-slate-200 bg-slate-50/60 hover:bg-slate-50"
                      }`}
                    >
                      <div className="text-xs text-slate-500">
                        {story.category} · {story.readTime}
                      </div>
                      <div className="mt-1 font-display text-base font-bold text-slate-900">
                        {story.title}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {story.summary}
                      </p>
                    </button>
                  );
                })}
              </div>
            )
          )}
        </div>

        {/* Classic Curated Library (Preserved) */}
        <div className="mt-6 border-t border-slate-100 pt-5">
          <div className="text-xs font-semibold text-slate-600">Classic KindBean Library</div>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            {CURATED_STORIES.map((story) => {
              const active = !customStory && selectedStory.id === story.id;
              return (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => handleOpenStory(story)}
                  className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-colors ${
                    active
                      ? isPink
                        ? "border-pink-400 bg-pink-50/50"
                        : "border-sky-400 bg-sky-50/50"
                      : "border-slate-200 bg-slate-50/60 hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs text-slate-500">
                    {story.category} · {story.readTime}
                  </div>
                  <div className="mt-1 font-display text-base font-bold text-slate-900">
                    {story.title}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{story.summary}</p>
                </button>
              );
            })}
          </div>
        </div>

        <CloudAIConsentBanner />
      </section>

      {/* Active Story Reader */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        {customStory ? (
          <div className="space-y-4">
            <ProviderNoticeBanner
              modeUsed={customStory.modeUsed}
              fallbackNotice={customStory.fallbackNotice}
            />
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Interactive Story</span>
                <span>{customStory.modeUsed}</span>
              </div>
              <h2 className="mt-1 font-display text-xl font-bold text-slate-900">
                {customStory.title}
              </h2>
              <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {customStory.body}
              </p>
              <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
                <span className="font-semibold">Think about it: </span>
                {customStory.reflectionPrompt}
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <BookOpen className="h-4 w-4" />
              <span>
                {selectedStory.category} · {selectedStory.readTime}
              </span>
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900">
              {selectedStory.title}
            </h2>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-700">
              {selectedStory.paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>
            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
              <span className="font-semibold">Key Takeaway: </span>
              {selectedStory.takeaway}
            </div>
            {selectedStory.reflectionPrompt && (
              <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
                <span className="font-semibold text-slate-900">Think about it: </span>
                {selectedStory.reflectionPrompt}
              </div>
            )}
          </div>
        )}

        <div className="mt-6 border-t border-slate-100 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              {aiStatus.gemini.status === "READY" || aiStatus.webllm.status === "READY"
                ? "Create a bonus custom story with AI:"
                : "Read a bonus topic story:"}
            </div>
            <div className="flex flex-wrap gap-2">
              {STORY_TOPICS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  disabled={loadingStory}
                  onClick={() => void handleGenerateStory(topic)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${primaryBtn}`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {loadingStory ? "Writing..." : topic}
                </button>
              ))}
            </div>
          </div>
          {storyError && (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {storyError}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
