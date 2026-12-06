import React, { useEffect, useState } from "react";
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { useAppSession, type SessionUser } from "../context/AppSessionContext";
import { apiRequest } from "../services/apiClient";

interface AdminAuthGateProps {
  onBackToApp: () => void;
  children: React.ReactNode;
}

export function AdminAuthGate({ onBackToApp, children }: AdminAuthGateProps) {
  const { user, setAuthenticatedSession, logoutUser } = useAppSession();
  const [health, setHealth] = useState<{
    adminClaimed: boolean;
    envAdminConfigured: boolean;
  } | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [loadingHealth, setLoadingHealth] = useState(true);

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("KindBean Administrator");
  const [password, setPassword] = useState("");
  const [envPasscode, setEnvPasscode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showPasscode, setShowPasscode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadHealth = async (retryOnFail = true) => {
    setLoadingHealth(true);
    setHealthError(false);
    try {
      const res = await fetch("/api/health");
      if (!res.ok) {
        throw new Error(`Health check failed (${res.status})`);
      }
      const data = (await res.json()) as {
        adminClaimed?: boolean;
        envAdminConfigured?: boolean;
      };
      setHealth({
        adminClaimed: Boolean(data.adminClaimed),
        envAdminConfigured: Boolean(data.envAdminConfigured),
      });
      setLoadingHealth(false);
    } catch {
      if (retryOnFail) {
        setTimeout(() => {
          void loadHealth(false);
        }, 1200);
        return;
      }
      setHealthError(true);
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    void loadHealth(true);
  }, []);

  if (user?.role === "admin") {
    return <>{children}</>;
  }

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUsername = username.trim().toLowerCase();
    if (/\s/.test(trimmedUsername)) {
      setError(
        "Admin username cannot contain spaces. Use letters, numbers, dots, underscores, or hyphens (for example: burhanuddin_tayebi)."
      );
      return;
    }
    if (!/^[a-z0-9_.-]{3,32}$/.test(trimmedUsername)) {
      setError(
        "Admin username must be 3 to 32 characters using only letters, numbers, dots, underscores, or hyphens."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: SessionUser }>(
        "/api/admin/bootstrap",
        {
          method: "POST",
          body: JSON.stringify({
            username: trimmedUsername,
            displayName,
            password,
            envPasscode: envPasscode.trim(),
          }),
        }
      );
      setAuthenticatedSession(res.token, res.user);
      setPassword("");
      setEnvPasscode("");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not initialize admin account.";
      setError(message);
      if (
        message.includes("ADMIN_PASSCODE") ||
        message.toLowerCase().includes("passcode")
      ) {
        void loadHealth(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: SessionUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username: username.trim().toLowerCase(), password }),
      });
      if (res.user.role !== "admin") {
        setError("Access denied. This account does not have administrator privileges.");
        setSubmitting(false);
        return;
      }
      setAuthenticatedSession(res.token, res.user);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B1324] px-4 py-10 text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-white p-7 text-slate-900 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B1324] text-white">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900">
                KindBean Admin Portal
              </h1>
              <p className="text-xs text-slate-500">Server-verified administration</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToApp}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
        </div>

        {user ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
              Signed in as <strong>@{user.username}</strong> (standard user). Administrator
              privileges are required to access this route.
            </div>
            <button
              type="button"
              onClick={() => void logoutUser()}
              className="w-full rounded-xl bg-[#0B1324] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Sign Out &amp; Switch to Admin Account
            </button>
          </div>
        ) : loadingHealth ? (
          <p className="mt-6 text-sm text-slate-500">Checking server security state...</p>
        ) : healthError ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
              The KindBean server is still starting up or restarting. Wait a moment and retry.
            </div>
            <button
              type="button"
              onClick={() => void loadHealth(false)}
              className="w-full rounded-xl bg-[#0B1324] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Retry Connection
            </button>
          </div>
        ) : health && !health.adminClaimed ? (
          <form onSubmit={(e) => void handleBootstrap(e)} className="mt-6 space-y-3.5">
            <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
              <span>
                First-run setup: Claim the initial Administrator account. Once created, this
                bootstrap form locks permanently.
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Admin Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. burhanuddin_tayebi"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Lowercase letters, numbers, dots, hyphens, or underscores (no spaces).
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Display Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Admin Password (min 8 characters)
              </label>
              <div className="relative mt-1">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 pr-10 text-sm text-slate-900 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {health.envAdminConfigured && (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Server ADMIN_PASSCODE
                </label>
                <div className="relative mt-1">
                  <input
                    type={showPasscode ? "text" : "password"}
                    required
                    value={envPasscode}
                    onChange={(e) => setEnvPasscode(e.target.value)}
                    placeholder="Enter your configured ADMIN_PASSCODE secret"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 pr-10 text-sm text-slate-900 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasscode((prev) => !prev)}
                    aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700"
                  >
                    {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Must match the ADMIN_PASSCODE secret in AI Studio Secrets (remove it there if you
                  want first-run setup without a passcode).
                </p>
              </div>
            )}

            {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#0B1324] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting ? "Creating Admin..." : "Claim Administrator Account"}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleAdminLogin(e)} className="mt-6 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700">Admin Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none"
              />
            </div>

            {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#0B1324] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting ? "Verifying..." : "Sign In to Admin Dashboard"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
