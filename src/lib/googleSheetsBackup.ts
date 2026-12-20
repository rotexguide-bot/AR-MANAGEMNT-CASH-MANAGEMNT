import {
  ArRecord,
  AuditLog,
  CollectionLog,
  DailyCashSheet,
  DailySheetRow,
  FollowupLog,
} from '../types';
import {
  computeDayTotals,
  computeMonthlySummaries,
  deriveArFromDaySheets,
  formatDisplayDate,
} from './format';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';

export interface LinkedSpreadsheetInfo {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  isNew: boolean;
}

export class GoogleApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function sanitizeSheetText(val: unknown): string {
  const s = String(val ?? '');
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

export function extractSpreadsheetIdFromUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

async function googleFetchJson<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new GoogleApiError(
      'Your Google session expired. Please sign in with Google again to continue syncing.',
      401
    );
  }
  if (!res.ok) {
    let msg = `Google API error (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) msg = String(errBody.error.message);
    } catch {
      // Keep default message
    }
    throw new GoogleApiError(msg, res.status);
  }
  if (res.status === 204) return {} as T;
  return (await res.json()) as T;
}

interface SpreadsheetMeta {
  spreadsheetId: string;
  spreadsheetUrl: string;
  properties?: { title?: string };
  sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
}

const DAY_HEADERS = [
  'S.No.',
  'Particulars / Description',
  'Voucher No.',
  'Category / Type',
  'Cash In (₹)',
  'Cash Out (₹)',
  'PhonePe (₹)',
  'Debtors (₹)',
  'PENDING (₹)',
  'Status / Action',
  'Mobile / WhatsApp',
  'Remarks & Notes',
];

const MONTH_HEADERS = [
  'Date',
  'Opening Cash (₹)',
  'Cash In (₹)',
  'Cash Out (₹)',
  'Net Cash Balance (₹)',
  'PhonePe (₹)',
  'Debtors (₹)',
  'Pending (₹)',
  'Total Digital & Recoverable (₹)',
  'Entries',
];

const AR_HEADERS = [
  'AR_ID',
  'Source_Date',
  'Row_ID',
  'Party_Name',
  'Voucher_No',
  'Type',
  'Bill_Date',
  'Due_Date',
  'Original_Amount',
  'Paid_Amount',
  'Balance_Due',
  'Status',
  'Phone',
  'Next_Followup_Date',
  'Notes',
  'Updated_At',
];

const FOLLOWUP_HEADERS = [
  'Log_ID',
  'Invoice_ID',
  'Party_Name',
  'Date',
  'Action_Type',
  'Remark',
  'Next_Date',
  'Logged_By',
];

const AUDIT_HEADERS = [
  'Log_ID',
  'Timestamp',
  'User_Name',
  'Role',
  'Action',
  'Target_Module',
  'Details',
];

const COLLECTION_HEADERS = [
  'Collection_ID',
  'AR_ID',
  'Party_Name',
  'Voucher_No',
  'Type',
  'Original_Sheet_Date',
  'Collection_Date',
  'Amount_INR',
  'Payment_Mode',
  'Status_After',
  'Balance_After',
  'Notes',
  'Recorded_By',
  'Created_At',
];

function buildSpreadsheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}

/**
 * Finds an existing app-created backup spreadsheet under the signed-in Google account,
 * or creates a brand-new formatted spreadsheet if none exists yet.
 */
export async function findOrCreateBackupSpreadsheet(
  accessToken: string,
  businessName: string,
  existingId?: string,
  forceCreate = false
): Promise<LinkedSpreadsheetInfo> {
  const brand = (businessName || 'BHAGWATI TILES').trim().toUpperCase();
  const targetTitle = `${brand} — AR & Cash Backup`;

  if (!forceCreate && existingId) {
    try {
      const meta = await googleFetchJson<SpreadsheetMeta>(
        `${SHEETS_API}/${existingId}?fields=spreadsheetId,spreadsheetUrl,properties.title`,
        accessToken
      );
      return {
        spreadsheetId: meta.spreadsheetId,
        title: meta.properties?.title || targetTitle,
        spreadsheetUrl: meta.spreadsheetUrl || buildSpreadsheetUrl(meta.spreadsheetId),
        isNew: false,
      };
    } catch (err) {
      if (err instanceof GoogleApiError && err.status === 401) throw err;
      // Fall through to search/create if file was removed or inaccessible
    }
  }

  if (!forceCreate) {
    const q = encodeURIComponent(
      `name = '${targetTitle.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`
    );
    const searchRes = await googleFetchJson<{
      files?: Array<{ id: string; name: string; webViewLink?: string }>;
    }>(`${DRIVE_API}?q=${q}&fields=files(id,name,webViewLink)&pageSize=5`, accessToken);

    if (searchRes.files && searchRes.files.length > 0) {
      const hit = searchRes.files[0];
      return {
        spreadsheetId: hit.id,
        title: hit.name,
        spreadsheetUrl: hit.webViewLink || buildSpreadsheetUrl(hit.id),
        isNew: false,
      };
    }
  }

  const createTitle = forceCreate
    ? `${brand} — AR & Cash Backup (${new Date().toISOString().slice(0, 10)})`
    : targetTitle;

  const created = await googleFetchJson<SpreadsheetMeta>(SHEETS_API, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: createTitle },
      sheets: [
        { properties: { title: 'AR_Pending_Master' } },
        { properties: { title: 'Collection_Logs' } },
        { properties: { title: 'Followup_Logs' } },
        { properties: { title: 'Audit_Logs' } },
      ],
    }),
  });

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || createTitle,
    spreadsheetUrl: created.spreadsheetUrl || buildSpreadsheetUrl(created.spreadsheetId),
    isNew: true,
  };
}

