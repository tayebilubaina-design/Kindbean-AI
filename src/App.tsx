import React, { Suspense, lazy, useEffect, useState } from "react";
import { AppSessionProvider, useAppSession } from "./context/AppSessionContext";
import { SidebarNav } from "./components/Navigation/SidebarNav";
import { HomeDashboard } from "./components/Dashboard/HomeDashboard";
import { VerifyAndEarnPage } from "./components/VerifyAndEarn/VerifyAndEarnPage";
import { KindScanPage } from "./components/KindScan/KindScanPage";
import { EmpathyBotPage } from "./components/EmpathyBot/EmpathyBotPage";
import { TruthCheckPage } from "./components/TruthCheck/TruthCheckPage";
import { KindnessLabPage } from "./components/KindnessLab/KindnessLabPage";
import { KindStoriesPage } from "./components/KindStories/KindStoriesPage";
import { RewardsPage } from "./components/Rewards/RewardsPage";
import { ActivityPage } from "./components/Activity/ActivityPage";
import { ProfilePage } from "./components/Profile/ProfilePage";
import { AIControlCentrePage } from "./components/Profile/AIControlCentrePage";
import { EmotionTonePage } from "./components/EmotionTone/EmotionTonePage";
import { ConflictMediatorPage } from "./components/ConflictMediator/ConflictMediatorPage";

const AdminLayout = lazy(() =>
  import("./admin/AdminLayout").then((m) => ({ default: m.AdminLayout }))
);

function KindBeanRouter() {
  const { activePage, theme } = useAppSession();
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== "undefined" ? window.location.pathname : "/"
  );

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigateTo = (targetPath: string) => {
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
      setPathname(targetPath);
    }
  };

  if (pathname.startsWith("/admin")) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#0B1324] text-sm text-slate-300">
            Loading Admin Portal...
          </div>
        }
      >
        <AdminLayout onBackToApp={() => navigateTo("/")} />
      </Suspense>
    );
  }

  const canvasBg =
    theme === "pink-hero"
      ? "bg-gradient-to-b from-pink-50/40 via-slate-50 to-slate-50"
      : "bg-gradient-to-b from-sky-50/40 via-slate-50 to-slate-50";

  return (
    <div className={`flex min-h-screen flex-col lg:flex-row ${canvasBg}`}>
      <SidebarNav />

      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {activePage === "home" && <HomeDashboard />}
          {activePage === "verify-earn" && <VerifyAndEarnPage />}
          {activePage === "kindscan" && <KindScanPage />}
          {activePage === "empathybot" && <EmpathyBotPage />}
          {activePage === "emotion-tone" && <EmotionTonePage />}
          {activePage === "conflict-mediator" && <ConflictMediatorPage />}
          {activePage === "truthcheck" && <TruthCheckPage />}
          {activePage === "kindness-lab" && <KindnessLabPage />}
          {activePage === "kind-stories" && <KindStoriesPage />}
          {activePage === "rewards" && <RewardsPage />}
          {activePage === "activity" && <ActivityPage />}
          {activePage === "profile" && (
            <ProfilePage onOpenAdminRoute={() => navigateTo("/admin")} />
          )}
          {activePage === "ai-control-centre" && <AIControlCentrePage />}
        </main>

        <footer className="border-t border-slate-200/80 bg-white/80">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:px-8">
            <span>KindBean · Your little companion for a kinder digital world</span>
            <span>Private browser sessions · Responsible AI for students</span>
          </div>
        </footer>
      </div>
    </div>
  );
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error?.message || "Something went wrong loading KindBean.",
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-900">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
            <h1 className="font-display text-xl font-bold text-slate-900">
              KindBean ran into a display issue
            </h1>
            <p className="mt-2 text-sm text-slate-600">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700"
            >
              Reload KindBean
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppSessionProvider>
        <KindBeanRouter />
      </AppSessionProvider>
    </AppErrorBoundary>
  );
}
