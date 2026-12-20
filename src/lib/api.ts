import {
  AppUser,
  ArRecord,
  AuditLog,
  BootstrapData,
  CollectionLog,
  DailyCashSheet,
  DailySheetRow,
  FollowupActionType,
  FollowupLog,
  InvoiceStatus,
  PaymentMode,
  StoredLocalUser,
  SyncConfig,
  UserRole,
  UserStatus,
} from '../types';
import { generateId, hashPin, verifyPin } from './crypto';
import { deriveArFromDaySheets, formatDisplayDate, sanitizeAppsScriptUrl, todayIso } from './format';
import {
  createSeedArRecords,
  createSeedAuditLogs,
  createSeedDaySheets,
  createSeedFollowups,
  createSeedUsers,
} from './seedData';

const STORAGE_KEYS = {
  CONFIG: 'khataflow_bt_config_v2',
  USERS: 'khataflow_bt_users_v2',
  DAY_SHEETS: 'khataflow_bt_day_sheets_v2',
  AR: 'khataflow_bt_ar_v2',
  FOLLOWUPS: 'khataflow_bt_followups_v2',
  COLLECTIONS: 'khataflow_bt_collections_v2',
  AUDIT: 'khataflow_bt_audit_v2',
  DANGER_HASH: 'khataflow_bt_danger_hash_v2',
};

const DEFAULT_DEMO_DANGER_PASS = 'DELETE@2026';

interface LocalDb {
  users: StoredLocalUser[];
  daySheets: DailyCashSheet[];
  arRecords: ArRecord[];
  followups: FollowupLog[];
  collectionLogs: CollectionLog[];
  auditLogs: AuditLog[];
}

export interface ApiResponse<T = Record<string, unknown>> {
  ok: boolean;
  error?: string;
  code?: string;
  data?: T;
}

export function loadSyncConfig(): SyncConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CONFIG);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        webAppUrl: typeof p.webAppUrl === 'string' ? p.webAppUrl : '',
        businessName:
          typeof p.businessName === 'string' && p.businessName.trim()
            ? p.businessName
            : 'BHAGWATI TILES',
        billingHelpline:
          typeof p.billingHelpline === 'string' && p.billingHelpline.trim()
            ? p.billingHelpline
            : '9950113960',
        lastSyncedAt: typeof p.lastSyncedAt === 'string' ? p.lastSyncedAt : null,
        autoSync: p.autoSync !== false,
        googleSpreadsheetId:
          typeof p.googleSpreadsheetId === 'string' ? p.googleSpreadsheetId : '',
        googleSheetTitle:
          typeof p.googleSheetTitle === 'string' ? p.googleSheetTitle : '',
        googleSheetUrl:
          typeof p.googleSheetUrl === 'string' ? p.googleSheetUrl : '',
        googleAccountEmail:
          typeof p.googleAccountEmail === 'string' ? p.googleAccountEmail : '',
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    webAppUrl: '',
    businessName: 'BHAGWATI TILES',
    billingHelpline: '9950113960',
    lastSyncedAt: null,
    autoSync: true,
    googleSpreadsheetId: '',
    googleSheetTitle: '',
    googleSheetUrl: '',
    googleAccountEmail: '',
  };
}

