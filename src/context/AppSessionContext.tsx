import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { kindAIController, type UnifiedAIStatus } from "../ai/KindAIController";
import {
  apiRequest,
  setSessionBearerToken,
  trackPrivacySafeActivity,
} from "../services/apiClient";

export type HeroTheme = "blue-hero" | "pink-hero";

export type UserPageId =
  | "home"
  | "verify-earn"
  | "kindscan"
  | "empathybot"
  | "emotion-tone"
  | "conflict-mediator"
  | "truthcheck"
  | "kindness-lab"
  | "kind-stories"
  | "rewards"
  | "activity"
  | "profile"
  | "ai-control-centre";

export interface SessionUser {
  id: string;
  username: string;
  display_name: string;
  role: "user" | "admin";
  status: "active" | "disabled";
  theme: HeroTheme;
  points: number;
  last_read_date: string | null;
  parent_summary_enabled: number;
  created_at: string;
  last_active_at: string;
}

export interface ActivityRecord {
  id: string;
  event_type: string;
  feature_name: string;
  summary: string;
  created_at: string;
}

export interface RewardRecord {
  id: string;
  action_type: string;
  points_delta: number;
  reason: string;
  created_at: string;
}

export type DeedStatus = "APPROVED" | "PENDING" | "REJECTED";

