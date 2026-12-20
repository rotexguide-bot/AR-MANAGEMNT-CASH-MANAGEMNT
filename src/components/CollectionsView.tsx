import React, { useMemo, useState } from 'react';
import {
  Search,
  Filter,
  RotateCcw,
  FileDown,
  Download,
  IndianRupee,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
} from 'lucide-react';
import { ArEntryType, CollectionLog, PaymentMode } from '../types';
import {
  DEFAULT_BILLING_HELPLINE,
  addDaysIso,
  downloadCsv,
  formatDateShort,
  formatDisplayDate,
  formatINRDec,
  todayIso,
} from '../lib/format';
import { exportCollectionsPdf } from '../lib/pdfExport';

type TypeFilter = 'ALL' | ArEntryType;
type TimePreset = 'ALL' | 'TODAY' | '7D' | '30D' | 'MONTH' | 'CUSTOM';

interface CollectionsViewProps {
  businessName: string;
  billingHelpline?: string;
  collections: CollectionLog[];
  onOpenParty: (partyName: string) => void;
  onJumpToDateSheet: (date: string) => void;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
}

const TIME_PRESET_LABELS: Record<TimePreset, string> = {
  ALL: 'All Time',
  TODAY: 'Today',
  '7D': 'Last 7 Days',
  '30D': 'Last 30 Days',
  MONTH: 'This Month',
  CUSTOM: 'Custom',
};

function computePresetRange(preset: TimePreset, today: string): { from: string; to: string } {
  if (preset === 'TODAY') return { from: today, to: today };
  if (preset === '7D') return { from: addDaysIso(today, -6), to: today };
  if (preset === '30D') return { from: addDaysIso(today, -29), to: today };
  if (preset === 'MONTH') return { from: `${today.slice(0, 7)}-01`, to: today };
  return { from: '', to: '' };
}