export function saveSyncConfig(config: SyncConfig): void {
  try {
    localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

export function isLiveSheetsEnabled(config: SyncConfig): boolean {
  return sanitizeAppsScriptUrl(config.webAppUrl) !== null;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage errors
  }
}

async function ensureDangerHash(): Promise<string> {
  const existing = localStorage.getItem(STORAGE_KEYS.DANGER_HASH);
  if (existing && existing.includes('$')) return existing;
  const hashed = await hashPin(DEFAULT_DEMO_DANGER_PASS);
  localStorage.setItem(STORAGE_KEYS.DANGER_HASH, hashed);
  return hashed;
}

async function ensureLocalDb(allowEmptySheets = false): Promise<LocalDb> {
  let users = readJson<StoredLocalUser[]>(STORAGE_KEYS.USERS, []);
  if (users.length === 0) {
    users = await createSeedUsers();
    writeJson(STORAGE_KEYS.USERS, users);
  }
  const hasSheetsKey = localStorage.getItem(STORAGE_KEYS.DAY_SHEETS) !== null;
  let daySheets = readJson<DailyCashSheet[]>(STORAGE_KEYS.DAY_SHEETS, []);
  if (!hasSheetsKey && !allowEmptySheets && daySheets.length === 0) {
    daySheets = createSeedDaySheets();
    writeJson(STORAGE_KEYS.DAY_SHEETS, daySheets);
  }
  const rawAr = readJson<ArRecord[]>(STORAGE_KEYS.AR, []);
  let arRecords = deriveArFromDaySheets(daySheets, rawAr);
  if (localStorage.getItem(STORAGE_KEYS.AR) === null && daySheets.length > 0) {
    arRecords = createSeedArRecords(daySheets);
    writeJson(STORAGE_KEYS.AR, arRecords);
  }
  let followups = readJson<FollowupLog[]>(STORAGE_KEYS.FOLLOWUPS, []);
  if (localStorage.getItem(STORAGE_KEYS.FOLLOWUPS) === null) {
    followups = createSeedFollowups();
    writeJson(STORAGE_KEYS.FOLLOWUPS, followups);
  }
  const collectionLogs = readJson<CollectionLog[]>(STORAGE_KEYS.COLLECTIONS, []);
  let auditLogs = readJson<AuditLog[]>(STORAGE_KEYS.AUDIT, []);
  if (localStorage.getItem(STORAGE_KEYS.AUDIT) === null) {
    auditLogs = createSeedAuditLogs();
    writeJson(STORAGE_KEYS.AUDIT, auditLogs);
  }
  await ensureDangerHash();
  return { users, daySheets, arRecords, followups, collectionLogs, auditLogs };
}

function stripPinHash(u: StoredLocalUser): AppUser {
  return {
    userId: u.userId,
    name: u.name,
    emailOrUsername: u.emailOrUsername,
    role: u.role,
    status: u.status,
    lastLogin: u.lastLogin,
    createdAt: u.createdAt,
  };
}

function appendLocalAudit(
  db: LocalDb,
  user: AppUser,
  action: string,
  targetModule: string,
  details: string
): void {
  const entry: AuditLog = {
    logId: generateId('AUD'),
    timestamp: new Date().toISOString(),
    userName: user.name,
    role: user.role,
    action,
    targetModule,
    details,
  };
  db.auditLogs = [entry, ...db.auditLogs].slice(0, 300);
  writeJson(STORAGE_KEYS.AUDIT, db.auditLogs);
}

async function postToSheets<T>(
  rawUrl: string,
  body: Record<string, unknown>
): Promise<ApiResponse<T>> {
  const url = sanitizeAppsScriptUrl(rawUrl);
  if (!url) {
    return { ok: false, error: 'Invalid Google Apps Script URL.' };
  }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
    });
    const text = await res.text();
    const parsed = JSON.parse(text);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error || 'Request failed.', code: parsed.code };
    }
    return { ok: true, data: parsed as T };
  } catch {
    return {
      ok: false,
      error:
        'Could not reach Google Sheets Web App. Confirm deployment uses "Execute as: Me" and "Who has access: Anyone".',
    };
  }
}

export async function testSheetsConnection(
  webAppUrl: string
): Promise<ApiResponse<{ ready: boolean; serverTime?: string }>> {
  const safe = sanitizeAppsScriptUrl(webAppUrl);
  if (!safe) {
    return {
      ok: false,
      error: 'Please enter a valid https://script.google.com/macros/s/.../exec URL.',
    };
  }
  try {
    const res = await fetch(`${safe}${safe.includes('?') ? '&' : '?'}action=ping`, {
      method: 'GET',
      redirect: 'follow',
    });
    const text = await res.text();
    const parsed = JSON.parse(text);
    if (!parsed.ok) return { ok: false, error: parsed.error || 'Connection check failed.' };
    return { ok: true, data: { ready: Boolean(parsed.ready), serverTime: parsed.serverTime } };
  } catch {
    return {
      ok: false,
      error: 'Unable to reach script URL. Verify Web App permissions and try again.',
    };
  }
}

/* ==================== AUTH ==================== */

export async function loginApi(
  config: SyncConfig,
  emailOrUsername: string,
  pin: string
): Promise<ApiResponse<{ sessionToken: string; user: AppUser }>> {
  if (isLiveSheetsEnabled(config)) {
    return postToSheets(config.webAppUrl, { action: 'login', emailOrUsername, pin });
  }
  const db = await ensureLocalDb();
  const normalized = emailOrUsername.trim().toLowerCase();
  const match = db.users.find((u) => u.emailOrUsername.trim().toLowerCase() === normalized);
  if (!match || !(await verifyPin(pin.trim(), match.pinHash))) {
    return { ok: false, error: 'Invalid username or PIN.' };
  }
  if (match.status === 'PENDING') {
    return {
      ok: false,
      code: 'PENDING',
      error: 'Access Pending — Waiting for Owner Approval.',
      data: { sessionToken: '', user: stripPinHash(match) },
    };
  }
  if (match.status === 'BLOCKED') {
    return { ok: false, code: 'BLOCKED', error: 'Your account has been blocked by the Owner.' };
  }
  match.lastLogin = new Date().toISOString();
  writeJson(STORAGE_KEYS.USERS, db.users);
  const safeUser = stripPinHash(match);
  appendLocalAudit(db, safeUser, 'LOGIN', 'Auth', 'Signed in (Demo local store)');
  return { ok: true, data: { sessionToken: generateId('LOCAL'), user: safeUser } };
}

