import React, { useEffect, useState } from "react";
import { AppSessionProvider, useAppSession } from "./context/AppSessionContext";
import { SidebarNav } from "./components/Navigation/SidebarNav";
import { HomeDashboard } from "./components/Dashboard/HomeDashboard";
import { VerifyAndEarnPage } from "./components/VerifyAndEarn/VerifyAndEarnPage";
import { EmpathyBotPage } from "./components/EmpathyBot/EmpathyBotPage";
import { TruthCheckPage } from "./components/TruthCheck/TruthCheckPage";
import { KindnessLabPage } from "./components/KindnessLab/KindnessLabPage";
import { KindStoriesPage } from "./components/KindStories/KindStoriesPage";
import { RewardsPage } from "./components/Rewards/RewardsPage";
import { ActivityPage } from "./components/Activity/ActivityPage";
import { ProfilePage } from "./components/Profile/ProfilePage";
import { AIControlCentrePage } from "./components/Profile/AIControlCentrePage";
import { AdminLayout } from "./admin/AdminLayout";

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
    return <AdminLayout onBackToApp={() => navigateTo("/")} />;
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
          {activePage === "empathybot" && <EmpathyBotPage />}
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

export default function App() {
  return (
    <AppSessionProvider>
      <KindBeanRouter />
    </AppSessionProvider>
  );
}
