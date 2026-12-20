import React, { useMemo, useState } from 'react';
import {
  MessageCircle,
  Phone,
  CheckCircle2,
  CalendarClock,
  Eye,
  Copy,
  Check,
  Pencil,
  X,
  Search,
  Filter,
  RotateCcw,
  FileDown,
  Download,
} from 'lucide-react';
import {
  AgeingBucket,
  ArEntryType,
  ArRecord,
  FollowupActionType,
  FollowupLog,
  UserRole,
} from '../types';
import {
  DEFAULT_BILLING_HELPLINE,
  WhatsAppLang,
  addDaysIso,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  downloadCsv,
  formatDateShort,
  formatDisplayDate,
  formatINRDec,
  getAgeingBucket,
  getBucketMeta,
  getDaysOverdue,
  todayIso,
} from '../lib/format';
import { exportFollowupLogsPdf, exportFollowupQueuePdf } from '../lib/pdfExport';

type TypeFilter = 'ALL' | ArEntryType;
type ScheduleFilter = 'ALL' | 'OVERDUE' | 'TODAY' | 'NEXT_7' | 'UPCOMING' | 'UNSCHEDULED';
type TimePreset = 'ALL' | 'TODAY' | '7D' | '30D' | 'MONTH' | 'CUSTOM';
type ContactFilter = 'ALL' | 'HAS_PHONE' | 'MISSING_PHONE';
type SortOption = 'HIGHEST' | 'LOWEST' | 'OLDEST' | 'NEWEST' | 'NEXT_FU' | 'PARTY_ASC';

interface FollowupQueueViewProps {
  role: UserRole;
  businessName: string;
  billingHelpline?: string;
  records: ArRecord[];
  followups: FollowupLog[];
  onOpenParty: (partyName: string) => void;
  onUpdatePhone: (arId: string, phone: string) => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
}

const SCHEDULE_LABELS: Record<ScheduleFilter, string> = {
  ALL: 'All Schedules',
  OVERDUE: 'Overdue Follow-ups',
  TODAY: 'Due Today',
  NEXT_7: 'Due Next 7 Days',
  UPCOMING: 'Upcoming (Later)',
  UNSCHEDULED: 'No Date Set',
};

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