export interface DeedSubmission {
  id: string;
  user_id: string;
  deed_text: string;
  status: DeedStatus;
  points_awarded: number;
  suggested_points: number;
  tier_label: string;
  evaluation_reason: string;
  encouraging_message: string;
  assessment_source: string;
  reviewed_by_admin_id: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface SubmitDeedResult {
  submission: DeedSubmission;
  totalPoints: number;
  isDuplicate: boolean;
}

interface AppSessionContextValue {
  user: SessionUser | null;
  isSignedIn: boolean;
  theme: HeroTheme;
  points: number;
  lastReadDate: string | null;
  recentActivity: ActivityRecord[];
  rewardHistory: RewardRecord[];
  deedHistory: DeedSubmission[];
  aiStatus: UnifiedAIStatus;
  activePage: UserPageId;
  setActivePage: (page: UserPageId) => void;
  setTheme: (theme: HeroTheme) => Promise<void>;
  refreshUserProfile: () => Promise<void>;
  loadMyDeeds: () => Promise<void>;
  submitGoodDeed: (deedText: string) => Promise<SubmitDeedResult>;
  loginUser: (username: string, password: string) => Promise<SessionUser>;
  registerUser: (username: string, displayName: string, password: string) => Promise<SessionUser>;
  logoutUser: () => Promise<void>;
  setAuthenticatedSession: (token: string, nextUser: SessionUser) => void;
  submitVerifyAndEarn: (message: string, constructive: boolean) => Promise<{
    pointsAwarded: number;
    totalPoints: number;
    note: string;
  }>;
  claimDailyRead: (elapsedMs: number) => Promise<{
    pointsAwarded: number;
    totalPoints: number;
  }>;
  completeChallenge: (challengeId: string, title: string) => Promise<{
    pointsAwarded: number;
    totalPoints: number;
  }>;
  logLocalGuestActivity: (featureName: string, summary: string, eventType?: Parameters<typeof trackPrivacySafeActivity>[0]) => void;
  toggleParentSummary: (enabled: boolean) => Promise<void>;
}

const AppSessionContext = createContext<AppSessionContextValue | null>(null);

function safeRandomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `kb_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function AppSessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [guestTheme, setGuestTheme] = useState<HeroTheme>("blue-hero");
  const [guestPoints, setGuestPoints] = useState<number>(0);
  const [guestLastReadDate, setGuestLastReadDate] = useState<string | null>(null);
  const [guestCompletedChallenges, setGuestCompletedChallenges] = useState<string[]>([]);
  const [guestUsedSubmissions, setGuestUsedSubmissions] = useState<string[]>([]);
  const [guestUsedDeeds, setGuestUsedDeeds] = useState<string[]>([]);
  const [recentActivity, setRecentActivity] = useState<ActivityRecord[]>([]);
  const [rewardHistory, setRewardHistory] = useState<RewardRecord[]>([]);
  const [deedHistory, setDeedHistory] = useState<DeedSubmission[]>([]);
  const [activePage, setActivePageState] = useState<UserPageId>(() => {
    if (typeof window !== "undefined") {
      const p = window.location.pathname.replace(/\/+$/, "");
      if (p === "/emotion-tone") return "emotion-tone";
      if (p === "/conflict-mediator") return "conflict-mediator";
    }
    return "home";
  });

  const setActivePage = useCallback((page: UserPageId) => {
    setActivePageState(page);
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/admin")) {
      const targetPath =
        page === "emotion-tone"
          ? "/emotion-tone"
          : page === "conflict-mediator"
          ? "/conflict-mediator"
          : "/";
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, "", targetPath);
      }
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const p = window.location.pathname.replace(/\/+$/, "");
      if (p === "/emotion-tone") {
        setActivePageState("emotion-tone");
      } else if (p === "/conflict-mediator") {
        setActivePageState("conflict-mediator");
      } else if (p === "" || p === "/") {
        setActivePageState("home");
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const [aiStatus, setAiStatus] = useState<UnifiedAIStatus>(() => kindAIController.getStatus());

  useEffect(() => {
    const unsub = kindAIController.subscribe((snap) => setAiStatus(snap));
    void kindAIController.initialize();
    const onBeforeUnload = () => {
      void kindAIController.releaseOnPageUnload();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      unsub();
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  const loadMyDeeds = useCallback(async () => {
    try {
      const data = await apiRequest<{ deeds: DeedSubmission[] }>("/api/deeds/mine");
      setDeedHistory(data.deeds);
    } catch {
      setDeedHistory([]);
    }
  }, []);

  const refreshUserProfile = useCallback(async () => {
    try {
      const [data, deedsRes] = await Promise.all([
        apiRequest<{
          user: SessionUser;
          recentActivity: ActivityRecord[];
          rewardHistory: RewardRecord[];
        }>("/api/auth/me"),
        apiRequest<{ deeds: DeedSubmission[] }>("/api/deeds/mine").catch(() => ({ deeds: [] })),
      ]);
      setUser(data.user);
      setRecentActivity(data.recentActivity);
      setRewardHistory(data.rewardHistory);
      setDeedHistory(deedsRes.deeds);
    } catch {
      setUser(null);
      setDeedHistory([]);
    }
  }, []);

  const setAuthenticatedSession = useCallback(
    (token: string, nextUser: SessionUser) => {
      setSessionBearerToken(token);
      setUser(nextUser);
      void refreshUserProfile();
    },
    [refreshUserProfile]
  );

  const loginUser = useCallback(
    async (username: string, password: string): Promise<SessionUser> => {
      const data = await apiRequest<{ token: string; user: SessionUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      setAuthenticatedSession(data.token, data.user);
      return data.user;
    },
    [setAuthenticatedSession]
  );

  const registerUser = useCallback(
    async (username: string, displayName: string, password: string): Promise<SessionUser> => {
      const data = await apiRequest<{ token: string; user: SessionUser }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ username, displayName, password }),
      });
      setAuthenticatedSession(data.token, data.user);
      return data.user;
    },
    [setAuthenticatedSession]
  );

  const logoutUser = useCallback(async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore logout network issues
    }
    setSessionBearerToken(null);
    setUser(null);
    setRecentActivity([]);
    setRewardHistory([]);
    setDeedHistory([]);
  }, []);

  const theme: HeroTheme = user?.theme ?? guestTheme;
  const points = user?.points ?? guestPoints;
  const lastReadDate = user?.last_read_date ?? guestLastReadDate;

  const logLocalGuestActivity = useCallback(
    (
      featureName: string,
      summary: string,
      eventType: Parameters<typeof trackPrivacySafeActivity>[0] = "feature_opened"
    ) => {
      void trackPrivacySafeActivity(eventType, featureName, summary);
      setRecentActivity((prev) => [
        {
          id: safeRandomId(),
          event_type: eventType,
          feature_name: featureName,
          summary,
          created_at: new Date().toISOString(),
        },
        ...prev.slice(0, 19),
      ]);
    },
    []
  );

  const setTheme = useCallback(
    async (nextTheme: HeroTheme) => {
      setGuestTheme(nextTheme);
      if (user) {
        try {
          const res = await apiRequest<{ user: SessionUser }>("/api/user/preferences", {
            method: "PATCH",
            body: JSON.stringify({ theme: nextTheme }),
          });
          setUser(res.user);
        } catch {
          // Keep optimistic local switch
        }
      }
    },
    [user]
  );

  const toggleParentSummary = useCallback(
    async (enabled: boolean) => {
      if (!user) return;
      try {
        const res = await apiRequest<{ user: SessionUser }>("/api/user/preferences", {
          method: "PATCH",
          body: JSON.stringify({ parentSummaryEnabled: enabled }),
        });
        setUser(res.user);
      } catch {
        // Keep current preference cleanly on transient network error
      }
    },
    [user]
  );

  const submitVerifyAndEarn = useCallback(
    async (message: string, constructive: boolean) => {
      const normalized = message.trim().toLowerCase();
      if (user) {
        const res = await apiRequest<{ pointsAwarded: number; totalPoints: number }>(
          "/api/rewards/verify-and-earn",
          {
            method: "POST",
            body: JSON.stringify({ message, constructive }),
          }
        );
        await refreshUserProfile();
        return {
          pointsAwarded: res.pointsAwarded,
          totalPoints: res.totalPoints,
          note:
            res.pointsAwarded > 0
              ? `Awesome! You earned +${res.pointsAwarded} kindness points for a positive message.`
              : "0 points rewarded — this sentence sounded negative. Check the corrected sentence below!",
        };
      }

      if (constructive && guestUsedSubmissions.includes(normalized)) {
        throw new Error(
          "You already earned +10 points for that exact message. Write a new positive message!"
        );
      }
      if (constructive) {
        setGuestUsedSubmissions((prev) => [...prev, normalized]);
      }
      const delta = constructive ? 10 : 0;
      const nextTotal = guestPoints + delta;
      setGuestPoints(nextTotal);
      if (delta > 0) {
        setRewardHistory((prev) => [
          {
            id: safeRandomId(),
            action_type: "verify_and_earn",
            points_delta: delta,
            reason: "Positive message verified (+10 pts, session)",
            created_at: new Date().toISOString(),
          },
          ...prev,
        ]);
      }
      logLocalGuestActivity(
        "Verify & Earn",
        delta > 0 ? "Earned +10 session points" : "Corrected a negative sentence (0 pts)",
        delta > 0 ? "reward_earned" : "verify_earn_used"
      );
      return {
        pointsAwarded: delta,
        totalPoints: nextTotal,
        note:
          delta > 0
            ? "Awesome! +10 points added (sign in on Profile to save points permanently)."
            : "0 points rewarded — this sentence sounded negative. Check the corrected sentence below!",
      };
    },
    [user, guestUsedSubmissions, guestPoints, refreshUserProfile, logLocalGuestActivity]
  );

  const claimDailyRead = useCallback(
    async (elapsedMs: number) => {
      if (elapsedMs < 4800) {
        throw new Error("Take 5 seconds to read today's quote first.");
      }
      const today = new Date().toISOString().slice(0, 10);

      if (user) {
        const res = await apiRequest<{
          pointsAwarded: number;
          totalPoints: number;
          lastReadDate: string;
        }>("/api/rewards/daily-read", {
          method: "POST",
          body: JSON.stringify({ elapsedMs }),
        });
        await refreshUserProfile();
        return { pointsAwarded: res.pointsAwarded, totalPoints: res.totalPoints };
      }

      if (guestLastReadDate === today) {
        throw new Error("You already claimed today's READ reward. Come back tomorrow!");
      }
      setGuestLastReadDate(today);
      const next = guestPoints + 2;
      setGuestPoints(next);
      setRewardHistory((prev) => [
        {
          id: safeRandomId(),
          action_type: "daily_read",
          points_delta: 2,
          reason: "Completed daily motivational reading",
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      logLocalGuestActivity("Daily Reading", "Earned +2 READ points", "reward_earned");
      return { pointsAwarded: 2, totalPoints: next };
    },
    [user, guestLastReadDate, guestPoints, refreshUserProfile, logLocalGuestActivity]
  );

  const completeChallenge = useCallback(
    async (challengeId: string, title: string) => {
      const today = new Date().toISOString().slice(0, 10);
      if (user) {
        const res = await apiRequest<{ pointsAwarded: number; totalPoints: number }>(
          "/api/rewards/challenge",
          {
            method: "POST",
            body: JSON.stringify({ challengeId, title }),
          }
        );
        await refreshUserProfile();
        return res;
      }

      const key = `${challengeId}:${today}`;
      if (guestCompletedChallenges.includes(key)) {
        throw new Error("You already completed this challenge today.");
      }
      setGuestCompletedChallenges((prev) => [...prev, key]);
      const next = guestPoints + 10;
      setGuestPoints(next);
      setRewardHistory((prev) => [
        {
          id: safeRandomId(),
          action_type: "challenge",
          points_delta: 10,
          reason: `Completed challenge: ${title}`,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      logLocalGuestActivity("Rewards", `Completed ${title} (+10 pts)`, "reward_earned");
      return { pointsAwarded: 10, totalPoints: next };
    },
    [user, guestCompletedChallenges, guestPoints, refreshUserProfile, logLocalGuestActivity]
  );

  const submitGoodDeed = useCallback(
    async (deedText: string): Promise<SubmitDeedResult> => {
      if (user) {
        const res = await apiRequest<SubmitDeedResult>("/api/deeds/submit", {
          method: "POST",
          body: JSON.stringify({ deedText }),
        });
        await refreshUserProfile();
        return res;
      }

      const cleaned = deedText.trim().slice(0, 1000);
      const normalized = cleaned
        .toLowerCase()
        .replace(/[’‘]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/[^a-z0-9\s']/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const now = new Date().toISOString();

      if (guestUsedDeeds.includes(normalized)) {
        const dupSub: DeedSubmission = {
          id: safeRandomId(),
          user_id: "guest",
          deed_text: cleaned,
          status: "REJECTED",
          points_awarded: 0,
          suggested_points: 0,
          tier_label: "Duplicate Submission Blocked",
          evaluation_reason:
            "This exact deed was already submitted in your current session. Points cannot be awarded twice for the same deed.",
          encouraging_message:
            "Please share a new act of kindness you performed! Sign in on Profile to save points permanently.",
          assessment_source:
            "KindSprout Smart Evaluator (Text Assessment — Not Independently Verified)",
          reviewed_by_admin_id: null,
          reviewed_at: null,
          created_at: now,
        };
        return {
          submission: dupSub,
          totalPoints: guestPoints,
          isDuplicate: true,
        };
      }

      const evalRes = await apiRequest<{
        deedText: string;
        evaluation: {
          status: DeedStatus;
          pointsAwarded: number;
          suggestedPoints: number;
          tierLabel: string;
          evaluationReason: string;
          encouragingMessage: string;
          assessmentSource: string;
        };
      }>("/api/deeds/evaluate", {
        method: "POST",
        body: JSON.stringify({ deedText: cleaned }),
      });

      const ev = evalRes.evaluation;
      const awarded = ev.status === "APPROVED" ? ev.pointsAwarded : 0;
      if (ev.status === "APPROVED" || ev.status === "PENDING") {
        setGuestUsedDeeds((prev) => [...prev, normalized]);
      }

      const nextTotal = guestPoints + awarded;
      if (awarded > 0) {
        setGuestPoints(nextTotal);
        setRewardHistory((prev) => [
          {
            id: safeRandomId(),
            action_type: "kindsprout_deed",
            points_delta: awarded,
            reason: `KindSprout deed approved (+${awarded} pts, session)`,
            created_at: now,
          },
          ...prev,
        ]);
      }

      const guestSub: DeedSubmission = {
        id: safeRandomId(),
        user_id: "guest",
        deed_text: evalRes.deedText,
        status: ev.status,
        points_awarded: awarded,
        suggested_points: ev.suggestedPoints,
        tier_label: ev.tierLabel,
        evaluation_reason: ev.evaluationReason,
        encouraging_message:
          awarded > 0
            ? `${ev.encouragingMessage} (Sign in on Profile anytime to save points permanently.)`
            : ev.encouragingMessage,
        assessment_source: ev.assessmentSource,
        reviewed_by_admin_id: null,
        reviewed_at: null,
        created_at: now,
      };

      setDeedHistory((prev) => [guestSub, ...prev]);
      logLocalGuestActivity(
        "KindSprout",
        awarded > 0
          ? `Good deed approved (+${awarded} session pts)`
          : ev.status === "PENDING"
          ? "Submitted deed for review (0 pts pending)"
          : "Submitted deed note (0 pts)",
        awarded > 0 ? "reward_earned" : "feature_opened"
      );

      return {
        submission: guestSub,
        totalPoints: nextTotal,
        isDuplicate: false,
      };
    },
    [user, guestUsedDeeds, guestPoints, refreshUserProfile, logLocalGuestActivity]
  );

  const value: AppSessionContextValue = useMemo(
    () => ({
      user,
      isSignedIn: Boolean(user),
      theme,
      points,
      lastReadDate,
      recentActivity,
      rewardHistory,
      deedHistory,
      aiStatus,
      activePage,
      setActivePage,
      setTheme,
      refreshUserProfile,
      loadMyDeeds,
      submitGoodDeed,
      loginUser,
      registerUser,
      logoutUser,
      setAuthenticatedSession,
      submitVerifyAndEarn,
      claimDailyRead,
      completeChallenge,
      logLocalGuestActivity,
      toggleParentSummary,
    }),
    [
      user,
      theme,
      points,
      lastReadDate,
      recentActivity,
      rewardHistory,
      deedHistory,
      aiStatus,
      activePage,
      setTheme,
      refreshUserProfile,
      loadMyDeeds,
      submitGoodDeed,
      loginUser,
      registerUser,
      logoutUser,
      setAuthenticatedSession,
      submitVerifyAndEarn,
      claimDailyRead,
      completeChallenge,
      logLocalGuestActivity,
      toggleParentSummary,
    ]
  );

  return <AppSessionContext.Provider value={value}>{children}</AppSessionContext.Provider>;
}

export function useAppSession(): AppSessionContextValue {
  const ctx = useContext(AppSessionContext);
  if (!ctx) {
    throw new Error("useAppSession must be used inside AppSessionProvider");
  }
  return ctx;
}