export async function verifyExistingSpreadsheet(
  accessToken: string,
  spreadsheetId: string
): Promise<LinkedSpreadsheetInfo> {
  const meta = await googleFetchJson<SpreadsheetMeta>(
    `${SHEETS_API}/${spreadsheetId}?fields=spreadsheetId,spreadsheetUrl,properties.title`,
    accessToken
  );
  return {
    spreadsheetId: meta.spreadsheetId,
    title: meta.properties?.title || 'Connected Google Sheet',
    spreadsheetUrl: meta.spreadsheetUrl || buildSpreadsheetUrl(meta.spreadsheetId),
    isNew: false,
  };
}

function buildDayTabMatrix(businessName: string, sheet: DailyCashSheet): (string | number)[][] {
  const totals = computeDayTotals(sheet);
  const displayDate = formatDisplayDate(sheet.date);

  const rows: (string | number)[][] = [
    [businessName.toUpperCase()],
    [`DAILY CASH MANAGEMENT & RECEIVABLES REGISTER | DATE: ${displayDate}`],
    [
      'CASH IN TODAY',
      '',
      '',
      'CASH OUT TODAY',
      '',
      '',
      'NET CASH BALANCE',
      '',
      '',
      'PHONEPE RECEIVED',
      '',
      '',
    ],
    [
      totals.cashIn,
      '',
      '',
      totals.cashOut,
      '',
      '',
      totals.netCash,
      '',
      '',
      totals.phonePe,
      '',
      '',
    ],
    DAY_HEADERS,
  ];

  sheet.rows.forEach((r, idx) => {
    rows.push([
      idx + 1,
      sanitizeSheetText(r.particulars),
      sanitizeSheetText(r.voucherNo),
      sanitizeSheetText(r.category),
      Number(r.cashIn || 0) || '',
      Number(r.cashOut || 0) || '',
      Number(r.phonePe || 0) || '',
      Number(r.debtors || 0) || '',
      Number(r.pending || 0) || '',
      sanitizeSheetText(r.statusAction),
      sanitizeSheetText(r.mobileNo || ''),
      sanitizeSheetText(r.remarks),
    ]);
  });

  rows.push([
    '',
    'TOTAL',
    '',
    '',
    totals.cashIn,
    totals.cashOut,
    totals.phonePe,
    totals.debtors,
    totals.pending,
    '',
    '',
    '',
  ]);
  rows.push([]);
  rows.push([
    '',
    'CLOSING NET CASH IN HAND',
    '',
    '',
    totals.netCash,
    '',
    'TOTAL DIGITAL & RECOVERABLE',
    '',
    totals.totalDigitalRecoverable,
    '',
    '',
    '',
  ]);

  return rows;
}

