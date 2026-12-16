import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { DatabaseSync } from "node:sqlite";

const SCHEMA_SQL = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    password_hash TEXT NOT NULL,
    theme TEXT NOT NULL DEFAULT 'blue-hero' CHECK (theme IN ('blue-hero', 'pink-hero')),
    points INTEGER NOT NULL DEFAULT 0,
    last_read_date TEXT,
    parent_summary_enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_active_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS activity_events (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    event_type TEXT NOT NULL,
    feature_name TEXT NOT NULL,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS reward_ledger (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    points_delta INTEGER NOT NULL,
    submission_hash TEXT,
    suspicious_flag INTEGER NOT NULL DEFAULT 0,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS safety_metrics (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    feature TEXT NOT NULL DEFAULT 'general',
    provider TEXT NOT NULL,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    success INTEGER NOT NULL DEFAULT 1,
    fallback_used INTEGER NOT NULL DEFAULT 0,
    error_category TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS system_logs (
    id TEXT PRIMARY KEY,
    level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error')),
    source TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    admin_user_id TEXT NOT NULL,
    action TEXT NOT NULL,
    target_id TEXT,
    details TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS reward_rules (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS deed_submissions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    deed_text TEXT NOT NULL,
    normalized_hash TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('APPROVED', 'PENDING', 'REJECTED')),
    points_awarded INTEGER NOT NULL DEFAULT 0,
    suggested_points INTEGER NOT NULL DEFAULT 0,
    tier_label TEXT NOT NULL,
    evaluation_reason TEXT NOT NULL,
    encouraging_message TEXT NOT NULL,
    assessment_source TEXT NOT NULL DEFAULT 'KindSprout Smart Evaluator (Text Assessment — Not Independently Verified)',
    reviewed_by_admin_id TEXT,
    reviewed_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_deed_submissions_user_created
    ON deed_submissions (user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_deed_submissions_status_created
    ON deed_submissions (status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_deed_submissions_user_hash
    ON deed_submissions (user_id, normalized_hash);
`;

function ensureSafetyMetricsColumns(database: DatabaseSync): void {
  const columns = database.prepare("PRAGMA table_info(safety_metrics)").all() as Array<{
    name?: string;
  }>;
  const existingNames = new Set(columns.map((c) => c.name));
  if (!existingNames.has("feature")) {
    database.exec("ALTER TABLE safety_metrics ADD COLUMN feature TEXT NOT NULL DEFAULT 'general';");
  }
  if (!existingNames.has("fallback_used")) {
    database.exec("ALTER TABLE safety_metrics ADD COLUMN fallback_used INTEGER NOT NULL DEFAULT 0;");
  }
  if (!existingNames.has("error_category")) {
    database.exec("ALTER TABLE safety_metrics ADD COLUMN error_category TEXT;");
  }
}

function initializeSchemaAndDefaults(database: DatabaseSync): void {
  database.exec(SCHEMA_SQL);
  ensureSafetyMetricsColumns(database);

  const defaultRules: Array<[string, string]> = [
    ["verify_points", "10"],
    ["daily_read_points", "2"],
    ["challenge_points", "10"],
    ["retention_days", "90"],
  ];

  const upsertRuleStmt = database.prepare(`
    INSERT OR IGNORE INTO reward_rules (key, value, updated_at)
    VALUES (?, ?, ?)
  `);

  const nowIso = new Date().toISOString();
  for (const [key, value] of defaultRules) {
    upsertRuleStmt.run(key, value, nowIso);
  }

  // Upgrade legacy 5-point Verify & Earn default to 10 points
  database
    .prepare(
      "UPDATE reward_rules SET value = '10', updated_at = ? WHERE key = 'verify_points' AND value = '5'"
    )
    .run(nowIso);
}

function openWritableDatabase(): DatabaseSync {
  const primaryDir = path.resolve(process.cwd(), "data");
  const primaryPath = path.join(primaryDir, "kindbean.sqlite");

  try {
    if (!fs.existsSync(primaryDir)) {
      fs.mkdirSync(primaryDir, { recursive: true });
    }
    const primaryDb = new DatabaseSync(primaryPath);
    try {
      initializeSchemaAndDefaults(primaryDb);
      return primaryDb;
    } catch (err) {
      try {
        primaryDb.close();
      } catch {
        // Ignore close error
      }
      throw err;
    }
  } catch (primaryErr) {
    const tmpDir = path.join(os.tmpdir(), "kindbean-data");
    const tmpPath = path.join(tmpDir, "kindbean.sqlite");
    console.warn(
      `[KindBean DB] Primary database at "${primaryPath}" is not writable (${
        primaryErr instanceof Error ? primaryErr.message : String(primaryErr)
      }). Falling back to writable path "${tmpPath}".`
    );

    try {
      if (!fs.existsSync(tmpDir)) {
        fs.mkdirSync(tmpDir, { recursive: true });
      }
      if (fs.existsSync(primaryPath) && !fs.existsSync(tmpPath)) {
        try {
          fs.copyFileSync(primaryPath, tmpPath);
        } catch {
          // Ignore copy failure if primary file isn't readable
        }
      }
      const tmpDb = new DatabaseSync(tmpPath);
      initializeSchemaAndDefaults(tmpDb);
      return tmpDb;
    } catch {
      const memoryDb = new DatabaseSync(":memory:");
      initializeSchemaAndDefaults(memoryDb);
      return memoryDb;
    }
  }
}

export const db: DatabaseSync = openWritableDatabase();

export function redactSecrets(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_API_KEY]")
    .replace(/ya29\.[0-9A-Za-z._-]+/g, "[REDACTED_OAUTH_TOKEN]")
    .replace(/sk-[0-9A-Za-z_-]{16,}/g, "[REDACTED_SECRET]")
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, "Bearer [REDACTED_TOKEN]")
    .replace(/(password|passcode|token|secret)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]");
}

export function recordAIMetric(params: {
  category: string;
  feature?: string;
  provider: string;
  latencyMs?: number;
  success?: boolean;
  fallbackUsed?: boolean;
  errorCategory?: string | null;
}): void {
  const category = params.category.slice(0, 48) || "ai_request";
  const feature = (params.feature ?? "general").slice(0, 48) || "general";
  const provider = params.provider.slice(0, 32) || "basic";
  const latencyMs =
    typeof params.latencyMs === "number" && Number.isFinite(params.latencyMs)
      ? Math.max(0, Math.round(params.latencyMs))
      : 0;
  const success = params.success === false ? 0 : 1;
  const fallbackUsed = params.fallbackUsed ? 1 : 0;
  const errorCategory =
    typeof params.errorCategory === "string" && params.errorCategory.trim().length > 0
      ? params.errorCategory.trim().slice(0, 48)
      : null;

  db.prepare(`
    INSERT INTO safety_metrics (id, category, feature, provider, latency_ms, success, fallback_used, error_category, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    category,
    feature,
    provider,
    latencyMs,
    success,
    fallbackUsed,
    errorCategory,
    new Date().toISOString()
  );
}

export function writeSystemLog(
  level: "info" | "warn" | "error",
  source: string,
  rawMessage: string
): void {
  const stmt = db.prepare(`
    INSERT INTO system_logs (id, level, source, message, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  stmt.run(
    crypto.randomUUID(),
    level,
    source.slice(0, 64),
    redactSecrets(rawMessage).slice(0, 500),
    new Date().toISOString()
  );
}

export function writeAuditLog(
  adminUserId: string,
  action: string,
  targetId: string | null,
  details: string
): void {
  const stmt = db.prepare(`
    INSERT INTO audit_logs (id, admin_user_id, action, target_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    crypto.randomUUID(),
    adminUserId,
    action,
    targetId,
    redactSecrets(details).slice(0, 500),
    new Date().toISOString()
  );
}

export function getRewardRuleNumber(key: string, fallback: number): number {
  const row = db
    .prepare("SELECT value FROM reward_rules WHERE key = ?")
    .get(key) as { value?: string } | undefined;
  const parsed = Number(row?.value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function runInTransaction<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback failure if transaction was already closed
    }
    throw err;
  }
}

export function isDbHealthy(): boolean {
  try {
    const row = db.prepare("SELECT 1 AS ok").get() as { ok?: number } | undefined;
    return row?.ok === 1;
  } catch {
    return false;
  }
}
