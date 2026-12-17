import React, { useState } from "react";
import {
  Activity,
  Award,
  BadgeCheck,
  BookOpen,
  FileCheck2,
  Home,
  MessageCircleHeart,
  Scale,
  SearchCheck,
  SlidersHorizontal,
  Sparkles,
  UserCircle2,
} from "lucide-react";
import { useAppSession, type UserPageId } from "../../context/AppSessionContext";
import blueMascotImg from "../../assets/images/kindbean_mascot_blue_1796389348552.jpg";
import pinkMascotImg from "../../assets/images/kindbean_mascot_pink_1796389348514.jpg";

const NAV_LINKS: Array<{
  id: UserPageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "home", label: "Home", icon: Home },
  { id: "verify-earn", label: "Verify & Earn", icon: BadgeCheck },
  { id: "kindscan", label: "KindScan", icon: SearchCheck },
  { id: "empathybot", label: "EmpathyBot", icon: MessageCircleHeart },
  { id: "emotion-tone", label: "Emotion & Tone Intelligence", icon: SlidersHorizontal },
  { id: "conflict-mediator", label: "AI Conflict Mediator", icon: Scale },
  { id: "truthcheck", label: "TruthCheck", icon: FileCheck2 },
  { id: "kindness-lab", label: "Kindness Lab", icon: Sparkles },
  { id: "kind-stories", label: "Kind Stories", icon: BookOpen },
  { id: "rewards", label: "KindSprout & Rewards", icon: Award },
  { id: "activity", label: "My Activity", icon: Activity },
  { id: "profile", label: "Profile", icon: UserCircle2 },
];

export function SidebarNav() {
  const { activePage, setActivePage, theme, points, user } = useAppSession();
  const [mascotFailed, setMascotFailed] = useState(false);

  const isPink = theme === "pink-hero";
  const mascotSrc = isPink ? pinkMascotImg : blueMascotImg;

  const activeClasses = isPink
    ? "bg-pink-50 text-pink-900 font-semibold border-pink-200"
    : "bg-sky-50 text-sky-900 font-semibold border-sky-200";

  const accentText = isPink ? "text-pink-700" : "text-sky-700";

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-white p-5 lg:flex">
        <div>
          <button
            type="button"
            onClick={() => setActivePage("home")}
            className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition-colors hover:bg-slate-50"
          >
            {!mascotFailed ? (
              <img
                src={mascotSrc}
                alt="KindBean Mascot"
                referrerPolicy="no-referrer"
                onError={() => setMascotFailed(true)}
                className="h-11 w-11 rounded-xl border border-slate-200 object-cover"
              />
            ) : (
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 font-display text-lg font-bold ${
                  isPink ? "bg-pink-50 text-pink-700" : "bg-sky-50 text-sky-700"
                }`}
              >
                KB
              </div>
            )}
            <div>
              <div className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
                KindBean
              </div>
              <div className="text-xs text-slate-500 whitespace-nowrap">
                {isPink ? "Pink Hero" : "Blue Hero"} · <span className="tabular-nums">{points} pts</span>
              </div>
            </div>
          </button>

          <nav aria-label="Main navigation" className="mt-6 space-y-1">
            {NAV_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePage(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? activeClasses
                      : "border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? accentText : "text-slate-400"}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
          <div className="font-semibold text-slate-900">
            {user ? user.display_name : "Guest Explorer"}
          </div>
          <p className="mt-1 leading-relaxed">
            {user
              ? "Your points and badges are saved safely to your account."
              : "Sign in on Profile whenever you'd like to save points across visits."}
          </p>
        </div>
      </aside>

      {/* Mobile Compact Header + Nav */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs lg:hidden">
        <div className="flex items-center justify-between px-4 py-2.5">
          <button
            type="button"
            onClick={() => setActivePage("home")}
            className="flex items-center gap-2 font-display text-base font-bold text-slate-900 whitespace-nowrap shrink-0"
          >
            {!mascotFailed && (
              <img
                src={mascotSrc}
                alt="KindBean"
                referrerPolicy="no-referrer"
                onError={() => setMascotFailed(true)}
                className="h-7 w-7 rounded-lg border border-slate-200 object-cover"
              />
            )}
            <span>KindBean</span>
          </button>
          <span className={`text-xs font-semibold tabular-nums ${accentText}`}>
            {points} pts
          </span>
        </div>
        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 px-3 py-1.5"
        >
          {NAV_LINKS.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                className={`min-h-[36px] rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? isPink
                      ? "bg-pink-50 text-pink-800 font-semibold"
                      : "bg-sky-50 text-sky-800 font-semibold"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>
    </>
  );
}
