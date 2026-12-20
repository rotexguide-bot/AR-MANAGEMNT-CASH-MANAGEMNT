import React, { useMemo, useState } from 'react';
import {
  Search,
  Download,
  Printer,
  IndianRupee,
  MessageCircle,
  Phone,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { AgeingBucket, ArEntryType, ArRecord, UserRole } from '../types';
import {
  DEFAULT_BILLING_HELPLINE,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  downloadCsv,
  formatDisplayDate,
  formatINRDec,
  getAgeingBucket,
  getBucketMeta,
  getDaysOverdue,
  todayIso,
} from '../lib/format';

interface ArAgeingViewProps {
  role: UserRole;
  businessName: string;
  billingHelpline?: string;
  records: ArRecord[];
  activeBucketFilter: AgeingBucket | 'ALL';
  onChangeBucketFilter: (b: AgeingBucket | 'ALL') => void;
  onCollect: (rec: ArRecord) => void;
  onOpenParty: (partyName: string) => void;
  onUpdatePhone: (arId: string, phone: string) => Promise<void>;
  onPrint: () => void;
}

export const ArAgeingView: React.FC<ArAgeingViewProps> = ({
  role,
  businessName,
  billingHelpline = DEFAULT_BILLING_HELPLINE,
  records,
  activeBucketFilter,
  onChangeBucketFilter,
  onCollect,
  onOpenParty,
  onUpdatePhone,
  onPrint,
}) => {
  const canWrite = role === 'ADMIN' || role === 'EDITOR';
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ArEntryType | 'ALL'>('ALL');
  const [showSettled, setShowSettled] = useState(false);
  const [editingPhoneId, setEditingPhoneId] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);

  const enriched = useMemo(
    () =>
      records.map((r) => {
        const days = getDaysOverdue(r.dueDate, r.status);
        return { ...r, daysOverdue: days, bucket: getAgeingBucket(days) };
      }),
    [records]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched
      .filter((r) => {
        if (!showSettled && (r.status === 'Settled' || r.balanceDue <= 0)) return false;
        if (typeFilter !== 'ALL' && r.type !== typeFilter) return false;
        if (activeBucketFilter !== 'ALL' && r.bucket !== activeBucketFilter) return false;
        if (q) {
          const hay = `${r.partyName} ${r.voucherNo} ${r.sourceDate} ${r.notes} ${r.type} ${r.phone || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.balanceDue - a.balanceDue);
  }, [enriched, search, typeFilter, showSettled, activeBucketFilter]);

  const totals = useMemo(
    () =>
      filtered.reduce(
        (acc, r) => {
          acc.orig += r.originalAmount;
          acc.paid += r.paidAmount;
          acc.bal += r.balanceDue;
          if (r.type === 'Debtor') acc.debtors += r.balanceDue;
          else acc.pending += r.balanceDue;
          return acc;
        },
        { orig: 0, paid: 0, bal: 0, debtors: 0, pending: 0 }
      ),
    [filtered]
  );

  const startEditPhone = (rec: ArRecord) => {
    setEditingPhoneId(rec.arId);
    setPhoneDraft(rec.phone || '');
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

  const handleExport = () => {
    downloadCsv(
      `${businessName.replace(/\s+/g, '_')}_AR_Pending_${todayIso()}.csv`,
      [
        'Source Date',
        'Type',
        'Party Name',
        'Voucher No.',
        'Mobile / WhatsApp',
        'Due Date',
        'Days Overdue',
        'Bucket',
        'Original (INR)',
        'Paid (INR)',
        'Balance Due (INR)',
        'Status',
        'Notes',
      ],
      filtered.map((r) => [
        formatDisplayDate(r.sourceDate),
        r.type,
        r.partyName,
        r.voucherNo,
        r.phone || '',
        formatDisplayDate(r.dueDate),
        r.daysOverdue,
        r.bucket,
        r.originalAmount,
        r.paidAmount,
        r.balanceDue,
        r.status,
        r.notes,
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-xl bg-blue-950/30 border border-blue-800/50 text-xs text-blue-200/90 flex flex-wrap items-center justify-between gap-2 no-print">
        <span>
          Auto-generated from your <strong>Daily Cash Management Sheets</strong> (<strong>Debtors</strong> &amp; <strong>Pending</strong>). Add or edit Mobile No. inline to sync both ways.
        </span>
        <span className="font-mono text-blue-300">
          Debtors {formatINRDec(totals.debtors)} · Pending {formatINRDec(totals.pending)}
        </span>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search party, voucher no., mobile, date..."
            className="w-full pl-9 pr-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1626] text-slate-900 dark:text-white placeholder:text-slate-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-[#0E1626] border border-slate-300/60 dark:border-slate-800 rounded-lg">
            {([
              ['ALL', 'All'],
              ['Debtor', 'Debtors Only'],
              ['Pending', 'Pending Only'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTypeFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  typeFilter === key
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowSettled((v) => !v)}
            className={`px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
              showSettled
                ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {showSettled ? 'Showing Settled' : 'Show Settled'}
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-800/50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-800/50 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Bucket filter buttons */}
      <div className="flex flex-wrap items-center gap-1.5 no-print">
        {(['ALL', '0-30', '31-60', '61-90', '90+'] as const).map((b) => (
          <button
            key={b}
            type="button"
            onClick={() => onChangeBucketFilter(b)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
              activeBucketFilter === b
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                : 'border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0E1626] text-slate-600 dark:text-slate-400'
            }`}
          >
            {b === 'ALL' ? 'All Buckets' : `${b}d`}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800/90 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-[#0A1322] border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Party / Source</th>
                <th className="py-3 px-4 whitespace-nowrap">Type</th>
                <th className="py-3 px-4 whitespace-nowrap">Mobile / WhatsApp</th>
                <th className="py-3 px-4 whitespace-nowrap">Source Date</th>
                <th className="py-3 px-4 whitespace-nowrap">Ageing</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Original</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Recovered</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Balance Due</th>
                <th className="py-3 px-4 text-right whitespace-nowrap no-print">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500 dark:text-slate-400 text-xs">
                    No matching Debtors or Pending items found. Add an amount in the Debtors or Pending column of any Daily Cash Sheet to auto-populate this list.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const meta = getBucketMeta(r.bucket);
                  const isEditing = editingPhoneId === r.arId;
                  const waUrl = buildWhatsAppUrl(
                    r.phone,
                    buildWhatsAppMessage(r, 'bilingual', businessName, {
                      includeBillHelpline: true,
                      helplineNumber: billingHelpline,
                    })
                  );
                  return (
                    <tr key={r.arId} className="hover:bg-blue-500/5 transition-colors">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenParty(r.partyName)}
                          className="text-left cursor-pointer group"
                        >
                          <p className="font-medium text-slate-900 dark:text-white group-hover:text-blue-400">
                            {r.partyName}
                          </p>
                          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {r.voucherNo ? `Voucher #${r.voucherNo}` : 'No voucher'}
                            {r.notes ? ` · ${r.notes}` : ''}
                          </p>
                        </button>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            r.type === 'Debtor'
                              ? 'text-orange-600 dark:text-orange-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {r.type}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {isEditing ? (
                          <div className="flex items-center gap-1 no-print">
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
                              placeholder="98XXXXXXXX"
                              className="w-28 px-2 py-1 text-xs font-mono rounded border border-teal-500/60 bg-[#070C17] text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={savingPhone}
                              onClick={() => commitPhone(r.arId)}
                              aria-label="Save mobile"
                              className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPhoneId(null)}
                              aria-label="Cancel edit"
                              className="p-1 rounded text-slate-400 hover:bg-slate-800 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            {r.phone ? (
                              <a
                                href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}
                                className="inline-flex items-center gap-1 text-xs font-mono text-teal-600 dark:text-teal-300 hover:text-teal-200"
                              >
                                <Phone className="w-3 h-3" />
                                {r.phone}
                              </a>
                            ) : (
                              <span className="text-xs text-slate-400 dark:text-slate-500">Not added</span>
                            )}
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => startEditPhone(r)}
                                title={r.phone ? 'Edit mobile number' : 'Add mobile number'}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] rounded text-slate-400 hover:text-teal-300 hover:bg-teal-500/10 cursor-pointer no-print"
                              >
                                <Pencil className="w-3 h-3" />
                                {!r.phone && <span>Add</span>}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-mono text-slate-600 dark:text-slate-300">
                        {formatDisplayDate(r.sourceDate)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        {r.status === 'Settled' ? (
                          <span className="text-emerald-400 font-medium">Settled</span>
                        ) : (
                          <span className={`font-medium ${meta.textClass}`}>
                            {r.daysOverdue}d · {meta.shortLabel}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatINRDec(r.originalAmount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {formatINRDec(r.paidAmount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                        {formatINRDec(r.balanceDue)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-1">
                          {canWrite && r.balanceDue > 0 && (
                            <button
                              type="button"
                              onClick={() => onCollect(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-emerald-400 hover:bg-emerald-500/15 cursor-pointer"
                            >
                              <IndianRupee className="w-3.5 h-3.5" />
                              Collect
                            </button>
                          )}
                          {r.phone && (
                            <a
                              href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}
                              title={`Call ${r.phone}`}
                              className="p-1.5 rounded-md text-slate-400 hover:text-blue-400 hover:bg-blue-500/10"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Send ${businessName} bilingual WhatsApp reminder`}
                            className="p-1.5 rounded-md text-emerald-500 hover:text-emerald-400 hover:bg-emerald-500/15"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filtered.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100 dark:bg-[#0A1322] border-t border-slate-300 dark:border-slate-700 font-bold text-xs">
                  <td colSpan={5} className="py-3 px-4 uppercase text-slate-700 dark:text-slate-300">
                    Total ({filtered.length} entries)
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatINRDec(totals.orig)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatINRDec(totals.paid)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-orange-600 dark:text-orange-400">
                    {formatINRDec(totals.bal)}
                  </td>
                  <td className="no-print" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};

