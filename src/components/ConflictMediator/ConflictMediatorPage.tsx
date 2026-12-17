import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Compass,
  Copy,
  Eye,
  Handshake,
  Info,
  Loader2,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { useAppSession } from "../../context/AppSessionContext";
import {
  cancelLocalInference,
  generateAlternativeSolutions,
  mediateConflict,
} from "../../services/communicationIntelligenceClient";
import type {
  ConflictCategoryOption,
  ConflictMediationResult,
  ConflictSideAnalysis,
  RelationshipOption,
} from "../../types/communicationIntelligence";
import { ProviderNoticeBanner } from "../AI/AIRouterNotice";
import { LocalAIReadinessPanel } from "../AI/LocalAIReadinessPanel";

const MAX_PERSPECTIVE_LENGTH = 4000;

const RELATIONSHIP_OPTIONS: Array<{ value: RelationshipOption; label: string }> = [
  { value: "", label: "Select relationship (optional)" },
  { value: "Friends", label: "Friends" },
  { value: "Family", label: "Family" },
  { value: "Students", label: "Students" },
  { value: "Teacher and student", label: "Teacher and student" },
  { value: "Colleagues", label: "Colleagues" },
  { value: "Employer and employee", label: "Employer and employee" },
  { value: "Business partners", label: "Business partners" },
  { value: "Customer and business", label: "Customer and business" },
  { value: "Other", label: "Other" },
];

const CATEGORY_OPTIONS: Array<{ value: ConflictCategoryOption; label: string }> = [
  { value: "", label: "Select conflict category (optional)" },
  { value: "Miscommunication", label: "Miscommunication" },
  { value: "Broken trust", label: "Broken trust" },
  { value: "Disagreement", label: "Disagreement" },
  { value: "Work-related conflict", label: "Work-related conflict" },
  { value: "Personal misunderstanding", label: "Personal misunderstanding" },
  { value: "Responsibility or accountability", label: "Responsibility or accountability" },
  { value: "Other", label: "Other" },
];

const SAMPLE_SCENARIOS: Array<{
  label: string;
  relationship: RelationshipOption;
  category: ConflictCategoryOption;
  personOne: string;
  personTwo: string;
}> = [
  {
    label: "Friends & cancelled plans",
    relationship: "Friends",
    category: "Personal misunderstanding",
    personOne:
      "We planned to meet for coffee on Saturday after not seeing each other for weeks, and you cancelled two hours before by text without suggesting another day. It made me feel like our friendship isn't a priority anymore, and I just want honest communication when things come up.",
    personTwo:
      "I had an unexpected family errand on Saturday morning and felt overwhelmed, so I texted as soon as I realized I couldn't make it. I didn't mean to make you feel unimportant—I was stressed and meant to follow up once my weekend calmed down, and I felt hurt when you stopped replying.",
  },
  {
    label: "Student & teacher grading",
    relationship: "Teacher and student",
    category: "Disagreement",
    personOne:
      "I worked really hard on my science project and followed the rubric closely, so losing points for formatting felt unfair. I felt discouraged when I didn't get detailed feedback before the final mark was posted, and I'd like a chance to understand what I missed.",
    personTwo:
      "The student showed strong research, but the citation format and lab structure were covered in class and required across all submissions so grading stays fair for everyone. I want the student to succeed and am glad to walk through the rubric together during office hours.",
  },
  {
    label: "Workplace handoff",
    relationship: "Colleagues",
    category: "Work-related conflict",
    personOne:
      "The client deck was handed to me two hours before the meeting with missing numbers, which forced me to scramble in front of leadership. I feel frustrated because this has happened twice, and I need clear handoff deadlines we actually follow.",
    personTwo:
      "I was waiting on revised analytics from another team and shared the deck the moment the data came in. I didn't realize you preferred an early draft with placeholders—I thought sending incomplete numbers would cause more confusion.",
  },
];

