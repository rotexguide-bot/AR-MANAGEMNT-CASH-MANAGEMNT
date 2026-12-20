import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  CalendarPlus,
  Download,
  Printer,
  Trash2,
  Save,
  Highlighter,
  Search,
  Layers,
  CalendarDays,
  Check,
  Loader2,
  Phone,
  MessageCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  ArRecord,
  DailyCashSheet,
  DailySheetRow,
  MonthlySummary,
  UserRole,
} from '../types';
import {
  DEFAULT_BILLING_HELPLINE,
  addDaysIso,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  computeDayTotals,
  downloadCsv,
  formatDisplayDate,
  formatINRDec,
  todayIso,
} from '../lib/format';
import { generateId } from '../lib/crypto';

interface DailyRegisterViewProps {
  role: UserRole;
  businessName: string;
  billingHelpline?: string;
  daySheets: DailyCashSheet[];
  arRecords?: ArRecord[];
  monthlySummaries: MonthlySummary[];
  selectedDate: string;
  saving: boolean;
  isLiveSheets: boolean;
  onSelectDate: (date: string) => void;
  onSaveDaySheet: (sheet: DailyCashSheet, showToast?: boolean) => Promise<void>;
  onCreateDateSheet: (date: string, carryForwardCash: number) => Promise<void>;
  onPrint: () => void;
}

const CATEGORIES = [
  'Opening',
  'Cash Sale',
  'Digital Sale',
  'Mixed Sale',
  'Part Pending',
  'Debtor',
  'Debtor Note',
  'AR Recovery',
  'Expense',
  'Freight',
  'Advance',
  'Return',
  'Commission',
  'Other',
];