export const FollowupQueueView: React.FC<FollowupQueueViewProps> = ({
  role,
  businessName,
  billingHelpline = DEFAULT_BILLING_HELPLINE,
  records,
  followups,
  onOpenParty,
  onUpdatePhone,
  onNotify,
}) => {
  const canWrite = role === 'ADMIN' || role === 'EDITOR';
  const today = todayIso();
  const plus7 = addDaysIso(today, 7);

  const [tab, setTab] = useState<'active' | 'logs'>('active');
  const [waLang, setWaLang] = useState<WhatsAppLang>('bilingual');
  const [includeHelpline, setIncludeHelpline] = useState(true);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingPhoneId, setEditingPhoneId] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);

  // Active queue filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>('ALL');
  const [bucketFilter, setBucketFilter] = useState<AgeingBucket | 'ALL'>('ALL');
  const [contactFilter, setContactFilter] = useState<ContactFilter>('ALL');
  const [timePreset, setTimePreset] = useState<TimePreset>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('HIGHEST');

  // Logs filters
  const [logSearch, setLogSearch] = useState('');
  const [logChannel, setLogChannel] = useState<'ALL' | FollowupActionType>('ALL');
  const [logPreset, setLogPreset] = useState<TimePreset>('ALL');
  const [logFrom, setLogFrom] = useState('');
  const [logTo, setLogTo] = useState('');

  const openList = useMemo(
    () => records.filter((r) => r.balanceDue > 0 && r.status !== 'Settled'),
    [records]
  );

  const typeCounts = useMemo(() => {
    let debtors = 0;
    let pending = 0;
    for (const r of openList) {
      if (r.type === 'Debtor') debtors += 1;
      else pending += 1;
    }
    return { all: openList.length, debtors, pending };
  }, [openList]);

  const applyTimePreset = (preset: TimePreset) => {
    setTimePreset(preset);
    if (preset === 'CUSTOM') return;
    const range = computePresetRange(preset, today);
    setDateFrom(range.from);
    setDateTo(range.to);
  };

  const applyLogPreset = (preset: TimePreset) => {
    setLogPreset(preset);
    if (preset === 'CUSTOM') return;
    const range = computePresetRange(preset, today);
    setLogFrom(range.from);
    setLogTo(range.to);
  };

  const hasActiveFilters = Boolean(
    search.trim() ||
      typeFilter !== 'ALL' ||
      scheduleFilter !== 'ALL' ||
      bucketFilter !== 'ALL' ||
      contactFilter !== 'ALL' ||
      dateFrom ||
      dateTo ||
      timePreset !== 'ALL'
  );

  const hasLogFilters = Boolean(
    logSearch.trim() || logChannel !== 'ALL' || logFrom || logTo || logPreset !== 'ALL'
  );

  const resetActiveFilters = () => {
    setSearch('');
    setTypeFilter('ALL');
    setScheduleFilter('ALL');
    setBucketFilter('ALL');
    setContactFilter('ALL');
    setTimePreset('ALL');
    setDateFrom('');
    setDateTo('');
    setSortBy('HIGHEST');
  };

  const resetLogFilters = () => {
    setLogSearch('');
    setLogChannel('ALL');
    setLogPreset('ALL');
    setLogFrom('');
    setLogTo('');
  };

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = openList.filter((r) => {
      if (typeFilter !== 'ALL' && r.type !== typeFilter) return false;

      if (q) {
        const hay = `${r.partyName} ${r.voucherNo} ${r.phone} ${r.notes} ${r.sourceDate}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (bucketFilter !== 'ALL') {
        const bucket = getAgeingBucket(getDaysOverdue(r.dueDate, r.status));
        if (bucket !== bucketFilter) return false;
      }

      if (contactFilter === 'HAS_PHONE' && !r.phone.trim()) return false;
      if (contactFilter === 'MISSING_PHONE' && r.phone.trim()) return false;

      if (scheduleFilter !== 'ALL') {
        const nf = (r.nextFollowupDate || '').slice(0, 10);
        if (scheduleFilter === 'OVERDUE' && !(nf && nf < today)) return false;
        if (scheduleFilter === 'TODAY' && nf !== today) return false;
        if (scheduleFilter === 'NEXT_7' && !(nf && nf >= today && nf <= plus7)) return false;
        if (scheduleFilter === 'UPCOMING' && !(nf && nf > today)) return false;
        if (scheduleFilter === 'UNSCHEDULED' && nf) return false;
      }

      const sd = (r.sourceDate || '').slice(0, 10);
      if (dateFrom && sd < dateFrom) return false;
      if (dateTo && sd > dateTo) return false;

      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'LOWEST':
          return a.balanceDue - b.balanceDue;
        case 'OLDEST':
          return getDaysOverdue(b.dueDate, b.status) - getDaysOverdue(a.dueDate, a.status);
        case 'NEWEST':
          return b.sourceDate.localeCompare(a.sourceDate);
        case 'NEXT_FU': {
          const af = a.nextFollowupDate || '9999-12-31';
          const bf = b.nextFollowupDate || '9999-12-31';
          return af.localeCompare(bf);
        }
        case 'PARTY_ASC':
          return a.partyName.localeCompare(b.partyName);
        case 'HIGHEST':
        default:
          return b.balanceDue - a.balanceDue;
      }
    });
    return sorted;
  }, [
    openList,
    search,
    typeFilter,
    scheduleFilter,
    bucketFilter,
    contactFilter,
    dateFrom,
    dateTo,
    sortBy,
    today,
    plus7,
  ]);

  const filteredStats = useMemo(() => {
    let totalDue = 0;
    let debtorDue = 0;
    let debtorCount = 0;
    let pendingDue = 0;
    let pendingCount = 0;
    let dueCount = 0;
    for (const r of filteredList) {
      totalDue += r.balanceDue;
      if (r.type === 'Debtor') {
        debtorDue += r.balanceDue;
        debtorCount += 1;
      } else {
        pendingDue += r.balanceDue;
        pendingCount += 1;
      }
      if (r.nextFollowupDate && r.nextFollowupDate <= today) {
        dueCount += 1;
      }
    }
    return { totalDue, debtorDue, debtorCount, pendingDue, pendingCount, dueCount };
  }, [filteredList, today]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return followups.filter((l) => {
      if (logChannel !== 'ALL' && l.actionType !== logChannel) return false;
      if (q) {
        const hay = `${l.partyName} ${l.remark} ${l.loggedBy} ${l.actionType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const d = (l.date || '').slice(0, 10);
      if (logFrom && d < logFrom) return false;
      if (logTo && d > logTo) return false;
      return true;
    });
  }, [followups, logSearch, logChannel, logFrom, logTo]);

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    parts.push(`Type: ${typeFilter === 'ALL' ? 'Debtors & Pending' : typeFilter === 'Debtor' ? 'Debtors Only' : 'Pending Only'}`);
    if (scheduleFilter !== 'ALL') parts.push(`Schedule: ${SCHEDULE_LABELS[scheduleFilter]}`);
    if (bucketFilter !== 'ALL') parts.push(`Ageing: ${bucketFilter} Days`);
    if (dateFrom || dateTo) {
      parts.push(`Date: ${dateFrom ? formatDisplayDate(dateFrom) : 'Start'} to ${dateTo ? formatDisplayDate(dateTo) : 'Today'}`);
    } else if (timePreset !== 'ALL') {
      parts.push(`Period: ${TIME_PRESET_LABELS[timePreset]}`);
    }
    if (contactFilter === 'HAS_PHONE') parts.push('Contact: Has Mobile');
    if (contactFilter === 'MISSING_PHONE') parts.push('Contact: Missing Mobile');
    if (search.trim()) parts.push(`Search: "${search.trim()}"`);
    return parts.join('  |  ');
  }, [typeFilter, scheduleFilter, bucketFilter, dateFrom, dateTo, timePreset, contactFilter, search]);

  const logFilterSummary = useMemo(() => {
    const parts: string[] = [];
    parts.push(`Channel: ${logChannel === 'ALL' ? 'All' : logChannel}`);
    if (logFrom || logTo) {
      parts.push(`Date: ${logFrom ? formatDisplayDate(logFrom) : 'Start'} to ${logTo ? formatDisplayDate(logTo) : 'Today'}`);
    }
    if (logSearch.trim()) parts.push(`Search: "${logSearch.trim()}"`);
    return parts.join('  |  ');
  }, [logChannel, logFrom, logTo, logSearch]);

  const handleExportPdf = () => {
    try {
      if (tab === 'active') {
        if (filteredList.length === 0) {
          onNotify?.('info', 'No follow-up rows match the current filter to export.');
          return;
        }
        const tag =
          typeFilter === 'Debtor'
            ? 'debtors'
            : typeFilter === 'Pending'
            ? 'pending'
            : scheduleFilter !== 'ALL'
            ? scheduleFilter.toLowerCase()
            : 'queue';
        const file = exportFollowupQueuePdf({
          businessName,
          billingHelpline,
          records: filteredList,
          filterSummary: activeFilterSummary,
          fileTag: tag,
        });
        onNotify?.('success', `PDF downloaded: ${file} (${filteredList.length} entries)`);
      } else {
        if (filteredLogs.length === 0) {
          onNotify?.('info', 'No follow-up logs match the current filter to export.');
          return;
        }
        const file = exportFollowupLogsPdf({
          businessName,
          billingHelpline,
          logs: filteredLogs,
          filterSummary: logFilterSummary,
        });
        onNotify?.('success', `Activity Logs PDF downloaded: ${file} (${filteredLogs.length} logs)`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF export failed.';
      onNotify?.('error', msg);
    }
  };

  const handleExportCsv = () => {
    if (tab === 'active') {
      if (filteredList.length === 0) {
        onNotify?.('info', 'No rows to export.');
        return;
      }
      downloadCsv(
        `bhagwati-followup-${typeFilter.toLowerCase()}-${today}.csv`,
        [
          'Party Name',
          'Type',
          'Sheet Date',
          'Voucher No',
          'Days Overdue',
          'Ageing Bucket',
          'Mobile / WhatsApp',
          'Next Follow-up',
          'Original Amount',
          'Paid Amount',
          'Balance Due',
          'Notes',
        ],
        filteredList.map((r) => {
          const days = getDaysOverdue(r.dueDate, r.status);
          return [
            r.partyName,
            r.type,
            formatDisplayDate(r.sourceDate),
            r.voucherNo,
            days,
            getAgeingBucket(days),
            r.phone,
            r.nextFollowupDate ? formatDisplayDate(r.nextFollowupDate) : '',
            r.originalAmount,
            r.paidAmount,
            r.balanceDue,
            r.notes,
          ];
        })
      );
      onNotify?.('success', `CSV exported (${filteredList.length} entries).`);
    } else {
      if (filteredLogs.length === 0) {
        onNotify?.('info', 'No logs to export.');
        return;
      }
      downloadCsv(
        `bhagwati-followup-logs-${today}.csv`,
        ['Date', 'Party Name', 'Channel', 'Remark', 'Next Follow-up', 'Logged By'],
        filteredLogs.map((l) => [
          formatDisplayDate(l.date),
          l.partyName,
          l.actionType,
          l.remark,
          l.nextDate ? formatDisplayDate(l.nextDate) : '',
          l.loggedBy,
        ])
      );
      onNotify?.('success', `Logs CSV exported (${filteredLogs.length} logs).`);
    }
  };

  const handleCopy = async (arId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(arId);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore
    }
  };

  const commitPhone = async (arId: string) => {
    setSavingPhone(true);
    try {
      await onUpdatePhone(arId, phoneDraft.trim());
      setEditingPhoneId(null);
      setPhoneDraft('');
    } finally {
      setSavingPhone(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Tabs + PDF / WhatsApp Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-[#0E1626] border border-slate-300/60 dark:border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              tab === 'active' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Open Recovery Queue ({filteredList.length}{filteredList.length !== openList.length ? `/${openList.length}` : ''})
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              tab === 'logs' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Activity Logs ({filteredLogs.length}{filteredLogs.length !== followups.length ? `/${followups.length}` : ''})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer whitespace-nowrap transition-colors"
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

      {/* WhatsApp Branding Controls (Active tab only) */}
      {tab === 'active' && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
          <label className="inline-flex items-center gap-2 text-teal-700 dark:text-teal-300 cursor-pointer whitespace-nowrap font-medium">
            <input
              type="checkbox"
              checked={includeHelpline}
              onChange={(e) => setIncludeHelpline(e.target.checked)}
              className="rounded border-teal-500"
            />
            Bill Copy Call Option ({billingHelpline}) in WhatsApp message
          </label>

          <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#070C17] border border-slate-300/60 dark:border-slate-800 rounded-lg">
            {([
              ['bilingual', 'Bilingual (EN + हिन्दी)'],
              ['english', 'English'],
              ['hindi', 'हिन्दी'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setWaLang(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                  waLang === key
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'active' ? (
        <>
          {/* Filter Panel: Type (Debtors / Pending) + Time / Schedule / Ageing / Contact */}
          <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              {/* Type Filter: All / Debtors / Pending */}
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#070C17] border border-slate-200 dark:border-slate-800 rounded-lg shrink-0">
                {([
                  ['ALL', `All (${typeCounts.all})`],
                  ['Debtor', `Debtors (${typeCounts.debtors})`],
                  ['Pending', `Pending (${typeCounts.pending})`],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setTypeFilter(val)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap transition-colors ${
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

              {/* Search */}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search party, bill/voucher #, mobile no., notes..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Sort */}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort queue"
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-800 dark:text-slate-200 cursor-pointer shrink-0"
              >
                <option value="HIGHEST">Sort: Highest Due</option>
                <option value="LOWEST">Sort: Lowest Due</option>
                <option value="OLDEST">Sort: Most Overdue</option>
                <option value="NEWEST">Sort: Newest Sheet Date</option>
                <option value="NEXT_FU">Sort: Next Follow-up</option>
                <option value="PARTY_ASC">Sort: Party A–Z</option>
              </select>
            </div>

            {/* Row 2: Time Presets, Custom Date Range, Follow-up Schedule, Ageing, Contact */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800/80">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                <Filter className="w-3 h-3" />
                Time:
              </span>

              <div className="inline-flex flex-wrap items-center gap-1">
                {(['ALL', 'TODAY', '7D', '30D', 'MONTH', 'CUSTOM'] as TimePreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyTimePreset(preset)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer whitespace-nowrap ${
                      timePreset === preset
                        ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-blue-300'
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
                    aria-label="From date"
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
                    aria-label="To date"
                    className="px-2 py-1 text-[11px] font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-900 dark:text-white"
                  />
                </div>
              )}

              <select
                value={scheduleFilter}
                onChange={(e) => setScheduleFilter(e.target.value as ScheduleFilter)}
                aria-label="Follow-up schedule filter"
                className="px-2.5 py-1 text-[11px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <option value="ALL">Schedule: All</option>
                <option value="OVERDUE">Overdue Follow-ups</option>
                <option value="TODAY">Due Today</option>
                <option value="NEXT_7">Due Next 7 Days</option>
                <option value="UPCOMING">Upcoming (Later)</option>
                <option value="UNSCHEDULED">No Date Set</option>
              </select>

              <select
                value={bucketFilter}
                onChange={(e) => setBucketFilter(e.target.value as AgeingBucket | 'ALL')}
                aria-label="Ageing bucket filter"
                className="px-2.5 py-1 text-[11px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <option value="ALL">Ageing: All</option>
                <option value="0-30">0–30 Days (Current)</option>
                <option value="31-60">31–60 Days (Watch)</option>
                <option value="61-90">61–90 Days (Overdue)</option>
                <option value="90+">90+ Days (Critical)</option>
              </select>

              <select
                value={contactFilter}
                onChange={(e) => setContactFilter(e.target.value as ContactFilter)}
                aria-label="Contact availability filter"
                className="px-2.5 py-1 text-[11px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <option value="ALL">Contact: All</option>
                <option value="HAS_PHONE">Has Mobile No.</option>
                <option value="MISSING_PHONE">Missing Mobile No.</option>
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetActiveFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-rose-500/40 text-rose-500 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer ml-auto"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Filtered Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Filtered Entries
              </p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {filteredList.length}
              </p>
              <p className="text-[11px] text-amber-500 dark:text-amber-400 mt-0.5">
                {filteredStats.dueCount} due / overdue today
              </p>
            </div>

            <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Total Balance Due
              </p>
              <p className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                {formatINRDec(filteredStats.totalDue)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Ready for PDF report
              </p>
            </div>

            <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Debtors Due
              </p>
              <p className="text-lg font-bold font-mono tabular-nums text-orange-600 dark:text-orange-400 mt-0.5">
                {formatINRDec(filteredStats.debtorDue)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {filteredStats.debtorCount} debtor entries
              </p>
            </div>

            <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Pending Due
              </p>
              <p className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                {formatINRDec(filteredStats.pendingDue)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {filteredStats.pendingCount} pending entries
              </p>
            </div>
          </div>

          {openList.length === 0 ? (
            <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                All Debtors &amp; Pending recoveries are clear.
              </p>
            </div>
          ) : filteredList.length === 0 ? (
            <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2.5">
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                No records match the selected filters.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Try changing Type (Debtors/Pending), Date range, or Schedule filter.
              </p>
              <button
                type="button"
                onClick={resetActiveFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset All Filters
              </button>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800/80">
              {filteredList.map((r) => {
                const days = getDaysOverdue(r.dueDate, r.status);
                const meta = getBucketMeta(getAgeingBucket(days));
                const waMsg = buildWhatsAppMessage(r, waLang, businessName, {
                  includeBillHelpline: includeHelpline,
                  helplineNumber: billingHelpline,
                });
                const waUrl = buildWhatsAppUrl(r.phone, waMsg);
                const isOverdueFu = Boolean(r.nextFollowupDate && r.nextFollowupDate < today);
                const isTodayFu = r.nextFollowupDate === today;
                const isPreviewOpen = previewId === r.arId;
                const isEditingPhone = editingPhoneId === r.arId;

                return (
                  <div key={r.arId} className="p-5 hover:bg-blue-500/[0.03] transition-colors">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2">
                          <button
                            type="button"
                            onClick={() => onOpenParty(r.partyName)}
                            className="text-sm font-semibold text-slate-900 dark:text-white hover:text-blue-400 cursor-pointer"
                          >
                            {r.partyName}
                          </button>
                          <span className="text-xs text-slate-500">·</span>
                          <span className={`text-xs font-semibold ${r.type === 'Debtor' ? 'text-orange-500 dark:text-orange-400' : 'text-amber-600 dark:text-amber-400'}`}>
                            {r.type}
                          </span>
                          <span className="text-xs text-slate-500">·</span>
                          <span className={`text-xs font-medium ${meta.textClass}`}>
                            {days}d ({meta.shortLabel})
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
                          <span>Sheet: {formatDisplayDate(r.sourceDate)}</span>
                          {r.voucherNo && <span>Voucher #{r.voucherNo}</span>}
                          {r.nextFollowupDate && (
                            <span
                              className={`font-sans font-medium ${
                                isOverdueFu
                                  ? 'text-rose-500 dark:text-rose-400'
                                  : isTodayFu
                                  ? 'text-amber-500 dark:text-amber-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {isOverdueFu
                                ? `Overdue F/U: ${formatDateShort(r.nextFollowupDate)}`
                                : isTodayFu
                                ? 'Follow-up Due Today'
                                : `Next F/U: ${formatDateShort(r.nextFollowupDate)}`}
                            </span>
                          )}
                        </div>

                        {/* Inline Mobile Editor */}
                        <div className="pt-0.5 flex flex-wrap items-center gap-2 text-xs">
                          {isEditingPhone ? (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="tel"
                                autoFocus
                                value={phoneDraft}
                                onChange={(e) =>
                                  setPhoneDraft(e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 15))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitPhone(r.arId);
                                  if (e.key === 'Escape') setEditingPhoneId(null);
                                }}
                                placeholder="Enter mobile (98XXXXXXXX)"
                                className="w-44 px-2.5 py-1 text-xs font-mono rounded-md border border-teal-500/60 bg-[#070C17] text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={savingPhone}
                                onClick={() => commitPhone(r.arId)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-emerald-600 text-white cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3 h-3" /> Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPhoneId(null)}
                                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              {r.phone ? (
                                <a
                                  href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}
                                  className="inline-flex items-center gap-1 font-mono text-teal-600 dark:text-teal-300 hover:underline"
                                >
                                  <Phone className="w-3 h-3" />
                                  {r.phone}
                                </a>
                              ) : (
                                <span className="text-amber-600/90 dark:text-amber-400/90">
                                  No mobile number saved
                                </span>
                              )}
                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPhoneId(r.arId);
                                    setPhoneDraft(r.phone || '');
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-teal-300 hover:border-teal-600/60 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  {r.phone ? 'Edit No.' : 'Add Mobile No.'}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <span className="text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white mr-1">
                          {formatINRDec(r.balanceDue)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPreviewId(isPreviewOpen ? null : r.arId)}
                          className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                            isPreviewOpen
                              ? 'border-blue-500/60 bg-blue-500/10 text-blue-600 dark:text-blue-300'
                              : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview
                        </button>
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Send WhatsApp
                        </a>
                        {r.phone && (
                          <a
                            href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            Call
                          </a>
                        )}
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => onOpenParty(r.partyName)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-blue-500/50 dark:border-blue-700/60 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 cursor-pointer"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            Log
                          </button>
                        )}
                      </div>
                    </div>

                    {isPreviewOpen && (
                      <div className="mt-4 p-4 rounded-xl bg-slate-900 dark:bg-[#070C17] border border-slate-700 dark:border-slate-800 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium uppercase tracking-wide text-teal-400">
                            {businessName} · Official WhatsApp Message Preview
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(r.arId, waMsg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                          >
                            {copiedId === r.arId ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Copy Message
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-200">
                          {waMsg}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-3">
          {/* Activity Logs Filter Bar */}
          <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search party, remark, logged by..."
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-900 dark:text-white placeholder:text-slate-400"
              />
            </div>

            <select
              value={logChannel}
              onChange={(e) => setLogChannel(e.target.value as 'ALL' | FollowupActionType)}
              aria-label="Filter logs by channel"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <option value="ALL">Channel: All</option>
              <option value="WhatsApp">WhatsApp</option>
              <option value="Call">Call</option>
              <option value="Visit">Visit</option>
            </select>

            <div className="inline-flex flex-wrap items-center gap-1">
              {(['ALL', 'TODAY', '7D', '30D', 'MONTH', 'CUSTOM'] as TimePreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyLogPreset(preset)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer whitespace-nowrap ${
                    logPreset === preset
                      ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {TIME_PRESET_LABELS[preset]}
                </button>
              ))}
            </div>

            {(logPreset === 'CUSTOM' || logFrom || logTo) && (
              <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <input
                  type="date"
                  value={logFrom}
                  onChange={(e) => {
                    setLogFrom(e.target.value);
                    setLogPreset('CUSTOM');
                  }}
                  className="px-2 py-1 text-[11px] font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-900 dark:text-white"
                />
                <span>to</span>
                <input
                  type="date"
                  value={logTo}
                  onChange={(e) => {
                    setLogTo(e.target.value);
                    setLogPreset('CUSTOM');
                  }}
                  className="px-2 py-1 text-[11px] font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070C17] text-slate-900 dark:text-white"
                />
              </div>
            )}

            {hasLogFilters && (
              <button
                type="button"
                onClick={resetLogFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-rose-500/40 text-rose-500 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer ml-auto"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>

          <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-[#0A1322] border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Party</th>
                    <th className="py-3 px-4">Channel</th>
                    <th className="py-3 px-4">Remark</th>
                    <th className="py-3 px-4">Next Date</th>
                    <th className="py-3 px-4">Logged By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        {followups.length === 0
                          ? 'No follow-up logs recorded yet.'
                          : 'No follow-up logs match the selected filters.'}
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((l) => (
                      <tr key={l.logId} className="hover:bg-blue-500/[0.03]">
                        <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatDateShort(l.date)}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                          {l.partyName}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          {l.actionType}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300 max-w-md">
                          {l.remark}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {l.nextDate ? formatDateShort(l.nextDate) : '—'}
                        </td>
                        <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                          {l.loggedBy}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