function PerspectiveSummaryCard({
  heading,
  side,
  toneBg,
}: {
  heading: string;
  side: ConflictSideAnalysis;
  toneBg: string;
}) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold ${toneBg}`}>
        <Users className="h-3.5 w-3.5" />
        <span>{heading}</span>
      </div>

      <dl className="mt-4 space-y-4 text-sm">
        <div>
          <dt className="text-xs font-semibold text-slate-500">Main Concern</dt>
          <dd className="mt-1 leading-relaxed text-slate-900">{side.mainConcern}</dd>
        </div>

        <div>
          <dt className="text-xs font-semibold text-slate-500">Emotional Expression</dt>
          <dd className="mt-1 leading-relaxed text-slate-800">{side.emotionalExpression}</dd>
        </div>

        <div>
          <dt className="text-xs font-semibold text-slate-500">Desired Outcome</dt>
          <dd className="mt-1 leading-relaxed text-slate-800">{side.desiredOutcome}</dd>
        </div>

        {side.expectations.length > 0 && (
          <div>
            <dt className="text-xs font-semibold text-slate-500">Expectations</dt>
            <dd className="mt-1.5 space-y-1.5">
              {side.expectations.map((item, idx) => (
                <div
                  key={`${idx}-${item.slice(0, 18)}`}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs leading-relaxed text-slate-700"
                >
                  {item}
                </div>
              ))}
            </dd>
          </div>
        )}

        {side.importantFactsMentioned.length > 0 && (
          <div>
            <dt className="text-xs font-semibold text-slate-500">Important Facts Mentioned</dt>
            <dd className="mt-1.5 space-y-1">
              {side.importantFactsMentioned.map((fact, idx) => (
                <div key={`${idx}-${fact.slice(0, 18)}`} className="text-xs leading-relaxed text-slate-600">
                  • {fact}
                </div>
              ))}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

function buildMediationSummaryText(result: ConflictMediationResult): string {
  const lines: string[] = [
    "KindBean AI Conflict Mediator — Neutral Summary",
    "===============================================",
    "",
    `Overview: ${result.overview}`,
    "",
    `Person One's Main Concern: ${result.personOne.mainConcern}`,
    `Person One's Desired Outcome: ${result.personOne.desiredOutcome}`,
    "",
    `Person Two's Main Concern: ${result.personTwo.mainConcern}`,
    `Person Two's Desired Outcome: ${result.personTwo.desiredOutcome}`,
    "",
    `Shared Concerns & Common Ground: ${result.commonGround.summary}`,
    `Main Point of Disagreement: ${result.actualConflict.mainPointOfDisagreement}`,
    "",
    "Empathy Insights:",
    `- What Person One may want Person Two to understand: ${result.empathyInsights.personOneToPersonTwo}`,
    `- What Person Two may want Person One to understand: ${result.empathyInsights.personTwoToPersonOne}`,
    "",
    "Proposed Resolutions:",
  ];

  result.proposedSolutions.forEach((sol) => {
    lines.push(
      `• ${sol.type} — ${sol.title}: ${sol.summary}`,
      `  Person One: ${sol.personOneAction}`,
      `  Person Two: ${sol.personTwoAction}`,
      `  Shared Agreement: ${sol.sharedAgreement}`
    );
  });

  lines.push(
    "",
    "Suggested Message (Person One → Person Two):",
    result.mediatedMessages.personOneToPersonTwo,
    "",
    "Suggested Message (Person Two → Person One):",
    result.mediatedMessages.personTwoToPersonOne,
    "",
    `Note: ${result.scopeDisclaimer}`
  );

  return lines.join("\n");
}

