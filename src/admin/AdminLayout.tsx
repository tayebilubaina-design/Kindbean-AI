import React, { useState } from "react";
import {
  Activity,
  ArrowLeft,
  Award,
  Code2,
  Cpu,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  ScrollText,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import { useAppSession } from "../context/AppSessionContext";
import { AdminAuthGate } from "./AdminAuthGate";
import { OverviewSection } from "./sections/OverviewSection";
import { UsersSection } from "./sections/UsersSection";
import { AIPerformanceSection, UserActivitySection } from "./sections/ActivityAndAISection";
import {
  RewardsManagementSection,
  SafetyModerationSection,
} from "./sections/RewardsAndSafetySection";
import {
  AdminSettingsSection,
  SystemLogsSection,
  TechnicalInfoSection,
} from "./sections/LogsTechSettingsSection";
import { GoogleSheetsSection } from "./sections/GoogleSheetsSection";

type AdminTab =
  | "overview"
  | "users"
  | "activity"
  | "ai-performance"
  | "rewards"
  | "safety"
  | "sheets"
  | "logs"
  | "tech"
  | "settings";

const ADMIN_NAV: Array<{
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "users", label: "User Management", icon: Users },
  { id: "activity", label: "User Activity", icon: Activity },
  { id: "ai-performance", label: "AI Performance", icon: Cpu },
  { id: "rewards", label: "Rewards Management", icon: Award },
  { id: "safety", label: "Safety & Moderation", icon: ShieldAlert },
  { id: "sheets", label: "Google Sheets", icon: FileSpreadsheet },
  { id: "logs", label: "System Logs", icon: ScrollText },
  { id: "tech", label: "Code & Tech Info", icon: Code2 },
  { id: "settings", label: "Settings", icon: Settings },
];

export function AdminLayout({ onBackToApp }: { onBackToApp: () => void }) {
  const { user, logoutUser } = useAppSession();
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");

  return (
    <AdminAuthGate onBackToApp={onBackToApp}>
      <div className="flex min-h-screen flex-col bg-slate-100 md:flex-row">
        {/* Dark Navy Sidebar */}
        <aside className="flex w-full shrink-0 flex-col justify-between bg-[#0B1324] p-5 text-slate-200 md:w-64">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <div className="font-display text-lg font-bold text-white">KindBean Admin</div>
                <div className="text-xs text-slate-400">@{user?.username}</div>
              </div>
            </div>

            <nav
              aria-label="Admin Navigation"
              className="mt-4 flex gap-1.5 overflow-x-auto pb-1 md:block md:space-y-1 md:overflow-visible md:pb-0"
            >
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap md:w-full md:gap-2.5 ${
                      active
                        ? "bg-white text-[#0B1324] font-semibold"
                        : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mt-6 space-y-2 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={onBackToApp}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to KindBean
            </button>
            <button
              type="button"
              onClick={() => void logoutUser()}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-rose-300 hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </aside>

        {/* Crisp White / Light Slate Main Content */}
        <main className="flex-1 p-6 sm:p-8">
          <div className="mb-6 border-b border-slate-200 pb-4">
            <h1 className="font-display text-2xl font-bold text-slate-900">
              {ADMIN_NAV.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          {activeTab === "overview" && <OverviewSection />}
          {activeTab === "users" && <UsersSection />}
          {activeTab === "activity" && <UserActivitySection />}
          {activeTab === "ai-performance" && <AIPerformanceSection />}
          {activeTab === "rewards" && <RewardsManagementSection />}
          {activeTab === "safety" && <SafetyModerationSection />}
          {activeTab === "sheets" && <GoogleSheetsSection />}
          {activeTab === "logs" && <SystemLogsSection />}
          {activeTab === "tech" && <TechnicalInfoSection />}
          {activeTab === "settings" && <AdminSettingsSection />}
        </main>
      </div>
    </AdminAuthGate>
  );
}