export const CollectionsView: React.FC<CollectionsViewProps> = ({
  businessName,
  billingHelpline = DEFAULT_BILLING_HELPLINE,
  collections,
  onOpenParty,
  onJumpToDateSheet,
  onNotify,
}) => {
  const today = todayIso();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | PaymentMode>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Settled' | 'Partial'>('ALL');
  const [timePreset, setTimePreset] = useState<TimePreset>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const applyPreset = (preset: TimePreset) => {
    setTimePreset(preset);
    if (preset === 'CUSTOM') return;
    const range = computePresetRange(preset, today);
    setDateFrom(range.from);
    setDateTo(range.to);
  };

  const hasFilters = Boolean(
    search.trim() ||
      typeFilter !== 'ALL' ||
      modeFilter !== 'ALL' ||
      statusFilter !== 'ALL' ||
      dateFrom ||
      dateTo ||
      timePreset !== 'ALL'
  );

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('ALL');
    setModeFilter('ALL');
    setStatusFilter('ALL');
    setTimePreset('ALL');
    setDateFrom('');
    setDateTo('');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return collections
      .filter((c) => {
        if (typeFilter !== 'ALL' && c.type !== typeFilter) return false;
        if (modeFilter !== 'ALL' && c.paymentMode !== modeFilter) return false;
        if (statusFilter !== 'ALL' && c.statusAfter !== statusFilter) return false;
        if (q) {
          const hay = `${c.partyName} ${c.voucherNo} ${c.notes} ${c.recordedBy} ${c.paymentMode} ${c.sourceDate} ${c.collectionDate}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        const cd = (c.collectionDate || '').slice(0, 10);
        if (dateFrom && cd < dateFrom) return false;
        if (dateTo && cd > dateTo) return false;
        return true;
      })
      .sort((a, b) => b.collectionDate.localeCompare(a.collectionDate) || b.createdAt.localeCompare(a.createdAt));
  }, [collections, search, typeFilter, modeFilter, statusFilter, dateFrom, dateTo]);

  const stats = useMemo(() => {
    let total = 0;
    let cash = 0;
    let digital = 0;
    let settledCount = 0;
    let partialCount = 0;
    for (const c of filtered) {
      total += c.amount;
      if (c.paymentMode === 'Cash') cash += c.amount;
      else digital += c.amount;
      if (c.statusAfter === 'Settled') settledCount += 1;
      else partialCount += 1;
    }
    return { total, cash, digital, settledCount, partialCount };
  }, [filtered]);

  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    parts.push(`Type: ${typeFilter === 'ALL' ? 'Debtors & Pending' : `${typeFilter} Only`}`);
    if (modeFilter !== 'ALL') parts.push(`Mode: ${modeFilter}`);
    if (statusFilter !== 'ALL') parts.push(`Status: ${statusFilter}`);
    if (dateFrom || dateTo) {
      parts.push(
        `Collected: ${dateFrom ? formatDisplayDate(dateFrom) : 'Start'} to ${dateTo ? formatDisplayDate(dateTo) : 'Today'}`
      );
    }
    if (search.trim()) parts.push(`Search: "${search.trim()}"`);
    return parts.join('  |  ');
  }, [typeFilter, modeFilter, statusFilter, dateFrom, dateTo, search]);

  const handleExportPdf = () => {
    if (filtered.length === 0) {
      onNotify?.('info', 'No collection records match the selected filters.');
      return;
    }
    const file = exportCollectionsPdf({
      businessName,
      billingHelpline,
      collections: filtered,
      filterSummary,
    });
    onNotify?.('success', `Collections PDF downloaded: ${file} (${filtered.length} entries)`);
  };

  const handleExportCsv = () => {
    if (filtered.length === 0) {
      onNotify?.('info', 'No collection records to export.');
      return;
    }
    downloadCsv(
      `bhagwati-collections-${today}.csv`,
      [
        'Collection Date',
        'Original Sheet Date',
        'Party Name',
        'Type',
        'Voucher No',
        'Payment Mode',
        'Amount Collected',
        'Status After',
        'Balance After',
        'Recorded By',
        'Notes',
      ],
      filtered.map((c) => [
        formatDisplayDate(c.collectionDate),
        formatDisplayDate(c.sourceDate),
        c.partyName,
        c.type,
        c.voucherNo,
        c.paymentMode,
        c.amount,
        c.statusAfter,
        c.balanceAfter,
        c.recordedBy,
        c.notes,
      ])
    );
    onNotify?.('success', `Collections CSV exported (${filtered.length} entries).`);
  };

  return (
    <div className="space-y-4">
      {/* Header Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Payment Collection Ledger ({filtered.length}{filtered.length !== collections.length ? `/${collections.length}` : ''})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track exact collection dates, payment modes, and jump to the original or recovery Cash Sheet anytime.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1626] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#070C17] border border-slate-200 dark:border-slate-800 rounded-lg shrink-0">
            {([
              ['ALL', 'All'],
              ['Debtor', 'Debtors'],
              ['Pending', 'Pending'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setTypeFilter(val)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                  typeFilter === val
                    ? val === 'Debtor'
                      ? 'bg-orange-600 text-white'
                      : val === 'Pending'
                      ? 'bg-amber-600 text-white'
                      : 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search party, bill/voucher #, recorded by, notes..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'ALL' | PaymentMode)}
            aria-label="Payment mode filter"
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-800 dark:text-slate-200 cursor-pointer shrink-0"
          >
            <option value="ALL">Mode: All</option>
            <option value="Cash">Cash</option>
            <option value="PhonePe">PhonePe</option>
            <option value="UPI">UPI</option>
            <option value="Bank/NEFT">Bank/NEFT</option>
            <option value="Cheque">Cheque</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Settled' | 'Partial')}
            aria-label="Settlement status filter"
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-800 dark:text-slate-200 cursor-pointer shrink-0"
          >
            <option value="ALL">Status: All</option>
            <option value="Settled">Settled (Full)</option>
            <option value="Partial">Partial</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800/80">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
            <Filter className="w-3 h-3" />
            Collection Date:
          </span>

          <div className="inline-flex flex-wrap items-center gap-1">
            {(['ALL', 'TODAY', '7D', '30D', 'MONTH', 'CUSTOM'] as TimePreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer whitespace-nowrap ${
                  timePreset === preset
                    ? 'border-emerald-500 bg-emerald-600/15 text-emerald-600 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {TIME_PRESET_LABELS[preset]}
              </button>
            ))}
          </div>

          {(timePreset === 'CUSTOM' || dateFrom || dateTo) && (
            <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setTimePreset('CUSTOM');
                }}
                className="px-2 py-1 text-[11px] font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-900 dark:text-white"
              />
              <span>to</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setTimePreset('CUSTOM');
                }}
                className="px-2 py-1 text-[11px] font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-900 dark:text-white"
              />
            </div>
          )}

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-rose-500/40 text-rose-500 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer ml-auto"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Total Collected
          </p>
          <p className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {formatINRDec(stats.total)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {filtered.length} receipt{filtered.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Cash Received
          </p>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatINRDec(stats.cash)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Posted in Cash In
          </p>
        </div>

        <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
            PhonePe / Digital
          </p>
          <p className="text-lg font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
            {formatINRDec(stats.digital)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            PhonePe / UPI / Bank / Cheque
          </p>
        </div>

        <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Settlement Status
          </p>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {stats.settledCount} <span className="text-xs font-normal text-slate-400">full</span> · {stats.partialCount}{' '}
            <span className="text-xs font-normal text-amber-400">part</span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Marked on source cash sheets
          </p>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <IndianRupee className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              {collections.length === 0
                ? 'No collections recorded yet.'
                : 'No collection records match the selected filters.'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {collections.length === 0
                ? 'Whenever you click Collect in AR Pending List or Party Drawer, every receipt will appear here and auto-mark the original Daily Cash Sheet.'
                : 'Try adjusting the Type, Payment Mode, or Date Range filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#0A1322] border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Collected On</th>
                  <th className="py-3 px-4 whitespace-nowrap">Original Sheet</th>
                  <th className="py-3 px-4">Party Name</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Voucher</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Collected</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Balance Left</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Notes / By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {filtered.map((c) => (
                  <tr key={c.collectionId} className="hover:bg-blue-500/[0.03]">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onJumpToDateSheet(c.collectionDate)}
                        title="Open recovery day cash sheet"
                        className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {formatDateShort(c.collectionDate)}
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onJumpToDateSheet(c.sourceDate)}
                        title="Open original bill cash sheet"
                        className="inline-flex items-center gap-1 font-mono text-slate-500 dark:text-slate-400 hover:text-blue-400 hover:underline cursor-pointer"
                      >
                        {formatDateShort(c.sourceDate)}
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenParty(c.partyName)}
                        className="font-semibold text-slate-900 dark:text-white hover:text-blue-400 cursor-pointer"
                      >
                        {c.partyName}
                      </button>
                    </td>
                    <td className={`py-3 px-4 font-medium ${c.type === 'Debtor' ? 'text-orange-500 dark:text-orange-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {c.type}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400">
                      {c.voucherNo ? `#${c.voucherNo}` : '—'}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {c.paymentMode}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {formatINRDec(c.amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {c.balanceAfter > 0 ? formatINRDec(c.balanceAfter) : '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {c.statusAfter === 'Settled' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Settled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                          <Clock3 className="w-3.5 h-3.5" />
                          Partial
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400 max-w-xs">
                      <div className="truncate">{c.notes || '—'}</div>
                      <div className="text-[10px] text-slate-400">by {c.recordedBy}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