function buildMonthTabMatrix(
  businessName: string,
  monthKey: string,
  daySheets: DailyCashSheet[]
): (string | number)[][] {
  const summaries = computeMonthlySummaries(daySheets);
  const target = summaries.find((m) => m.monthKey === monthKey);
  const matrix: (string | number)[][] = [
    [`${businessName.toUpperCase()} — MONTHLY SUMMARY (${monthKey})`],
    MONTH_HEADERS,
  ];
  if (target) {
    for (const d of target.days) {
      matrix.push([
        d.date,
        d.openingCash,
        d.cashIn,
        d.cashOut,
        d.netCash,
        d.phonePe,
        d.debtors,
        d.pending,
        d.totalDigitalRecoverable,
        d.rowCount,
      ]);
    }
    matrix.push([
      'MONTH TOTAL',
      '',
      target.cashIn,
      target.cashOut,
      target.netCash,
      target.phonePe,
      target.debtors,
      target.pending,
      target.totalDigitalRecoverable,
      target.rowCount,
    ]);
  }
  return matrix;
}

function buildArTabMatrix(arRecords: ArRecord[]): (string | number)[][] {
  const matrix: (string | number)[][] = [AR_HEADERS];
  for (const r of arRecords) {
    matrix.push([
      sanitizeSheetText(r.arId),
      r.sourceDate,
      sanitizeSheetText(r.rowId),
      sanitizeSheetText(r.partyName),
      sanitizeSheetText(r.voucherNo),
      r.type,
      r.billDate,
      r.dueDate,
      Number(r.originalAmount || 0),
      Number(r.paidAmount || 0),
      Number(r.balanceDue || 0),
      r.status,
      sanitizeSheetText(r.phone || ''),
      r.nextFollowupDate || '',
      sanitizeSheetText(r.notes || ''),
      r.updatedAt || '',
    ]);
  }
  return matrix;
}

function buildFollowupTabMatrix(followups: FollowupLog[]): (string | number)[][] {
  return [
    FOLLOWUP_HEADERS,
    ...followups.map((f) => [
      sanitizeSheetText(f.logId),
      sanitizeSheetText(f.invoiceId),
      sanitizeSheetText(f.partyName),
      f.date,
      f.actionType,
      sanitizeSheetText(f.remark),
      f.nextDate || '',
      sanitizeSheetText(f.loggedBy),
    ]),
  ];
}

function buildAuditTabMatrix(auditLogs: AuditLog[]): (string | number)[][] {
  return [
    AUDIT_HEADERS,
    ...auditLogs.map((l) => [
      sanitizeSheetText(l.logId),
      l.timestamp,
      sanitizeSheetText(l.userName),
      String(l.role),
      l.action,
      sanitizeSheetText(l.targetModule),
      sanitizeSheetText(l.details),
    ]),
  ];
}

function buildCollectionTabMatrix(collections: CollectionLog[]): (string | number)[][] {
  return [
    COLLECTION_HEADERS,
    ...collections.map((c) => [
      sanitizeSheetText(c.collectionId),
      sanitizeSheetText(c.arId),
      sanitizeSheetText(c.partyName),
      sanitizeSheetText(c.voucherNo),
      c.type,
      c.sourceDate,
      c.collectionDate,
      Number(c.amount || 0),
      c.paymentMode,
      c.statusAfter,
      Number(c.balanceAfter || 0),
      sanitizeSheetText(c.notes),
      sanitizeSheetText(c.recordedBy),
      c.createdAt,
    ]),
  ];
}

async function ensureTabsExist(
  accessToken: string,
  spreadsheetId: string,
  requiredTitles: string[]
): Promise<{ sheetIdMap: Map<string, number>; createdTitles: string[] }> {
  const meta = await googleFetchJson<SpreadsheetMeta>(
    `${SHEETS_API}/${spreadsheetId}?fields=sheets.properties(sheetId,title)`,
    accessToken
  );

  const sheetIdMap = new Map<string, number>();
  for (const s of meta.sheets || []) {
    if (s.properties?.title && typeof s.properties.sheetId === 'number') {
      sheetIdMap.set(s.properties.title, s.properties.sheetId);
    }
  }

  const missing = requiredTitles.filter((t) => !sheetIdMap.has(t));
  if (missing.length > 0) {
    const res = await googleFetchJson<{
      replies?: Array<{ addSheet?: { properties?: { sheetId?: number; title?: string } } }>;
    }>(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: { properties: { title } },
        })),
      }),
    });
    for (const rep of res.replies || []) {
      const p = rep.addSheet?.properties;
      if (p?.title && typeof p.sheetId === 'number') {
        sheetIdMap.set(p.title, p.sheetId);
      }
    }
  }

  return { sheetIdMap, createdTitles: missing };
}