export async function registerApi(
  config: SyncConfig,
  name: string,
  emailOrUsername: string,
  pin: string
): Promise<ApiResponse<{ status: UserStatus; user: AppUser }>> {
  if (isLiveSheetsEnabled(config)) {
    return postToSheets(config.webAppUrl, { action: 'register', name, emailOrUsername, pin });
  }
  const db = await ensureLocalDb();
  const normalized = emailOrUsername.trim().toLowerCase();
  if (!name.trim() || !normalized || pin.trim().length < 4) {
    return { ok: false, error: 'Name, email/username, and PIN (min 4 chars) are required.' };
  }
  if (db.users.some((u) => u.emailOrUsername.trim().toLowerCase() === normalized)) {
    return { ok: false, error: 'An account with this username already exists.' };
  }
  const newUser: StoredLocalUser = {
    userId: generateId('USR'),
    name: name.trim(),
    emailOrUsername: normalized,
    pinHash: await hashPin(pin.trim()),
    role: 'VIEWER',
    status: 'PENDING',
    lastLogin: '',
    createdAt: new Date().toISOString(),
  };
  db.users.push(newUser);
  writeJson(STORAGE_KEYS.USERS, db.users);
  appendLocalAudit(db, stripPinHash(newUser), 'SIGNUP_REQUEST', 'Auth', `Pending approval for ${normalized}`);
  return { ok: true, data: { status: 'PENDING', user: stripPinHash(newUser) } };
}

export async function logoutApi(config: SyncConfig, sessionToken: string): Promise<void> {
  if (isLiveSheetsEnabled(config) && sessionToken) {
    await postToSheets(config.webAppUrl, { action: 'logout', sessionToken });
  }
}

/* ==================== BOOTSTRAP & SYNC ==================== */

export async function fetchBootstrapApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser
): Promise<ApiResponse<BootstrapData>> {
  if (isLiveSheetsEnabled(config)) {
    const res = await postToSheets<{
      daySheets: DailyCashSheet[];
      arRecords: ArRecord[];
      followups: FollowupLog[];
      users?: AppUser[];
      auditLogs?: AuditLog[];
      syncedAt: string;
      businessName?: string;
    }>(config.webAppUrl, { action: 'getBootstrap', sessionToken });

    if (!res.ok || !res.data) return { ok: false, error: res.error, code: res.code };
    const daySheets = res.data.daySheets || [];
    const arRecords = deriveArFromDaySheets(daySheets, res.data.arRecords || []);
    return {
      ok: true,
      data: {
        daySheets,
        arRecords,
        followups: res.data.followups || [],
        users: res.data.users,
        auditLogs: res.data.auditLogs,
        syncedAt: res.data.syncedAt || new Date().toISOString(),
        businessName: res.data.businessName,
        mode: 'sheets',
      },
    };
  }

  const db = await ensureLocalDb(true);
  const arRecords = deriveArFromDaySheets(db.daySheets, db.arRecords);
  const out: BootstrapData = {
    daySheets: [...db.daySheets].sort((a, b) => b.date.localeCompare(a.date)),
    arRecords,
    followups: db.followups,
    collectionLogs: db.collectionLogs,
    syncedAt: new Date().toISOString(),
    mode: 'local',
  };
  if (currentUser.role === 'ADMIN') {
    out.users = db.users.map(stripPinHash);
    out.auditLogs = db.auditLogs;
  }
  return { ok: true, data: out };
}

export async function saveDaySheetApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  sheet: DailyCashSheet,
  allDaySheets: DailyCashSheet[],
  existingArRecords: ArRecord[]
): Promise<ApiResponse<{ syncedAt: string; arRecords: ArRecord[] }>> {
  if (currentUser.role === 'VIEWER') {
    return { ok: false, error: 'Read-only viewers cannot edit sheets.' };
  }
  const mergedSheets = [sheet, ...allDaySheets.filter((s) => s.date !== sheet.date)];
  const derivedAr = deriveArFromDaySheets(mergedSheets, existingArRecords);

  if (isLiveSheetsEnabled(config)) {
    const res = await postToSheets<{ syncedAt: string }>(config.webAppUrl, {
      action: 'saveDaySheet',
      sessionToken,
      payload: {
        date: sheet.date,
        rows: sheet.rows,
        businessName: config.businessName,
        arItems: derivedAr,
      },
    });
    if (!res.ok) return { ok: false, error: res.error, code: res.code };
    return { ok: true, data: { syncedAt: res.data?.syncedAt || new Date().toISOString(), arRecords: derivedAr } };
  }

  const db = await ensureLocalDb(true);
  db.daySheets = mergedSheets.sort((a, b) => b.date.localeCompare(a.date));
  db.arRecords = derivedAr;
  writeJson(STORAGE_KEYS.DAY_SHEETS, db.daySheets);
  writeJson(STORAGE_KEYS.AR, db.arRecords);
  appendLocalAudit(
    db,
    currentUser,
    'SAVE_DAY_SHEET',
    `DAY_${sheet.date}`,
    `Saved ${sheet.rows.length} rows in ${sheet.date} register (auto-updated MONTH_${sheet.date.slice(0, 7)} & AR list)`
  );
  return { ok: true, data: { syncedAt: new Date().toISOString(), arRecords: derivedAr } };
}

export async function syncAllSheetsToGoogleApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  daySheets: DailyCashSheet[],
  arRecords: ArRecord[]
): Promise<ApiResponse<{ syncedAt: string }>> {
  if (currentUser.role === 'VIEWER') return { ok: false, error: 'Read-only access.' };
  if (!isLiveSheetsEnabled(config)) {
    return { ok: false, error: 'Connect a Google Apps Script URL first to push all sheets.' };
  }
  return postToSheets(config.webAppUrl, {
    action: 'syncAllSheets',
    sessionToken,
    payload: {
      businessName: config.businessName,
      daySheets,
      arItems: arRecords,
    },
  });
}

/* ==================== AR RECOVERY & FOLLOW-UPS ==================== */

export async function recordArRecoveryApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  payload: {
    arRecord: ArRecord;
    amount: number;
    date: string;
    paymentMode: PaymentMode;
    notes: string;
  },
  daySheets: DailyCashSheet[],
  arRecords: ArRecord[],
  collectionLogs: CollectionLog[] = []
): Promise<
  ApiResponse<{
    daySheets: DailyCashSheet[];
    arRecords: ArRecord[];
    collectionLogs: CollectionLog[];
    collectionLog: CollectionLog;
    updatedSourceSheet?: DailyCashSheet;
    recoveryDaySheet: DailyCashSheet;
    syncedAt: string;
  }>