export function ConflictMediatorPage() {
  const { theme, logLocalGuestActivity } = useAppSession();
  const isPink = theme === "pink-hero";

  const [personOneText, setPersonOneText] = useState("");
  const [personTwoText, setPersonTwoText] = useState("");
  const [relationship, setRelationship] = useState<RelationshipOption>("");
  const [conflictCategory, setConflictCategory] = useState<ConflictCategoryOption>("");

  const [loading, setLoading] = useState(false);
  const [progressStage, setProgressStage] = useState<string>("");
  const [altLoading, setAltLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [altError, setAltError] = useState<string | null>(null);
  const [altNote, setAltNote] = useState<string | null>(null);
  const [result, setResult] = useState<ConflictMediationResult | null>(null);
  const [usedSolutionTitles, setUsedSolutionTitles] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const altInFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const altAbortControllerRef = useRef<AbortController | null>(null);
  const mediatedSnapshotRef = useRef<{
    personOnePerspective: string;
    personTwoPerspective: string;
    relationship: RelationshipOption;
    conflictCategory: ConflictCategoryOption;
  } | null>(null);
  const personOneRef = useRef<HTMLTextAreaElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const solutionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      altAbortControllerRef.current?.abort();
      cancelLocalInference();
    };
  }, []);

  // Keep buttons harmonious with theme while keeping all mediation cards strictly neutral (slate/indigo/teal)
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";
  const focusRing = "focus:border-indigo-400 focus:ring-indigo-100";

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      setError("Could not copy automatically. You can select and copy the text manually.");
    }
  };

  const handleMediate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (inFlightRef.current) return;

    const p1 = personOneText.trim();
    const p2 = personTwoText.trim();
    if (!p1) {
      setError("Please share your side of the story in Section A.");
      personOneRef.current?.focus();
      return;
    }
    if (!p2) {
      setError("Please enter the other person's perspective in Section B so KindBean can stay balanced.");
      return;
    }
    if (p1.length > MAX_PERSPECTIVE_LENGTH || p2.length > MAX_PERSPECTIVE_LENGTH) {
      setError(`Please keep each perspective under ${MAX_PERSPECTIVE_LENGTH.toLocaleString()} characters.`);
      return;
    }

    inFlightRef.current = true;
    setLoading(true);
    setProgressStage("Preparing on-device neutral mediation...");
    setError(null);
    setAltError(null);
    setAltNote(null);

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const mediation = await mediateConflict(
        {
          personOnePerspective: p1,
          personTwoPerspective: p2,
          relationship,
          conflictCategory,
        },
        controller.signal,
        (stage) => setProgressStage(stage)
      );

      mediatedSnapshotRef.current = {
        personOnePerspective: p1,
        personTwoPerspective: p2,
        relationship,
        conflictCategory,
      };
      setResult(mediation);
      setUsedSolutionTitles(mediation.proposedSolutions.map((s) => s.title));
      logLocalGuestActivity(
        "AI Conflict Mediator",
        mediation.safetyPriorityTriggered
          ? "Completed local safety-first conflict guidance"
          : "Completed local neutral two-perspective mediation",
        "feature_opened"
      );

      window.requestAnimationFrame(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "KindBean could not complete the local mediation right now. Please try again."
      );
    } finally {
      inFlightRef.current = false;
      setLoading(false);
      setProgressStage("");
    }
  };

  const handleCancelInference = () => {
    abortControllerRef.current?.abort();
    altAbortControllerRef.current?.abort();
    cancelLocalInference();
    inFlightRef.current = false;
    altInFlightRef.current = false;
    setLoading(false);
    setAltLoading(false);
    setProgressStage("");
  };

  const handleGenerateAlternatives = async () => {
    if (!result || result.safetyPriorityTriggered || altInFlightRef.current) return;

    altInFlightRef.current = true;
    setAltLoading(true);
    setAltError(null);

    altAbortControllerRef.current?.abort();
    const controller = new AbortController();
    altAbortControllerRef.current = controller;

    const snap = mediatedSnapshotRef.current;

    try {
      const altRes = await generateAlternativeSolutions(
        {
          personOnePerspective: snap?.personOnePerspective ?? personOneText.trim(),
          personTwoPerspective: snap?.personTwoPerspective ?? personTwoText.trim(),
          relationship: snap?.relationship ?? relationship,
          conflictCategory: snap?.conflictCategory ?? conflictCategory,
          existingOverview: result.overview,
          existingSolutionTitles: usedSolutionTitles,
        },
        controller.signal
      );

      setResult((prev) =>
        prev
          ? {
              ...prev,
              proposedSolutions: altRes.proposedSolutions,
            }
          : prev
      );
      setUsedSolutionTitles((prev) => [
        ...prev,
        ...altRes.proposedSolutions.map((s) => s.title),
      ]);
      setAltNote(altRes.note);

      window.requestAnimationFrame(() => {
        solutionsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setAltError(
        err instanceof Error
          ? err.message
          : "Could not generate alternative solutions locally right now. Please try again."
      );
    } finally {
      altInFlightRef.current = false;
      setAltLoading(false);
    }
  };

  const handleClearConversation = () => {
    abortControllerRef.current?.abort();
    altAbortControllerRef.current?.abort();
    cancelLocalInference();
    inFlightRef.current = false;
    altInFlightRef.current = false;
    mediatedSnapshotRef.current = null;
    setLoading(false);
    setAltLoading(false);
    setProgressStage("");
    setPersonOneText("");
    setPersonTwoText("");
    setRelationship("");
    setConflictCategory("");
    setError(null);
    setAltError(null);
    setAltNote(null);
    setResult(null);
    setUsedSolutionTitles([]);
    setCopiedKey(null);
    personOneRef.current?.focus();
  };

  const handleStartNewMediation = () => {
    handleClearConversation();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="space-y-6">
      {/* Header & Two-Perspective Input Workspace */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Scale className="h-4 w-4 text-indigo-700" />
              <span>Neutral Communication Facilitation</span>
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              AI Conflict Mediator
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Two perspectives. One understanding. A better way forward.
            </p>
          </div>

          <div className="max-w-xs text-xs leading-relaxed text-slate-500">
            100% local in-browser mediation · Not legal, medical, therapeutic, or emergency advice
          </div>
        </div>

        <LocalAIReadinessPanel featureName="AI Conflict Mediator" />

        {/* Sample scenarios */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <span className="text-xs font-medium text-slate-500">Load a sample scenario:</span>
          {SAMPLE_SCENARIOS.map((sc) => (
            <button
              key={sc.label}
              type="button"
              onClick={() => {
                setPersonOneText(sc.personOne);
                setPersonTwoText(sc.personTwo);
                setRelationship(sc.relationship);
                setConflictCategory(sc.category);
                setError(null);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
            >
              {sc.label}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => void handleMediate(e)} className="mt-5 space-y-5">
          {/* Two Perspectives Side-by-Side for Single-User Convenience */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <label
                  htmlFor="conflict-person-one"
                  className="text-xs font-bold text-slate-900"
                >
                  Section A · Share your side of the story
                </label>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    personOneText.length > MAX_PERSPECTIVE_LENGTH
                      ? "font-semibold text-rose-700"
                      : "text-slate-500"
                  }`}
                >
                  {personOneText.length.toLocaleString()} / {MAX_PERSPECTIVE_LENGTH.toLocaleString()}
                </span>
              </div>
              <textarea
                ref={personOneRef}
                id="conflict-person-one"
                rows={6}
                maxLength={MAX_PERSPECTIVE_LENGTH + 200}
                value={personOneText}
                onChange={(e) => {
                  setPersonOneText(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Describe what happened, how you feel and what you would like to resolve..."
                className={`w-full rounded-xl border border-slate-200 bg-white p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${focusRing}`}
              />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <label
                  htmlFor="conflict-person-two"
                  className="text-xs font-bold text-slate-900"
                >
                  Section B · Understand the other person&apos;s perspective
                </label>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    personTwoText.length > MAX_PERSPECTIVE_LENGTH
                      ? "font-semibold text-rose-700"
                      : "text-slate-500"
                  }`}
                >
                  {personTwoText.length.toLocaleString()} / {MAX_PERSPECTIVE_LENGTH.toLocaleString()}
                </span>
              </div>
              <textarea
                id="conflict-person-two"
                rows={6}
                maxLength={MAX_PERSPECTIVE_LENGTH + 200}
                value={personTwoText}
                onChange={(e) => {
                  setPersonTwoText(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Enter the other person's explanation or perspective..."
                className={`w-full rounded-xl border border-slate-200 bg-white p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${focusRing}`}
              />
            </div>
          </div>

          {/* Optional Relationship & Conflict Category Selectors */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="conflict-relationship"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Relationship <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <select
                id="conflict-relationship"
                value={relationship}
                onChange={(e) => setRelationship(e.target.value as RelationshipOption)}
                className={`w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 ${focusRing}`}
              >
                {RELATIONSHIP_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="conflict-category"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Conflict category <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <select
                id="conflict-category"
                value={conflictCategory}
                onChange={(e) => setConflictCategory(e.target.value as ConflictCategoryOption)}
                className={`w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 ${focusRing}`}
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                <span className="leading-relaxed">{error}</span>
              </div>
              {personOneText.trim().length > 0 && personTwoText.trim().length > 0 && !loading && (
                <button
                  type="button"
                  onClick={() => void handleMediate()}
                  className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap"
                >
                  Try Again
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={
                  loading ||
                  personOneText.trim().length === 0 ||
                  personTwoText.trim().length === 0
                }
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${primaryBtn}`}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Finding common ground...</span>
                  </>
                ) : (
                  <>
                    <Handshake className="h-4 w-4" />
                    <span>Find Common Ground</span>
                  </>
                )}
              </button>

              {loading && (
                <button
                  type="button"
                  onClick={handleCancelInference}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-800 transition-colors hover:bg-rose-100"
                >
                  <span>Cancel</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleClearConversation}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Trash2 className="h-4 w-4 text-slate-500" />
                <span>Clear</span>
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Runs 100% locally via WebLLM &amp; Transformers.js · Never declares either side
              &ldquo;right&rdquo; or &ldquo;wrong&rdquo;.
            </p>
          </div>
        </form>
      </section>

      <ProviderNoticeBanner modeUsed={result?.modeUsed} />

      {/* Loading State */}
      {loading && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-700" />
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  {progressStage || "Reviewing both perspectives neutrally on-device..."}
                </h2>
                <p className="text-xs text-slate-500">
                  Running 100% locally in your browser — identifying shared concerns, core
                  disagreements, empathy insights, and practical resolutions.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCancelInference}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Stop Local Inference
            </button>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="h-44 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-44 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        </section>
      )}

      {/* Structured Neutral Results Dashboard */}
      {result && !loading && (
        <div ref={resultsRef} className="space-y-6">
          {/* Safety Priority Override Banner */}
          {result.safetyPriorityTriggered && result.safetyGuidance && (
            <section className="rounded-3xl border border-amber-300 bg-amber-50 p-6 shadow-xs sm:p-7">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-800" />
                <div className="space-y-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-amber-950">
                      {result.safetyGuidance.heading}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-amber-950">
                      {result.safetyGuidance.summary}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-2">
                    <div className="rounded-2xl border border-amber-200 bg-white/80 p-4">
                      <div className="text-xs font-bold text-amber-950">Recommended Safety Steps</div>
                      <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-800">
                        {result.safetyGuidance.recommendedSteps.map((step, idx) => (
                          <li key={`${idx}-${step.slice(0, 18)}`}>• {step}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-2xl border border-amber-200 bg-white/80 p-4">
                      <div className="text-xs font-bold text-amber-950">Support Resources</div>
                      <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-800">
                        {result.safetyGuidance.supportResources.map((res, idx) => (
                          <li key={`${idx}-${res.slice(0, 18)}`}>• {res}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <p className="text-xs text-amber-900">{result.safetyGuidance.disclaimer}</p>
                </div>
              </div>
            </section>
          )}

          {/* Stage 1: Conflict Overview */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-indigo-700">Stage 1 · Conflict Overview</div>
                <h2 className="mt-1 font-display text-lg font-bold text-slate-900">
                  Neutral Situation Summary
                </h2>
              </div>
              <div className="text-xs text-slate-500">
                {result.relationship ? `Relationship: ${result.relationship}` : "Relationship: General"}
                {" · "}
                {result.conflictCategory ? `Category: ${result.conflictCategory}` : "Category: General"}
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-slate-800">{result.overview}</p>

            {result.informationSufficiencyNote && (
              <div className="mt-4 flex items-start gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <span>{result.informationSufficiencyNote}</span>
              </div>
            )}
          </section>

          {/* Stage 2: Side-by-Side Neutral Perspective Cards */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <PerspectiveSummaryCard
              heading="Person One's Perspective"
              side={result.personOne}
              toneBg="bg-indigo-50 text-indigo-900 border border-indigo-200"
            />
            <PerspectiveSummaryCard
              heading="Person Two's Perspective"
              side={result.personTwo}
              toneBg="bg-teal-50 text-teal-900 border border-teal-200"
            />
          </section>

          {/* Stage 3: Shared Concerns & Common Ground */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-800">
              <Handshake className="h-4 w-4" />
              <span>Stage 3 · Shared Concerns &amp; Common Ground</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-slate-900">
              Where Both Perspectives Connect
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-800">
              {result.commonGround.summary}
            </p>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  { label: "Shared Interests", items: result.commonGround.sharedInterests },
                  { label: "Common Expectations", items: result.commonGround.commonExpectations },
                  { label: "Similar Goals", items: result.commonGround.similarGoals },
                  { label: "Areas of Agreement", items: result.commonGround.areasOfAgreement },
                  {
                    label: "Possible Mutual Misunderstandings",
                    items: result.commonGround.possibleMutualMisunderstandings,
                  },
                ] as const
              )
                .filter((group) => group.items.length > 0)
                .map((group) => (
                  <div
                    key={group.label}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div className="text-xs font-semibold text-slate-900">{group.label}</div>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                      {group.items.map((item, idx) => (
                        <li key={`${idx}-${item.slice(0, 18)}`}>• {item}</li>
                      ))}
                    </ul>
                  </div>
                ))}
            </div>
          </section>

          {/* Stage 4: Main Points of Disagreement (Facts vs AI Interpretations) */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700">
              <Compass className="h-4 w-4" />
              <span>Stage 4 · Core Disagreement &amp; Clarification</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-slate-900">
              Main Points of Disagreement
            </h2>

            <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs font-semibold text-slate-500">Main Point of Disagreement</div>
              <p className="mt-1 text-sm font-medium leading-relaxed text-slate-900">
                {result.actualConflict.mainPointOfDisagreement}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {(
                [
                  {
                    label: "Secondary Disagreements",
                    items: result.actualConflict.secondaryDisagreements,
                  },
                  { label: "Communication Gaps", items: result.actualConflict.communicationGaps },
                  {
                    label: "Conflicting Expectations",
                    items: result.actualConflict.conflictingExpectations,
                  },
                  {
                    label: "Areas Needing Clarification",
                    items: result.actualConflict.areasNeedingClarification,
                  },
                ] as const
              )
                .filter((g) => g.items.length > 0)
                .map((group) => (
                  <div
                    key={group.label}
                    className="rounded-2xl border border-slate-200 bg-white p-4"
                  >
                    <div className="text-xs font-semibold text-slate-900">{group.label}</div>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                      {group.items.map((item, idx) => (
                        <li key={`${idx}-${item.slice(0, 18)}`}>• {item}</li>
                      ))}
                    </ul>
                  </div>
                ))}
            </div>

            {/* Explicit Separation: Supplied Facts vs AI Interpretations */}
            <div className="mt-4 grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 md:grid-cols-2">
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Facts Supplied by Both Sides
                </div>
                <ul className="mt-2 space-y-1 text-xs leading-relaxed text-slate-700">
                  {result.actualConflict.suppliedFactsSummary.map((fact, idx) => (
                    <li key={`${idx}-${fact.slice(0, 18)}`}>• {fact}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-900">AI Interpretation Note</div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {result.actualConflict.aiInterpretationsNote}
                </p>
              </div>
            </div>
          </section>

          {/* Stage 5: Empathy Insights */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <Eye className="h-4 w-4 text-indigo-700" />
              <span>Stage 5 · Empathy Insights</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-slate-900">
              Stepping Into Each Other&apos;s Shoes
            </h2>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-5">
                <div className="text-xs font-bold text-indigo-950">
                  What Person One may want Person Two to understand
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-800">
                  {result.empathyInsights.personOneToPersonTwo}
                </p>
              </div>

              <div className="rounded-2xl border border-teal-200/80 bg-teal-50/40 p-5">
                <div className="text-xs font-bold text-teal-950">
                  What Person Two may want Person One to understand
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-800">
                  {result.empathyInsights.personTwoToPersonOne}
                </p>
              </div>
            </div>

            <p className="mt-3 text-xs text-slate-500">
              {result.empathyInsights.perspectiveDisclaimer}
            </p>
          </section>

          {/* Stage 6: Mediator's Observations */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="text-xs font-semibold text-slate-500">
              Stage 6 · Mediator&apos;s Observations
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-slate-900">
              Communication Patterns &amp; Turning Points
            </h2>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="text-xs font-semibold text-slate-900">
                  How the conflict may have originated
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                  {result.mediatorObservations.likelyOrigin}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="text-xs font-semibold text-slate-900">
                  Possible misunderstandings
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                  {result.mediatorObservations.possibleMisunderstandings}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {result.mediatorObservations.escalatingHabits.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-xs font-semibold text-slate-900">
                    Habits that may escalate tension
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                    {result.mediatorObservations.escalatingHabits.map((h, idx) => (
                      <li key={`${idx}-${h.slice(0, 18)}`}>• {h}</li>
                    ))}
                  </ul>
                </div>
              )}

              {result.mediatorObservations.whatBothCouldDoDifferently.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="text-xs font-semibold text-slate-900">
                    What both people could do differently
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                    {result.mediatorObservations.whatBothCouldDoDifferently.map((w, idx) => (
                      <li key={`${idx}-${w.slice(0, 18)}`}>• {w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>

          {/* Stage 7: Proposed Resolutions */}
          <section
            ref={solutionsRef}
            className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700">
                  <Sparkles className="h-4 w-4" />
                  <span>Stage 7 · Proposed Resolutions</span>
                </div>
                <h2 className="mt-1 font-display text-lg font-bold text-slate-900">
                  Three Practical Ways Forward
                </h2>
              </div>

              {!result.safetyPriorityTriggered && (
                <button
                  type="button"
                  onClick={() => void handleGenerateAlternatives()}
                  disabled={altLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50"
                >
                  {altLoading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Generating alternatives...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Generate Alternative Solutions</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {altNote && (
              <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/50 px-3.5 py-2.5 text-xs text-indigo-950">
                {altNote}
              </div>
            )}

            {altError && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                {altError}
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
              {result.proposedSolutions.map((sol) => (
                <div
                  key={`${sol.type}-${sol.title}`}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-5"
                >
                  <div>
                    <div className="text-xs font-semibold text-indigo-700">{sol.type}</div>
                    <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                      {sol.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-700">{sol.summary}</p>

                    <div className="mt-4 space-y-3 border-t border-slate-200/80 pt-3 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">What Person One can do</div>
                        <p className="mt-0.5 leading-relaxed text-slate-700">
                          {sol.personOneAction}
                        </p>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900">What Person Two can do</div>
                        <p className="mt-0.5 leading-relaxed text-slate-700">
                          {sol.personTwoAction}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="font-semibold text-slate-900">What both can agree upon</div>
                        <p className="mt-0.5 leading-relaxed text-slate-700">
                          {sol.sharedAgreement}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Suggested Communication Messages */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <MessageSquareText className="h-4 w-4 text-slate-700" />
              <span>Constructive Communication Drafts</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-slate-900">
              Suggested Messages to Restart the Conversation
            </h2>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
                <div>
                  <div className="text-xs font-bold text-indigo-950">
                    Message A · Person One &rarr; Person Two
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                    {result.mediatedMessages.personOneToPersonTwo}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy("msgA", result.mediatedMessages.personOneToPersonTwo)
                  }
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100"
                >
                  {copiedKey === "msgA" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Copied Person One&apos;s Message</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Person One&apos;s Message</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
                <div>
                  <div className="text-xs font-bold text-teal-950">
                    Message B · Person Two &rarr; Person One
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                    {result.mediatedMessages.personTwoToPersonOne}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy("msgB", result.mediatedMessages.personTwoToPersonOne)
                  }
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100"
                >
                  {copiedKey === "msgB" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Copied Person Two&apos;s Message</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Person Two&apos;s Message</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* Interactive Action Bar & Scope Disclaimer */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleCopy("summary", buildMediationSummaryText(result))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100"
              >
                {copiedKey === "summary" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Summary Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Mediation Summary</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  void handleCopy("barMsgA", result.mediatedMessages.personOneToPersonTwo)
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                {copiedKey === "barMsgA" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>Copy Person One&apos;s Message</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void handleCopy("barMsgB", result.mediatedMessages.personTwoToPersonOne)
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                {copiedKey === "barMsgB" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>Copy Person Two&apos;s Message</span>
              </button>

              {!result.safetyPriorityTriggered && (
                <button
                  type="button"
                  onClick={() => void handleGenerateAlternatives()}
                  disabled={altLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-900 transition-colors hover:bg-indigo-100 disabled:opacity-50"
                >
                  {altLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Generate Alternative Solutions</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleStartNewMediation}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${primaryBtn}`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Start a New Mediation</span>
              </button>

              <button
                type="button"
                onClick={handleClearConversation}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear Conversation</span>
              </button>
            </div>

            <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500">
              {result.scopeDisclaimer}
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
