import React, { useState } from "react";
import { BookOpen, Sparkles } from "lucide-react";
import { kindAIController, type UnifiedStoryOutput } from "../../ai/KindAIController";
import { useAppSession } from "../../context/AppSessionContext";
import { CURATED_STORIES, type KindStory } from "../../services/kindBeanContent";
import { CloudAIConsentBanner, ProviderNoticeBanner } from "../AI/AIRouterNotice";

const STORY_TOPICS = [
  "Standing up kindly in a group chat",
  "Fact-checking a rumor before sharing",
  "Apologizing after a team disagreement",
];

export function KindStoriesPage() {
  const { theme, aiStatus, logLocalGuestActivity } = useAppSession();
  const [selectedStory, setSelectedStory] = useState<KindStory>(CURATED_STORIES[0]);
  const [customStory, setCustomStory] = useState<UnifiedStoryOutput | null>(null);
  const [loadingStory, setLoadingStory] = useState(false);

  const isPink = theme === "pink-hero";
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";

  const handleOpenStory = (story: KindStory) => {
    setSelectedStory(story);
    setCustomStory(null);
    logLocalGuestActivity("Kind Stories", `Read "${story.title}"`, "story_read");
  };

  const handleGenerateStory = async (topic: string) => {
    setLoadingStory(true);
    try {
      const story = await kindAIController.generateStory(topic);
      setCustomStory(story);
      logLocalGuestActivity("Kind Stories", `Explored story on ${topic}`, "story_read");
    } finally {
      setLoadingStory(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <h1 className="font-display text-2xl font-bold text-slate-900">Kind Stories</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
          Short, relatable stories about navigating group chats, friendships, rumors, and standing
          up safely for others.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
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
          </div>
        )}

        <div className="mt-6 border-t border-slate-100 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              {aiStatus.gemini.status === "READY" || aiStatus.webllm.status === "READY"
                ? "Create a new story with AI:"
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
        </div>
      </section>
    </div>
  );
}