async function applyTabFormatting(
  accessToken: string,
  spreadsheetId: string,
  sheetIdMap: Map<string, number>,
  tabTitles: string[]
): Promise<void> {
  const requests: Record<string, unknown>[] = [];
  for (const title of tabTitles) {
    const sheetId = sheetIdMap.get(title);
    if (sheetId === undefined) continue;

    if (title.startsWith('DAY_')) {
      requests.push(
        {
          mergeCells: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 12 },
            mergeType: 'MERGE_ALL',
          },
        },
        {
          mergeCells: {
            range: { sheetId, startRowIndex: 1, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: 12 },
            mergeType: 'MERGE_ALL',
          },
        },
        {
          repeatCell: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 12 },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.043, green: 0.098, blue: 0.173 },
                horizontalAlignment: 'CENTER',
                textFormat: { bold: true, fontSize: 13, foregroundColor: { red: 1, green: 1, blue: 1 } },
              },
            },
            fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment)',
          },
        },
        {
          repeatCell: {
            range: { sheetId, startRowIndex: 4, endRowIndex: 5, startColumnIndex: 0, endColumnIndex: 12 },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.059, green: 0.09, blue: 0.165 },
                textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
              },
            },
            fields: 'userEnteredFormat(backgroundColor,textFormat)',
          },
        },
        {
          updateSheetProperties: {
            properties: { sheetId, gridProperties: { frozenRowCount: 5 } },
            fields: 'gridProperties.frozenRowCount',
          },
        }
      );
    } else if (title.startsWith('MONTH_')) {
      requests.push(
        {
          mergeCells: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 10 },
            mergeType: 'MERGE_ALL',
          },
        },
        {
          repeatCell: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: 10 },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.059, green: 0.09, blue: 0.165 },
                textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
              },
            },
            fields: 'userEnteredFormat(backgroundColor,textFormat)',
          },
        }
      );
    } else {
      const colCount =
        title === 'AR_Pending_Master'
          ? 16
          : title === 'Collection_Logs'
          ? 14
          : title === 'Followup_Logs'
          ? 8
          : 7;
      requests.push({
        repeatCell: {
          range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: colCount },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.059, green: 0.09, blue: 0.165 },
              textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat)',
        },
      });
    }
  }

  if (requests.length > 0) {
    try {
      await googleFetchJson(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, accessToken, {
        method: 'POST',
        body: JSON.stringify({ requests }),
      });
    } catch {
      // Non-fatal: values are already synced cleanly
    }
  }
}

async function clearTabRanges(
  accessToken: string,
  spreadsheetId: string,
  ranges: string[]
): Promise<void> {
  if (ranges.length === 0) return;
  await googleFetchJson(`${SHEETS_API}/${spreadsheetId}/values:batchClear`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ ranges }),
  });
}