> {
  if (currentUser.role === 'VIEWER') {
    return { ok: false, error: 'Read-only viewers cannot record payments.' };
  }
  const { arRecord, amount, date, paymentMode, notes } = payload;
  if (amount <= 0 || amount > arRecord.balanceDue) {
    return { ok: false, error: `Enter an amount between ₹1 and ₹${arRecord.balanceDue.toLocaleString('en-IN')}.` };
  }

  const nowIso = new Date().toISOString();
  const nextPaid = arRecord.paidAmount + amount;
  const nextBalance = Math.max(0, arRecord.balanceDue - amount);
  const statusAfter: 'Partial' | 'Settled' = nextBalance <= 0 ? 'Settled' : 'Partial';

  // Update AR record paid/balance
  const updatedAr: ArRecord = {
    ...arRecord,
    paidAmount: nextPaid,
    balanceDue: nextBalance,
    status: statusAfter,
    updatedAt: nowIso,
  };
  const nextArList = arRecords.map((r) => (r.arId === arRecord.arId ? updatedAr : r));

  const targetDate = date || todayIso();
  const collectionLog: CollectionLog = {
    collectionId: generateId('COL'),
    arId: arRecord.arId,
    partyName: arRecord.partyName,
    voucherNo: arRecord.voucherNo,
    type: arRecord.type,
    sourceDate: arRecord.sourceDate,
    collectionDate: targetDate,
    amount,
    paymentMode,
    statusAfter,
    balanceAfter: nextBalance,
    notes: notes || '',
    recordedBy: currentUser.name,
    createdAt: nowIso,
  };
  const nextCollectionLogs = [collectionLog, ...collectionLogs];

  const markText =
    statusAfter === 'Settled'
      ? `RECEIVED ₹${amount.toLocaleString('en-IN')} on ${formatDisplayDate(targetDate)} (${paymentMode})`
      : `PART-RECEIVED ₹${amount.toLocaleString('en-IN')} on ${formatDisplayDate(targetDate)} (${paymentMode}) · Bal ₹${nextBalance.toLocaleString('en-IN')}`;

  // Step 1: Annotate the ORIGINAL source row so the cash sheet clearly shows when it was collected
  let updatedSourceSheet: DailyCashSheet | undefined;
  const sheetsWithSourceMarked = daySheets.map((sheet) => {
    if (sheet.date !== arRecord.sourceDate) return sheet;
    let touched = false;
    const rows = sheet.rows.map((row, idx) => {
      const matches =
        row.rowId === arRecord.rowId ||
        String(idx + 1) === arRecord.rowId ||
        String(row.sno) === arRecord.rowId;
      if (!matches) return row;
      touched = true;
      const baseRemarks = (row.remarks || '')
        .replace(/\s*\|\s*(?:RECEIVED|PART-RECEIVED)[^|]*/gi, '')
        .replace(/^(?:RECEIVED|PART-RECEIVED)[^|]*(\s*\|\s*)?/gi, '')
        .trim();
      const nextRemarks = baseRemarks ? `${baseRemarks} | ${markText}` : markText;
      return {
        ...row,
        collectionStatus: statusAfter,
        collectedAmount: nextPaid,
        collectedDate: targetDate,
        collectedMode: paymentMode,
        remarks: nextRemarks,
        highlight: statusAfter === 'Settled' ? ('green' as const) : ('amber' as const),
      };
    });
    if (!touched) return sheet;
    updatedSourceSheet = { ...sheet, rows, updatedAt: nowIso };
    return updatedSourceSheet;
  });

  // Step 2: Automatically log the recovery into the target Date Sheet (as Cash In or PhonePe!)
  const existingTargetSheet = sheetsWithSourceMarked.find((s) => s.date === targetDate);
  const newRow: DailySheetRow = {
    rowId: generateId('R'),
    sno: (existingTargetSheet?.rows.length || 0) + 1,
    particulars: `${arRecord.partyName} (AR RECOVERY)`,
    voucherNo: arRecord.voucherNo,
    category: 'AR Recovery',
    cashIn: paymentMode === 'Cash' ? amount : 0,
    cashOut: 0,
    phonePe: paymentMode === 'Cash' ? 0 : amount,
    debtors: 0,
    pending: 0,
    statusAction: `${paymentMode} · ${arRecord.type} (${statusAfter})`,
    remarks: notes
      ? `${notes} · Against ${formatDisplayDate(arRecord.sourceDate)}`
      : `Recovered against ${formatDisplayDate(arRecord.sourceDate)} sheet`,
    highlight: 'green',
  };
  const recoveryDaySheet: DailyCashSheet = existingTargetSheet
    ? { ...existingTargetSheet, rows: [...existingTargetSheet.rows, newRow], updatedAt: nowIso }
    : { date: targetDate, openingCash: 0, rows: [newRow], updatedAt: nowIso };

  if (targetDate === arRecord.sourceDate) {
    updatedSourceSheet = recoveryDaySheet;
  }

  const nextSheets = [
    recoveryDaySheet,
    ...sheetsWithSourceMarked.filter((s) => s.date !== targetDate),
  ].sort((a, b) => b.date.localeCompare(a.date));

  if (isLiveSheetsEnabled(config)) {
    const res = await postToSheets<{ syncedAt: string }>(config.webAppUrl, {
      action: 'recordArRecovery',
      sessionToken,
      payload: {
        arId: arRecord.arId,
        amount,
        paymentMode,
        date: targetDate,
        notes,
        recoveryDaySheet,
        updatedSourceSheet,
      },
    });
    if (!res.ok) return { ok: false, error: res.error, code: res.code };
    return {
      ok: true,
      data: {
        daySheets: nextSheets,
        arRecords: nextArList,
        collectionLogs: nextCollectionLogs,
        collectionLog,
        updatedSourceSheet,
        recoveryDaySheet,
        syncedAt: res.data?.syncedAt || nowIso,
      },
    };
  }

  const db = await ensureLocalDb(true);
  db.daySheets = nextSheets;
  db.arRecords = nextArList;
  db.collectionLogs = nextCollectionLogs;
  writeJson(STORAGE_KEYS.DAY_SHEETS, db.daySheets);
  writeJson(STORAGE_KEYS.AR, db.arRecords);
  writeJson(STORAGE_KEYS.COLLECTIONS, db.collectionLogs);
  appendLocalAudit(
    db,
    currentUser,
    'RECORD_AR_RECOVERY',
    'AR_Pending_Master',
    `Collected ₹${amount.toLocaleString('en-IN')} (${paymentMode}) from ${arRecord.partyName} — posted to DAY_${targetDate} & marked on DAY_${arRecord.sourceDate}`
  );
  return {
    ok: true,
    data: {
      daySheets: nextSheets,
      arRecords: nextArList,
      collectionLogs: nextCollectionLogs,
      collectionLog,
      updatedSourceSheet,
      recoveryDaySheet,
      syncedAt: nowIso,
    },
  };
}

