import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import { db } from "./db.ts";

export interface AuthenticatedUser {
  id: string;
  username: string;
  display_name: string;
  role: "user" | "admin";
  status: "active" | "disabled";
  theme: "blue-hero" | "pink-hero";
  points: number;
  last_read_date: string | null;
  parent_summary_enabled: number;
  created_at: string;
  last_active_at: string;
}

export interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
  authTokenHash?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function createUserSession(userId: string): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7).toISOString();

  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, userId, expiresAt, now.toISOString());

  return { token, expiresAt };
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function resolveSessionUser(req: Request): {
  user: AuthenticatedUser | null;
  tokenHash: string | null;
} {
  const token = extractBearerToken(req);
  if (!token) return { user: null, tokenHash: null };
  const tokenHash = hashToken(token);

  const row = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.role, u.status, u.theme, u.points,
              u.last_read_date, u.parent_summary_enabled, u.created_at, u.last_active_at,
              s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (AuthenticatedUser & { expires_at: string }) | undefined;

  if (!row) return { user: null, tokenHash: null };
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return { user: null, tokenHash: null };
  }
  if (row.status !== "active") {
    return { user: null, tokenHash: null };
  }

  return {
    user: {
      id: row.id,
      username: row.username,
      display_name: row.display_name,
      role: row.role,
      status: row.status,
      theme: row.theme,
      points: row.points,
      last_read_date: row.last_read_date,
      parent_summary_enabled: row.parent_summary_enabled,
      created_at: row.created_at,
      last_active_at: row.last_active_at,
    },
    tokenHash,
  };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const { user, tokenHash } = resolveSessionUser(req);
  if (!user || !tokenHash) {
    res.status(401).json({ error: "Please sign in to continue." });
    return;
  }
  req.authUser = user;
  req.authTokenHash = tokenHash;
  db.prepare("UPDATE users SET last_active_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    user.id
  );
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const { user, tokenHash } = resolveSessionUser(req);
  if (!user || !tokenHash) {
    res.status(401).json({ error: "Administrator sign-in is required." });
    return;
  }
  if (user.role !== "admin") {
    res.status(401).json({ error: "Access denied. Administrator role required." });
    return;
  }
  req.authUser = user;
  req.authTokenHash = tokenHash;
  db.prepare("UPDATE users SET last_active_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    user.id
  );
  next();
}

export function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  let checkCounter = 0;

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || "local";
    const now = Date.now();
    checkCounter += 1;

    if (checkCounter >= 250 || hits.size > 1000) {
      checkCounter = 0;
      for (const [entryKey, timestamps] of hits.entries()) {
        const active = timestamps.filter((ts) => now - ts < windowMs);
        if (active.length === 0) {
          hits.delete(entryKey);
        } else {
          hits.set(entryKey, active);
        }
      }
    }

    const list = (hits.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (list.length >= maxRequests) {
      res.status(429).json({
        error: "Too many requests in a short time. Please wait a moment and try again.",
      });
      return;
    }
    list.push(now);
    hits.set(key, list);
    next();
  };
}

export function getEnvAdminPasscode(): string | null {
  const val = process.env.ADMIN_PASSCODE?.trim();
  return val && val.length >= 4 ? val : null;
}

export function verifyAdminPasscode(submitted: string, expected: string): boolean {
  const normalizedSubmitted = submitted.trim();
  const normalizedExpected = expected.trim();
  if (!normalizedSubmitted || !normalizedExpected) return false;
  const submittedDigest = crypto.createHash("sha256").update(normalizedSubmitted, "utf8").digest();
  const expectedDigest = crypto.createHash("sha256").update(normalizedExpected, "utf8").digest();
  return crypto.timingSafeEqual(submittedDigest, expectedDigest);
}

export function hasClaimedAdmin(): boolean {
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'")
    .get() as { count?: number } | undefined;
  return (row?.count ?? 0) > 0;
}
