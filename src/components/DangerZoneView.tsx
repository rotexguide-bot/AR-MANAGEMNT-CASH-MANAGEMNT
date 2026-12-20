import React, { useState } from 'react';
import {
  AlertTriangle,
  Trash2,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import { DailyCashSheet, MonthlySummary } from '../types';
import { formatDisplayDate } from '../lib/format';

interface DangerZoneViewProps {
  isLiveSheets: boolean;
  daySheets: DailyCashSheet[];
  monthlySummaries: MonthlySummary[];
  onDeleteDay: (date: string, dangerPassword: string) => Promise<boolean>;
  onDeleteMonth: (monthKey: string, dangerPassword: string) => Promise<boolean>;
  onWipeAll: (dangerPassword: string, confirmText: string) => Promise<boolean>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  onRestoreBhagwatiSample: () => Promise<void>;
}

export const DangerZoneView: React.FC<DangerZoneViewProps> = ({
  isLiveSheets,
  daySheets,
  monthlySummaries,
  onDeleteDay,
  onDeleteMonth,
  onWipeAll,
  onChangePassword,
  onRestoreBhagwatiSample,
}) => {
  const [selectedDay, setSelectedDay] = useState(daySheets[0]?.date || '');
  const [selectedMonth, setSelectedMonth] = useState(monthlySummaries[0]?.monthKey || '');
  const [dayPass, setDayPass] = useState('');
  const [monthPass, setMonthPass] = useState('');
  const [wipePass, setWipePass] = useState('');
  const [wipeConfirm, setWipeConfirm] = useState('');
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const handleDeleteDay = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = selectedDay || daySheets[0]?.date;
    if (!target || !dayPass.trim()) return;
    setBusy('day');
    try {
      const ok = await onDeleteDay(target, dayPass);
      if (ok) setDayPass('');
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteMonth = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = selectedMonth || monthlySummaries[0]?.monthKey;
    if (!target || !monthPass.trim()) return;
    setBusy('month');
    try {
      const ok = await onDeleteMonth(target, monthPass);
      if (ok) setMonthPass('');
    } finally {
      setBusy(null);
    }
  };

  const handleWipeAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wipePass.trim() || wipeConfirm.trim().toUpperCase() !== 'DELETE') return;
    setBusy('wipe');
    try {
      const ok = await onWipeAll(wipePass, wipeConfirm);
      if (ok) {
        setWipePass('');
        setWipeConfirm('');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleChangePass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPass.trim() || newPass.trim().length < 6) return;
    setBusy('pass');
    try {
      const ok = await onChangePassword(oldPass, newPass);
      if (ok) {
        setOldPass('');
        setNewPass('');
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Warning header */}
      <div className="p-5 rounded-xl bg-rose-950/35 border border-rose-500/40 flex items-start gap-3.5">
        <ShieldAlert className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-rose-200">
            Danger Zone — Password-Protected Data Deletion
          </h2>
          <p className="text-xs text-rose-300/90 leading-relaxed">
            Every delete action here requires your dedicated Danger Zone password (verified server-side in Google Sheets <span className="font-mono">App_Config</span>). Staff, Editors, and Viewers cannot access this section.
          </p>
          {!isLiveSheets && (
            <p className="text-[11px] font-mono text-rose-300/80 pt-1">
              Initial setup password: DELETE@2026 (change it immediately below before sharing).
            </p>
          )}
        </div>
      </div>

      {/* Delete Day & Delete Month */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Delete Single Date Sheet */}
        <form
          onSubmit={handleDeleteDay}
          className="bg-white dark:bg-[#0E1626] border border-rose-300/50 dark:border-rose-900/70 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-start gap-2.5">
            <Trash2 className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Delete Single Date Sheet
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Removes the selected <span className="font-mono">DAY_YYYY-MM-DD</span> tab and recalculates monthly &amp; AR summaries.
              </p>
            </div>
          </div>

          <select
            aria-label="Select date sheet to delete"
            value={selectedDay || daySheets[0]?.date || ''}
            onChange={(e) => setSelectedDay(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
          >
            {daySheets.length === 0 && <option value="">No date sheets available</option>}
            {daySheets.map((s) => (
              <option key={s.date} value={s.date}>
                DAY_{s.date} ({formatDisplayDate(s.date)} · {s.rows.length} rows)
              </option>
            ))}
          </select>

          <input
            type="password"
            required
            value={dayPass}
            onChange={(e) => setDayPass(e.target.value)}
            placeholder="Enter Danger Zone password"
            className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
          />

          <button
            type="submit"
            disabled={busy !== null || daySheets.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer disabled:opacity-50"
          >
            {busy === 'day' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
            Delete Selected Date
          </button>
        </form>

        {/* Delete Entire Month */}
        <form
          onSubmit={handleDeleteMonth}
          className="bg-white dark:bg-[#0E1626] border border-rose-300/50 dark:border-rose-900/70 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Delete Entire Month Data
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Deletes all daily tabs in that month and removes its <span className="font-mono">MONTH_YYYY-MM</span> tab.
              </p>
            </div>
          </div>

          <select
            aria-label="Select month to delete"
            value={selectedMonth || monthlySummaries[0]?.monthKey || ''}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
          >
            {monthlySummaries.length === 0 && <option value="">No months available</option>}
            {monthlySummaries.map((m) => (
              <option key={m.monthKey} value={m.monthKey}>
                MONTH_{m.monthKey} ({m.label} · {m.days.length} days)
              </option>
            ))}
          </select>

          <input
            type="password"
            required
            value={monthPass}
            onChange={(e) => setMonthPass(e.target.value)}
            placeholder="Enter Danger Zone password"
            className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
          />

          <button
            type="submit"
            disabled={busy !== null || monthlySummaries.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer disabled:opacity-50"
          >
            {busy === 'month' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
            Delete Entire Month
          </button>
        </form>
      </div>

      {/* Wipe ALL Live Data */}
      <form
        onSubmit={handleWipeAll}
        className="bg-rose-950/20 dark:bg-rose-950/25 border border-rose-500/50 rounded-xl p-5 space-y-4"
      >
        <div>
          <h3 className="text-sm font-semibold text-rose-200">
            Wipe All Live Cash, Month &amp; AR Data
          </h3>
          <p className="text-xs text-rose-300/80 mt-0.5">
            Permanently deletes all <span className="font-mono">DAY_*</span> tabs, <span className="font-mono">MONTH_*</span> tabs, <span className="font-mono">AR_Pending_Master</span> rows, and follow-up logs. User accounts and Audit Logs remain intact.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            required
            value={wipeConfirm}
            onChange={(e) => setWipeConfirm(e.target.value)}
            placeholder='Type DELETE to confirm'
            className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-rose-500/40 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
          />
          <input
            type="password"
            required
            value={wipePass}
            onChange={(e) => setWipePass(e.target.value)}
            placeholder="Enter Danger Zone password"
            className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-rose-500/40 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
          />
        </div>

        <button
          type="submit"
          disabled={busy !== null || wipeConfirm.trim().toUpperCase() !== 'DELETE'}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-rose-700 hover:bg-rose-600 text-white cursor-pointer disabled:opacity-40"
        >
          {busy === 'wipe' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
          Wipe All Live Data
        </button>
      </form>

      {/* Change Danger Password + Demo Restore */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={handleChangePass}
          className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-start gap-2.5">
            <KeyRound className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Change Danger Zone Password
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Stored as a salted SHA-256 hash — nobody can delete data without this password.
              </p>
            </div>
          </div>

          <input
            type="password"
            required
            value={oldPass}
            onChange={(e) => setOldPass(e.target.value)}
            placeholder="Current password"
            className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
          />
          <input
            type="password"
            required
            minLength={6}
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            placeholder="New password (min 6 chars)"
            className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
          />

          <button
            type="submit"
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer disabled:opacity-50"
          >
            Update Delete Password
          </button>
        </form>

        {!isLiveSheets && (
          <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <RotateCcw className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Reload Bhagwati Tiles Sample Register
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Demo mode helper: restores the exact 31-row <span className="font-mono">07-12-2026</span> PDF register and its derived Debtors/Pending AR list.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onRestoreBhagwatiSample}
              className="self-start inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore 07-12-2026 PDF Data
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