export async function updateArMetaApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  payload: {
    arId: string;
    phone?: string;
    dueDate?: string;
    nextFollowupDate?: string;
    notes?: string;
    status?: InvoiceStatus;
  }
): Promise<ApiResponse> {
  if (currentUser.role === 'VIEWER') return { ok: false, error: 'Read-only access.' };
  if (isLiveSheetsEnabled(config)) {
    return postToSheets(config.webAppUrl, { action: 'updateArMeta', sessionToken, payload });
  }
  const db = await ensureLocalDb(true);
  const target = db.arRecords.find((r) => r.arId === payload.arId);
  db.arRecords = db.arRecords.map((r) =>
    r.arId === payload.arId ? { ...r, ...payload, updatedAt: new Date().toISOString() } : r
  );
  writeJson(STORAGE_KEYS.AR, db.arRecords);

  // Mirror mobile number directly back onto the source DailyCashSheet row
  if (target && payload.phone !== undefined) {
    db.daySheets = db.daySheets.map((sheet) => {
      if (sheet.date !== target.sourceDate) return sheet;
      return {
        ...sheet,
        rows: sheet.rows.map((row) =>
          row.rowId === target.rowId ? { ...row, mobileNo: payload.phone } : row
        ),
        updatedAt: new Date().toISOString(),
      };
    });
    writeJson(STORAGE_KEYS.DAY_SHEETS, db.daySheets);
    appendLocalAudit(
      db,
      currentUser,
      'UPDATE_MOBILE_NO',
      `DAY_${target.sourceDate}`,
      `Set mobile ${payload.phone || '(cleared)'} for ${target.partyName}${target.voucherNo ? ` (#${target.voucherNo})` : ''}`
    );
  }
  return { ok: true };
}

export async function addFollowupApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  payload: {
    invoiceId: string;
    partyName: string;
    date: string;
    actionType: FollowupActionType;
    remark: string;
    nextDate: string;
  }
): Promise<ApiResponse<{ followup: FollowupLog }>> {
  if (currentUser.role === 'VIEWER') return { ok: false, error: 'Read-only access.' };
  const log: FollowupLog = {
    logId: generateId('FLW'),
    ...payload,
    loggedBy: currentUser.name,
  };
  if (isLiveSheetsEnabled(config)) {
    const res = await postToSheets(config.webAppUrl, { action: 'addFollowup', sessionToken, payload });
    if (!res.ok) return { ok: false, error: res.error, code: res.code };
    return { ok: true, data: { followup: log } };
  }
  const db = await ensureLocalDb(true);
  db.followups = [log, ...db.followups];
  writeJson(STORAGE_KEYS.FOLLOWUPS, db.followups);
  if (payload.invoiceId && payload.nextDate) {
    db.arRecords = db.arRecords.map((r) =>
      r.arId === payload.invoiceId ? { ...r, nextFollowupDate: payload.nextDate } : r
    );
    writeJson(STORAGE_KEYS.AR, db.arRecords);
  }
  appendLocalAudit(db, currentUser, 'LOG_FOLLOWUP', 'Followup_Logs', `${payload.actionType} with ${payload.partyName}`);
  return { ok: true, data: { followup: log } };
}

/* ==================== DANGER ZONE (PASSWORD-PROTECTED) ==================== */

export async function updateDangerPasswordApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  currentPassword: string,
  newPassword: string
): Promise<ApiResponse> {
  if (currentUser.role !== 'ADMIN') return { ok: false, error: 'Admin permission required.' };
  if (newPassword.trim().length < 6) {
    return { ok: false, error: 'New Danger Zone password must be at least 6 characters.' };
  }
  if (isLiveSheetsEnabled(config)) {
    return postToSheets(config.webAppUrl, {
      action: 'updateDangerPassword',
      sessionToken,
      payload: { currentPassword, newPassword },
    });
  }
  const stored = await ensureDangerHash();
  const valid = await verifyPin(currentPassword.trim(), stored);
  if (!valid) return { ok: false, error: 'Current Danger Zone password is incorrect.' };
  const nextHash = await hashPin(newPassword.trim());
  localStorage.setItem(STORAGE_KEYS.DANGER_HASH, nextHash);
  const db = await ensureLocalDb(true);
  appendLocalAudit(db, currentUser, 'CHANGE_DANGER_PASSWORD', 'Danger_Zone', 'Updated Danger Zone delete password');
  return { ok: true };
}

export async function verifyDangerPasswordLocal(password: string): Promise<boolean> {
  const stored = await ensureDangerHash();
  return verifyPin(password.trim(), stored);
}

export async function getLocalSnapshotForCloudUpload(): Promise<{
  daySheets: DailyCashSheet[];
  arRecords: ArRecord[];
  followups: FollowupLog[];
  collectionLogs: CollectionLog[];
}> {
  const db = await ensureLocalDb(false);
  const arRecords = deriveArFromDaySheets(db.daySheets, db.arRecords);
  return {
    daySheets: db.daySheets,
    arRecords,
    followups: db.followups,
    collectionLogs: db.collectionLogs,
  };
}

