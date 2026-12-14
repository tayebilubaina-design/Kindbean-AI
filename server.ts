import "dotenv/config";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import express from "express";
import type { Request, Response } from "express";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  db,
  getRewardRuleNumber,
  isDbHealthy,
  writeAuditLog,
  writeSystemLog,
} from "./server/db.ts";
import {
  type AuthedRequest,
  createRateLimiter,
  createUserSession,
  getEnvAdminPasscode,
  hasClaimedAdmin,
  hashPassword,
  requireAdmin,
  requireAuth,
  resolveSessionUser,
  verifyAdminPasscode,
  verifyPassword,
} from "./server/auth.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveServerPort(): number {
  const envPort = Number(process.env.PORT);
  if (Number.isFinite(envPort) && envPort > 0) return envPort;
  const portIdx = process.argv.indexOf("--port");
  if (portIdx !== -1 && process.argv[portIdx + 1]) {
    const cliPort = Number(process.argv[portIdx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  return 3000;
}

const PORT = resolveServerPort();
const GEMINI_MODEL = "gemini-4-hydrogen";

interface IncomingMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

function getConfiguredApiKey(): string | null {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_1,
    process.env.GEMINI_API_KEY1,
  ];
  for (const raw of candidates) {
    const key = raw?.trim();
    if (key && key !== "MY_GEMINI_API_KEY") {
      return key;
    }
  }
  return null;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function recordActivity(
  userId: string | null,
  eventType: string,
  featureName: string,
  summary: string
) {
  db.prepare(`
    INSERT INTO activity_events (id, user_id, event_type, feature_name, summary, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    userId,
    eventType.slice(0, 48),
    featureName.slice(0, 64),
    summary.slice(0, 140),
    new Date().toISOString()
  );
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "512kb" }));

  const authLimiter = createRateLimiter(25, 60_000);
  const rewardLimiter = createRateLimiter(30, 60_000);
  const telemetryLimiter = createRateLimiter(120, 60_000);

  // Clean up expired sessions at startup
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(new Date().toISOString());

  let geminiCooldownUntil = 0;
  let geminiCooldownReason: "QUOTA_EXCEEDED" | "RATE_LIMITED" | null = null;

  app.get("/api/health", (_req: Request, res: Response) => {
    const apiKey = getConfiguredApiKey();
    const now = Date.now();
    const cooldownSec =
      geminiCooldownUntil > now ? Math.ceil((geminiCooldownUntil - now) / 1000) : 0;
    if (cooldownSec === 0) {
      geminiCooldownReason = null;
    }
    res.json({
      status: "ok",
      geminiAvailable: Boolean(apiKey),
      geminiModel: GEMINI_MODEL,
      geminiCooldownRemainingSec: cooldownSec,
      geminiCooldownReason,
      dbHealthy: isDbHealthy(),
      adminClaimed: hasClaimedAdmin(),
      envAdminConfigured: Boolean(getEnvAdminPasscode()),
    });
  });

  // --- AUTHENTICATION ROUTES ---
  app.post("/api/auth/register", authLimiter, (req: Request, res: Response) => {
    const body = req.body as { username?: string; displayName?: string; password?: string };
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const displayName =
      typeof body.displayName === "string" ? body.displayName.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (/\s/.test(username)) {
      res.status(400).json({
        error: "Username cannot contain spaces. Use letters, numbers, dots, underscores, or hyphens.",
      });
      return;
    }
    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      res.status(400).json({
        error: "Username must be 3 to 32 letters, numbers, dots, underscores, or hyphens.",
      });
      return;
    }
    if (displayName.length < 2 || displayName.length > 40) {
      res.status(400).json({ error: "Display name must be 2 to 40 characters." });
      return;
    }
    if (password.length < 6 || password.length > 100) {
      res.status(400).json({ error: "Password must be at least 6 characters." });
      return;
    }

    const existing = db
      .prepare("SELECT id FROM users WHERE username = ?")
      .get(username) as { id?: string } | undefined;
    if (existing?.id) {
      res.status(409).json({ error: "That username is already taken." });
      return;
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);

    db.prepare(`
      INSERT INTO users (id, username, display_name, role, status, password_hash, theme, points, created_at, last_active_at)
      VALUES (?, ?, ?, 'user', 'active', ?, 'blue-hero', 0, ?, ?)
    `).run(userId, username, displayName, passwordHash, now, now);

    const { token } = createUserSession(userId);
    recordActivity(userId, "login", "Account", "Created account and signed in");

    const user = db
      .prepare(
        "SELECT id, username, display_name, role, status, theme, points, last_read_date, parent_summary_enabled, created_at, last_active_at FROM users WHERE id = ?"
      )
      .get(userId);

    res.status(201).json({ token, user });
  });

  app.post("/api/auth/login", authLimiter, (req: Request, res: Response) => {
    const body = req.body as { username?: string; password?: string };
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!username || !password) {
      res.status(400).json({ error: "Please enter both username and password." });
      return;
    }

    const row = db
      .prepare(
        "SELECT id, username, display_name, role, status, password_hash, theme, points, last_read_date, parent_summary_enabled, created_at, last_active_at FROM users WHERE username = ?"
      )
      .get(username) as
      | (Record<string, unknown> & { id: string; status: string; password_hash: string; role: string })
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      writeSystemLog("warn", "auth", `Failed sign-in attempt for username "${username}"`);
      res.status(401).json({ error: "Incorrect username or password." });
      return;
    }

    if (row.status !== "active") {
      res.status(401).json({ error: "This account has been disabled by an administrator." });
      return;
    }

    db.prepare("UPDATE users SET last_active_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      row.id
    );
    const { token } = createUserSession(row.id);
    recordActivity(row.id, "login", "Account", "Signed in");

    const { password_hash: _pw, ...safeUser } = row;
    res.json({ token, user: safeUser });
  });

  app.post("/api/auth/logout", (req: Request, res: Response) => {
    const { user, tokenHash } = resolveSessionUser(req);
    if (tokenHash) {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    }
    if (user) {
      recordActivity(user.id, "logout", "Account", "Signed out");
    }
    res.json({ ok: true });
  });

  app.get("/api/auth/me", requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const recentActivity = db
      .prepare(
        "SELECT id, event_type, feature_name, summary, created_at FROM activity_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 20"
      )
      .all(user.id);
    const rewardHistory = db
      .prepare(
        "SELECT id, action_type, points_delta, reason, created_at FROM reward_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 20"
      )
      .all(user.id);
    res.json({ user, recentActivity, rewardHistory });
  });

  app.patch("/api/user/preferences", requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = req.body as {
      theme?: string;
      displayName?: string;
      parentSummaryEnabled?: boolean;
    };

    const nextTheme =
      body.theme === "pink-hero" || body.theme === "blue-hero" ? body.theme : user.theme;
    const nextDisplayName =
      typeof body.displayName === "string" && body.displayName.trim().length >= 2
        ? body.displayName.trim().slice(0, 40)
        : user.display_name;
    const nextParentSummary =
      typeof body.parentSummaryEnabled === "boolean"
        ? body.parentSummaryEnabled
          ? 1
          : 0
        : user.parent_summary_enabled;

    db.prepare(
      "UPDATE users SET theme = ?, display_name = ?, parent_summary_enabled = ? WHERE id = ?"
    ).run(nextTheme, nextDisplayName, nextParentSummary, user.id);

    const updated = db
      .prepare(
        "SELECT id, username, display_name, role, status, theme, points, last_read_date, parent_summary_enabled, created_at, last_active_at FROM users WHERE id = ?"
      )
      .get(user.id);

    res.json({ user: updated });
  });

  // --- REWARDS & PRIVACY-PRESERVING ACTIVITY ---
  app.post("/api/rewards/verify-and-earn", rewardLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = req.body as { message?: string; constructive?: boolean };
    const message = typeof body.message === "string" ? body.message.trim() : "";

    if (message.length < 4 || message.length > 600) {
      res.status(400).json({ error: "Please enter a short message between 4 and 600 characters." });
      return;
    }

    const serverNegativeGuard =
      /\b(hate|stupid|dumb|idiot|loser|ugly|shut\s+up|worthless|useless|trash|garbage|pathetic|annoying|weirdo|freak|moron|jerk|terrible|horrible|awful|worst|suck|sucks|lazy|liar|crybaby|get\s+lost|go\s+away|nobody\s+likes|nobody\s+cares|nobody\s+asked|kill|suicide|self[- ]harm)\b/i.test(
        message
      );
    const isConstructive = Boolean(body.constructive) && !serverNegativeGuard;

    const submissionHash = crypto
      .createHash("sha256")
      .update(`${user.id}:${message.toLowerCase()}`)
      .digest("hex");

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    if (isConstructive) {
      const dup = db
        .prepare(
          "SELECT id FROM reward_ledger WHERE user_id = ? AND submission_hash = ? AND points_delta > 0 AND created_at > ?"
        )
        .get(user.id, submissionHash, since24h) as { id?: string } | undefined;

      if (dup?.id) {
        db.prepare(`
          INSERT INTO reward_ledger (id, user_id, action_type, points_delta, submission_hash, suspicious_flag, reason, created_at)
          VALUES (?, ?, 'verify_and_earn', 0, ?, 1, 'Duplicate submission blocked', ?)
        `).run(crypto.randomUUID(), user.id, submissionHash, new Date().toISOString());

        res.status(409).json({
          error: "You already earned +10 points for that exact message today. Write a new positive message!",
          pointsAwarded: 0,
          totalPoints: user.points,
        });
        return;
      }
    }

    const verifyPoints = getRewardRuleNumber("verify_points", 10);
    const awarded = isConstructive ? verifyPoints : 0;
    const now = new Date().toISOString();

    if (awarded > 0) {
      db.prepare("UPDATE users SET points = points + ? WHERE id = ?").run(awarded, user.id);
    }

    db.prepare(`
      INSERT INTO reward_ledger (id, user_id, action_type, points_delta, submission_hash, suspicious_flag, reason, created_at)
      VALUES (?, ?, 'verify_and_earn', ?, ?, 0, ?, ?)
    `).run(
      crypto.randomUUID(),
      user.id,
      awarded,
      submissionHash,
      awarded > 0 ? "Positive message verified (+10 pts)" : "Negative sentence corrected (0 pts)",
      now
    );

    if (awarded > 0) {
      recordActivity(user.id, "reward_earned", "Verify & Earn", `Earned +${awarded} points`);
    } else {
      recordActivity(user.id, "verify_earn_used", "Verify & Earn", "Corrected a negative sentence (0 pts)");
    }

    const updated = db.prepare("SELECT points FROM users WHERE id = ?").get(user.id) as {
      points: number;
    };
    res.json({ pointsAwarded: awarded, totalPoints: updated.points });
  });

  app.post("/api/rewards/daily-read", rewardLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = req.body as { elapsedMs?: number };
    const elapsedMs = typeof body.elapsedMs === "number" ? body.elapsedMs : 0;

    if (elapsedMs < 4800) {
      res.status(400).json({ error: "Please finish reading the daily quote for 5 seconds first." });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    if (user.last_read_date === today) {
      res.status(409).json({
        error: "You already claimed today's READ reward. Come back tomorrow!",
        pointsAwarded: 0,
        totalPoints: user.points,
      });
      return;
    }

    const readPoints = getRewardRuleNumber("daily_read_points", 2);
    const now = new Date().toISOString();

    db.prepare("UPDATE users SET points = points + ?, last_read_date = ? WHERE id = ?").run(
      readPoints,
      today,
      user.id
    );
    db.prepare(`
      INSERT INTO reward_ledger (id, user_id, action_type, points_delta, submission_hash, suspicious_flag, reason, created_at)
      VALUES (?, ?, 'daily_read', ?, ?, 0, 'Completed daily motivational reading', ?)
    `).run(crypto.randomUUID(), user.id, readPoints, `read:${user.id}:${today}`, now);

    recordActivity(user.id, "reward_earned", "Daily Reading", `Earned +${readPoints} READ points`);

    const updated = db
      .prepare("SELECT points, last_read_date FROM users WHERE id = ?")
      .get(user.id) as { points: number; last_read_date: string };

    res.json({
      pointsAwarded: readPoints,
      totalPoints: updated.points,
      lastReadDate: updated.last_read_date,
    });
  });

  app.post("/api/rewards/challenge", rewardLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = req.body as { challengeId?: string; title?: string };
    const challengeId = typeof body.challengeId === "string" ? body.challengeId.trim() : "";
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 80) : "Kindness Challenge";
    if (!challengeId) {
      res.status(400).json({ error: "Missing challenge identifier." });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const claimKey = `challenge:${user.id}:${challengeId}:${today}`;
    const existing = db
      .prepare("SELECT id FROM reward_ledger WHERE submission_hash = ?")
      .get(claimKey) as { id?: string } | undefined;

    if (existing?.id) {
      res.status(409).json({
        error: "You already completed this challenge today.",
        pointsAwarded: 0,
        totalPoints: user.points,
      });
      return;
    }

    const pts = getRewardRuleNumber("challenge_points", 10);
    const now = new Date().toISOString();

    db.prepare("UPDATE users SET points = points + ? WHERE id = ?").run(pts, user.id);
    db.prepare(`
      INSERT INTO reward_ledger (id, user_id, action_type, points_delta, submission_hash, suspicious_flag, reason, created_at)
      VALUES (?, ?, 'challenge', ?, ?, 0, ?, ?)
    `).run(crypto.randomUUID(), user.id, pts, claimKey, `Completed challenge: ${title}`, now);

    recordActivity(user.id, "reward_earned", "Rewards", `Completed ${title} (+${pts} pts)`);

    const updated = db.prepare("SELECT points FROM users WHERE id = ?").get(user.id) as {
      points: number;
    };
    res.json({ pointsAwarded: pts, totalPoints: updated.points });
  });

  app.post("/api/activity/track", telemetryLimiter, (req: Request, res: Response) => {
    const { user } = resolveSessionUser(req);
    const body = req.body as { eventType?: string; featureName?: string; summary?: string };
    const allowedEvents = new Set([
      "feature_opened",
      "kindscan_used",
      "verify_earn_used",
      "empathybot_used",
      "truthcheck_used",
      "kindness_lab_used",
      "story_read",
      "reward_earned",
    ]);

    const eventType =
      typeof body.eventType === "string" && allowedEvents.has(body.eventType)
        ? body.eventType
        : "feature_opened";
    const featureName =
      typeof body.featureName === "string" ? body.featureName.trim().slice(0, 50) : "App";
    const summary =
      typeof body.summary === "string" ? body.summary.trim().slice(0, 120) : "Feature visited";

    recordActivity(user?.id ?? null, eventType, featureName, summary);
    res.json({ ok: true });
  });

  app.post("/api/telemetry/event", telemetryLimiter, (req: Request, res: Response) => {
    const body = req.body as {
      category?: string;
      provider?: string;
      latencyMs?: number;
      success?: boolean;
      errorMessage?: string;
    };

    const allowedCategories = new Set([
      "ai_request",
      "ai_failure",
      "potentially_harmful_flag",
      "uncertain_classification",
      "moderation_event",
      "safety_error",
    ]);

    const category =
      typeof body.category === "string" && allowedCategories.has(body.category)
        ? body.category
        : "ai_request";
    const provider =
      typeof body.provider === "string" ? body.provider.slice(0, 32) : "basic";
    const latencyMs =
      typeof body.latencyMs === "number" && Number.isFinite(body.latencyMs)
        ? Math.max(0, Math.round(body.latencyMs))
        : 0;
    const success = body.success === false ? 0 : 1;

    db.prepare(`
      INSERT INTO safety_metrics (id, category, provider, latency_ms, success, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), category, provider, latencyMs, success, new Date().toISOString());

    if (typeof body.errorMessage === "string" && body.errorMessage.trim().length > 0) {
      writeSystemLog("error", provider, body.errorMessage);
    }

    res.json({ ok: true });
  });

  // --- ADMIN BOOTSTRAP & AUTH ---
  app.post("/api/admin/bootstrap", authLimiter, (req: Request, res: Response) => {
    const body = req.body as {
      username?: string;
      displayName?: string;
      password?: string;
      envPasscode?: string;
    };

    const envPass = getEnvAdminPasscode();
    const claimed = hasClaimedAdmin();

    if (claimed && !envPass) {
      res.status(401).json({
        error: "An administrator account has already been claimed. Please sign in normally.",
      });
      return;
    }

    const submittedPasscode = typeof body.envPasscode === "string" ? body.envPasscode : "";
    if (envPass && !verifyAdminPasscode(submittedPasscode, envPass)) {
      writeSystemLog("warn", "admin", "Failed admin bootstrap attempt: incorrect server passcode");
      res.status(401).json({
        error:
          "Incorrect passcode. Check the ADMIN_PASSCODE value configured in AI Studio Secrets.",
      });
      return;
    }

    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const displayName =
      typeof body.displayName === "string" ? body.displayName.trim() : "KindBean Admin";
    const password = typeof body.password === "string" ? body.password : "";

    if (/\s/.test(username)) {
      res.status(400).json({
        error: "Admin username cannot contain spaces. Use letters, numbers, dots, underscores, or hyphens.",
      });
      return;
    }
    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      res.status(400).json({
        error: "Admin username must be 3 to 32 letters, numbers, dots, underscores, or hyphens.",
      });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({
        error: "Admin password must be at least 8 characters.",
      });
      return;
    }

    const existing = db
      .prepare("SELECT id FROM users WHERE username = ?")
      .get(username) as { id?: string } | undefined;

    if (existing?.id) {
      res.status(409).json({ error: "Username already exists." });
      return;
    }

    const adminId = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO users (id, username, display_name, role, status, password_hash, theme, points, created_at, last_active_at)
      VALUES (?, ?, ?, 'admin', 'active', ?, 'blue-hero', 0, ?, ?)
    `).run(adminId, username, displayName, hashPassword(password), now, now);

    const { token } = createUserSession(adminId);
    writeAuditLog(adminId, "ADMIN_CLAIMED", adminId, "Initial administrator account configured");
    writeSystemLog("info", "admin", `Admin account "${username}" initialized`);

    const user = db
      .prepare(
        "SELECT id, username, display_name, role, status, theme, points, last_read_date, parent_summary_enabled, created_at, last_active_at FROM users WHERE id = ?"
      )
      .get(adminId);

    res.status(201).json({ token, user });
  });

  // --- PROTECTED ADMIN ROUTES ---
  app.get("/api/admin/overview", requireAdmin, (_req: AuthedRequest, res: Response) => {
    const totalUsers = (
      db.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number }
    ).c;
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const activeUsers = (
      db.prepare("SELECT COUNT(*) AS c FROM users WHERE last_active_at >= ?").get(since24h) as {
        c: number;
      }
    ).c;
    const totalSessions = (
      db.prepare("SELECT COUNT(*) AS c FROM sessions WHERE expires_at > ?").get(
        new Date().toISOString()
      ) as { c: number }
    ).c;

    const kindscanRequests = (
      db
        .prepare("SELECT COUNT(*) AS c FROM activity_events WHERE event_type IN ('verify_earn_used', 'kindscan_used')")
        .get() as { c: number }
    ).c;
    const empathybotRequests = (
      db
        .prepare("SELECT COUNT(*) AS c FROM activity_events WHERE event_type = 'empathybot_used'")
        .get() as { c: number }
    ).c;
    const truthcheckRequests = (
      db
        .prepare("SELECT COUNT(*) AS c FROM activity_events WHERE event_type = 'truthcheck_used'")
        .get() as { c: number }
    ).c;

    const pointsAwarded = (
      db
        .prepare("SELECT COALESCE(SUM(points_delta), 0) AS s FROM reward_ledger WHERE points_delta > 0")
        .get() as { s: number }
    ).s;

    const aiStats = db
      .prepare(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END), 0) AS succeeded,
                COALESCE(SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END), 0) AS failed
         FROM safety_metrics
         WHERE category IN ('ai_request', 'ai_failure')`
      )
      .get() as { total: number; succeeded: number; failed: number };

    const featureBreakdown = db
      .prepare(
        `SELECT feature_name AS feature, COUNT(*) AS count
         FROM activity_events
         GROUP BY feature_name
         ORDER BY count DESC
         LIMIT 8`
      )
      .all();

    res.json({
      totalUsers,
      activeUsers,
      totalSessions,
      kindscanRequests,
      empathybotRequests,
      truthcheckRequests,
      pointsAwarded,
      aiTotalRequests: aiStats.total,
      aiSuccessCount: aiStats.succeeded,
      aiFailureCount: aiStats.failed,
      featureBreakdown,
    });
  });

  app.get("/api/admin/users", requireAdmin, (req: AuthedRequest, res: Response) => {
    const search = typeof req.query.q === "string" ? `%${req.query.q.trim().toLowerCase()}%` : "%";
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.role, u.status, u.theme, u.points,
                u.created_at, u.last_active_at,
                (SELECT COUNT(*) FROM activity_events a WHERE a.user_id = u.id) AS activity_count
         FROM users u
         WHERE LOWER(u.username) LIKE ? OR LOWER(u.display_name) LIKE ?
         ORDER BY u.created_at DESC
         LIMIT 100`
      )
      .all(search, search);

    res.json({ users: rows });
  });

  app.patch("/api/admin/users/:id/status", requireAdmin, (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const targetId = req.params.id;
    const body = req.body as { status?: string };
    if (body.status !== "active" && body.status !== "disabled") {
      res.status(400).json({ error: "Status must be 'active' or 'disabled'." });
      return;
    }
    if (targetId === admin.id && body.status === "disabled") {
      res.status(400).json({ error: "You cannot disable your own active admin account." });
      return;
    }

    const target = db.prepare("SELECT id, username FROM users WHERE id = ?").get(targetId) as
      | { id: string; username: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    db.prepare("UPDATE users SET status = ? WHERE id = ?").run(body.status, targetId);
    if (body.status === "disabled") {
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(targetId);
    }
    writeAuditLog(
      admin.id,
      "USER_STATUS_CHANGED",
      targetId,
      `Set user "${target.username}" status to ${body.status}`
    );

    res.json({ ok: true });
  });

  app.get("/api/admin/activity", requireAdmin, (req: AuthedRequest, res: Response) => {
    const eventType = typeof req.query.eventType === "string" ? req.query.eventType.trim() : "";
    const days = Number(req.query.days || 30);
    const since = new Date(
      Date.now() - Math.max(1, Math.min(365, days)) * 24 * 60 * 60 * 1000
    ).toISOString();

    const rows = eventType
      ? db
          .prepare(
            `SELECT a.id, COALESCE(u.username, 'guest-session') AS username, a.event_type, a.feature_name, a.summary, a.created_at
             FROM activity_events a
             LEFT JOIN users u ON u.id = a.user_id
             WHERE a.event_type = ? AND a.created_at >= ?
             ORDER BY a.created_at DESC
             LIMIT 120`
          )
          .all(eventType, since)
      : db
          .prepare(
            `SELECT a.id, COALESCE(u.username, 'guest-session') AS username, a.event_type, a.feature_name, a.summary, a.created_at
             FROM activity_events a
             LEFT JOIN users u ON u.id = a.user_id
             WHERE a.created_at >= ?
             ORDER BY a.created_at DESC
             LIMIT 120`
          )
          .all(since);

    res.json({ events: rows });
  });

  app.get("/api/admin/ai-performance", requireAdmin, (_req: AuthedRequest, res: Response) => {
    const byProvider = db
      .prepare(
        `SELECT provider,
                COUNT(*) AS requests,
                COALESCE(SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END), 0) AS failures,
                COALESCE(ROUND(AVG(latency_ms)), 0) AS avg_latency_ms
         FROM safety_metrics
         WHERE category IN ('ai_request', 'ai_failure')
         GROUP BY provider
         ORDER BY requests DESC`
      )
      .all();

    res.json({
      byProvider,
      geminiConfigured: Boolean(getConfiguredApiKey()),
      geminiModel: GEMINI_MODEL,
    });
  });

  app.get("/api/admin/rewards", requireAdmin, (_req: AuthedRequest, res: Response) => {
    const ledger = db
      .prepare(
        `SELECT r.id, u.username, r.action_type, r.points_delta, r.suspicious_flag, r.reason, r.created_at
         FROM reward_ledger r
         JOIN users u ON u.id = r.user_id
         ORDER BY r.created_at DESC
         LIMIT 100`
      )
      .all();

    const rules = db.prepare("SELECT key, value, updated_at FROM reward_rules").all();
    const auditLogs = db
      .prepare(
        `SELECT l.id, u.username AS admin_username, l.action, l.target_id, l.details, l.created_at
         FROM audit_logs l
         JOIN users u ON u.id = l.admin_user_id
         ORDER BY l.created_at DESC
         LIMIT 50`
      )
      .all();

    res.json({ ledger, rules, auditLogs });
  });

  app.post("/api/admin/rewards/adjust", requireAdmin, (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const body = req.body as { userId?: string; pointsDelta?: number; reason?: string };
    const userId = typeof body.userId === "string" ? body.userId : "";
    const pointsDelta = Math.round(Number(body.pointsDelta || 0));
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 140) : "";

    if (!userId || !Number.isFinite(pointsDelta) || pointsDelta === 0 || Math.abs(pointsDelta) > 500 || !reason) {
      res.status(400).json({ error: "Provide a target user, non-zero points (-500 to +500), and reason." });
      return;
    }

    const target = db.prepare("SELECT id, username, points FROM users WHERE id = ?").get(userId) as
      | { id: string; username: string; points: number }
      | undefined;
    if (!target) {
      res.status(404).json({ error: "Target user not found." });
      return;
    }

    const nextPoints = Math.max(0, target.points + pointsDelta);
    db.prepare("UPDATE users SET points = ? WHERE id = ?").run(nextPoints, userId);
    db.prepare(`
      INSERT INTO reward_ledger (id, user_id, action_type, points_delta, submission_hash, suspicious_flag, reason, created_at)
      VALUES (?, ?, 'admin_adjustment', ?, NULL, 0, ?, ?)
    `).run(crypto.randomUUID(), userId, pointsDelta, reason, new Date().toISOString());

    writeAuditLog(
      admin.id,
      "REWARD_ADJUSTMENT",
      userId,
      `Adjusted "${target.username}" by ${pointsDelta >= 0 ? `+${pointsDelta}` : pointsDelta} pts: ${reason}`
    );

    res.json({ ok: true, newPoints: nextPoints });
  });

  app.patch("/api/admin/rewards/rules", requireAdmin, (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const body = req.body as {
      verifyPoints?: number;
      dailyReadPoints?: number;
      challengePoints?: number;
    };

    const now = new Date().toISOString();
    const updates: Array<[string, number]> = [];
    if (typeof body.verifyPoints === "number" && body.verifyPoints >= 1 && body.verifyPoints <= 50) {
      updates.push(["verify_points", Math.round(body.verifyPoints)]);
    }
    if (typeof body.dailyReadPoints === "number" && body.dailyReadPoints >= 1 && body.dailyReadPoints <= 25) {
      updates.push(["daily_read_points", Math.round(body.dailyReadPoints)]);
    }
    if (typeof body.challengePoints === "number" && body.challengePoints >= 1 && body.challengePoints <= 100) {
      updates.push(["challenge_points", Math.round(body.challengePoints)]);
    }

    if (updates.length === 0) {
      res.status(400).json({ error: "No valid reward rules provided." });
      return;
    }

    const stmt = db.prepare("UPDATE reward_rules SET value = ?, updated_at = ? WHERE key = ?");
    for (const [key, val] of updates) {
      stmt.run(String(val), now, key);
    }

    writeAuditLog(
      admin.id,
      "REWARD_RULES_UPDATED",
      null,
      `Updated reward rules: ${updates.map(([k, v]) => `${k}=${v}`).join(", ")}`
    );

    res.json({ ok: true });
  });

  app.get("/api/admin/safety", requireAdmin, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT category, COUNT(*) AS count
         FROM safety_metrics
         WHERE category IN ('potentially_harmful_flag', 'uncertain_classification', 'moderation_event', 'safety_error')
         GROUP BY category`
      )
      .all() as Array<{ category: string; count: number }>;

    const counts: Record<string, number> = {
      potentially_harmful_flag: 0,
      uncertain_classification: 0,
      moderation_event: 0,
      safety_error: 0,
    };
    for (const r of rows) {
      counts[r.category] = r.count;
    }
    res.json({ counts });
  });

  app.get("/api/admin/logs", requireAdmin, (_req: AuthedRequest, res: Response) => {
    const logs = db
      .prepare(
        "SELECT id, level, source, message, created_at FROM system_logs ORDER BY created_at DESC LIMIT 100"
      )
      .all();
    res.json({ logs });
  });

  app.get("/api/admin/tech-info", requireAdmin, (_req: AuthedRequest, res: Response) => {
    let dependencies: Record<string, string> = {};
    let appVersion = "3.0.0";
    try {
      const pkgRaw = fs.readFileSync(path.resolve(__dirname, "package.json"), "utf-8");
      const pkg = JSON.parse(pkgRaw) as {
        version?: string;
        dependencies?: Record<string, string>;
      };
      dependencies = pkg.dependencies ?? {};
      appVersion = pkg.version || "3.0.0";
    } catch {
      // Ignore read errors
    }

    res.json({
      appName: "KindBean 3.0",
      appVersion,
      nodeVersion: process.version,
      dbEngine: "Node SQLite (WAL mode)",
      dbHealthy: isDbHealthy(),
      geminiConfigured: Boolean(getConfiguredApiKey()),
      geminiModel: GEMINI_MODEL,
      repoUrl: process.env.REPO_URL?.trim() || null,
      dependencies,
    });
  });

  app.post("/api/admin/settings/retention", requireAdmin, (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    const body = req.body as { retentionDays?: number };
    const days = Math.max(7, Math.min(365, Math.round(Number(body.retentionDays || 90))));
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    db.prepare("UPDATE reward_rules SET value = ?, updated_at = ? WHERE key = 'retention_days'").run(
      String(days),
      new Date().toISOString()
    );
    const delActivity = db.prepare("DELETE FROM activity_events WHERE created_at < ?").run(cutoff);
    const delLogs = db.prepare("DELETE FROM system_logs WHERE created_at < ?").run(cutoff);

    writeAuditLog(
      admin.id,
      "RETENTION_CLEANUP",
      null,
      `Set retention=${days}d; pruned ${delActivity.changes} activity rows and ${delLogs.changes} log rows`
    );

    res.json({ ok: true, retentionDays: days });
  });

  // --- GEMINI PROXY (PRIMARY AI WHEN CONFIGURED & PERMITTED) ---
  function classifyGeminiError(err: unknown): {
    status: number;
    errorCode:
      | "QUOTA_EXCEEDED"
      | "RATE_LIMITED"
      | "INVALID_KEY"
      | "MODEL_NOT_FOUND"
      | "SERVICE_UNAVAILABLE";
    userMessage: string;
    retryable: boolean;
    cooldownMs: number;
  } {
    const rawMsg = err instanceof Error ? err.message : String(err ?? "");
    const lower = rawMsg.toLowerCase();
    const statusProp =
      typeof err === "object" && err !== null && "status" in err
        ? Number((err as { status?: unknown }).status)
        : 0;

    if (
      statusProp === 429 ||
      lower.includes("resource_exhausted") ||
      lower.includes("free tier is not available") ||
      lower.includes("free tier") ||
      lower.includes("quota") ||
      lower.includes("429")
    ) {
      const isShortRate =
        lower.includes("rate limit") || lower.includes("too many requests per minute");
      const isFreeTierDisabled = lower.includes("free tier is not available");
      return {
        status: 429,
        errorCode: isShortRate ? "RATE_LIMITED" : "QUOTA_EXCEEDED",
        userMessage: isShortRate
          ? "Gemini is receiving too many requests right now (rate limit). Switching to an available backup AI."
          : isFreeTierDisabled
          ? "Gemini free-tier quota is unavailable for this project right now. KindBean switched to an available backup AI instead of retrying Gemini."
          : "Gemini free-tier quota exceeded. KindBean will switch to an available backup AI instead of retrying Gemini.",
        retryable: false,
        cooldownMs: isShortRate ? 60_000 : 10 * 60_000,
      };
    }

    if (
      statusProp === 401 ||
      statusProp === 403 ||
      lower.includes("api_key_invalid") ||
      lower.includes("permission_denied") ||
      lower.includes("api key not valid")
    ) {
      return {
        status: 403,
        errorCode: "INVALID_KEY",
        userMessage:
          "Gemini API could not authenticate with the server key. Switching to local or built-in KindBean support.",
        retryable: false,
        cooldownMs: 5 * 60_000,
      };
    }

    if (statusProp === 404 || lower.includes("not_found")) {
      return {
        status: 404,
        errorCode: "MODEL_NOT_FOUND",
        userMessage:
          "The configured Gemini model was unavailable. KindBean is switching to backup AI.",
        retryable: false,
        cooldownMs: 60_000,
      };
    }

    return {
      status: 503,
      errorCode: "SERVICE_UNAVAILABLE",
      userMessage:
        "Gemini API is temporarily unavailable. KindBean is switching to backup AI or Basic Mode.",
      retryable: true,
      cooldownMs: 30_000,
    };
  }

  app.post("/api/gemini/reset-cooldown", (_req: Request, res: Response) => {
    geminiCooldownUntil = 0;
    geminiCooldownReason = null;
    res.json({ ok: true });
  });

  app.post("/api/gemini/chat", async (req: Request, res: Response) => {
    const apiKey = getConfiguredApiKey();
    if (!apiKey) {
      res.status(503).json({
        errorCode: "NOT_CONFIGURED",
        error:
          "Gemini API is not configured on this server. KindBean continues using local AI or Basic Mode.",
      });
      return;
    }

    const now = Date.now();
    if (geminiCooldownUntil > now) {
      const retryAfterSec = Math.ceil((geminiCooldownUntil - now) / 1000);
      res.status(429).json({
        errorCode: geminiCooldownReason ?? "QUOTA_EXCEEDED",
        retryAfterSec,
        error:
          geminiCooldownReason === "RATE_LIMITED"
            ? `Gemini rate limit pause active (${retryAfterSec}s remaining). Using backup AI.`
            : `Gemini quota exceeded (${retryAfterSec}s cooldown active). Using backup AI without repeatedly calling Gemini.`,
      });
      return;
    }

    const body = req.body as {
      messages?: IncomingMessage[];
      systemInstruction?: string;
      stream?: boolean;
      jsonMode?: boolean;
    };

    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      res.status(400).json({ errorCode: "BAD_REQUEST", error: "Please provide at least one message." });
      return;
    }

    const sanitizedMessages = body.messages
      .filter(
        (m): m is IncomingMessage =>
          Boolean(m) &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim().length > 0
      )
      .slice(-20)
      .map((m) => ({
        role: m.role === "assistant" ? ("model" as const) : ("user" as const),
        parts: [{ text: m.content.slice(0, 8000) }],
      }));

    if (sanitizedMessages.length === 0) {
      res.status(400).json({ errorCode: "BAD_REQUEST", error: "Message content cannot be empty." });
      return;
    }

    const systemInstruction =
      typeof body.systemInstruction === "string"
        ? body.systemInstruction.slice(0, 4000)
        : "You are KindBean, a helpful, empathetic, age-appropriate digital citizenship assistant for students.";

    const ai = createGeminiClient(apiKey);
    const wantsStream = Boolean(body.stream) && !Boolean(body.jsonMode);

    const runWithTransientRetry = async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } catch (firstErr) {
        const classified = classifyGeminiError(firstErr);
        if (!classified.retryable) {
          throw firstErr;
        }
        await new Promise((r) => setTimeout(r, 600));
        return await fn();
      }
    };

    try {
      if (wantsStream) {
        const streamResponse = await runWithTransientRetry(() =>
          ai.models.generateContentStream({
            model: GEMINI_MODEL,
            contents: sanitizedMessages,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          })
        );

        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");

        const abortController = new AbortController();
        req.on("close", () => {
          abortController.abort();
        });

        for await (const chunk of streamResponse) {
          if (abortController.signal.aborted) {
            break;
          }
          const delta = chunk.text ?? "";
          if (delta.length > 0) {
            res.write(`data: ${JSON.stringify({ text: delta })}\n\n`);
          }
        }
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }

      const response = await runWithTransientRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: sanitizedMessages,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            ...(body.jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        })
      );

      res.json({
        text: response.text ?? "",
        model: GEMINI_MODEL,
      });
    } catch (err: unknown) {
      const classified = classifyGeminiError(err);
      const rawMsg = err instanceof Error ? err.message : "Failed to reach Gemini API.";
      writeSystemLog("error", "gemini-proxy", `[${classified.errorCode}] ${rawMsg}`);

      if (classified.errorCode === "QUOTA_EXCEEDED" || classified.errorCode === "RATE_LIMITED") {
        geminiCooldownUntil = Date.now() + classified.cooldownMs;
        geminiCooldownReason = classified.errorCode;
      }

      if (res.headersSent) {
        res.write(
          `data: ${JSON.stringify({
            errorCode: classified.errorCode,
            error: classified.userMessage,
          })}\n\n`
        );
        res.end();
      } else {
        res.status(classified.status).json({
          errorCode: classified.errorCode,
          retryAfterSec: Math.ceil(classified.cooldownMs / 1000),
          error: classified.userMessage,
        });
      }
    }
  });

  // Ensure unmatched or errored API calls return JSON instead of HTML
  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ error: "Requested service endpoint was not found." });
  });

  app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
    if (!req.path.startsWith("/api")) {
      next(err);
      return;
    }
    const msg = err instanceof Error ? err.message : "Unexpected server error.";
    writeSystemLog("error", "express", msg);
    if (!res.headersSent) {
      res.status(500).json({ error: "The server encountered an error. Please try again." });
    }
  });

  const distDir = path.resolve(__dirname, "dist");
  const distIndex = path.join(distDir, "index.html");
  const shouldServeProdStatic =
    process.env.NODE_ENV === "production" ||
    (process.env.NODE_ENV !== "development" && fs.existsSync(distIndex));

  if (!shouldServeProdStatic) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.use("/assets", (_req: Request, res: Response) => {
      res.status(404).end();
    });
    app.use("/src/assets", (_req: Request, res: Response) => {
      res.status(404).end();
    });
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(distIndex);
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`KindBean 3.0 server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Server failed to start:", err);
  process.exit(1);
});