async function writeTabValues(
  accessToken: string,
  spreadsheetId: string,
  data: Array<{ range: string; values: (string | number)[][] }>
): Promise<void> {
  if (data.length === 0) return;
  await googleFetchJson(`${SHEETS_API}/${spreadsheetId}/values:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data,
    }),
  });
}

/**
 * Syncs a single Daily Cash Sheet + its Month summary + AR Pending Master.
 */
export async function syncDayToGoogleSheetBackup(
  accessToken: string,
  spreadsheetId: string,
  businessName: string,
  sheet: DailyCashSheet,
  allDaySheets: DailyCashSheet[],
  arRecords: ArRecord[]
): Promise<{ syncedAt: string }> {
  const dayTab = `DAY_${sheet.date}`;
  const monthKey = sheet.date.slice(0, 7);
  const monthTab = `MONTH_${monthKey}`;
  const arTab = 'AR_Pending_Master';

  const { sheetIdMap, createdTitles } = await ensureTabsExist(accessToken, spreadsheetId, [
    dayTab,
    monthTab,
    arTab,
  ]);

  await clearTabRanges(accessToken, spreadsheetId, [
    `${dayTab}!A1:L500`,
    `${monthTab}!A1:J100`,
    `${arTab}!A1:P1000`,
  ]);

  await writeTabValues(accessToken, spreadsheetId, [
    { range: `${dayTab}!A1`, values: buildDayTabMatrix(businessName, sheet) },
    { range: `${monthTab}!A1`, values: buildMonthTabMatrix(businessName, monthKey, allDaySheets) },
    { range: `${arTab}!A1`, values: buildArTabMatrix(arRecords) },
  ]);

  if (createdTitles.length > 0) {
    await applyTabFormatting(accessToken, spreadsheetId, sheetIdMap, createdTitles);
  }

  return { syncedAt: new Date().toISOString() };
}

/**
 * Syncs Followup_Logs and AR_Pending_Master only (fast incremental backup).
 */
export async function syncFollowupsAndArToBackup(
  accessToken: string,
  spreadsheetId: string,
  arRecords: ArRecord[],
  followups: FollowupLog[]
): Promise<{ syncedAt: string }> {
  const { sheetIdMap, createdTitles } = await ensureTabsExist(accessToken, spreadsheetId, [
    'AR_Pending_Master',
    'Followup_Logs',
  ]);
  await clearTabRanges(accessToken, spreadsheetId, [
    'AR_Pending_Master!A1:P1000',
    'Followup_Logs!A1:H1000',
  ]);
  await writeTabValues(accessToken, spreadsheetId, [
    { range: 'AR_Pending_Master!A1', values: buildArTabMatrix(arRecords) },
    { range: 'Followup_Logs!A1', values: buildFollowupTabMatrix(followups) },
  ]);
  if (createdTitles.length > 0) {
    await applyTabFormatting(accessToken, spreadsheetId, sheetIdMap, createdTitles);
  }
  return { syncedAt: new Date().toISOString() };
}

/**
 * Syncs Collection_Logs, AR_Pending_Master, and optionally the modified source & recovery day sheets.
 */
export async function syncRecoveryToGoogleSheetBackup(
  accessToken: string,
  spreadsheetId: string,
  businessName: string,
  payload: {
    recoverySheet: DailyCashSheet;
    sourceSheet?: DailyCashSheet;
    allDaySheets: DailyCashSheet[];
    arRecords: ArRecord[];
    collectionLogs: CollectionLog[];
  }
): Promise<{ syncedAt: string }> {
  const sheetsToWrite: DailyCashSheet[] = [payload.recoverySheet];
  if (payload.sourceSheet && payload.sourceSheet.date !== payload.recoverySheet.date) {
    sheetsToWrite.push(payload.sourceSheet);
  }
  const monthKeys = Array.from(new Set(sheetsToWrite.map((s) => s.date.slice(0, 7))));
  const dayTabs = sheetsToWrite.map((s) => `DAY_${s.date}`);
  const monthTabs = monthKeys.map((m) => `MONTH_${m}`);
  const allTitles = [...dayTabs, ...monthTabs, 'AR_Pending_Master', 'Collection_Logs'];

  const { sheetIdMap, createdTitles } = await ensureTabsExist(accessToken, spreadsheetId, allTitles);

  await clearTabRanges(accessToken, spreadsheetId, [
    ...dayTabs.map((t) => `${t}!A1:L500`),
    ...monthTabs.map((t) => `${t}!A1:J100`),
    'AR_Pending_Master!A1:P1000',
    'Collection_Logs!A1:N1000',
  ]);

  await writeTabValues(accessToken, spreadsheetId, [
    ...sheetsToWrite.map((s) => ({
      range: `DAY_${s.date}!A1`,
      values: buildDayTabMatrix(businessName, s),
    })),
    ...monthKeys.map((m) => ({
      range: `MONTH_${m}!A1`,
      values: buildMonthTabMatrix(businessName, m, payload.allDaySheets),
    })),
    { range: 'AR_Pending_Master!A1', values: buildArTabMatrix(payload.arRecords) },
    { range: 'Collection_Logs!A1', values: buildCollectionTabMatrix(payload.collectionLogs) },
  ]);

  if (createdTitles.length > 0) {
    await applyTabFormatting(accessToken, spreadsheetId, sheetIdMap, createdTitles);
  }
  return { syncedAt: new Date().toISOString() };
}

/**
 * Full Backup Push: Writes every DAY_*, MONTH_*, AR_Pending_Master, Collection_Logs, Followup_Logs, and Audit_Logs tab.
 */
export async function syncAllToGoogleSheetBackup(
  accessToken: string,
  spreadsheetId: string,
  businessName: string,
  payload: {
    daySheets: DailyCashSheet[];
    arRecords: ArRecord[];
    followups: FollowupLog[];
    collectionLogs?: CollectionLog[];
    auditLogs: AuditLog[];
  }
): Promise<{ syncedAt: string; tabCount: number }> {
  const months = Array.from(new Set(payload.daySheets.map((d) => d.date.slice(0, 7))));
  const dayTabs = payload.daySheets.map((d) => `DAY_${d.date}`);
  const monthTabs = months.map((m) => `MONTH_${m}`);
  const allTitles = [
    ...dayTabs,
    ...monthTabs,
    'AR_Pending_Master',
    'Collection_Logs',
    'Followup_Logs',
    'Audit_Logs',
  ];

  const { sheetIdMap, createdTitles } = await ensureTabsExist(accessToken, spreadsheetId, allTitles);

  const clearRanges = [
    ...dayTabs.map((t) => `${t}!A1:L500`),
    ...monthTabs.map((t) => `${t}!A1:J100`),
    'AR_Pending_Master!A1:P1000',
    'Collection_Logs!A1:N1000',
    'Followup_Logs!A1:H1000',
    'Audit_Logs!A1:G1000',
  ];
  await clearTabRanges(accessToken, spreadsheetId, clearRanges);

  const data: Array<{ range: string; values: (string | number)[][] }> = [
    ...payload.daySheets.map((sheet) => ({
      range: `DAY_${sheet.date}!A1`,
      values: buildDayTabMatrix(businessName, sheet),
    })),
    ...months.map((m) => ({
      range: `MONTH_${m}!A1`,
      values: buildMonthTabMatrix(businessName, m, payload.daySheets),
    })),
    { range: 'AR_Pending_Master!A1', values: buildArTabMatrix(payload.arRecords) },
    { range: 'Collection_Logs!A1', values: buildCollectionTabMatrix(payload.collectionLogs || []) },
    { range: 'Followup_Logs!A1', values: buildFollowupTabMatrix(payload.followups) },
    { range: 'Audit_Logs!A1', values: buildAuditTabMatrix(payload.auditLogs) },
  ];
  await writeTabValues(accessToken, spreadsheetId, data);

  if (createdTitles.length > 0) {
    await applyTabFormatting(accessToken, spreadsheetId, sheetIdMap, createdTitles);
  }

  return { syncedAt: new Date().toISOString(), tabCount: allTitles.length };
}

/**
 * Deletes specific tabs (e.g., when owner deletes a day/month in Danger Zone).
 */
export async function deleteBackupTabs(
  accessToken: string,
  spreadsheetId: string,
  tabTitles: string[]
): Promise<void> {
  const meta = await googleFetchJson<SpreadsheetMeta>(
    `${SHEETS_API}/${spreadsheetId}?fields=sheets.properties(sheetId,title)`,
    accessToken
  );
  const existing = meta.sheets || [];
  const deleteRequests: Record<string, unknown>[] = [];
  for (const title of tabTitles) {
    const found = existing.find((s) => s.properties?.title === title);
    if (found && typeof found.properties?.sheetId === 'number' && existing.length - deleteRequests.length > 1) {
      deleteRequests.push({ deleteSheet: { sheetId: found.properties.sheetId } });
    }
  }
  if (deleteRequests.length > 0) {
    await googleFetchJson(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({ requests: deleteRequests }),
    });
  }
}

/**
 * Restores complete app data directly from the connected Google Sheet backup.
 */
export async function restoreFromGoogleSheetBackup(
  accessToken: string,
  spreadsheetId: string
): Promise<{
  daySheets: DailyCashSheet[];
  arRecords: ArRecord[];
  followups: FollowupLog[];
  collectionLogs: CollectionLog[];
  auditLogs: AuditLog[];
  restoredAt: string;
}> {
  const meta = await googleFetchJson<SpreadsheetMeta>(
    `${SHEETS_API}/${spreadsheetId}?fields=sheets.properties(title)`,
    accessToken
  );
  const titles = (meta.sheets || [])
    .map((s) => s.properties?.title || '')
    .filter(Boolean);

  const dayTabs = titles.filter((t) => /^DAY_\d{4}-\d{2}-\d{2}$/.test(t));
  const hasAr = titles.includes('AR_Pending_Master');
  const hasCol = titles.includes('Collection_Logs');
  const hasFlw = titles.includes('Followup_Logs');
  const hasAud = titles.includes('Audit_Logs');

  const ranges: string[] = [...dayTabs.map((t) => `${t}!A1:L500`)];
  if (hasAr) ranges.push('AR_Pending_Master!A1:P1000');
  if (hasCol) ranges.push('Collection_Logs!A1:N1000');
  if (hasFlw) ranges.push('Followup_Logs!A1:H1000');
  if (hasAud) ranges.push('Audit_Logs!A1:G1000');

  if (ranges.length === 0) {
    return {
      daySheets: [],
      arRecords: [],
      followups: [],
      collectionLogs: [],
      auditLogs: [],
      restoredAt: new Date().toISOString(),
    };
  }

  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const batchRes = await googleFetchJson<{
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  }>(`${SHEETS_API}/${spreadsheetId}/values:batchGet?${query}&valueRenderOption=UNFORMATTED_VALUE`, accessToken);

  const vrList = batchRes.valueRanges || [];
  const byTitle = new Map<string, unknown[][]>();
  for (const vr of vrList) {
    const rawRange = String(vr.range || '');
    const tabName = rawRange.split('!')[0].replace(/^'|'$/g, '');
    byTitle.set(tabName, (vr.values as unknown[][]) || []);
  }

  const daySheets: DailyCashSheet[] = [];
  for (const tab of dayTabs) {
    const date = tab.replace('DAY_', '');
    const grid = byTitle.get(tab) || [];
    const headerRow = (grid[4] || []).map((x) => String(x || ''));
    const hasMobileCol = headerRow.some((h) => h.toLowerCase().includes('mobile'));
    const rows: DailySheetRow[] = [];
    let openingCash = 0;

    for (let i = 5; i < grid.length; i++) {
      const r = grid[i] || [];
      const particulars = String(r[1] ?? '').trim();
      if (particulars === 'TOTAL' || particulars === 'CLOSING NET CASH IN HAND') break;
      const cashIn = Number(r[4] || 0);
      const cashOut = Number(r[5] || 0);
      const phonePe = Number(r[6] || 0);
      const debtors = Number(r[7] || 0);
      const pending = Number(r[8] || 0);
      if (!particulars && !r[2] && !cashIn && !cashOut && !phonePe && !debtors && !pending) continue;

      if (rows.length === 0 && particulars.toUpperCase().includes('OPEN')) {
        openingCash = cashIn;
      }

      rows.push({
        rowId: `R-${rows.length + 1}`,
        sno: rows.length + 1,
        particulars,
        voucherNo: String(r[2] ?? ''),
        category: String(r[3] ?? ''),
        cashIn,
        cashOut,
        phonePe,
        debtors,
        pending,
        statusAction: String(r[9] ?? ''),
        mobileNo: hasMobileCol ? String(r[10] ?? '') : '',
        remarks: hasMobileCol ? String(r[11] ?? '') : String(r[10] ?? ''),
        highlight: '',
      });
    }

    daySheets.push({
      date,
      openingCash,
      rows,
      updatedAt: new Date().toISOString(),
    });
  }
  daySheets.sort((a, b) => b.date.localeCompare(a.date));

  const parsedArMeta: ArRecord[] = [];
  if (hasAr) {
    const arGrid = byTitle.get('AR_Pending_Master') || [];
    for (let i = 1; i < arGrid.length; i++) {
      const r = arGrid[i] || [];
      if (!r[0]) continue;
      parsedArMeta.push({
        arId: String(r[0]),
        sourceDate: String(r[1] ?? ''),
        rowId: String(r[2] ?? ''),
        partyName: String(r[3] ?? ''),
        voucherNo: String(r[4] ?? ''),
        type: String(r[5] ?? 'Pending') === 'Debtor' ? 'Debtor' : 'Pending',
        billDate: String(r[6] ?? ''),
        dueDate: String(r[7] ?? ''),
        originalAmount: Number(r[8] || 0),
        paidAmount: Number(r[9] || 0),
        balanceDue: Number(r[10] || 0),
        status: (String(r[11] || 'Pending') as ArRecord['status']),
        phone: String(r[12] ?? ''),
        nextFollowupDate: String(r[13] ?? ''),
        notes: String(r[14] ?? ''),
        updatedAt: String(r[15] ?? new Date().toISOString()),
      });
    }
  }

  const arRecords = deriveArFromDaySheets(daySheets, parsedArMeta);

  const followups: FollowupLog[] = [];
  if (hasFlw) {
    const flwGrid = byTitle.get('Followup_Logs') || [];
    for (let i = 1; i < flwGrid.length; i++) {
      const r = flwGrid[i] || [];
      if (!r[0]) continue;
      followups.push({
        logId: String(r[0]),
        invoiceId: String(r[1] ?? ''),
        partyName: String(r[2] ?? ''),
        date: String(r[3] ?? ''),
        actionType: (String(r[4] || 'Call') as FollowupLog['actionType']),
        remark: String(r[5] ?? ''),
        nextDate: String(r[6] ?? ''),
        loggedBy: String(r[7] ?? ''),
      });
    }
  }

  const auditLogs: AuditLog[] = [];
  if (hasAud) {
    const audGrid = byTitle.get('Audit_Logs') || [];
    for (let i = 1; i < audGrid.length; i++) {
      const r = audGrid[i] || [];
      if (!r[0]) continue;
      auditLogs.push({
        logId: String(r[0]),
        timestamp: String(r[1] ?? ''),
        userName: String(r[2] ?? ''),
        role: String(r[3] ?? ''),
        action: String(r[4] ?? ''),
        targetModule: String(r[5] ?? ''),
        details: String(r[6] ?? ''),
      });
    }
  }

  const collectionLogs: CollectionLog[] = [];
  if (hasCol) {
    const colGrid = byTitle.get('Collection_Logs') || [];
    for (let i = 1; i < colGrid.length; i++) {
      const r = colGrid[i] || [];
      if (!r[0]) continue;
      collectionLogs.push({
        collectionId: String(r[0]),
        arId: String(r[1] ?? ''),
        partyName: String(r[2] ?? ''),
        voucherNo: String(r[3] ?? ''),
        type: String(r[4] ?? 'Pending') === 'Debtor' ? 'Debtor' : 'Pending',
        sourceDate: String(r[5] ?? ''),
        collectionDate: String(r[6] ?? ''),
        amount: Number(r[7] || 0),
        paymentMode: (String(r[8] || 'Cash') as CollectionLog['paymentMode']),
        statusAfter: String(r[9] || 'Settled') === 'Partial' ? 'Partial' : 'Settled',
        balanceAfter: Number(r[10] || 0),
        notes: String(r[11] ?? ''),
        recordedBy: String(r[12] ?? ''),
        createdAt: String(r[13] ?? ''),
      });
    }
  }

  // Re-attach collection badges onto source rows from restored Collection_Logs
  const latestByAr = new Map<string, CollectionLog>();
  for (const c of collectionLogs) {
    const prev = latestByAr.get(c.arId);
    if (!prev || c.collectionDate >= prev.collectionDate) {
      latestByAr.set(c.arId, c);
    }
  }
  const arById = new Map(arRecords.map((a) => [a.arId, a]));
  for (const sheet of daySheets) {
    sheet.rows = sheet.rows.map((row) => {
      const match = Array.from(latestByAr.values()).find(
        (c) =>
          c.sourceDate === sheet.date &&
          (c.arId.endsWith(`-${row.rowId}`) ||
            (c.voucherNo && row.voucherNo === c.voucherNo && (row.debtors > 0 || row.pending > 0)))
      );
      if (!match) return row;
      const ar = arById.get(match.arId);
      return {
        ...row,
        collectionStatus: ar ? (ar.status === 'Settled' ? 'Settled' : 'Partial') : match.statusAfter,
        collectedAmount: ar ? ar.paidAmount : match.amount,
        collectedDate: match.collectionDate,
        collectedMode: match.paymentMode,
      };
    });
  }

  return {
    daySheets,
    arRecords,
    followups,
    collectionLogs,
    auditLogs,
    restoredAt: new Date().toISOString(),
  };
}