export async function deleteDaySheetApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  date: string,
  dangerPassword: string
): Promise<ApiResponse> {
  if (currentUser.role !== 'ADMIN') return { ok: false, error: 'Only Admin can delete data.' };
  if (isLiveSheetsEnabled(config)) {
    return postToSheets(config.webAppUrl, {
      action: 'deleteDaySheet',
      sessionToken,
      payload: { date, dangerPassword },
    });
  }
  const stored = await ensureDangerHash();
  if (!(await verifyPin(dangerPassword.trim(), stored))) {
    return { ok: false, error: 'Incorrect Danger Zone password. Deletion blocked.' };
  }
  const db = await ensureLocalDb(true);
  db.daySheets = db.daySheets.filter((s) => s.date !== date);
  db.arRecords = deriveArFromDaySheets(db.daySheets, db.arRecords);
  writeJson(STORAGE_KEYS.DAY_SHEETS, db.daySheets);
  writeJson(STORAGE_KEYS.AR, db.arRecords);
  appendLocalAudit(db, currentUser, 'DELETE_DAY_SHEET', 'Danger_Zone', `Deleted sheet DAY_${date}`);
  return { ok: true };
}

export async function deleteMonthSheetsApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  monthKey: string,
  dangerPassword: string
): Promise<ApiResponse> {
  if (currentUser.role !== 'ADMIN') return { ok: false, error: 'Only Admin can delete data.' };
  if (isLiveSheetsEnabled(config)) {
    return postToSheets(config.webAppUrl, {
      action: 'deleteMonthSheets',
      sessionToken,
      payload: { monthKey, dangerPassword },
    });
  }
  const stored = await ensureDangerHash();
  if (!(await verifyPin(dangerPassword.trim(), stored))) {
    return { ok: false, error: 'Incorrect Danger Zone password. Deletion blocked.' };
  }
  const db = await ensureLocalDb(true);
  db.daySheets = db.daySheets.filter((s) => s.date.slice(0, 7) !== monthKey);
  db.arRecords = deriveArFromDaySheets(db.daySheets, db.arRecords);
  writeJson(STORAGE_KEYS.DAY_SHEETS, db.daySheets);
  writeJson(STORAGE_KEYS.AR, db.arRecords);
  appendLocalAudit(db, currentUser, 'DELETE_MONTH_DATA', 'Danger_Zone', `Deleted all sheets for MONTH_${monthKey}`);
  return { ok: true };
}

export async function wipeAllDataApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  dangerPassword: string,
  confirmText: string
): Promise<ApiResponse> {
  if (currentUser.role !== 'ADMIN') return { ok: false, error: 'Only Admin can wipe data.' };
  if (confirmText.trim().toUpperCase() !== 'DELETE') {
    return { ok: false, error: 'Please type DELETE to confirm.' };
  }
  if (isLiveSheetsEnabled(config)) {
    return postToSheets(config.webAppUrl, {
      action: 'wipeAllData',
      sessionToken,
      payload: { dangerPassword, confirmText },
    });
  }
  const stored = await ensureDangerHash();
  if (!(await verifyPin(dangerPassword.trim(), stored))) {
    return { ok: false, error: 'Incorrect Danger Zone password. Wipe blocked.' };
  }
  const db = await ensureLocalDb(true);
  db.daySheets = [];
  db.arRecords = [];
  db.followups = [];
  db.collectionLogs = [];
  writeJson(STORAGE_KEYS.DAY_SHEETS, []);
  writeJson(STORAGE_KEYS.AR, []);
  writeJson(STORAGE_KEYS.FOLLOWUPS, []);
  writeJson(STORAGE_KEYS.COLLECTIONS, []);
  appendLocalAudit(db, currentUser, 'WIPE_ALL_DATA', 'Danger_Zone', 'Wiped all daily/monthly sheets, AR records, follow-ups, and collection history');
  return { ok: true };
}

export async function replaceLocalBackupSnapshot(
  currentUser: AppUser,
  snapshot: {
    daySheets: DailyCashSheet[];
    arRecords: ArRecord[];
    followups: FollowupLog[];
    collectionLogs?: CollectionLog[];
    auditLogs: AuditLog[];
  }
): Promise<void> {
  writeJson(STORAGE_KEYS.DAY_SHEETS, snapshot.daySheets);
  writeJson(STORAGE_KEYS.AR, snapshot.arRecords);
  writeJson(STORAGE_KEYS.FOLLOWUPS, snapshot.followups);
  if (snapshot.collectionLogs) {
    writeJson(STORAGE_KEYS.COLLECTIONS, snapshot.collectionLogs);
  }
  if (snapshot.auditLogs.length > 0) {
    writeJson(STORAGE_KEYS.AUDIT, snapshot.auditLogs);
  }
  const db = await ensureLocalDb(true);
  appendLocalAudit(
    db,
    currentUser,
    'RESTORE_GOOGLE_BACKUP',
    'Google_Sheets',
    `Restored ${snapshot.daySheets.length} daily sheets, ${snapshot.arRecords.length} AR entries & ${(snapshot.collectionLogs || []).length} collection logs from Google Sheet backup`
  );
}