export const DailyRegisterView: React.FC<DailyRegisterViewProps> = ({
  role,
  businessName,
  billingHelpline = DEFAULT_BILLING_HELPLINE,
  daySheets,
  arRecords = [],
  monthlySummaries,
  selectedDate,
  saving,
  isLiveSheets,
  onSelectDate,
  onSaveDaySheet,
  onCreateDateSheet,
  onPrint,
}) => {
  const canWrite = role === 'ADMIN' || role === 'EDITOR';
  const [mode, setMode] = useState<'day' | 'month'>('day');
  const [search, setSearch] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(
    selectedDate.slice(0, 7) || todayIso().slice(0, 7)
  );
  const [newDatePicker, setNewDatePicker] = useState(addDaysIso(selectedDate || todayIso(), 1));
  const [showCreateBox, setShowCreateBox] = useState(false);
  const [carryForward, setCarryForward] = useState(true);
  const [dirtySheet, setDirtySheet] = useState<DailyCashSheet | null>(null);
  const [autoSaving, setAutoSaving] = useState(false);
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<string | null>(null);

  const dirtySheetRef = useRef<DailyCashSheet | null>(null);
  const onSaveRef = useRef(onSaveDaySheet);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const canWriteRef = useRef(canWrite);

  useEffect(() => {
    dirtySheetRef.current = dirtySheet;
  }, [dirtySheet]);

  useEffect(() => {
    onSaveRef.current = onSaveDaySheet;
  }, [onSaveDaySheet]);

  useEffect(() => {
    canWriteRef.current = canWrite;
  }, [canWrite]);

  const flushDirtySheet = useCallback(async (showToast = false) => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const pending = dirtySheetRef.current;
    if (!pending || !canWriteRef.current) return;
    if (!showToast) setAutoSaving(true);
    try {
      await onSaveRef.current(pending, showToast);
      setLastAutoSavedAt(new Date().toISOString());
      setDirtySheet((current) => {
        if (current && current.date === pending.date && current.updatedAt === pending.updatedAt) {
          return null;
        }
        return current;
      });
    } finally {
      if (!showToast) setAutoSaving(false);
    }
  }, []);

  // Debounced auto-save: save automatically ~900ms after the user edits any cell/row
  useEffect(() => {
    if (!dirtySheet || !canWrite) return;
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = setTimeout(() => {
      void flushDirtySheet(false);
    }, 900);
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [dirtySheet, canWrite, flushDirtySheet]);

  // Flush unsaved edits when switching sidebar tabs (unmount) or hiding the browser tab (mobile)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && dirtySheetRef.current && canWriteRef.current) {
        void onSaveRef.current(dirtySheetRef.current, false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      if (dirtySheetRef.current && canWriteRef.current) {
        void onSaveRef.current(dirtySheetRef.current, false);
      }
    };
  }, []);

  const activeSheet = useMemo(() => {
    if (dirtySheet && dirtySheet.date === selectedDate) return dirtySheet;
    return daySheets.find((s) => s.date === selectedDate) || daySheets[0] || null;
  }, [daySheets, selectedDate, dirtySheet]);

  const totals = useMemo(
    () => (activeSheet ? computeDayTotals(activeSheet) : null),
    [activeSheet]
  );

  const activeMonth = useMemo(
    () =>
      monthlySummaries.find((m) => m.monthKey === selectedMonth) ||
      monthlySummaries[0] ||
      null,
    [monthlySummaries, selectedMonth]
  );

  const filteredRows = useMemo(() => {
    if (!activeSheet) return [];
    const q = search.trim().toLowerCase();
    if (!q) return activeSheet.rows;
    return activeSheet.rows.filter((r) =>
      `${r.particulars} ${r.voucherNo} ${r.category} ${r.statusAction} ${r.mobileNo || ''} ${r.remarks}`
        .toLowerCase()
        .includes(q)
    );
  }, [activeSheet, search]);

  const updateRowField = (
    rowId: string,
    field: keyof DailySheetRow,
    value: string | number
  ) => {
    if (!activeSheet || !canWrite) return;
    const nextRows = activeSheet.rows.map((r, i) => {
      if (r.rowId !== rowId) return { ...r, sno: i + 1 };
      const updated = { ...r, [field]: value, sno: i + 1 };
      return updated;
    });
    const nextOpening =
      nextRows[0] && nextRows[0].particulars.toUpperCase().includes('OPEN')
        ? Number(nextRows[0].cashIn || 0)
        : activeSheet.openingCash;
    setDirtySheet({
      ...activeSheet,
      openingCash: nextOpening,
      rows: nextRows,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCycleHighlight = (rowId: string) => {
    if (!activeSheet || !canWrite) return;
    const order: Array<DailySheetRow['highlight']> = ['', 'green', 'amber', 'rose'];
    const nextRows = activeSheet.rows.map((r) => {
      if (r.rowId !== rowId) return r;
      const curIdx = order.indexOf(r.highlight || '');
      return { ...r, highlight: order[(curIdx + 1) % order.length] };
    });
    setDirtySheet({ ...activeSheet, rows: nextRows, updatedAt: new Date().toISOString() });
  };

  const handleAddRow = () => {
    if (!activeSheet || !canWrite) return;
    const newRow: DailySheetRow = {
      rowId: generateId('R'),
      sno: activeSheet.rows.length + 1,
      particulars: '',
      voucherNo: '',
      category: 'Cash Sale',
      cashIn: 0,
      cashOut: 0,
      phonePe: 0,
      debtors: 0,
      pending: 0,
      statusAction: '',
      mobileNo: '',
      remarks: '',
      highlight: '',
    };
    setDirtySheet({
      ...activeSheet,
      rows: [...activeSheet.rows, newRow],
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRemoveRow = (rowId: string) => {
    if (!activeSheet || !canWrite) return;
    const nextRows = activeSheet.rows
      .filter((r) => r.rowId !== rowId)
      .map((r, idx) => ({ ...r, sno: idx + 1 }));
    setDirtySheet({ ...activeSheet, rows: nextRows, updatedAt: new Date().toISOString() });
  };

  const handleSave = async () => {
    if (!activeSheet) return;
    if (dirtySheetRef.current) {
      await flushDirtySheet(true);
    } else {
      await onSaveDaySheet(activeSheet, true);
      setLastAutoSavedAt(new Date().toISOString());
    }
  };

  const handleQuickNextDay = async () => {
    await flushDirtySheet(false);
    const baseDate = activeSheet?.date || todayIso();
    let candidate = addDaysIso(baseDate, 1);
    const existing = new Set(daySheets.map((s) => s.date));
    while (existing.has(candidate)) {
      candidate = addDaysIso(candidate, 1);
    }
    const carry = totals ? Math.max(0, totals.netCash) : 0;
    await onCreateDateSheet(candidate, carry);
    setDirtySheet(null);
    setSelectedMonth(candidate.slice(0, 7));
    setMode('day');
  };

  const handleCreateCustomDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDatePicker) return;
    await flushDirtySheet(false);
    const carry = carryForward && totals ? Math.max(0, totals.netCash) : 0;
    await onCreateDateSheet(newDatePicker, carry);
    setDirtySheet(null);
    setSelectedMonth(newDatePicker.slice(0, 7));
    setShowCreateBox(false);
    setMode('day');
  };

  const handleExportDayCsv = () => {
    if (!activeSheet || !totals) return;
    downloadCsv(
      `${businessName.replace(/\s+/g, '_')}_DAY_${activeSheet.date}.csv`,
      [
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
      ],
      [
        ...activeSheet.rows.map((r, i) => [
          i + 1,
          r.particulars,
          r.voucherNo,
          r.category,
          r.cashIn || '',
          r.cashOut || '',
          r.phonePe || '',
          r.debtors || '',
          r.pending || '',
          r.statusAction,
          r.mobileNo || '',
          r.remarks,
        ]),
        ['', 'TOTAL', '', '', totals.cashIn, totals.cashOut, totals.phonePe, totals.debtors, totals.pending, '', '', ''],
      ]
    );
  };

  const handleExportMonthCsv = () => {
    if (!activeMonth) return;
    downloadCsv(
      `${businessName.replace(/\s+/g, '_')}_MONTH_${activeMonth.monthKey}.csv`,
      [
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
      ],
      [
        ...activeMonth.days.map((d) => [
          formatDisplayDate(d.date),
          d.openingCash,
          d.cashIn,
          d.cashOut,
          d.netCash,
          d.phonePe,
          d.debtors,
          d.pending,
          d.totalDigitalRecoverable,
          d.rowCount,
        ]),
        [
          'MONTH TOTAL',
          '',
          activeMonth.cashIn,
          activeMonth.cashOut,
          activeMonth.netCash,
          activeMonth.phonePe,
          activeMonth.debtors,
          activeMonth.pending,
          activeMonth.totalDigitalRecoverable,
          activeMonth.rowCount,
        ],
      ]
    );
  };

  const hasUnsaved = dirtySheet !== null && dirtySheet.date === activeSheet?.date;

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Day / Month Switcher + Next Day Sheet + Sync */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-[#0E1626] border border-slate-300/70 dark:border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('day')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'day'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Daily Sheet
            </button>
            <button
              type="button"
              onClick={() => setMode('month')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'month'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Month Summary
            </button>
          </div>

          {mode === 'day' && daySheets.length > 0 && (
            <select
              aria-label="Select date sheet"
              value={activeSheet?.date || ''}
              onChange={async (e) => {
                const nextDate = e.target.value;
                await flushDirtySheet(false);
                onSelectDate(nextDate);
                setSelectedMonth(nextDate.slice(0, 7));
              }}
              className="px-3 py-2 text-xs font-mono font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1626] text-slate-900 dark:text-slate-100"
            >
              {daySheets.map((s) => (
                <option key={s.date} value={s.date}>
                  DAY · {formatDisplayDate(s.date)} ({s.rows.length} rows)
                </option>
              ))}
            </select>
          )}

          {mode === 'month' && monthlySummaries.length > 0 && (
            <select
              aria-label="Select month summary"
              value={activeMonth?.monthKey || ''}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1626] text-slate-900 dark:text-slate-100"
            >
              {monthlySummaries.map((m) => (
                <option key={m.monthKey} value={m.monthKey}>
                  MONTH · {m.label} ({m.days.length} days)
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <>
              <button
                type="button"
                onClick={handleQuickNextDay}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                Next Day Sheet
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewDatePicker(addDaysIso(activeSheet?.date || todayIso(), 1));
                  setShowCreateBox((v) => !v);
                }}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1626] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                Pick Date
              </button>
            </>
          )}

          <button
            type="button"
            onClick={mode === 'day' ? handleExportDayCsv : handleExportMonthCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1626] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1626] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print PDF
          </button>
        </div>
      </div>

      {/* Custom Date Sheet Creator */}
      {showCreateBox && canWrite && (
        <form
          onSubmit={handleCreateCustomDate}
          className="flex flex-wrap items-center gap-3 p-4 rounded-xl bg-white dark:bg-[#0E1626] border border-blue-500/40 no-print"
        >
          <span className="text-xs font-medium text-slate-900 dark:text-white">
            Create Date Sheet:
          </span>
          <input
            type="date"
            required
            value={newDatePicker}
            onChange={(e) => setNewDatePicker(e.target.value)}
            className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-white"
          />
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={carryForward}
              onChange={(e) => setCarryForward(e.target.checked)}
              className="rounded border-slate-400"
            />
            Carry forward Opening Cash ({totals ? formatINRDec(Math.max(0, totals.netCash)) : '₹0'})
          </label>
          <button
            type="submit"
            className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
          >
            Create Tab
          </button>
          <button
            type="button"
            onClick={() => setShowCreateBox(false)}
            className="text-xs text-slate-500 hover:text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {/* ==================== EMPTY STATE ==================== */}
      {daySheets.length === 0 && (
        <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            No daily cash sheets yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Create today&apos;s sheet to start logging Cash In, Cash Out, PhonePe, Debtors, and Pending entries. Each date automatically gets its own Google Sheet tab.
          </p>
          {canWrite && (
            <button
              type="button"
              onClick={() => onCreateDateSheet(todayIso(), 0)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4" />
              Create Today&apos;s Sheet ({formatDisplayDate(todayIso())})
            </button>
          )}
        </div>
      )}

      {/* ==================== DAILY PDF REGISTER VIEW ==================== */}
      {mode === 'day' && activeSheet && totals && (
        <div className="rounded-xl overflow-hidden border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0B1220] shadow-xl">
          {/* PDF-Style Header Banner */}
          <div className="bg-gradient-to-r from-[#071120] via-[#0F2342] to-[#071120] px-5 py-4 text-center border-b border-slate-700/80">
            <h2 className="text-lg sm:text-xl font-bold tracking-wide text-white uppercase">
              {businessName}
            </h2>
            <p className="text-[11px] sm:text-xs font-mono text-slate-300 tracking-wider mt-0.5">
              DAILY CASH MANAGEMENT &amp; RECEIVABLES REGISTER | DATE: {formatDisplayDate(activeSheet.date)}
            </p>
          </div>

          {/* PDF-Style Colored KPI Summary Strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 border-b border-slate-200 dark:border-slate-800 text-center">
            <div className="p-3 border-r border-b xl:border-b-0 border-slate-200 dark:border-slate-800 bg-emerald-950/30 dark:bg-emerald-950/40">
              <p className="text-[10px] font-semibold tracking-wider text-emerald-700 dark:text-emerald-300 uppercase">
                Cash In Today
              </p>
              <p className="mt-1 text-base font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatINRDec(totals.cashIn)}
              </p>
            </div>
            <div className="p-3 border-b xl:border-b-0 md:border-r border-slate-200 dark:border-slate-800 bg-rose-950/20 dark:bg-rose-950/40">
              <p className="text-[10px] font-semibold tracking-wider text-rose-700 dark:text-rose-300 uppercase">
                Cash Out Today
              </p>
              <p className="mt-1 text-base font-mono font-bold tabular-nums text-rose-700 dark:text-rose-400">
                {formatINRDec(totals.cashOut)}
              </p>
            </div>
            <div className="p-3 border-r border-b xl:border-b-0 border-slate-200 dark:border-slate-800 bg-blue-950/20 dark:bg-blue-950/40">
              <p className="text-[10px] font-semibold tracking-wider text-blue-700 dark:text-blue-300 uppercase">
                Net Cash Balance
              </p>
              <p className="mt-1 text-base font-mono font-bold tabular-nums text-blue-700 dark:text-blue-300">
                {formatINRDec(totals.netCash)}
              </p>
            </div>
            <div className="p-3 border-b xl:border-b-0 xl:border-r border-slate-200 dark:border-slate-800 bg-cyan-950/20 dark:bg-cyan-950/40">
              <p className="text-[10px] font-semibold tracking-wider text-cyan-700 dark:text-cyan-300 uppercase">
                PhonePe Received
              </p>
              <p className="mt-1 text-base font-mono font-bold tabular-nums text-cyan-700 dark:text-cyan-300">
                {formatINRDec(totals.phonePe)}
              </p>
            </div>
            <div className="p-3 border-r border-slate-200 dark:border-slate-800 bg-orange-950/20 dark:bg-orange-950/40">
              <p className="text-[10px] font-semibold tracking-wider text-orange-700 dark:text-orange-300 uppercase">
                Debtors
              </p>
              <p className="mt-1 text-base font-mono font-bold tabular-nums text-orange-700 dark:text-orange-300">
                {formatINRDec(totals.debtors)}
              </p>
            </div>
            <div className="p-3 bg-amber-950/20 dark:bg-amber-950/40">
              <p className="text-[10px] font-semibold tracking-wider text-amber-700 dark:text-amber-300 uppercase">
                Pending
              </p>
              <p className="mt-1 text-base font-mono font-bold tabular-nums text-amber-700 dark:text-amber-300">
                {formatINRDec(totals.pending)}
              </p>
            </div>
          </div>

          {/* Search & Save Bar */}
          <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-[#0E1626] border-b border-slate-200 dark:border-slate-800 no-print">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter rows, voucher, party, mobile..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070C17] text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
            </div>

            {canWrite && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162136] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Row
                </button>
                <button
                  type="button"
                  disabled={saving || autoSaving || !hasUnsaved}
                  onClick={handleSave}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-75 ${
                    hasUnsaved
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/70'
                  }`}
                >
                  {saving || autoSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : hasUnsaved ? (
                    <Save className="w-3.5 h-3.5" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  {saving || autoSaving
                    ? 'Auto-saving...'
                    : hasUnsaved
                    ? isLiveSheets
                      ? 'Save & Sync Now'
                      : 'Save Changes'
                    : lastAutoSavedAt
                    ? 'Auto-Saved'
                    : 'All Saved'}
                </button>
              </div>
            )}
          </div>

          {/* 12-Column PDF Spreadsheet Table (Debtors only — NO Creditors + Mobile / WhatsApp) */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[1300px]">
              <thead>
                <tr className="bg-[#0A1322] text-slate-100 border-b border-slate-700 text-[11px] font-semibold">
                  <th className="py-2.5 px-2.5 text-center w-12 border-r border-slate-800">S.No.</th>
                  <th className="py-2.5 px-3 min-w-[200px] border-r border-slate-800">Particulars / Description</th>
                  <th className="py-2.5 px-2.5 w-24 border-r border-slate-800">Voucher No.</th>
                  <th className="py-2.5 px-2.5 w-32 border-r border-slate-800">Category / Type</th>
                  <th className="py-2.5 px-2.5 w-28 text-right bg-emerald-900/70 text-emerald-100 border-r border-slate-800">Cash In (₹)</th>
                  <th className="py-2.5 px-2.5 w-28 text-right bg-rose-900/70 text-rose-100 border-r border-slate-800">Cash Out (₹)</th>
                  <th className="py-2.5 px-2.5 w-28 text-right bg-cyan-900/70 text-cyan-100 border-r border-slate-800">PhonePe (₹)</th>
                  <th className="py-2.5 px-2.5 w-28 text-right bg-orange-900/70 text-orange-100 border-r border-slate-800">Debtors (₹)</th>
                  <th className="py-2.5 px-2.5 w-28 text-right bg-amber-900/70 text-amber-100 border-r border-slate-800">PENDING (₹)</th>
                  <th className="py-2.5 px-2.5 min-w-[150px] border-r border-slate-800">Status / Action</th>
                  <th className="py-2.5 px-2.5 min-w-[170px] bg-teal-950/70 text-teal-100 border-r border-slate-800">Mobile / WhatsApp</th>
                  <th className="py-2.5 px-2.5 min-w-[130px]">Remarks &amp; Notes</th>
                  {canWrite && (
                    <th className="py-2.5 px-2 w-16 text-center no-print">Row</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {filteredRows.map((row, idx) => {
                  const rowBg =
                    row.highlight === 'green'
                      ? 'bg-emerald-500/12 dark:bg-emerald-500/12'
                      : row.highlight === 'amber'
                      ? 'bg-amber-500/12 dark:bg-amber-500/12'
                      : row.highlight === 'rose'
                      ? 'bg-rose-500/12 dark:bg-rose-500/12'
                      : idx % 2 === 1
                      ? 'bg-slate-50/60 dark:bg-[#0D1526]'
                      : 'bg-white dark:bg-[#0B1220]';

                  return (
                    <tr key={row.rowId} className={`${rowBg} hover:bg-blue-500/5 transition-colors`}>
                      <td className="py-1.5 px-2 text-center font-mono text-slate-500 dark:text-slate-400 border-r border-slate-200/70 dark:border-slate-800/70">
                        {row.sno}
                      </td>
                      <td className="py-1 px-1.5 border-r border-slate-200/70 dark:border-slate-800/70">
                        {canWrite ? (
                          <input
                            type="text"
                            value={row.particulars}
                            onChange={(e) => updateRowField(row.rowId, 'particulars', e.target.value)}
                            className="w-full px-1.5 py-1 text-xs font-medium bg-transparent rounded focus:bg-slate-100 dark:focus:bg-slate-800 focus:outline-none text-slate-900 dark:text-slate-100"
                          />
                        ) : (
                          <span className="px-1.5 font-medium text-slate-900 dark:text-slate-100">
                            {row.particulars}
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-1.5 border-r border-slate-200/70 dark:border-slate-800/70">
                        {canWrite ? (
                          <input
                            type="text"
                            value={row.voucherNo}
                            onChange={(e) => updateRowField(row.rowId, 'voucherNo', e.target.value)}
                            className="w-full px-1.5 py-1 text-xs font-mono bg-transparent rounded focus:bg-slate-100 dark:focus:bg-slate-800 focus:outline-none text-slate-700 dark:text-slate-300"
                          />
                        ) : (
                          <span className="px-1.5 font-mono text-slate-700 dark:text-slate-300">
                            {row.voucherNo}
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-1 border-r border-slate-200/70 dark:border-slate-800/70">
                        {canWrite ? (
                          <select
                            value={row.category}
                            onChange={(e) => updateRowField(row.rowId, 'category', e.target.value)}
                            className="w-full px-1 py-1 text-[11px] bg-transparent rounded focus:bg-slate-100 dark:focus:bg-slate-800 focus:outline-none text-slate-700 dark:text-slate-300"
                          >
                            <option value="" className="dark:bg-slate-900">—</option>
                            {CATEGORIES.map((c) => (
                              <option key={c} value={c} className="dark:bg-slate-900">
                                {c}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="px-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                            {row.category || '—'}
                          </span>
                        )}
                      </td>

                      {/* Numeric columns */}
                      {(
                        [
                          ['cashIn', 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/5'],
                          ['cashOut', 'text-rose-700 dark:text-rose-400 bg-rose-500/5'],
                          ['phonePe', 'text-cyan-700 dark:text-cyan-300 bg-cyan-500/5'],
                          ['debtors', 'text-orange-700 dark:text-orange-300 bg-orange-500/5'],
                          ['pending', 'text-amber-700 dark:text-amber-300 bg-amber-500/5'],
                        ] as const
                      ).map(([field, colorCls]) => (
                        <td
                          key={field}
                          className={`py-1 px-1.5 text-right border-r border-slate-200/70 dark:border-slate-800/70 ${colorCls}`}
                        >
                          {canWrite ? (
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={row[field] || ''}
                              onChange={(e) =>
                                updateRowField(row.rowId, field, Number(e.target.value || 0))
                              }
                              className="w-full px-1 py-1 text-right text-xs font-mono font-medium tabular-nums bg-transparent rounded focus:bg-slate-100 dark:focus:bg-slate-800 focus:outline-none"
                            />
                          ) : (
                            <span className="px-1 font-mono font-medium tabular-nums">
                              {row[field] > 0 ? formatINRDec(row[field]) : ''}
                            </span>
                          )}
                        </td>
                      ))}

                      <td className="py-1 px-1.5 border-r border-slate-200/70 dark:border-slate-800/70">
                        {canWrite ? (
                          <input
                            type="text"
                            value={row.statusAction}
                            onChange={(e) => updateRowField(row.rowId, 'statusAction', e.target.value)}
                            className="w-full px-1.5 py-1 text-xs bg-transparent rounded focus:bg-slate-100 dark:focus:bg-slate-800 focus:outline-none text-slate-700 dark:text-slate-200"
                          />
                        ) : (
                          <span className="px-1.5 text-slate-700 dark:text-slate-200">
                            {row.statusAction}
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-1.5 border-r border-slate-200/70 dark:border-slate-800/70 bg-teal-500/[0.04]">
                        {(() => {
                          const hasFollowupTarget =
                            Number(row.debtors || 0) > 0 || Number(row.pending || 0) > 0;
                          const cleanMobile = (row.mobileNo || '').trim();
                          const quickAr: ArRecord | null =
                            hasFollowupTarget || cleanMobile
                              ? {
                                  arId: `ROW-${activeSheet.date}-${row.rowId}`,
                                  sourceDate: activeSheet.date,
                                  rowId: row.rowId,
                                  partyName:
                                    Number(row.pending || 0) > 0
                                      ? row.statusAction?.trim() || row.particulars?.trim() || `Entry #${row.sno}`
                                      : row.particulars?.trim() || row.statusAction?.trim() || `Entry #${row.sno}`,
                                  voucherNo: row.voucherNo || '',
                                  type: Number(row.debtors || 0) > 0 ? 'Debtor' : 'Pending',
                                  billDate: activeSheet.date,
                                  dueDate: activeSheet.date,
                                  originalAmount: Number(row.debtors || 0) || Number(row.pending || 0),
                                  paidAmount: 0,
                                  balanceDue: Number(row.debtors || 0) || Number(row.pending || 0),
                                  status: 'Pending',
                                  phone: cleanMobile,
                                  nextFollowupDate: activeSheet.date,
                                  notes: row.remarks || '',
                                  updatedAt: activeSheet.updatedAt,
                                }
                              : null;
                          const waHref = quickAr
                            ? buildWhatsAppUrl(
                                cleanMobile,
                                buildWhatsAppMessage(quickAr, 'bilingual', businessName, {
                                  includeBillHelpline: true,
                                  helplineNumber: billingHelpline,
                                })
                              )
                            : '';

                          return (
                            <div className="flex items-center gap-1">
                              {canWrite ? (
                                <input
                                  type="tel"
                                  value={row.mobileNo || ''}
                                  onChange={(e) =>
                                    updateRowField(
                                      row.rowId,
                                      'mobileNo',
                                      e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 15)
                                    )
                                  }
                                  placeholder={hasFollowupTarget ? '98XXXXXXXX' : 'Optional'}
                                  className="w-full min-w-[96px] px-1.5 py-1 text-[11px] font-mono bg-transparent rounded focus:bg-slate-100 dark:focus:bg-slate-800 focus:outline-none text-teal-800 dark:text-teal-300 placeholder:text-slate-400/60"
                                />
                              ) : (
                                <span className="flex-1 px-1 text-[11px] font-mono text-teal-700 dark:text-teal-300">
                                  {cleanMobile || '—'}
                                </span>
                              )}
                              {cleanMobile && (
                                <a
                                  href={`tel:${cleanMobile.replace(/[^\d+]/g, '')}`}
                                  title={`Call ${cleanMobile}`}
                                  className="p-1 rounded text-slate-400 hover:text-blue-400 hover:bg-blue-500/10 shrink-0 no-print"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                </a>
                              )}
                              {(cleanMobile || hasFollowupTarget) && quickAr && (
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={
                                    cleanMobile
                                      ? `Send ${businessName} WhatsApp reminder to ${cleanMobile}`
                                      : `Open ${businessName} WhatsApp reminder (enter mobile first to direct-send)`
                                  }
                                  className="p-1 rounded text-emerald-500 hover:text-emerald-400 hover:bg-emerald-500/15 shrink-0 no-print"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-1 px-1.5">
                        <div className="space-y-1">
                          {canWrite ? (
                            <input
                              type="text"
                              value={row.remarks}
                              onChange={(e) => updateRowField(row.rowId, 'remarks', e.target.value)}
                              className="w-full px-1.5 py-1 text-xs bg-transparent rounded focus:bg-slate-100 dark:focus:bg-slate-800 focus:outline-none text-slate-600 dark:text-slate-300"
                            />
                          ) : (
                            <span className="px-1.5 text-slate-600 dark:text-slate-300">
                              {row.remarks}
                            </span>
                          )}
                          {(() => {
                            const hasTarget = Number(row.debtors || 0) > 0 || Number(row.pending || 0) > 0;
                            if (!hasTarget) return null;
                            const rowType = Number(row.debtors || 0) > 0 ? 'Debtor' : 'Pending';
                            const matchedAr = arRecords.find(
                              (a) =>
                                a.sourceDate === activeSheet.date &&
                                a.type === rowType &&
                                (a.rowId === row.rowId ||
                                  (Boolean(row.voucherNo) && a.voucherNo === row.voucherNo))
                            );
                            const status =
                              row.collectionStatus ||
                              (matchedAr?.status === 'Settled' || matchedAr?.status === 'Partial'
                                ? matchedAr.status
                                : '');
                            if (!status) return null;
                            const colDate = row.collectedDate || '';
                            const colAmt = row.collectedAmount ?? matchedAr?.paidAmount ?? 0;
                            const colMode = row.collectedMode || '';
                            const canJump = Boolean(colDate && daySheets.some((s) => s.date === colDate));
                            const label =
                              status === 'Settled'
                                ? `RECEIVED${colDate ? ` ${formatDisplayDate(colDate)}` : ''}${colMode ? ` · ${colMode}` : ''}`
                                : `PARTIAL ${formatINRDec(colAmt)}${colDate ? ` on ${formatDisplayDate(colDate)}` : ''}`;
                            return canJump ? (
                              <button
                                type="button"
                                onClick={() => onSelectDate(colDate)}
                                title={`Jump to recovery entry on ${formatDisplayDate(colDate)}`}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded cursor-pointer transition-opacity hover:opacity-85 ${
                                  status === 'Settled'
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                {label}
                              </button>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                                  status === 'Settled'
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                {label}
                              </span>
                            );
                          })()}
                        </div>
                      </td>
                      {canWrite && (
                        <td className="py-1 px-1.5 text-center whitespace-nowrap no-print">
                          <button
                            type="button"
                            onClick={() => handleCycleHighlight(row.rowId)}
                            title="Cycle row highlight"
                            className="p-1 rounded text-slate-400 hover:text-emerald-400 cursor-pointer"
                          >
                            <Highlighter className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.rowId)}
                            title="Remove row"
                            className="p-1 rounded text-slate-400 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              {/* Totals Row */}
              <tfoot>
                <tr className="bg-slate-100 dark:bg-[#111C33] border-t-2 border-slate-400 dark:border-slate-600 font-bold text-xs">
                  <td className="py-3 px-2" />
                  <td className="py-3 px-3 text-slate-900 dark:text-white uppercase tracking-wide">
                    Total ({activeSheet.rows.length} rows)
                  </td>
                  <td className="py-3 px-2" />
                  <td className="py-3 px-2" />
                  <td className="py-3 px-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatINRDec(totals.cashIn)}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                    {formatINRDec(totals.cashOut)}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                    {formatINRDec(totals.phonePe)}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono tabular-nums text-orange-700 dark:text-orange-300">
                    {formatINRDec(totals.debtors)}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">
                    {formatINRDec(totals.pending)}
                  </td>
                  <td colSpan={canWrite ? 4 : 3} className="py-3 px-3 text-right text-[11px] font-normal text-slate-500 dark:text-slate-400">
                    Mobile No., Debtors &amp; Pending auto-sync to AR List
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* PDF-Style Closing Footer Bar */}
          <div className="px-5 py-4 bg-slate-50 dark:bg-[#0A1322] border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold tracking-wide text-slate-700 dark:text-slate-300 uppercase">
                Closing Net Cash in Hand
              </span>
              <span className="px-4 py-1.5 rounded-lg bg-emerald-600/15 border border-emerald-500/40 font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300 text-sm">
                {formatINRDec(totals.netCash)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold tracking-wide text-slate-700 dark:text-slate-300 uppercase">
                Total Digital &amp; Recoverable (PhonePe + Debtors)
              </span>
              <span className="px-4 py-1.5 rounded-lg bg-blue-600/15 border border-blue-500/40 font-mono font-bold tabular-nums text-blue-700 dark:text-blue-300 text-sm">
                {formatINRDec(totals.totalDigitalRecoverable)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MONTH SUMMARY VIEW ==================== */}
      {mode === 'month' && activeMonth && (
        <div className="rounded-xl overflow-hidden border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0B1220] shadow-xl">
          <div className="bg-gradient-to-r from-[#071120] via-[#13294B] to-[#071120] px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/80">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white uppercase tracking-wide">
                {businessName} — Monthly Summary
              </h2>
              <p className="text-xs text-slate-300 font-mono mt-0.5">
                {activeMonth.label} · Google Sheet Tab: MONTH_{activeMonth.monthKey}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-300">
              {activeMonth.days.length} date sheets · {activeMonth.rowCount} entries
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0A1322] text-slate-200 border-b border-slate-700 font-semibold">
                  <th className="py-3 px-4">Date Sheet</th>
                  <th className="py-3 px-3 text-right">Opening Cash</th>
                  <th className="py-3 px-3 text-right text-emerald-300">Cash In</th>
                  <th className="py-3 px-3 text-right text-rose-300">Cash Out</th>
                  <th className="py-3 px-3 text-right text-blue-300">Net Cash</th>
                  <th className="py-3 px-3 text-right text-cyan-300">PhonePe</th>
                  <th className="py-3 px-3 text-right text-orange-300">Debtors</th>
                  <th className="py-3 px-3 text-right text-amber-300">Pending</th>
                  <th className="py-3 px-4 text-right">Digital + Debtors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {activeMonth.days.map((d) => (
                  <tr
                    key={d.date}
                    onClick={() => {
                      onSelectDate(d.date);
                      setMode('day');
                    }}
                    className="hover:bg-blue-500/10 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-medium text-blue-600 dark:text-blue-400">
                      {formatDisplayDate(d.date)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatINRDec(d.openingCash)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatINRDec(d.cashIn)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      {formatINRDec(d.cashOut)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-300">
                      {formatINRDec(d.netCash)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                      {formatINRDec(d.phonePe)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-orange-700 dark:text-orange-300">
                      {formatINRDec(d.debtors)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">
                      {formatINRDec(d.pending)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatINRDec(d.totalDigitalRecoverable)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 dark:bg-[#111C33] border-t-2 border-slate-400 dark:border-slate-600 font-bold">
                  <td className="py-3 px-4 text-slate-900 dark:text-white uppercase">Month Total</td>
                  <td className="py-3 px-3" />
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatINRDec(activeMonth.cashIn)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                    {formatINRDec(activeMonth.cashOut)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-blue-700 dark:text-blue-300">
                    {formatINRDec(activeMonth.netCash)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                    {formatINRDec(activeMonth.phonePe)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-orange-700 dark:text-orange-300">
                    {formatINRDec(activeMonth.debtors)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">
                    {formatINRDec(activeMonth.pending)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatINRDec(activeMonth.totalDigitalRecoverable)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
