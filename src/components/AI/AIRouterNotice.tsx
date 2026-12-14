import React from "react";
import { Cloud, Info, ShieldCheck, SlidersHorizontal, WifiOff } from "lucide-react";
import { kindBeanAIRouter } from "../../ai/KindBeanAIRouter";
import { useAppSession } from "../../context/AppSessionContext";

export function CloudAIConsentBanner({
  secretMode = false,
}: {
  secretMode?: boolean;
}) {
  const { aiStatus, setActivePage } = useAppSession();

  if (!aiStatus.gemini.serverConfigured || aiStatus.cloudConsentDecision !== "unset") {
    return null;
  }

  return (
    <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-slate-800">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-2xl items-start gap-2.5">
          <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
          <div>
            <div className="font-semibold text-slate-900">
              Allow Google Gemini (Primary AI) for smarter replies?
            </div>
            <p className="mt-1 leading-relaxed text-slate-600">
              {secretMode
                ? "When enabled, only the reflection text you type here is sent to Google Gemini through KindBean's secure server (never your name, password, or account info). Choose Keep Local Only to stay on your device."
                : "When enabled, only the message you type into this tool is sent to Google Gemini through KindBean's secure server (never your username, password, or account info). Local models keep text on your device, though browser storage limits still apply."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => kindBeanAIRouter.grantCloudConsent()}
            className="rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
          >
            Allow Gemini AI
          </button>
          <button
            type="button"
            onClick={() => kindBeanAIRouter.declineCloudConsent()}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Keep Local Only
          </button>
          <button
            type="button"
            onClick={() => setActivePage("ai-control-centre")}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            AI Settings
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProviderNoticeBanner({
  modeUsed,
  fallbackNotice,
}: {
  modeUsed?: string;
  fallbackNotice?: string;
}) {
  const { aiStatus, setActivePage } = useAppSession();

  if (!fallbackNotice && aiStatus.isOnline) {
    return null;
  }

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2">
          {!aiStatus.isOnline ? (
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
          )}
          <div>
            {modeUsed && <span className="font-semibold">{modeUsed}: </span>}
            <span>
              {fallbackNotice ??
                "Internet connection lost — KindBean is working offline with local/built-in support."}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setActivePage("ai-control-centre")}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-50 whitespace-nowrap"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          AI Control Centre
        </button>
      </div>
    </div>
  );
}
