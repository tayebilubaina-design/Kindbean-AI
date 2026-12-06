import React, { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  LogOut,
  Plus,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { apiRequest } from "../../services/apiClient";
import {
  clearGoogleWorkspaceAccessToken,
  getGoogleWorkspaceAccessToken,
  initGoogleWorkspaceAuth,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
} from "../../services/googleWorkspaceAuth";
import {
  clearSheetTab,
  createStructuredKindBeanSpreadsheet,
  getSpreadsheetMetadata,
  GoogleWorkspaceAuthError,
  listDriveSpreadsheets,
  readSheetTabValues,
  STRUCTURED_TAB_NAMES,
  syncStructuredDataToSpreadsheet,
  type DriveSpreadsheetFile,
  type KindBeanStructuredDatasets,
  type SpreadsheetMeta,
} from "../../services/googleSheetsClient";

interface OverviewApiRes {
  totalUsers: number;
  activeUsers: number;
  totalSessions: number;
  kindscanRequests: number;
  empathybotRequests: number;
  truthcheckRequests: number;
  pointsAwarded: number;
  aiTotalRequests: number;
  aiSuccessCount: number;
  aiFailureCount: number;
  featureBreakdown: Array<{ feature: string; count: number }>;
}

interface UsersApiRes {
  users: Array<{
    id: string;
    username: string;
    display_name: string;
    role: string;
    status: string;
    points: number;
    activity_count: number;
    created_at: string;
    last_active_at: string;
  }>;
}

interface ActivityApiRes {
  events: Array<{
    id: string;
    username: string;
    event_type: string;
    feature_name: string;
    summary: string;
    created_at: string;
  }>;
}

interface RewardsApiRes {
  ledger: Array<{
    id: string;
    username: string;
    action_type: string;
    points_delta: number;
    suspicious_flag: number;
    reason: string;
    created_at: string;
  }>;
}

interface SafetyApiRes {
  counts: Record<string, number>;
}

interface LogsApiRes {
  logs: Array<{
    id: string;
    level: string;
    source: string;
    message: string;
    created_at: string;
  }>;
}

type PendingConfirmation =
  | {
      type: "sync";
      spreadsheetId: string;
      spreadsheetTitle: string;
      datasets: KindBeanStructuredDatasets;
      summaryItems: Array<{ label: string; rows: number }>;
    }
  | {
      type: "clear-tab";
      spreadsheetId: string;
      spreadsheetTitle: string;
      sheetTitle: string;
    };

function sanitizeCell(value: unknown): string {
  const str = String(value ?? "");
  return str.replace(/[\r\n]+/g, " ").slice(0, 500);
}

export function GoogleSheetsSection() {
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [signingIn, setSigningIn] = useState(false);

  const [files, setFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const [newSheetTitle, setNewSheetTitle] = useState(
    `KindBean Admin Data (${new Date().toISOString().slice(0, 10)})`
  );
  const [creatingSheet, setCreatingSheet] = useState(false);

  const [selectedMeta, setSelectedMeta] = useState<SpreadsheetMeta | null>(null);
  const [selectedTab, setSelectedTab] = useState<string>("");
  const [tabValues, setTabValues] = useState<string[][]>([]);
  const [loadingTab, setLoadingTab] = useState(false);

  const [preparingSync, setPreparingSync] = useState(false);
  const [executingAction, setExecutingAction] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleApiError = useCallback((err: unknown, fallback: string) => {
    if (err instanceof GoogleWorkspaceAuthError && err.status === 401) {
      clearGoogleWorkspaceAccessToken();
      setNeedsAuth(true);
    }
    setError(err instanceof Error ? err.message : fallback);
  }, []);

  const loadDriveFiles = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? getGoogleWorkspaceAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      setLoadingFiles(true);
      setError(null);
      try {
        const list = await listDriveSpreadsheets(token);
        setFiles(list);
      } catch (err) {
        handleApiError(err, "Could not list spreadsheets from Google Drive.");
      } finally {
        setLoadingFiles(false);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    const unsub = initGoogleWorkspaceAuth(
      (user, token) => {
        setGoogleUser(user);
        setNeedsAuth(false);
        void loadDriveFiles(token);
      },
      () => {
        setGoogleUser(null);
        setNeedsAuth(true);
      }
    );
    return () => unsub();
  }, [loadDriveFiles]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    setNotice(null);
    try {
      const { user, accessToken } = await signInWithGoogleWorkspace();
      setGoogleUser(user);
      setNeedsAuth(false);
      await loadDriveFiles(accessToken);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Google sign-in was cancelled or could not complete."
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleWorkspace();
    setGoogleUser(null);
    setNeedsAuth(true);
    setFiles([]);
    setSelectedMeta(null);
    setSelectedTab("");
    setTabValues([]);
    setNotice("Disconnected Google Sheets session.");
  };

  const loadTabData = async (spreadsheetId: string, sheetTitle: string) => {
    const token = getGoogleWorkspaceAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setLoadingTab(true);
    setError(null);
    try {
      const rows = await readSheetTabValues(token, spreadsheetId, sheetTitle);
      setSelectedTab(sheetTitle);
      setTabValues(rows);
    } catch (err) {
      handleApiError(err, "Could not read sheet tab data.");
    } finally {
      setLoadingTab(false);
    }
  };

  const handleOpenSpreadsheet = async (spreadsheetId: string) => {
    const token = getGoogleWorkspaceAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setError(null);
    setNotice(null);
    setLoadingTab(true);
    try {
      const meta = await getSpreadsheetMetadata(token, spreadsheetId);
      setSelectedMeta(meta);
      const firstTab = meta.sheets[0]?.title ?? "";
      setSelectedTab(firstTab);
      if (firstTab) {
        const rows = await readSheetTabValues(token, meta.spreadsheetId, firstTab);
        setTabValues(rows);
      } else {
        setTabValues([]);
      }
    } catch (err) {
      handleApiError(err, "Could not load spreadsheet details.");
    } finally {
      setLoadingTab(false);
    }
  };

  const handleCreateSpreadsheet = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getGoogleWorkspaceAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setCreatingSheet(true);
    setError(null);
    setNotice(null);
    try {
      const meta = await createStructuredKindBeanSpreadsheet(token, newSheetTitle);
      setSelectedMeta(meta);
      const firstTab = meta.sheets[0]?.title ?? "";
      setSelectedTab(firstTab);
      setTabValues([]);
      setNotice(
        `Created structured workbook "${meta.title}" with 6 admin tabs (${STRUCTURED_TAB_NAMES.join(", ")}).`
      );
      await loadDriveFiles(token);
    } catch (err) {
      handleApiError(err, "Could not create a new Google Sheet.");
    } finally {
      setCreatingSheet(false);
    }
  };

  const buildStructuredDatasets = async (): Promise<KindBeanStructuredDatasets> => {
    const [overview, usersRes, activityRes, rewardsRes, safetyRes, logsRes] =
      await Promise.all([
        apiRequest<OverviewApiRes>("/api/admin/overview"),
        apiRequest<UsersApiRes>("/api/admin/users"),
        apiRequest<ActivityApiRes>("/api/admin/activity?days=90"),
        apiRequest<RewardsApiRes>("/api/admin/rewards"),
        apiRequest<SafetyApiRes>("/api/admin/safety"),
        apiRequest<LogsApiRes>("/api/admin/logs"),
      ]);

    const syncedAt = new Date().toISOString();

    const overviewRows: string[][] = [
      ["Metric", "Value", "Synced At (UTC)"],
      ["Total Registered Users", String(overview.totalUsers), syncedAt],
      ["Active Users (24h)", String(overview.activeUsers), syncedAt],
      ["Active Sessions", String(overview.totalSessions), syncedAt],
      ["Total Points Awarded", String(overview.pointsAwarded), syncedAt],
      ["Verify & Earn Checks", String(overview.kindscanRequests), syncedAt],
      ["EmpathyBot Requests", String(overview.empathybotRequests), syncedAt],
      ["TruthCheck Requests", String(overview.truthcheckRequests), syncedAt],
      ["AI Total Logged Requests", String(overview.aiTotalRequests), syncedAt],
      ["AI Succeeded", String(overview.aiSuccessCount), syncedAt],
      ["AI Failed", String(overview.aiFailureCount), syncedAt],
    ];
    for (const f of overview.featureBreakdown) {
      overviewRows.push([`Feature Usage: ${sanitizeCell(f.feature)}`, String(f.count), syncedAt]);
    }

    const usersRows: string[][] = [
      [
        "User ID",
        "Username",
        "Display Name",
        "Role",
        "Status",
        "Points",
        "Activity Count",
        "Created At",
        "Last Active At",
      ],
      ...usersRes.users.map((u) => [
        sanitizeCell(u.id),
        sanitizeCell(u.username),
        sanitizeCell(u.display_name),
        sanitizeCell(u.role),
        sanitizeCell(u.status),
        String(u.points),
        String(u.activity_count),
        sanitizeCell(u.created_at),
        sanitizeCell(u.last_active_at),
      ]),
    ];

    const activityRows: string[][] = [
      ["Event ID", "Username", "Event Type", "Feature", "Summary", "Timestamp"],
      ...activityRes.events.map((ev) => [
        sanitizeCell(ev.id),
        sanitizeCell(ev.username),
        sanitizeCell(ev.event_type),
        sanitizeCell(ev.feature_name),
        sanitizeCell(ev.summary),
        sanitizeCell(ev.created_at),
      ]),
    ];

    const rewardsRows: string[][] = [
      ["Ledger ID", "Username", "Action Type", "Points Delta", "Duplicate Flag", "Reason", "Timestamp"],
      ...rewardsRes.ledger.map((rw) => [
        sanitizeCell(rw.id),
        sanitizeCell(rw.username),
        sanitizeCell(rw.action_type),
        String(rw.points_delta),
        rw.suspicious_flag ? "Flagged Duplicate" : "Normal",
        sanitizeCell(rw.reason),
        sanitizeCell(rw.created_at),
      ]),
    ];

    const safetyRows: string[][] = [
      ["Safety Category", "Aggregate Count", "Synced At (UTC)"],
      ...Object.entries(safetyRes.counts).map(([cat, count]) => [
        sanitizeCell(cat),
        String(count),
        syncedAt,
      ]),
    ];

    const logsRows: string[][] = [
      ["Log ID", "Level", "Source", "Redacted Message", "Timestamp"],
      ...logsRes.logs.map((l) => [
        sanitizeCell(l.id),
        sanitizeCell(l.level),
        sanitizeCell(l.source),
        sanitizeCell(l.message),
        sanitizeCell(l.created_at),
      ]),
    ];

    return {
      overviewRows,
      usersRows,
      activityRows,
      rewardsRows,
      safetyRows,
      logsRows,
    };
  };

  const requestSyncConfirmation = async () => {
    if (!selectedMeta) return;
    if (!getGoogleWorkspaceAccessToken()) {
      setNeedsAuth(true);
      return;
    }
    setPreparingSync(true);
    setError(null);
    try {
      const datasets = await buildStructuredDatasets();
      setPendingConfirm({
        type: "sync",
        spreadsheetId: selectedMeta.spreadsheetId,
        spreadsheetTitle: selectedMeta.title,
        datasets,
        summaryItems: [
          { label: "Overview", rows: datasets.overviewRows.length - 1 },
          { label: "Users", rows: datasets.usersRows.length - 1 },
          { label: "Activity_Events", rows: datasets.activityRows.length - 1 },
          { label: "Rewards_Ledger", rows: datasets.rewardsRows.length - 1 },
          { label: "Safety_Aggregates", rows: datasets.safetyRows.length - 1 },
          { label: "System_Logs", rows: datasets.logsRows.length - 1 },
        ],
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not gather KindBean admin records for sync."
      );
    } finally {
      setPreparingSync(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    const token = getGoogleWorkspaceAccessToken();
    if (!token) {
      setPendingConfirm(null);
      setNeedsAuth(true);
      return;
    }

    setExecutingAction(true);
    setError(null);
    setNotice(null);

    try {
      if (pendingConfirm.type === "sync") {
        const res = await syncStructuredDataToSpreadsheet(
          token,
          pendingConfirm.spreadsheetId,
          pendingConfirm.datasets
        );
        setSelectedMeta(res.meta);
        const activeTab = selectedTab || res.meta.sheets[0]?.title || "Overview";
        setSelectedTab(activeTab);
        const refreshedRows = await readSheetTabValues(
          token,
          res.meta.spreadsheetId,
          activeTab
        );
        setTabValues(refreshedRows);
        setNotice(
          `Synced 6 structured admin tabs into "${res.meta.title}" (${res.updatedRanges} ranges updated).`
        );
      } else if (pendingConfirm.type === "clear-tab") {
        await clearSheetTab(
          token,
          pendingConfirm.spreadsheetId,
          pendingConfirm.sheetTitle
        );
        setTabValues([]);
        setNotice(
          `Cleared all cells in tab "${pendingConfirm.sheetTitle}" of "${pendingConfirm.spreadsheetTitle}".`
        );
      }
      setPendingConfirm(null);
    } catch (err) {
      setPendingConfirm(null);
      handleApiError(err, "Google Sheets update failed.");
    } finally {
      setExecutingAction(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Admin-only Google Connection Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Admin Google Sheets Organizer
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Admin-only workspace sync. Organizes privacy-safe platform analytics, user counts,
                activity events, reward ledgers, safety totals, and redacted logs into structured
                Google Sheets tabs. Private student chats are never exported.
              </p>
            </div>
          </div>

          {needsAuth ? (
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void handleGoogleSignIn()}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: "block" }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {signingIn ? "Connecting..." : "Sign in with Google"}
                </span>
              </div>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-right text-xs">
                <div className="font-semibold text-slate-900">
                  {googleUser?.displayName || "Connected Google Account"}
                </div>
                <div className="text-slate-500">{googleUser?.email}</div>
              </div>
              <button
                type="button"
                onClick={() => void handleGoogleSignOut()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Disconnect
              </button>
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {!needsAuth && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Create or Pick a Spreadsheet */}
          <div className="space-y-4 lg:col-span-4">
            <form
              onSubmit={(e) => void handleCreateSpreadsheet(e)}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
            >
              <h3 className="font-display text-sm font-bold text-slate-900">
                Create Structured Workbook
              </h3>
              <p className="text-xs text-slate-600">
                Creates a new Google Sheet pre-formatted with 6 structured KindBean Admin tabs.
              </p>
              <input
                type="text"
                required
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={creatingSheet}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B1324] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                {creatingSheet ? "Creating..." : "New KindBean Sheet"}
              </button>
            </form>

            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Your Drive Spreadsheets
                </h3>
                <button
                  type="button"
                  onClick={() => void loadDriveFiles()}
                  disabled={loadingFiles}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles ? "animate-spin" : ""}`} />
                  Refresh
                </button>
              </div>

              {loadingFiles ? (
                <p className="mt-3 text-xs text-slate-500">Loading Google Drive spreadsheets...</p>
              ) : files.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  No spreadsheets found yet. Create one above to get started.
                </p>
              ) : (
                <ul className="mt-3 max-h-80 space-y-1.5 overflow-y-auto">
                  {files.map((f) => {
                    const active = selectedMeta?.spreadsheetId === f.id;
                    return (
                      <li key={f.id}>
                        <button
                          type="button"
                          onClick={() => void handleOpenSpreadsheet(f.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                            active
                              ? "border-sky-500 bg-sky-50 text-sky-950 font-semibold"
                              : "border-slate-200 bg-slate-50/50 text-slate-800 hover:bg-slate-100"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                            <span className="truncate">{f.name}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Right: Selected Sheet Controls, Tab Preview & Sync */}
          <div className="lg:col-span-8">
            {!selectedMeta ? (
              <div className="flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <FileSpreadsheet className="h-9 w-9 text-slate-400" />
                <h3 className="mt-3 font-display text-sm font-bold text-slate-900">
                  Select or Create a Google Sheet
                </h3>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-600">
                  Pick any spreadsheet from your Drive list or create a new KindBean Admin
                  Workbook. You can inspect its tabs and sync all structured KindBean tables with a
                  single confirmation step.
                </p>
              </div>
            ) : (
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {selectedMeta.title}
                    </h3>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                      ID: {selectedMeta.spreadsheetId}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedMeta.spreadsheetUrl && (
                      <a
                        href={selectedMeta.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Open in Sheets
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={preparingSync}
                      onClick={() => void requestSyncConfirmation()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1324] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      <UploadCloud className="h-3.5 w-3.5" />
                      {preparingSync ? "Preparing..." : "Sync Structured Admin Data"}
                    </button>
                  </div>
                </div>

                {/* Discovered Tabs (never hardcoded) */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {selectedMeta.sheets.map((tab) => (
                      <button
                        key={tab.sheetId}
                        type="button"
                        onClick={() =>
                          void loadTabData(selectedMeta.spreadsheetId, tab.title)
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          selectedTab === tab.title
                            ? "border-[#0B1324] bg-[#0B1324] text-white"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {tab.title}
                      </button>
                    ))}
                  </div>

                  {selectedTab && (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({
                          type: "clear-tab",
                          spreadsheetId: selectedMeta.spreadsheetId,
                          spreadsheetTitle: selectedMeta.title,
                          sheetTitle: selectedTab,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear Tab
                    </button>
                  )}
                </div>

                {/* Tab Data Table */}
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  {loadingTab ? (
                    <p className="p-6 text-center text-xs text-slate-500">
                      Reading cells from &ldquo;{selectedTab}&rdquo;...
                    </p>
                  ) : tabValues.length === 0 ? (
                    <p className="p-6 text-center text-xs text-slate-500">
                      This tab is currently empty. Click &ldquo;Sync Structured Admin Data&rdquo; to
                      organize KindBean records into structured tables.
                    </p>
                  ) : (
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                          {tabValues[0].map((header, idx) => (
                            <th key={idx} className="px-3 py-2 font-semibold whitespace-nowrap">
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {tabValues.slice(1).map((row, rIdx) => (
                          <tr key={rIdx}>
                            {tabValues[0].map((_, cIdx) => (
                              <td
                                key={cIdx}
                                className="max-w-xs truncate px-3 py-2 text-slate-700"
                              >
                                {row[cIdx] ?? ""}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Modal before Any Mutating / Destructive Sheets Operation */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 px-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  {pendingConfirm.type === "sync"
                    ? "Overwrite & Sync Google Sheet Tabs?"
                    : `Clear "${pendingConfirm.sheetTitle}" Tab?`}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {pendingConfirm.type === "sync"
                    ? `This will update "${pendingConfirm.spreadsheetTitle}" by creating any missing structured tabs and replacing existing rows in these 6 tabs:`
                    : `This will permanently clear all cell values in tab "${pendingConfirm.sheetTitle}" inside "${pendingConfirm.spreadsheetTitle}". This action cannot be undone.`}
                </p>
              </div>
            </div>

            {pendingConfirm.type === "sync" && (
              <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs">
                {pendingConfirm.summaryItems.map((item) => (
                  <li key={item.label} className="flex items-center justify-between py-2">
                    <span className="font-mono font-semibold text-slate-800">{item.label}</span>
                    <span className="text-slate-600 tabular-nums">{item.rows} rows</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={executingAction}
                onClick={() => setPendingConfirm(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={executingAction}
                onClick={() => void executeConfirmedAction()}
                className={`rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
                  pendingConfirm.type === "clear-tab"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-[#0B1324] hover:bg-slate-800"
                }`}
              >
                {executingAction
                  ? "Updating..."
                  : pendingConfirm.type === "clear-tab"
                  ? "Confirm Clear Tab"
                  : "Confirm Sync to Sheet"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
