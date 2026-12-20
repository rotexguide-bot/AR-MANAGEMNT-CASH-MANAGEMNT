import React, { useState } from 'react';
import {
  X,
  Copy,
  Check,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  UploadCloud,
  DownloadCloud,
  ExternalLink,
  LogOut,
  FilePlus2,
  Link2,
} from 'lucide-react';
import { AppUser, ArRecord, PaymentMode, SyncConfig } from '../types';
import { APPS_SCRIPT_CODE, DEPLOYMENT_STEPS, downloadAppsScriptFile } from '../lib/appsScriptTemplate';
import { testSheetsConnection } from '../lib/api';
import { DEFAULT_BILLING_HELPLINE, formatDateTime, formatINRDec, sanitizeAppsScriptUrl, todayIso } from '../lib/format';
import { extractSpreadsheetIdFromUrl } from '../lib/googleSheetsBackup';
import { GoogleSignInButton } from './GoogleSignInButton';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  maxWidth?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  onClose,
  children,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
    <div className="fixed inset-0 bg-slate-950/65 backdrop-blur-[1px]" onClick={onClose} />
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`relative z-10 w-full ${maxWidth} max-h-[90vh] flex flex-col bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden`}
    >
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 shrink-0">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h2>
          {subtitle && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-6 overflow-y-auto flex-1">{children}</div>
    </div>
  </div>
);

/* ==================== RECORD AR RECOVERY MODAL ==================== */

interface RecordArRecoveryModalProps {
  record: ArRecord;
  defaultDate: string;
  onClose: () => void;
  onSubmit: (payload: {
    arRecord: ArRecord;
    amount: number;
    date: string;
    paymentMode: PaymentMode;
    notes: string;
  }) => Promise<void>;
}

