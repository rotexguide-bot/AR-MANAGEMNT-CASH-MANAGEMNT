/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { Menu, RefreshCw, Database, Cloud } from 'lucide-react';
import {
  ActiveTab,
  AgeingBucket,
  AppUser,
  ArRecord,
  AuditLog,
  CollectionLog,
  DailyCashSheet,
  FollowupActionType,
  FollowupLog,
  PaymentMode,
  SyncConfig,
  ToastMessage,
  UserRole,
  UserStatus,
} from './types';
import {
  addFollowupApi,
  deleteDaySheetApi,
  deleteMonthSheetsApi,
  deleteUserApi,
  fetchBootstrapApi,
  isLiveSheetsEnabled,
  loadSyncConfig,
  logoutApi,
  recordArRecoveryApi,
  replaceLocalBackupSnapshot,
  resetUserPinApi,
  restoreSampleBhagwatiDataApi,
  saveDaySheetApi,
  saveSyncConfig,
  syncAllSheetsToGoogleApi,
  updateArMetaApi,
  updateDangerPasswordApi,
  updateUserRoleApi,
  updateUserStatusApi,
  wipeAllDataApi,
} from './lib/api';
import {
  clearGoogleAccessToken,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
} from './lib/googleAuth';
import {
  GoogleApiError,
  deleteBackupTabs,
  findOrCreateBackupSpreadsheet,
  restoreFromGoogleSheetBackup,
  syncAllToGoogleSheetBackup,
  syncDayToGoogleSheetBackup,
  syncFollowupsAndArToBackup,
  syncRecoveryToGoogleSheetBackup,
  verifyExistingSpreadsheet,
} from './lib/googleSheetsBackup';
import { generateId } from './lib/crypto';
import {
  DEFAULT_BILLING_HELPLINE,
  computeMonthlySummaries,
  formatDateShort,
  formatDateTime,
  formatDisplayDate,
  formatINRDec,
  todayIso,
} from './lib/format';
import { LoginGate } from './components/LoginGate';
import { Sidebar } from './components/Sidebar';
import { DailyRegisterView } from './components/DailyRegisterView';
import { DashboardView } from './components/DashboardView';
import { ArAgeingView } from './components/ArAgeingView';
import { FollowupQueueView } from './components/FollowupQueueView';
import { CollectionsView } from './components/CollectionsView';
import { AdminUsersView } from './components/AdminUsersView';
import { AuditLogsView } from './components/AuditLogsView';
import { DangerZoneView } from './components/DangerZoneView';
import { PartyDrawer } from './components/PartyDrawer';
import {
  ConfirmDeleteModal,
  RecordArRecoveryModal,
  ResetPinModal,
  SheetSyncModal,
} from './components/Modals';
import { ToastHost } from './components/ToastHost';

const PAGE_META: Record<ActiveTab, { title: string; subtitle: string }> = {
  register: {
    title: 'Daily Cash Management & Receivables Register',
    subtitle: 'Date-wise PDF register synced automatically to Google Sheets (DAY_*, MONTH_*, AR_Pending_Master).',
  },
  dashboard: {
    title: 'Executive Dashboard',
    subtitle: 'Live cash flow, PhonePe, Debtors & Pending AR analytics.',
  },
  ar: {
    title: 'AR Pending & Debtors List',
    subtitle: 'Auto-generated from all Daily Cash Sheets (Debtors only — no Creditors).',
  },
  followups: {
    title: 'Follow-Up & WhatsApp Recovery',
    subtitle: 'Branded bilingual reminders with Debtors/Pending filters & PDF export.',
  },
  collections: {
    title: 'Payment Collections History',
    subtitle: 'Complete record of every recovered payment with exact collection & bill sheet dates.',
  },
  users: {
    title: 'Users & Access Control',
    subtitle: 'Owner-only approval queue, role control, blocking, and PIN resets.',
  },
  audit: {
    title: 'Activity & Audit Logs',
    subtitle: 'Complete history of logins, sheet updates, recoveries, and deletions.',
  },
  danger: {
    title: 'Danger Zone',
    subtitle: 'Password-protected live data deletion controls (Admin only).',
  },
};

