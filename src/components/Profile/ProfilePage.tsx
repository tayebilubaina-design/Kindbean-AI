import React, { useState } from "react";
import { Lock, LogOut, Palette, ShieldCheck, SlidersHorizontal, UserCheck } from "lucide-react";
import { useAppSession } from "../../context/AppSessionContext";
import blueMascotImg from "../../assets/images/kindbean_mascot_blue_1796389348552.jpg";
import pinkMascotImg from "../../assets/images/kindbean_mascot_pink_1796389348514.jpg";

interface ProfilePageProps {
  onOpenAdminRoute: () => void;
}

export function ProfilePage({ onOpenAdminRoute }: ProfilePageProps) {
  const {
    user,
    theme,
    setTheme,
    loginUser,
    registerUser,
    logoutUser,
    toggleParentSummary,
    setActivePage,
  } = useAppSession();

  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [blueImgFailed, setBlueImgFailed] = useState(false);
  const [pinkImgFailed, setPinkImgFailed] = useState(false);

  const isPink = theme === "pink-hero";
  const primaryBtn = isPink
    ? "bg-pink-600 hover:bg-pink-700 text-white"
    : "bg-sky-600 hover:bg-sky-700 text-white";

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      if (authMode === "login") {
        await loginUser(username, password);
      } else {
        await registerUser(username, displayName, password);
      }
      setPassword("");
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Could not sign in right now. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <h1 className="font-display text-2xl font-bold text-slate-900">Profile &amp; Preferences</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Choose your KindBean Hero theme, manage your account, and review our Responsible AI
          promises.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Account Card */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
          {user ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    {user.display_name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    @{user.username} · {user.role === "admin" ? "Administrator" : "Student Member"}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <label className="flex items-center justify-between gap-3 text-sm text-slate-800">
                  <span>Show Parent-Facing Progress Summary</span>
                  <input
                    type="checkbox"
                    checked={user.parent_summary_enabled === 1}
                    onChange={(e) => void toggleParentSummary(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                </label>
                <p className="mt-1 text-xs text-slate-500">
                  Shares only points and badges—never private conversations.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void logoutUser()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {authMode === "login" ? "Sign In to Save Progress" : "Create a KindBean Account"}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode(authMode === "login" ? "register" : "login");
                    setAuthError(null);
                  }}
                  className="text-xs font-semibold text-sky-700 hover:underline"
                >
                  {authMode === "login" ? "Need an account?" : "Already have an account?"}
                </button>
              </div>

              <form onSubmit={(e) => void handleAuthSubmit(e)} className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Username</label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. alex_grade8"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none"
                  />
                  {authMode === "register" && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Lowercase letters, numbers, dots, hyphens, or underscores (no spaces).
                    </p>
                  )}
                </div>

                {authMode === "register" && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Display Name</label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your first name or nickname"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>

                {authError && (
                  <p className="text-xs font-medium text-rose-700">{authError}</p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className={`w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 ${primaryBtn}`}
                >
                  {submitting
                    ? "Please wait..."
                    : authMode === "login"
                    ? "Sign In"
                    : "Create Account"}
                </button>
              </form>
            </div>
          )}
        </section>

        {/* Blue Hero & Pink Hero Theme Picker */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-slate-700" />
            <h2 className="font-display text-lg font-bold text-slate-900">Hero Theme</h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Pick your favourite KindBean mascot style and colour theme.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => void setTheme("blue-hero")}
              className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition-colors ${
                theme === "blue-hero"
                  ? "border-sky-500 bg-sky-50"
                  : "border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              {!blueImgFailed ? (
                <img
                  src={blueMascotImg}
                  alt="Blue Hero KindBean"
                  referrerPolicy="no-referrer"
                  onError={() => setBlueImgFailed(true)}
                  className="h-12 w-12 rounded-xl border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-600 font-display text-sm font-bold text-white">
                  KB
                </div>
              )}
              <div>
                <div className="font-display text-sm font-bold text-slate-900">Blue Hero</div>
                <div className="text-xs text-slate-500">Calm sky-blue &amp; white</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void setTheme("pink-hero")}
              className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition-colors ${
                theme === "pink-hero"
                  ? "border-pink-500 bg-pink-50"
                  : "border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              {!pinkImgFailed ? (
                <img
                  src={pinkMascotImg}
                  alt="Pink Hero KindBean"
                  referrerPolicy="no-referrer"
                  onError={() => setPinkImgFailed(true)}
                  className="h-12 w-12 rounded-xl border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-pink-600 font-display text-sm font-bold text-white">
                  KB
                </div>
              )}
              <div>
                <div className="font-display text-sm font-bold text-slate-900">Pink Hero</div>
                <div className="text-xs text-slate-500">Warm rose-pink &amp; white</div>
              </div>
            </button>
          </div>
        </section>
      </div>

      {/* Responsible AI Pledge */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            How KindBean Uses AI Responsibly
          </h2>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 text-sm leading-relaxed text-slate-600 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <h3 className="font-semibold text-slate-900">Context Matters</h3>
            <p className="mt-1 text-xs">
              AI cannot read minds or hear vocal tone. Verify &amp; Earn rewards positive wording
              and helps rephrase negative sentences without accusing anyone unfairly.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <h3 className="font-semibold text-slate-900">Private by Design</h3>
            <p className="mt-1 text-xs">
              EmpathyBot and Secret with Friends stay in your browser session and are never emailed
              to parents or shared with other students.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <h3 className="font-semibold text-slate-900">Honest Fact Checking</h3>
            <p className="mt-1 text-xs">
              TruthCheck separates facts from opinions and marks claims Unverified instead of making
              up fake sources.
            </p>
          </div>
        </div>

        {/* Settings Links: AI Control Centre + Admin Portal */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
          <button
            type="button"
            onClick={() => setActivePage("ai-control-centre")}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            AI Control Centre
          </button>

          <button
            type="button"
            onClick={onOpenAdminRoute}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Lock className="h-3.5 w-3.5" />
            Authorised Admin Portal
          </button>
        </div>
      </section>
    </div>
  );
}