export const RecordArRecoveryModal: React.FC<RecordArRecoveryModalProps> = ({
  record,
  defaultDate,
  onClose,
  onSubmit,
}) => {
  const [amount, setAmount] = useState(String(record.balanceDue));
  const [date, setDate] = useState(defaultDate || todayIso());
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('PhonePe');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (Number.isNaN(num) || num <= 0 || num > record.balanceDue) {
      setError(`Amount must be between ₹1 and ${formatINRDec(record.balanceDue)}.`);
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        arRecord: record,
        amount: num,
        date,
        paymentMode,
        notes: notes.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={`Collect ${record.type} Payment`}
      subtitle={`${record.partyName}${record.voucherNo ? ` · Voucher #${record.voucherNo}` : ''}`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center justify-between py-2.5 px-3.5 rounded-lg bg-[#070C17] border border-slate-800 text-xs">
          <span className="text-slate-400">Pending Balance</span>
          <span className="font-mono font-bold tabular-nums text-orange-400">
            {formatINRDec(record.balanceDue)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Amount Collected (₹)</label>
            <input
              type="number"
              required
              min={1}
              max={record.balanceDue}
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-700 bg-[#070C17] text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Post to Date Sheet</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-700 bg-[#070C17] text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">Mode (updates Cash In or PhonePe column)</label>
          <select
            value={paymentMode}
            onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-700 bg-[#070C17] text-white"
          >
            <option value="PhonePe">PhonePe</option>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Bank/NEFT">Bank / NEFT</option>
            <option value="Cheque">Cheque</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">Reference / Notes</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., UTR number or cash handed to Raju Ji"
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-700 bg-[#070C17] text-white"
          />
        </div>

        <p className="text-[11px] text-slate-400">
          Automatically adds an AR RECOVERY row into the selected date sheet (Cash In / PhonePe) and reduces this AR balance.
        </p>

        {error && <p className="text-xs text-rose-400">{error}</p>}

        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs rounded-lg border border-slate-700 text-slate-300 cursor-pointer">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-60">
            {saving ? 'Posting...' : 'Record Recovery'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

/* ==================== SHEET SYNC & CODE.GS MODAL ==================== */

interface SheetSyncModalProps {
  config: SyncConfig;
  canSyncNow: boolean;
  googleEmail: string | null;
  googleConnected: boolean;
  googleBusy: boolean;
  googleError: string | null;
  daySheetCount: number;
  arCount: number;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onGoogleCreateNewSheet: () => Promise<void>;
  onGoogleLinkSheetId: (spreadsheetId: string) => Promise<void>;
  onGoogleBackupAll: () => Promise<void>;
  onGoogleRestoreAll: () => Promise<void>;
  onClose: () => void;
  onSaveConfig: (next: SyncConfig) => void;
  onSyncNow: () => Promise<void>;
  onPushAll: () => Promise<void>;
}

export const SheetSyncModal: React.FC<SheetSyncModalProps> = ({
  config,
  canSyncNow,
  googleEmail,
  googleConnected,
  googleBusy,
  googleError,
  daySheetCount,
  arCount,
  onGoogleSignIn,
  onGoogleSignOut,
  onGoogleCreateNewSheet,
  onGoogleLinkSheetId,
  onGoogleBackupAll,
  onGoogleRestoreAll,
  onClose,
  onSaveConfig,
  onSyncNow,
  onPushAll,
}) => {
  const [tab, setTab] = useState<'google' | 'connect' | 'script'>('google');
  const [url, setUrl] = useState(config.webAppUrl);
  const [businessName, setBusinessName] = useState(config.businessName);
  const [billingHelpline, setBillingHelpline] = useState(
    config.billingHelpline || DEFAULT_BILLING_HELPLINE
  );
  const [autoSync, setAutoSync] = useState(config.autoSync);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [linkErr, setLinkErr] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<'backup' | 'restore' | 'newSheet' | null>(null);

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testSheetsConnection(url);
      setTestResult(
        res.ok
          ? {
              ok: true,
              msg: res.data?.ready
                ? 'Connected! Ready to auto-sync DAY_*, MONTH_*, and AR_Pending_Master tabs.'
                : 'Reached URL, but setupSheets() has not been run yet in Apps Script.',
            }
          : { ok: false, msg: res.error || 'Connection failed.' }
      );
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    const trimmed = url.trim();
    if (trimmed && !sanitizeAppsScriptUrl(trimmed)) {
      setTestResult({ ok: false, msg: 'URL must start with https://script.google.com/macros/s/...' });
      return;
    }
    onSaveConfig({
      ...config,
      webAppUrl: trimmed,
      businessName: businessName.trim() || 'BHAGWATI TILES',
      billingHelpline: billingHelpline.trim() || DEFAULT_BILLING_HELPLINE,
      autoSync,
    });
    setTestResult({
      ok: true,
      msg: trimmed
        ? 'Settings saved! Click "Push All → Sheet" to upload your sheets.'
        : 'Settings saved.',
    });
  };

  const handleLinkExisting = async () => {
    setLinkErr('');
    const id = extractSpreadsheetIdFromUrl(sheetUrlInput);
    if (!id) {
      setLinkErr('Paste a valid Google Sheet link (docs.google.com/spreadsheets/d/...) or Spreadsheet ID.');
      return;
    }
    await onGoogleLinkSheetId(id);
    setSheetUrlInput('');
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore
    }
  };

  return (
    <ModalShell
      title="Google Sheets Live Sync & Backup"
      subtitle="Connect your Gmail account to auto-create and live-sync every daily cash sheet, monthly summary & AR backup."
      maxWidth="max-w-2xl"
      onClose={onClose}
    >
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/80 dark:bg-[#070C17] rounded-lg">
          <button
            type="button"
            onClick={() => setTab('google')}
            className={`py-1.5 px-2 text-xs font-medium rounded-md cursor-pointer truncate ${
              tab === 'google' ? 'bg-emerald-600 text-white' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Gmail Live Backup
          </button>
          <button
            type="button"
            onClick={() => setTab('connect')}
            className={`py-1.5 px-2 text-xs font-medium rounded-md cursor-pointer truncate ${
              tab === 'connect' ? 'bg-blue-600 text-white' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Settings &amp; Script URL
          </button>
          <button
            type="button"
            onClick={() => setTab('script')}
            className={`py-1.5 px-2 text-xs font-medium rounded-md cursor-pointer truncate ${
              tab === 'script' ? 'bg-blue-600 text-white' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Code.gs Guide
          </button>
        </div>

        {/* ==================== TAB 1: DIRECT GOOGLE ACCOUNT BACKUP ==================== */}
        {tab === 'google' && (
          <div className="space-y-4">
            {!googleConnected ? (
              <div className="p-6 rounded-xl bg-slate-50 dark:bg-[#070C17] border border-slate-200 dark:border-slate-800 text-center space-y-4">
                <div className="space-y-1.5">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Connect Google Sheet with your Gmail
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                    Sign in with Google to automatically create a live backup spreadsheet under your Gmail account (e.g., <span className="font-mono text-slate-700 dark:text-slate-200">rotexguide@gmail.com</span>). Every daily cash sheet, mobile number, payment recovery, and follow-up syncs automatically so you can restore anytime.
                  </p>
                </div>

                {googleError && (
                  <div className="flex items-start gap-2 text-xs text-left rounded-lg px-3 py-2.5 bg-rose-950/40 border border-rose-700 text-rose-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{googleError}</span>
                  </div>
                )}

                <div className="flex justify-center pt-1">
                  <GoogleSignInButton
                    onClick={onGoogleSignIn}
                    loading={googleBusy}
                    label="Sign in with Google"
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-500">
                  Accesses only spreadsheets created or opened by this app with your permission.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Connected Account & Sheet Card */}
                <div className="p-4 rounded-xl bg-emerald-950/25 border border-emerald-700/50 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-emerald-300">
                          Google Account Connected
                        </p>
                        <p className="text-xs font-mono text-slate-300 truncate">
                          {googleEmail || config.googleAccountEmail}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={googleBusy}
                      onClick={onGoogleSignOut}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Disconnect
                    </button>
                  </div>

                  {config.googleSpreadsheetId && (
                    <div className="pt-3 border-t border-emerald-800/40 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-400">Active Backup Spreadsheet</p>
                        <p className="text-sm font-medium text-white truncate">
                          {config.googleSheetTitle || `${config.businessName} — AR & Cash Backup`}
                        </p>
                        <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                          Last synced:{' '}
                          {config.lastSyncedAt ? formatDateTime(config.lastSyncedAt) : 'Not synced yet'}
                        </p>
                      </div>
                      <a
                        href={
                          config.googleSheetUrl ||
                          `https://docs.google.com/spreadsheets/d/${config.googleSpreadsheetId}/edit`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shrink-0"
                      >
                        Open Sheet
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>

                {googleError && (
                  <div className="flex items-start gap-2 text-xs rounded-lg px-3 py-2.5 bg-rose-950/40 border border-rose-700 text-rose-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{googleError}</span>
                  </div>
                )}

                {/* Auto-Sync Toggle */}
                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#070C17] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSync}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAutoSync(next);
                      onSaveConfig({ ...config, autoSync: next });
                    }}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="text-slate-900 dark:text-white">Live Auto-Sync (Recommended):</strong>{' '}
                    Automatically update your Google Sheet whenever you save a daily register, add a mobile number, record a payment recovery, or log a follow-up.
                  </span>
                </label>

                {/* Explicit Confirmation Prompt before destructive/overwrite operations */}
                {pendingConfirm ? (
                  <div className="p-4 rounded-xl border border-amber-600/60 bg-amber-950/30 space-y-3">
                    <p className="text-xs font-semibold text-amber-200">
                      {pendingConfirm === 'backup' &&
                        `Overwrite backup tabs in Google Sheet with current app data (${daySheetCount} daily sheets, ${arCount} AR entries, follow-ups & logs)?`}
                      {pendingConfirm === 'restore' &&
                        `Replace all local app data with the backup currently saved in "${config.googleSheetTitle || 'your Google Sheet'}"?`}
                      {pendingConfirm === 'newSheet' &&
                        `Create a brand-new Google Sheet backup file under ${googleEmail || 'your Gmail account'}?`}
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={googleBusy}
                        onClick={() => setPendingConfirm(null)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={googleBusy}
                        onClick={async () => {
                          const action = pendingConfirm;
                          setPendingConfirm(null);
                          if (action === 'backup') await onGoogleBackupAll();
                          if (action === 'restore') await onGoogleRestoreAll();
                          if (action === 'newSheet') await onGoogleCreateNewSheet();
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                      >
                        {googleBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Confirm
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      disabled={googleBusy || !config.googleSpreadsheetId}
                      onClick={() => setPendingConfirm('backup')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-50"
                    >
                      {googleBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                      Backup All Now
                    </button>
                    <button
                      type="button"
                      disabled={googleBusy || !config.googleSpreadsheetId}
                      onClick={() => setPendingConfirm('restore')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium rounded-lg border border-blue-600/60 text-blue-400 hover:bg-blue-500/10 cursor-pointer disabled:opacity-50"
                    >
                      <DownloadCloud className="w-3.5 h-3.5" />
                      Restore Backup
                    </button>
                    <button
                      type="button"
                      disabled={googleBusy}
                      onClick={() => setPendingConfirm('newSheet')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      New Sheet
                    </button>
                  </div>
                )}

                {/* Link an existing Google Sheet by URL/ID */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Or switch to an existing Google Sheet URL / ID
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={sheetUrlInput}
                      onChange={(e) => setSheetUrlInput(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={googleBusy || !sheetUrlInput.trim()}
                      onClick={handleLinkExisting}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-600 text-slate-200 hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Link Sheet
                    </button>
                  </div>
                  {linkErr && <p className="text-xs text-rose-400">{linkErr}</p>}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 2: BUSINESS SETTINGS & OPTIONAL APPS SCRIPT URL ==================== */}
        {tab === 'connect' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Business / Sheet Header Name
                </label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Bill Copy Helpline (WhatsApp Call No.)
                </label>
                <input
                  type="tel"
                  value={billingHelpline}
                  onChange={(e) =>
                    setBillingHelpline(e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 15))
                  }
                  placeholder="9950113960"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Optional: Google Apps Script Web App URL (for team-wide RBAC login)
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
              />
            </div>

            {testResult && (
              <div
                className={`flex items-start gap-2 text-xs rounded-lg px-3 py-2.5 border ${
                  testResult.ok
                    ? 'bg-emerald-950/40 border-emerald-700 text-emerald-300'
                    : 'bg-rose-950/40 border-rose-700 text-rose-300'
                }`}
              >
                {testResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                <span>{testResult.msg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Last synced:{' '}
                <strong className="font-mono text-slate-300">
                  {config.lastSyncedAt ? formatDateTime(config.lastSyncedAt) : 'Not synced'}
                </strong>
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={testing || !url.trim()}
                  onClick={handleTest}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                >
                  {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Test
                </button>
                {canSyncNow && url.trim() && (
                  <>
                    <button
                      type="button"
                      disabled={pushing}
                      onClick={async () => {
                        setPushing(true);
                        try {
                          await onPushAll();
                        } finally {
                          setPushing(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-600/50 text-emerald-300 hover:bg-emerald-500/15 cursor-pointer disabled:opacity-50"
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      Push All → Sheet
                    </button>
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={async () => {
                        setSyncing(true);
                        try {
                          await onSyncNow();
                        } finally {
                          setSyncing(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-blue-600/50 text-blue-300 hover:bg-blue-500/15 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                      Pull Latest
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleSave}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                >
                  Save Settings
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 3: CODE.GS GUIDE ==================== */}
        {tab === 'script' && (
          <div className="space-y-4">
            <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal pl-5 leading-relaxed">
              {DEPLOYMENT_STEPS.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>

            <div className="flex items-center justify-between gap-2 pt-2">
              <span className="text-xs font-mono font-medium text-slate-300">Code.gs</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy Code'}
                </button>
                <button
                  type="button"
                  onClick={downloadAppsScriptFile}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white text-slate-900 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download .gs
                </button>
              </div>
            </div>

            <pre className="max-h-64 overflow-auto text-[11px] font-mono leading-relaxed bg-[#050912] text-slate-200 p-4 rounded-lg border border-slate-800">
              {APPS_SCRIPT_CODE}
            </pre>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

/* ==================== CONFIRM DELETE MODAL ==================== */

export const ConfirmDeleteModal: React.FC<{
  title: string;
  description: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}> = ({ title, description, onClose, onConfirm }) => {
  const [busy, setBusy] = useState(false);
  return (
    <ModalShell title={title} maxWidth="max-w-md" onClose={onClose}>
      <div className="space-y-5">
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{description}</p>
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 cursor-pointer">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Removing...' : 'Confirm Delete'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* ==================== RESET USER PIN MODAL ==================== */

export const ResetPinModal: React.FC<{
  user: AppUser;
  onClose: () => void;
  onSubmit: (newPin: string) => Promise<void>;
}> = ({ user, onClose, onSubmit }) => {
  const [newPin, setNewPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.trim().length < 4) {
      setError('PIN must be at least 4 characters.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit(newPin.trim());
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={`Reset PIN · ${user.name}`} subtitle={user.emailOrUsername} maxWidth="max-w-sm" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <input
          type="text"
          required
          minLength={4}
          value={newPin}
          onChange={(e) => setNewPin(e.target.value)}
          placeholder="New PIN (min 4 chars)"
          className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-700 bg-[#070C17] text-white"
        />
        {error && <p className="text-xs text-rose-400">{error}</p>}
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs rounded-lg border border-slate-700 text-slate-300 cursor-pointer">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white cursor-pointer disabled:opacity-60">
            Save PIN
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