export default function App() {
  // Default strictly to rich Dark Executive FinTech theme (not flat white!)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('khataflow_theme');
      if (saved === 'light') return false;
      return true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('khataflow_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode]);

  const [syncConfig, setSyncConfig] = useState<SyncConfig>(() => loadSyncConfig());
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [sessionToken, setSessionToken] = useState<string>('');

  // Core state
  const [daySheets, setDaySheets] = useState<DailyCashSheet[]>([]);
  const [arRecords, setArRecords] = useState<ArRecord[]>([]);
  const [followups, setFollowups] = useState<FollowupLog[]>([]);
  const [collectionLogs, setCollectionLogs] = useState<CollectionLog[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>('2026-12-07');
  const [loading, setLoading] = useState(false);
  const [savingSheet, setSavingSheet] = useState(false);

  // Navigation & UI
  const [activeTab, setActiveTab] = useState<ActiveTab>('register');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bucketFilter, setBucketFilter] = useState<AgeingBucket | 'ALL'>('ALL');
  const [drawerParty, setDrawerParty] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Modals
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [collectRecord, setCollectRecord] = useState<ArRecord | null>(null);
  const [rejectUser, setRejectUser] = useState<AppUser | null>(null);
  const [resetPinUser, setResetPinUser] = useState<AppUser | null>(null);

  // Google Sheets Live Backup (access token strictly in memory — never in localStorage)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setGoogleToken(token);
      },
      () => {
        setGoogleUser(null);
        setGoogleToken(null);
      }
    );
    return unsub;
  }, []);

  const isLive = isLiveSheetsEnabled(syncConfig);
  const googleConnected = Boolean(googleToken && googleUser);
  const isGoogleBackupLive = Boolean(googleConnected && syncConfig.googleSpreadsheetId);
  const monthlySummaries = useMemo(() => computeMonthlySummaries(daySheets), [daySheets]);

  const pushToast = useCallback((type: ToastMessage['type'], message: string) => {
    const id = generateId('T');
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleForceLogout = useCallback(
    (msg?: string) => {
      setCurrentUser(null);
      setSessionToken('');
      setActiveTab('register');
      setDrawerParty(null);
      if (msg) pushToast('error', msg);
    },
    [pushToast]
  );

  const loadBootstrap = useCallback(
    async (user: AppUser, token: string, cfg: SyncConfig, showSuccessToast = false) => {
      setLoading(true);
      try {
        const res = await fetchBootstrapApi(cfg, token, user);
        if (!res.ok || !res.data) {
          if (res.code === 'UNAUTHORIZED') {
            handleForceLogout(res.error || 'Session expired. Please sign in again.');
            return;
          }
          pushToast('error', res.error || 'Failed to load data.');
          return;
        }
        const sheets = res.data.daySheets || [];
        setDaySheets(sheets);
        setArRecords(res.data.arRecords || []);
        setFollowups(res.data.followups || []);
        setCollectionLogs(res.data.collectionLogs || []);
        if (sheets.length > 0 && !sheets.some((s) => s.date === selectedDate)) {
          setSelectedDate(sheets[0].date);
        }
        if (user.role === 'ADMIN') {
          setUsers(res.data.users || []);
          setAuditLogs(res.data.auditLogs || []);
        }
        const updatedCfg: SyncConfig = {
          ...cfg,
          businessName: res.data.businessName || cfg.businessName,
          lastSyncedAt: res.data.syncedAt,
        };
        setSyncConfig(updatedCfg);
        saveSyncConfig(updatedCfg);
        if (showSuccessToast) {
          pushToast(
            'success',
            res.data.mode === 'sheets' ? 'Synced with live Google Sheet.' : 'Refreshed local data.'
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [handleForceLogout, pushToast, selectedDate]
  );

  const handleAuthenticated = async (user: AppUser, token: string) => {
    setCurrentUser(user);
    setSessionToken(token);
    setActiveTab('register');
    await loadBootstrap(user, token, syncConfig);
    pushToast('success', `Welcome, ${user.name}.`);
  };

  const handleLogout = async () => {
    await logoutApi(syncConfig, sessionToken);
    handleForceLogout();
    pushToast('info', 'Signed out.');
  };

  const handleSaveConfig = (next: SyncConfig) => {
    const modeChanged = isLiveSheetsEnabled(next) !== isLiveSheetsEnabled(syncConfig);
    setSyncConfig(next);
    saveSyncConfig(next);
    if (modeChanged && currentUser) {
      handleForceLogout('Database source changed. Please sign in again.');
    } else {
      pushToast('success', 'Sync settings saved.');
    }
  };

  const handlePushAllToSheets = async () => {
    if (!currentUser) return;
    const res = await syncAllSheetsToGoogleApi(syncConfig, sessionToken, currentUser, daySheets, arRecords);
    if (!res.ok) {
      pushToast('error', res.error || 'Could not push sheets.');
      return;
    }
    const nextCfg = { ...syncConfig, lastSyncedAt: res.data?.syncedAt || new Date().toISOString() };
    setSyncConfig(nextCfg);
    saveSyncConfig(nextCfg);
    pushToast('success', `Pushed ${daySheets.length} daily tabs & monthly summaries to Google Sheets!`);
  };

  /* ==================== GOOGLE SHEETS LIVE BACKUP ==================== */

  const handleGoogleApiError = useCallback(
    (err: unknown, fallback = 'Google Sheets sync failed.') => {
      if (err instanceof GoogleApiError && err.status === 401) {
        clearGoogleAccessToken();
        setGoogleToken(null);
        const msg = 'Google session expired. Please sign in with Google again to continue syncing.';
        setGoogleError(msg);
        pushToast('error', msg);
        return;
      }
      const msg = err instanceof Error ? err.message : fallback;
      setGoogleError(msg);
      pushToast('error', msg);
    },
    [pushToast]
  );

  const persistGoogleConfig = useCallback((patch: Partial<SyncConfig>) => {
    setSyncConfig((prev) => {
      const next: SyncConfig = { ...prev, ...patch };
      saveSyncConfig(next);
      return next;
    });
  }, []);

  const handleGoogleSignIn = async () => {
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      const { user, accessToken } = await googleSignIn();
      setGoogleUser(user);
      setGoogleToken(accessToken);

      const sheetInfo = await findOrCreateBackupSpreadsheet(
        accessToken,
        syncConfig.businessName,
        syncConfig.googleSpreadsheetId
      );

      let syncedAt = syncConfig.lastSyncedAt;
      if (sheetInfo.isNew && daySheets.length > 0) {
        const pushRes = await syncAllToGoogleSheetBackup(
          accessToken,
          sheetInfo.spreadsheetId,
          syncConfig.businessName,
          { daySheets, arRecords, followups, collectionLogs, auditLogs }
        );
        syncedAt = pushRes.syncedAt;
      }

      persistGoogleConfig({
        googleSpreadsheetId: sheetInfo.spreadsheetId,
        googleSheetTitle: sheetInfo.title,
        googleSheetUrl: sheetInfo.spreadsheetUrl,
        googleAccountEmail: user.email || '',
        lastSyncedAt: syncedAt,
      });

      pushToast(
        'success',
        sheetInfo.isNew
          ? `Created & backed up to "${sheetInfo.title}"`
          : `Connected to "${sheetInfo.title}"`
      );
    } catch (err) {
      handleGoogleApiError(err, 'Could not connect Google account.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setGoogleBusy(true);
    try {
      await googleSignOut();
      setGoogleUser(null);
      setGoogleToken(null);
      setGoogleError(null);
      pushToast('info', 'Disconnected Google session. Your saved sheet link is preserved.');
    } catch (err) {
      handleGoogleApiError(err, 'Could not sign out of Google.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleGoogleCreateNewSheet = async () => {
    if (!googleToken || !googleUser) {
      setGoogleError('Please sign in with Google first.');
      return;
    }
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      const sheetInfo = await findOrCreateBackupSpreadsheet(
        googleToken,
        syncConfig.businessName,
        undefined,
        true
      );
      let syncedAt = syncConfig.lastSyncedAt;
      if (daySheets.length > 0) {
        const pushRes = await syncAllToGoogleSheetBackup(
          googleToken,
          sheetInfo.spreadsheetId,
          syncConfig.businessName,
          { daySheets, arRecords, followups, collectionLogs, auditLogs }
        );
        syncedAt = pushRes.syncedAt;
      }
      persistGoogleConfig({
        googleSpreadsheetId: sheetInfo.spreadsheetId,
        googleSheetTitle: sheetInfo.title,
        googleSheetUrl: sheetInfo.spreadsheetUrl,
        googleAccountEmail: googleUser.email || syncConfig.googleAccountEmail || '',
        lastSyncedAt: syncedAt,
      });
      pushToast('success', `Created new backup sheet: "${sheetInfo.title}".`);
    } catch (err) {
      handleGoogleApiError(err, 'Could not create new Google Sheet.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleGoogleLinkSheetId = async (spreadsheetId: string) => {
    if (!googleToken) {
      setGoogleError('Please sign in with Google first.');
      return;
    }
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      const info = await verifyExistingSpreadsheet(googleToken, spreadsheetId);
      persistGoogleConfig({
        googleSpreadsheetId: info.spreadsheetId,
        googleSheetTitle: info.title,
        googleSheetUrl: info.spreadsheetUrl,
        googleAccountEmail: googleUser?.email || syncConfig.googleAccountEmail || '',
      });
      pushToast('success', `Linked Google Sheet: "${info.title}".`);
    } catch (err) {
      handleGoogleApiError(err, 'Could not open that Google Sheet.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleGoogleBackupAll = async () => {
    if (!googleToken || !syncConfig.googleSpreadsheetId) {
      setGoogleError('Connect a Google Sheet first.');
      return;
    }
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      const res = await syncAllToGoogleSheetBackup(
        googleToken,
        syncConfig.googleSpreadsheetId,
        syncConfig.businessName,
        { daySheets, arRecords, followups, collectionLogs, auditLogs }
      );
      persistGoogleConfig({ lastSyncedAt: res.syncedAt });
      pushToast('success', `Full backup saved to Google Sheets (${res.tabCount} tabs updated).`);
    } catch (err) {
      handleGoogleApiError(err, 'Backup to Google Sheets failed.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleGoogleRestoreAll = async () => {
    if (!googleToken || !syncConfig.googleSpreadsheetId) {
      setGoogleError('Connect a Google Sheet first.');
      return;
    }
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      const snap = await restoreFromGoogleSheetBackup(googleToken, syncConfig.googleSpreadsheetId);
      if (currentUser) {
        await replaceLocalBackupSnapshot(currentUser, {
          daySheets: snap.daySheets,
          arRecords: snap.arRecords,
          followups: snap.followups,
          collectionLogs: snap.collectionLogs,
          auditLogs: snap.auditLogs,
        });
      }
      setDaySheets(snap.daySheets);
      setArRecords(snap.arRecords);
      setFollowups(snap.followups);
      setCollectionLogs(snap.collectionLogs || []);
      if (snap.auditLogs.length > 0 && currentUser?.role === 'ADMIN') {
        setAuditLogs(snap.auditLogs);
      }
      if (snap.daySheets.length > 0) {
        setSelectedDate(snap.daySheets[0].date);
      }
      persistGoogleConfig({ lastSyncedAt: snap.restoredAt });
      pushToast(
        'success',
        `Restored ${snap.daySheets.length} daily sheets & ${snap.arRecords.length} AR records from Google Sheets.`
      );
    } catch (err) {
      handleGoogleApiError(err, 'Could not restore backup from Google Sheets.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const autoSyncDayToGoogle = useCallback(
    async (sheet: DailyCashSheet, allSheets: DailyCashSheet[], nextAr: ArRecord[]) => {
      if (!googleToken || !syncConfig.googleSpreadsheetId || !syncConfig.autoSync) return false;
      try {
        const res = await syncDayToGoogleSheetBackup(
          googleToken,
          syncConfig.googleSpreadsheetId,
          syncConfig.businessName,
          sheet,
          allSheets,
          nextAr
        );
        persistGoogleConfig({ lastSyncedAt: res.syncedAt });
        return true;
      } catch (err) {
        handleGoogleApiError(err, 'Auto-sync to Google Sheets failed.');
        return false;
      }
    },
    [googleToken, syncConfig.googleSpreadsheetId, syncConfig.autoSync, syncConfig.businessName, persistGoogleConfig, handleGoogleApiError]
  );

  /* ==================== SHEET & AR ACTIONS ==================== */

  const handleSaveDaySheet = async (sheet: DailyCashSheet, showToast = true) => {
    if (!currentUser) return;
    setSavingSheet(true);
    try {
      const nextSheets = [sheet, ...daySheets.filter((s) => s.date !== sheet.date)].sort((a, b) =>
        b.date.localeCompare(a.date)
      );

      const res = await saveDaySheetApi(syncConfig, sessionToken, currentUser, sheet, daySheets, arRecords);
      if (!res.ok || !res.data) {
        if (res.code === 'UNAUTHORIZED') return handleForceLogout(res.error);
        pushToast('error', res.error || 'Save failed.');
        return;
      }
      setDaySheets(nextSheets);
      setArRecords(res.data.arRecords);
      const nextCfg = { ...syncConfig, lastSyncedAt: res.data.syncedAt };
      setSyncConfig(nextCfg);
      saveSyncConfig(nextCfg);
      const syncedGoogle = await autoSyncDayToGoogle(sheet, nextSheets, res.data.arRecords);
      if (showToast) {
        pushToast(
          'success',
          isLive || syncedGoogle
            ? `Saved & live-synced DAY_${sheet.date} + MONTH_${sheet.date.slice(0, 7)} to Google Sheet.`
            : `Saved ${formatDisplayDate(sheet.date)} & updated AR Pending list.`
        );
      }
    } catch {
      pushToast('error', 'Save failed. Please check your permissions or connection.');
    } finally {
      setSavingSheet(false);
    }
  };

  const handleCreateDateSheet = async (date: string, carryForwardCash: number) => {
    if (!currentUser) return;
    if (daySheets.some((s) => s.date === date)) {
      setSelectedDate(date);
      pushToast('info', `Switched to existing sheet ${formatDisplayDate(date)}.`);
      return;
    }
    const newSheet: DailyCashSheet = {
      date,
      openingCash: carryForwardCash,
      rows: [
        {
          rowId: generateId('R'),
          sno: 1,
          particulars: 'OPENING CASH',
          voucherNo: '',
          category: 'Opening',
          cashIn: carryForwardCash,
          cashOut: 0,
          phonePe: 0,
          debtors: 0,
          pending: 0,
          statusAction: carryForwardCash > 0 ? 'CARRIED FORWARD' : '',
          mobileNo: '',
          remarks: '',
          highlight: '',
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    setSelectedDate(date);
    await handleSaveDaySheet(newSheet, false);
    pushToast(
      'success',
      `Created sheet ${formatDisplayDate(date)} with Opening Cash ${formatINRDec(carryForwardCash)}.`
    );
  };

  const handleRecordRecovery = async (payload: {
    arRecord: ArRecord;
    amount: number;
    date: string;
    paymentMode: PaymentMode;
    notes: string;
  }) => {
    if (!currentUser) return;

    const res = await recordArRecoveryApi(
      syncConfig,
      sessionToken,
      currentUser,
      payload,
      daySheets,
      arRecords,
      collectionLogs
    );
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Could not record recovery.');
      return;
    }
    setDaySheets(res.data.daySheets);
    setArRecords(res.data.arRecords);
    setCollectionLogs(res.data.collectionLogs);
    setCollectRecord(null);
    if (googleToken && syncConfig.googleSpreadsheetId && syncConfig.autoSync) {
      try {
        const sRes = await syncRecoveryToGoogleSheetBackup(
          googleToken,
          syncConfig.googleSpreadsheetId,
          syncConfig.businessName,
          {
            recoverySheet: res.data.recoveryDaySheet,
            sourceSheet: res.data.updatedSourceSheet,
            allDaySheets: res.data.daySheets,
            arRecords: res.data.arRecords,
            collectionLogs: res.data.collectionLogs,
          }
        );
        persistGoogleConfig({ lastSyncedAt: sRes.syncedAt });
      } catch (err) {
        handleGoogleApiError(err, 'Recovery saved locally, but Google Sheets auto-sync failed.');
      }
    }
    pushToast(
      'success',
      `Collected ${formatINRDec(payload.amount)} via ${payload.paymentMode} on ${formatDisplayDate(payload.date)} & marked on ${formatDisplayDate(payload.arRecord.sourceDate)} sheet.`
    );
  };

  const handleUpdateArPhone = async (arId: string, phone: string) => {
    if (!currentUser) return;
    const targetRec = arRecords.find((r) => r.arId === arId);
    const nextAr = arRecords.map((r) => (r.arId === arId ? { ...r, phone } : r));
    let updatedSourceSheet: DailyCashSheet | null = null;
    const nextSheets = daySheets.map((sheet) => {
      if (!targetRec || sheet.date !== targetRec.sourceDate) return sheet;
      const updated: DailyCashSheet = {
        ...sheet,
        rows: sheet.rows.map((row, idx) => {
          const matchesRow =
            row.rowId === targetRec.rowId ||
            String(idx + 1) === targetRec.rowId ||
            String(row.sno) === targetRec.rowId;
          return matchesRow ? { ...row, mobileNo: phone } : row;
        }),
        updatedAt: new Date().toISOString(),
      };
      updatedSourceSheet = updated;
      return updated;
    });

    const res = await updateArMetaApi(syncConfig, sessionToken, currentUser, { arId, phone });
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to save phone.');
      return;
    }
    setArRecords(nextAr);
    if (targetRec) {
      setDaySheets(nextSheets);
      if (updatedSourceSheet) {
        await autoSyncDayToGoogle(updatedSourceSheet, nextSheets, nextAr);
      }
    }
    pushToast('success', phone ? 'Mobile / WhatsApp number saved & synced.' : 'Mobile number cleared.');
  };

  const handleAddFollowup = async (payload: {
    invoiceId: string;
    partyName: string;
    date: string;
    actionType: FollowupActionType;
    remark: string;
    nextDate: string;
  }) => {
    if (!currentUser) return;
    const res = await addFollowupApi(syncConfig, sessionToken, currentUser, payload);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to log follow-up.');
      return;
    }
    const nextFollowups = [res.data.followup, ...followups];
    setFollowups(nextFollowups);
    const nextAr = payload.nextDate
      ? arRecords.map((r) => (r.arId === payload.invoiceId ? { ...r, nextFollowupDate: payload.nextDate } : r))
      : arRecords;
    if (payload.nextDate) {
      setArRecords(nextAr);
    }
    if (googleToken && syncConfig.googleSpreadsheetId && syncConfig.autoSync) {
      try {
        const sRes = await syncFollowupsAndArToBackup(
          googleToken,
          syncConfig.googleSpreadsheetId,
          nextAr,
          nextFollowups
        );
        persistGoogleConfig({ lastSyncedAt: sRes.syncedAt });
      } catch (err) {
        handleGoogleApiError(err, 'Follow-up auto-sync failed.');
      }
    }
    pushToast('success', `Follow-up logged for ${payload.partyName}.`);
  };

  /* ==================== DANGER ZONE HANDLERS ==================== */

  const handleDeleteDay = async (date: string, dangerPassword: string): Promise<boolean> => {
    if (!currentUser) return false;
    const res = await deleteDaySheetApi(syncConfig, sessionToken, currentUser, date, dangerPassword);
    if (!res.ok) {
      pushToast('error', res.error || 'Deletion blocked.');
      return false;
    }
    if (googleToken && syncConfig.googleSpreadsheetId) {
      const monthKey = date.slice(0, 7);
      const remainingInMonth = daySheets.filter((s) => s.date !== date && s.date.startsWith(monthKey));
      const tabsToDelete = [`DAY_${date}`];
      if (remainingInMonth.length === 0) tabsToDelete.push(`MONTH_${monthKey}`);
      try {
        await deleteBackupTabs(googleToken, syncConfig.googleSpreadsheetId, tabsToDelete);
        const remainingAr = arRecords.filter((r) => r.sourceDate !== date);
        const sRes = await syncFollowupsAndArToBackup(
          googleToken,
          syncConfig.googleSpreadsheetId,
          remainingAr,
          followups
        );
        persistGoogleConfig({ lastSyncedAt: sRes.syncedAt });
      } catch (err) {
        handleGoogleApiError(err, 'Deleted locally, but could not remove tab from Google Sheets.');
      }
    }
    await loadBootstrap(currentUser, sessionToken, syncConfig);
    pushToast('success', `Deleted DAY_${date} sheet.`);
    return true;
  };

  const handleDeleteMonth = async (monthKey: string, dangerPassword: string): Promise<boolean> => {
    if (!currentUser) return false;
    const res = await deleteMonthSheetsApi(syncConfig, sessionToken, currentUser, monthKey, dangerPassword);
    if (!res.ok) {
      pushToast('error', res.error || 'Deletion blocked.');
      return false;
    }
    if (googleToken && syncConfig.googleSpreadsheetId) {
      const tabsToDelete = [
        ...daySheets.filter((s) => s.date.startsWith(monthKey)).map((s) => `DAY_${s.date}`),
        `MONTH_${monthKey}`,
      ];
      try {
        await deleteBackupTabs(googleToken, syncConfig.googleSpreadsheetId, tabsToDelete);
        const remainingAr = arRecords.filter((r) => !r.sourceDate.startsWith(monthKey));
        const sRes = await syncFollowupsAndArToBackup(
          googleToken,
          syncConfig.googleSpreadsheetId,
          remainingAr,
          followups
        );
        persistGoogleConfig({ lastSyncedAt: sRes.syncedAt });
      } catch (err) {
        handleGoogleApiError(err, 'Deleted locally, but could not remove month tabs from Google Sheets.');
      }
    }
    await loadBootstrap(currentUser, sessionToken, syncConfig);
    pushToast('success', `Deleted all sheets for MONTH_${monthKey}.`);
    return true;
  };

  const handleWipeAll = async (dangerPassword: string, confirmText: string): Promise<boolean> => {
    if (!currentUser) return false;
    const res = await wipeAllDataApi(syncConfig, sessionToken, currentUser, dangerPassword, confirmText);
    if (!res.ok) {
      pushToast('error', res.error || 'Wipe blocked.');
      return false;
    }
    if (googleToken && syncConfig.googleSpreadsheetId) {
      const months = Array.from(new Set(daySheets.map((s) => s.date.slice(0, 7))));
      const tabsToDelete = [
        ...daySheets.map((s) => `DAY_${s.date}`),
        ...months.map((m) => `MONTH_${m}`),
      ];
      try {
        if (tabsToDelete.length > 0) {
          await deleteBackupTabs(googleToken, syncConfig.googleSpreadsheetId, tabsToDelete);
        }
        const sRes = await syncFollowupsAndArToBackup(
          googleToken,
          syncConfig.googleSpreadsheetId,
          [],
          []
        );
        persistGoogleConfig({ lastSyncedAt: sRes.syncedAt });
      } catch (err) {
        handleGoogleApiError(err, 'Wiped locally, but could not clear Google Sheet backup tabs.');
      }
    }
    await loadBootstrap(currentUser, sessionToken, syncConfig);
    pushToast('success', 'All live cash, month & AR records wiped.');
    return true;
  };

  const handleChangeDangerPassword = async (oldPass: string, newPass: string): Promise<boolean> => {
    if (!currentUser) return false;
    const res = await updateDangerPasswordApi(syncConfig, sessionToken, currentUser, oldPass, newPass);
    if (!res.ok) {
      pushToast('error', res.error || 'Could not change password.');
      return false;
    }
    pushToast('success', 'Danger Zone delete password updated.');
    return true;
  };

  const handleRestoreSample = async () => {
    if (!currentUser) return;
    await restoreSampleBhagwatiDataApi(currentUser);
    await loadBootstrap(currentUser, sessionToken, syncConfig);
    setSelectedDate('2026-12-07');
    pushToast('success', 'Restored Bhagwati Tiles 07-12-2026 PDF dataset.');
  };

  /* ==================== ADMIN USERS ==================== */

  const handleApproveUser = async (user: AppUser, role: UserRole) => {
    if (!currentUser) return;
    setBusyUserId(user.userId);
    try {
      const res = await updateUserStatusApi(syncConfig, sessionToken, currentUser, user.userId, 'ACTIVE', role);
      if (!res.ok) return pushToast('error', res.error || 'Failed.');
      await loadBootstrap(currentUser, sessionToken, syncConfig);
      pushToast('success', `Approved ${user.name} as ${role}.`);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleUserStatus = async (user: AppUser, status: UserStatus) => {
    if (!currentUser) return;
    setBusyUserId(user.userId);
    try {
      const res = await updateUserStatusApi(syncConfig, sessionToken, currentUser, user.userId, status);
      if (!res.ok) return pushToast('error', res.error || 'Failed.');
      await loadBootstrap(currentUser, sessionToken, syncConfig);
      pushToast('success', `${user.name} marked ${status}.`);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleChangeUserRole = async (user: AppUser, role: UserRole) => {
    if (!currentUser) return;
    setBusyUserId(user.userId);
    try {
      const res = await updateUserRoleApi(syncConfig, sessionToken, currentUser, user.userId, role);
      if (!res.ok) return pushToast('error', res.error || 'Failed.');
      await loadBootstrap(currentUser, sessionToken, syncConfig);
      pushToast('success', `${user.name} role changed to ${role}.`);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetPin = async (newPin: string) => {
    if (!currentUser || !resetPinUser) return;
    const res = await resetUserPinApi(syncConfig, sessionToken, currentUser, resetPinUser.userId, newPin);
    if (!res.ok) return pushToast('error', res.error || 'Failed.');
    setResetPinUser(null);
    await loadBootstrap(currentUser, sessionToken, syncConfig);
    pushToast('success', `PIN reset for ${resetPinUser.name}.`);
  };

  const handleConfirmRejectUser = async () => {
    if (!currentUser || !rejectUser) return;
    const res = await deleteUserApi(syncConfig, sessionToken, currentUser, rejectUser.userId);
    if (!res.ok) return pushToast('error', res.error || 'Failed.');
    setRejectUser(null);
    await loadBootstrap(currentUser, sessionToken, syncConfig);
    pushToast('success', 'User request removed.');
  };

  const pendingUsersCount = useMemo(() => users.filter((u) => u.status === 'PENDING').length, [users]);
  const openArCount = useMemo(() => arRecords.filter((r) => r.balanceDue > 0 && r.status !== 'Settled').length, [arRecords]);
  const followupsDueCount = useMemo(() => {
    const today = todayIso();
    return arRecords.filter(
      (r) => r.balanceDue > 0 && r.status !== 'Settled' && r.nextFollowupDate && r.nextFollowupDate <= today
    ).length;
  }, [arRecords]);

  if (!currentUser) {
    return (
      <>
        <LoginGate
          config={syncConfig}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onAuthenticated={handleAuthenticated}
          onOpenSyncSetup={() => setSyncModalOpen(true)}
        />
        {syncModalOpen && (
          <SheetSyncModal
            config={syncConfig}
            canSyncNow={false}
            googleEmail={googleUser?.email || syncConfig.googleAccountEmail || null}
            googleConnected={googleConnected}
            googleBusy={googleBusy}
            googleError={googleError}
            daySheetCount={daySheets.length}
            arCount={arRecords.length}
            onGoogleSignIn={handleGoogleSignIn}
            onGoogleSignOut={handleGoogleSignOut}
            onGoogleCreateNewSheet={handleGoogleCreateNewSheet}
            onGoogleLinkSheetId={handleGoogleLinkSheetId}
            onGoogleBackupAll={handleGoogleBackupAll}
            onGoogleRestoreAll={handleGoogleRestoreAll}
            onClose={() => setSyncModalOpen(false)}
            onSaveConfig={handleSaveConfig}
            onSyncNow={async () => {}}
            onPushAll={async () => {}}
          />
        )}
        <ToastHost toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const adminOnlyTab = activeTab === 'users' || activeTab === 'audit' || activeTab === 'danger';
  const safeTab: ActiveTab = adminOnlyTab && currentUser.role !== 'ADMIN' ? 'register' : activeTab;
  const meta = PAGE_META[safeTab];

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-[#070C17] text-slate-900 dark:text-slate-100 flex">
      <Sidebar
        user={currentUser}
        businessName={syncConfig.businessName}
        activeTab={safeTab}
        pendingUsersCount={pendingUsersCount}
        followupsDueCount={followupsDueCount}
        openArCount={openArCount}
        collectionsCount={collectionLogs.length}
        isLiveSheets={isLive || isGoogleBackupLive}
        darkMode={darkMode}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectTab={setActiveTab}
        onToggleDark={() => setDarkMode((d) => !d)}
        onOpenSync={() => setSyncModalOpen(true)}
        onLogout={handleLogout}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#0A1120]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800/90 px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-400 hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate">
                {meta.title}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 truncate">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden xl:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {isGoogleBackupLive ? 'Sheet Backup Live' : isLive ? 'Live Google Sheet' : 'Local Mode'} ·{' '}
              <span className="font-mono">
                {syncConfig.lastSyncedAt ? formatDateTime(syncConfig.lastSyncedAt) : 'Not synced'}
              </span>
            </span>

            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                isGoogleBackupLive || isLive
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20'
              }`}
            >
              {isGoogleBackupLive || isLive ? (
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              ) : (
                <Cloud className="w-3.5 h-3.5 shrink-0" />
              )}
              {isGoogleBackupLive || isLive ? 'Sheet Sync Live' : 'Sheet Sync'}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => loadBootstrap(currentUser, sessionToken, syncConfig, true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1626] text-slate-700 dark:text-slate-200 hover:bg-slate-800/60 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Sync Now
            </button>

            {currentUser.role === 'ADMIN' && (
              <button
                type="button"
                onClick={() => setSyncModalOpen(true)}
                aria-label="Sheet Sync Settings"
                className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-800/60 cursor-pointer shrink-0"
              >
                <Database className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>

        {/* Print header */}
        <div className="hidden print-only px-2 pb-3 mb-3 border-b border-slate-300">
          <div className="flex items-baseline justify-between">
            <div>
              <h1 className="text-xl font-bold text-slate-900">{syncConfig.businessName}</h1>
              <p className="text-xs text-slate-600">{meta.title}</p>
            </div>
            <p className="text-xs font-mono text-slate-600">
              Printed {formatDateShort(todayIso())} · {currentUser.name}
            </p>
          </div>
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1600px] w-full mx-auto print-full">
          {safeTab === 'register' && (
            <DailyRegisterView
              role={currentUser.role}
              businessName={syncConfig.businessName}
              billingHelpline={syncConfig.billingHelpline || DEFAULT_BILLING_HELPLINE}
              daySheets={daySheets}
              arRecords={arRecords}
              monthlySummaries={monthlySummaries}
              selectedDate={selectedDate}
              saving={savingSheet}
              isLiveSheets={isLive || isGoogleBackupLive}
              onSelectDate={setSelectedDate}
              onSaveDaySheet={handleSaveDaySheet}
              onCreateDateSheet={handleCreateDateSheet}
              onPrint={() => window.print()}
            />
          )}

          {safeTab === 'dashboard' && (
            <DashboardView
              darkMode={darkMode}
              daySheets={daySheets}
              arRecords={arRecords}
              onFilterBucket={(b) => {
                setBucketFilter(b);
                setActiveTab('ar');
              }}
              onOpenParty={setDrawerParty}
              onOpenRegister={() => setActiveTab('register')}
              onOpenFollowups={() => setActiveTab('followups')}
              onPrint={() => window.print()}
            />
          )}

          {safeTab === 'ar' && (
            <ArAgeingView
              role={currentUser.role}
              businessName={syncConfig.businessName}
              billingHelpline={syncConfig.billingHelpline || DEFAULT_BILLING_HELPLINE}
              records={arRecords}
              activeBucketFilter={bucketFilter}
              onChangeBucketFilter={setBucketFilter}
              onCollect={setCollectRecord}
              onOpenParty={setDrawerParty}
              onUpdatePhone={handleUpdateArPhone}
              onPrint={() => window.print()}
            />
          )}

          {safeTab === 'followups' && (
            <FollowupQueueView
              role={currentUser.role}
              businessName={syncConfig.businessName}
              billingHelpline={syncConfig.billingHelpline || DEFAULT_BILLING_HELPLINE}
              records={arRecords}
              followups={followups}
              onOpenParty={setDrawerParty}
              onUpdatePhone={handleUpdateArPhone}
              onNotify={pushToast}
            />
          )}

          {safeTab === 'collections' && (
            <CollectionsView
              businessName={syncConfig.businessName}
              billingHelpline={syncConfig.billingHelpline || DEFAULT_BILLING_HELPLINE}
              collections={collectionLogs}
              onOpenParty={setDrawerParty}
              onJumpToDateSheet={(d) => {
                setSelectedDate(d);
                setActiveTab('register');
              }}
              onNotify={pushToast}
            />
          )}

          {safeTab === 'users' && currentUser.role === 'ADMIN' && (
            <AdminUsersView
              currentUser={currentUser}
              users={users}
              busyUserId={busyUserId}
              onApproveUser={handleApproveUser}
              onRejectUser={setRejectUser}
              onToggleStatus={handleToggleUserStatus}
              onChangeRole={handleChangeUserRole}
              onOpenResetPin={setResetPinUser}
            />
          )}

          {safeTab === 'audit' && currentUser.role === 'ADMIN' && (
            <AuditLogsView logs={auditLogs} />
          )}

          {safeTab === 'danger' && currentUser.role === 'ADMIN' && (
            <DangerZoneView
              isLiveSheets={isLive || isGoogleBackupLive}
              daySheets={daySheets}
              monthlySummaries={monthlySummaries}
              onDeleteDay={handleDeleteDay}
              onDeleteMonth={handleDeleteMonth}
              onWipeAll={handleWipeAll}
              onChangePassword={handleChangeDangerPassword}
              onRestoreBhagwatiSample={handleRestoreSample}
            />
          )}
        </main>
      </div>

      <PartyDrawer
        partyName={drawerParty}
        businessName={syncConfig.businessName}
        billingHelpline={syncConfig.billingHelpline || DEFAULT_BILLING_HELPLINE}
        role={currentUser.role}
        records={arRecords}
        followups={followups}
        onClose={() => setDrawerParty(null)}
        onCollect={setCollectRecord}
        onUpdatePhone={handleUpdateArPhone}
        onAddFollowup={handleAddFollowup}
      />

      {collectRecord && (
        <RecordArRecoveryModal
          record={collectRecord}
          defaultDate={todayIso()}
          onClose={() => setCollectRecord(null)}
          onSubmit={handleRecordRecovery}
        />
      )}

      {syncModalOpen && (
        <SheetSyncModal
          config={syncConfig}
          canSyncNow={true}
          googleEmail={googleUser?.email || syncConfig.googleAccountEmail || null}
          googleConnected={googleConnected}
          googleBusy={googleBusy}
          googleError={googleError}
          daySheetCount={daySheets.length}
          arCount={arRecords.length}
          onGoogleSignIn={handleGoogleSignIn}
          onGoogleSignOut={handleGoogleSignOut}
          onGoogleCreateNewSheet={handleGoogleCreateNewSheet}
          onGoogleLinkSheetId={handleGoogleLinkSheetId}
          onGoogleBackupAll={handleGoogleBackupAll}
          onGoogleRestoreAll={handleGoogleRestoreAll}
          onClose={() => setSyncModalOpen(false)}
          onSaveConfig={handleSaveConfig}
          onSyncNow={() => loadBootstrap(currentUser, sessionToken, syncConfig, true)}
          onPushAll={handlePushAllToSheets}
        />
      )}

      {rejectUser && (
        <ConfirmDeleteModal
          title={`Reject ${rejectUser.name}?`}
          description={`Remove the pending access request for ${rejectUser.emailOrUsername}.`}
          onClose={() => setRejectUser(null)}
          onConfirm={handleConfirmRejectUser}
        />
      )}

      {resetPinUser && (
        <ResetPinModal
          user={resetPinUser}
          onClose={() => setResetPinUser(null)}
          onSubmit={handleResetPin}
        />
      )}

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
