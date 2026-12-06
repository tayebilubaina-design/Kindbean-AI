export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SheetTabMeta {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheets: SheetTabMeta[];
}

export interface KindBeanStructuredDatasets {
  overviewRows: string[][];
  usersRows: string[][];
  activityRows: string[][];
  rewardsRows: string[][];
  safetyRows: string[][];
  logsRows: string[][];
}

export const STRUCTURED_TAB_NAMES = [
  "Overview",
  "Users",
  "Activity_Events",
  "Rewards_Ledger",
  "Safety_Aggregates",
  "System_Logs",
] as const;

export class GoogleWorkspaceAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function googleFetch<T>(
  url: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; status?: string };
  } & T;

  if (!res.ok) {
    const msg =
      data.error?.message || `Google API request failed (${res.status}).`;
    if (res.status === 401) {
      throw new GoogleWorkspaceAuthError(
        "Your Google session expired. Please click Sign in with Google again.",
        401
      );
    }
    throw new GoogleWorkspaceAuthError(msg, res.status);
  }

  return data;
}

function escapeSheetTitleForA1(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

export async function listDriveSpreadsheets(
  accessToken: string
): Promise<DriveSpreadsheetFile[]> {
  const query = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const fields = encodeURIComponent("files(id,name,modifiedTime,webViewLink)");
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=30`;
  const data = await googleFetch<{ files?: DriveSpreadsheetFile[] }>(url, accessToken);
  return data.files ?? [];
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const fields = encodeURIComponent(
    "spreadsheetId,properties.title,spreadsheetUrl,sheets.properties(sheetId,title,gridProperties)"
  );
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=${fields}`;

  const data = await googleFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(url, accessToken);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || "Untitled Spreadsheet",
    spreadsheetUrl: data.spreadsheetUrl,
    sheets: (data.sheets ?? []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? "Sheet",
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties?.gridProperties?.columnCount ?? 26,
    })),
  };
}

export async function readSheetTabValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const range = encodeURIComponent(`${escapeSheetTitleForA1(sheetTitle)}!A1:Z200`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${range}`;
  const data = await googleFetch<{ values?: string[][] }>(url, accessToken);
  return data.values ?? [];
}

export async function createStructuredKindBeanSpreadsheet(
  accessToken: string,
  title: string
): Promise<SpreadsheetMeta> {
  const url = "https://sheets.googleapis.com/v4/spreadsheets";
  const body = {
    properties: { title: title.trim() || "KindBean Admin Structured Data" },
    sheets: STRUCTURED_TAB_NAMES.map((tabName) => ({
      properties: {
        title: tabName,
        gridProperties: { frozenRowCount: 1 },
      },
    })),
  };

  const created = await googleFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(url, accessToken, {
    method: "POST",
    body: JSON.stringify(body),
  });

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || title,
    spreadsheetUrl: created.spreadsheetUrl,
    sheets: (created.sheets ?? []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? "Sheet",
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties?.gridProperties?.columnCount ?? 26,
    })),
  };
}

export async function syncStructuredDataToSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  datasets: KindBeanStructuredDatasets
): Promise<{ updatedRanges: number; meta: SpreadsheetMeta }> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const existingTitles = new Set(meta.sheets.map((s) => s.title));
  const missingTabs = STRUCTURED_TAB_NAMES.filter((name) => !existingTitles.has(name));

  if (missingTabs.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      accessToken,
      {
        method: "POST",
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({
            addSheet: {
              properties: {
                title,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );
  }

  const rangesToClear = STRUCTURED_TAB_NAMES.map(
    (name) => `${escapeSheetTitleForA1(name)}!A1:Z5000`
  );
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchClear`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({ ranges: rangesToClear }),
    }
  );

  const tabData: Array<{ tab: string; values: string[][] }> = [
    { tab: "Overview", values: datasets.overviewRows },
    { tab: "Users", values: datasets.usersRows },
    { tab: "Activity_Events", values: datasets.activityRows },
    { tab: "Rewards_Ledger", values: datasets.rewardsRows },
    { tab: "Safety_Aggregates", values: datasets.safetyRows },
    { tab: "System_Logs", values: datasets.logsRows },
  ];

  // Use RAW valueInputOption so untrusted text cannot execute as spreadsheet formulas
  const res = await googleFetch<{ totalUpdatedResponses?: number }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({
        valueInputOption: "RAW",
        data: tabData.map((entry) => ({
          range: `${escapeSheetTitleForA1(entry.tab)}!A1`,
          majorDimension: "ROWS",
          values: entry.values,
        })),
      }),
    }
  );

  const refreshedMeta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  return {
    updatedRanges: res.totalUpdatedResponses ?? tabData.length,
    meta: refreshedMeta,
  };
}

export async function clearSheetTab(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<void> {
  const range = encodeURIComponent(`${escapeSheetTitleForA1(sheetTitle)}!A1:Z5000`);
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}:clear`,
    accessToken,
    { method: "POST" }
  );
}