export async function restoreSampleBhagwatiDataApi(currentUser: AppUser): Promise<ApiResponse> {
  if (currentUser.role !== 'ADMIN') return { ok: false, error: 'Admin permission required.' };
  const sheets = createSeedDaySheets();
  const ar = createSeedArRecords(sheets);
  const flw = createSeedFollowups();
  writeJson(STORAGE_KEYS.DAY_SHEETS, sheets);
  writeJson(STORAGE_KEYS.AR, ar);
  writeJson(STORAGE_KEYS.FOLLOWUPS, flw);
  writeJson(STORAGE_KEYS.COLLECTIONS, []);
  const db = await ensureLocalDb(true);
  appendLocalAudit(db, currentUser, 'RESTORE_SAMPLE_DATA', 'System', 'Reloaded Bhagwati Tiles 07-12-2026 PDF dataset');
  return { ok: true };
}

/* ==================== ADMIN USERS ==================== */

export async function updateUserStatusApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  userId: string,
  status: UserStatus,
  role?: UserRole
): Promise<ApiResponse> {
  if (currentUser.role !== 'ADMIN') return { ok: false, error: 'Admin permission required.' };
  if (isLiveSheetsEnabled(config)) {
    return postToSheets(config.webAppUrl, { action: 'updateUserStatus', sessionToken, payload: { userId, status, role } });
  }
  const db = await ensureLocalDb(true);
  const idx = db.users.findIndex((u) => u.userId === userId);
  if (idx === -1) return { ok: false, error: 'User not found.' };
  if (userId === currentUser.userId) return { ok: false, error: 'Cannot block Admin account.' };
  db.users[idx].status = status;
  if (role) db.users[idx].role = role;
  writeJson(STORAGE_KEYS.USERS, db.users);
  appendLocalAudit(db, currentUser, 'UPDATE_USER_STATUS', 'App_Users', `${db.users[idx].name} -> ${status}`);
  return { ok: true };
}

export async function updateUserRoleApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  userId: string,
  role: UserRole
): Promise<ApiResponse> {
  if (currentUser.role !== 'ADMIN') return { ok: false, error: 'Admin permission required.' };
  if (isLiveSheetsEnabled(config)) {
    return postToSheets(config.webAppUrl, { action: 'updateUserRole', sessionToken, payload: { userId, role } });
  }
  const db = await ensureLocalDb(true);
  const idx = db.users.findIndex((u) => u.userId === userId);
  if (idx === -1) return { ok: false, error: 'User not found.' };
  if (userId === currentUser.userId) return { ok: false, error: 'Cannot change Admin role.' };
  db.users[idx].role = role;
  writeJson(STORAGE_KEYS.USERS, db.users);
  appendLocalAudit(db, currentUser, 'UPDATE_USER_ROLE', 'App_Users', `${db.users[idx].name} -> ${role}`);
  return { ok: true };
}

export async function resetUserPinApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  userId: string,
  newPin: string
): Promise<ApiResponse> {
  if (currentUser.role !== 'ADMIN') return { ok: false, error: 'Admin permission required.' };
  if (isLiveSheetsEnabled(config)) {
    return postToSheets(config.webAppUrl, { action: 'resetUserPin', sessionToken, payload: { userId, newPin } });
  }
  const db = await ensureLocalDb(true);
  const idx = db.users.findIndex((u) => u.userId === userId);
  if (idx === -1) return { ok: false, error: 'User not found.' };
  db.users[idx].pinHash = await hashPin(newPin.trim());
  writeJson(STORAGE_KEYS.USERS, db.users);
  appendLocalAudit(db, currentUser, 'RESET_USER_PIN', 'App_Users', `Reset PIN for ${db.users[idx].name}`);
  return { ok: true };
}

export async function deleteUserApi(
  config: SyncConfig,
  sessionToken: string,
  currentUser: AppUser,
  userId: string
): Promise<ApiResponse> {
  if (currentUser.role !== 'ADMIN') return { ok: false, error: 'Admin permission required.' };
  if (isLiveSheetsEnabled(config)) {
    return postToSheets(config.webAppUrl, { action: 'deleteUser', sessionToken, payload: { userId } });
  }
  const db = await ensureLocalDb(true);
  db.users = db.users.filter((u) => u.userId !== userId);
  writeJson(STORAGE_KEYS.USERS, db.users);
  appendLocalAudit(db, currentUser, 'DELETE_USER', 'App_Users', `Removed user ${userId}`);
  return { ok: true };
}
