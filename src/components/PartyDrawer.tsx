import React, { useMemo, useState } from 'react';
import { X, MessageCircle, Copy, Check, IndianRupee, Phone } from 'lucide-react';
import { ArRecord, FollowupActionType, FollowupLog, UserRole } from '../types';
import {
  DEFAULT_BILLING_HELPLINE,
  WhatsAppLang,
  addDaysIso,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  formatDateShort,
  formatDisplayDate,
  formatINRDec,
  getAgeingBucket,
  getBucketMeta,
  getDaysOverdue,
  todayIso,
} from '../lib/format';

interface PartyDrawerProps {
  partyName: string | null;
  businessName: string;
  billingHelpline?: string;
  role: UserRole;
  records: ArRecord[];
  followups: FollowupLog[];
  onClose: () => void;
  onCollect: (rec: ArRecord) => void;
  onUpdatePhone: (arId: string, phone: string) => Promise<void>;
  onAddFollowup: (payload: {
    invoiceId: string;
    partyName: string;
    date: string;
    actionType: FollowupActionType;
    remark: string;
    nextDate: string;
  }) => Promise<void>;
}

export const PartyDrawer: React.FC<PartyDrawerProps> = ({
  partyName,
  businessName,
  billingHelpline = DEFAULT_BILLING_HELPLINE,
  role,
  records,
  followups,
  onClose,
  onCollect,
  onUpdatePhone,
  onAddFollowup,
}) => {
  const canWrite = role === 'ADMIN' || role === 'EDITOR';
  const [waLang, setWaLang] = useState<WhatsAppLang>('bilingual');
  const [includeHelpline, setIncludeHelpline] = useState(true);
  const [copied, setCopied] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [editingPhone, setEditingPhone] = useState(false);
  const [actionType, setActionType] = useState<FollowupActionType>('WhatsApp');
  const [remark, setRemark] = useState('');
  const [nextDate, setNextDate] = useState(addDaysIso(todayIso(), 3));
  const [saving, setSaving] = useState(false);

  const partyRecords = useMemo(
    () => (partyName ? records.filter((r) => r.partyName === partyName) : []),
    [records, partyName]
  );
  const activeRec = partyRecords.find((r) => r.balanceDue > 0) || partyRecords[0] || null;
  const partyFollowups = useMemo(
    () => (partyName ? followups.filter((f) => f.partyName === partyName) : []),
    [followups, partyName]
  );

  if (!partyName) return null;

  const totalDue = partyRecords.reduce((s, r) => s + r.balanceDue, 0);
  const phone = activeRec?.phone || '';
  const waMsg = activeRec
    ? buildWhatsAppMessage(activeRec, waLang, businessName, {
        includeBillHelpline: includeHelpline,
        helplineNumber: billingHelpline,
      })
    : '';
  const waUrl = buildWhatsAppUrl(phone, waMsg);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(waMsg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleSavePhone = async () => {
    if (!activeRec) return;
    await onUpdatePhone(activeRec.arId, phoneInput.trim());
    setPhoneInput('');
    setEditingPhone(false);
  };

  const handleLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRec || !remark.trim()) return;
    setSaving(true);
    try {
      await onAddFollowup({
        invoiceId: activeRec.arId,
        partyName,
        date: todayIso(),
        actionType,
        remark: remark.trim(),
        nextDate,
      });
      setRemark('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl bg-white dark:bg-[#0A1120] h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white truncate">
              {partyName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-2">
              {phone ? (
                <a href={`tel:${phone}`} className="inline-flex items-center gap-1 font-mono hover:text-blue-400">
                  <Phone className="w-3 h-3" /> {phone}
                </a>
              ) : (
                <span>No phone saved yet</span>
              )}
              <span>·</span>
              <span>{partyRecords.length} register entries</span>
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close drawer" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          <div className="flex items-baseline justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <span className="text-xs text-slate-500 dark:text-slate-400">Total Pending / Debtor Due</span>
            <span className="text-2xl font-mono font-bold tabular-nums text-orange-500 dark:text-orange-400">
              {formatINRDec(totalDue)}
            </span>
          </div>

          {canWrite && activeRec && (
            <div className="space-y-2">
              {!phone || editingPhone ? (
                <div className="flex items-center gap-2">
                  <input
                    type="tel"
                    value={phoneInput}
                    onChange={(e) =>
                      setPhoneInput(e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 15))
                    }
                    placeholder="WhatsApp / Mobile No. (98XXXXXXXX)"
                    className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-teal-600/60 bg-[#070C17] text-white"
                  />
                  <button
                    type="button"
                    onClick={handleSavePhone}
                    className="px-3 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                  >
                    Save No.
                  </button>
                  {phone && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPhone(false);
                        setPhoneInput('');
                      }}
                      className="px-2.5 py-2 text-xs rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#070C17] border border-slate-800">
                  <a
                    href={`tel:${phone.replace(/[^\d+]/g, '')}`}
                    className="inline-flex items-center gap-1.5 text-xs font-mono text-teal-300 hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" /> {phone}
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setPhoneInput(phone);
                      setEditingPhone(true);
                    }}
                    className="text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                  >
                    Edit Number
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Entries breakdown */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Source Register Entries
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {partyRecords.map((r) => {
                const days = getDaysOverdue(r.dueDate, r.status);
                const meta = getBucketMeta(getAgeingBucket(days));
                return (
                  <div key={r.arId} className="p-3.5 flex items-center justify-between gap-3 bg-[#0E1626]/60">
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-semibold text-slate-900 dark:text-white">
                        {formatDisplayDate(r.sourceDate)}
                        {r.voucherNo ? ` · #${r.voucherNo}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        <span className={r.type === 'Debtor' ? 'text-orange-400 font-medium' : 'text-amber-400 font-medium'}>
                          {r.type}
                        </span>
                        {' · '}
                        <span className={r.status === 'Settled' ? 'text-emerald-400' : meta.textClass}>
                          {r.status === 'Settled' ? 'Settled' : `${days}d`}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-mono font-semibold tabular-nums text-white">
                        {formatINRDec(r.balanceDue)}
                      </span>
                      {canWrite && r.balanceDue > 0 && (
                        <button
                          type="button"
                          onClick={() => onCollect(r)}
                          className="inline-flex items-center gap-0.5 px-2.5 py-1 text-xs font-medium rounded-md border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/15 cursor-pointer"
                        >
                          <IndianRupee className="w-3 h-3" />
                          Collect
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* WhatsApp Reminder */}
          {activeRec && activeRec.balanceDue > 0 && (
            <section className="space-y-3 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">WhatsApp Reminder</h3>
                <div className="flex items-center gap-1 p-0.5 bg-slate-800 rounded-md">
                  {([
                    ['bilingual', 'Bilingual'],
                    ['english', 'English'],
                    ['hindi', 'हिन्दी'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setWaLang(key)}
                      className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer ${
                        waLang === key ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-teal-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHelpline}
                  onChange={(e) => setIncludeHelpline(e.target.checked)}
                  className="rounded border-teal-500"
                />
                Include Bill Copy Helpline ({billingHelpline}) in message
              </label>

              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-300 bg-[#070C17] border border-slate-800 rounded-lg p-3.5">
                {waMsg}
              </pre>

              <div className="flex items-center gap-2">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  <MessageCircle className="w-4 h-4" />
                  Send on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 py-2.5 px-3.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </section>
          )}

          {/* Log follow-up */}
          {canWrite && activeRec && (
            <form onSubmit={handleLog} className="space-y-3 pt-2 border-t border-slate-800">
              <h3 className="text-sm font-semibold text-white">Log Follow-up</h3>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value as FollowupActionType)}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-700 bg-[#070C17] text-white"
                >
                  <option value="Call">Call</option>
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Visit">Visit</option>
                </select>
                <input
                  type="date"
                  value={nextDate}
                  onChange={(e) => setNextDate(e.target.value)}
                  className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-700 bg-[#070C17] text-white"
                />
              </div>
              <textarea
                rows={2}
                required
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="Promise date or call summary..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-700 bg-[#070C17] text-white"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Follow-up'}
              </button>
            </form>
          )}

          {/* Follow-up history */}
          <section className="space-y-2 pt-2 border-t border-slate-800">
            <h3 className="text-sm font-semibold text-white">Follow-up History</h3>
            {partyFollowups.length === 0 ? (
              <p className="text-xs text-slate-500">No logs yet.</p>
            ) : (
              <div className="divide-y divide-slate-800">
                {partyFollowups.map((f) => (
                  <div key={f.logId} className="py-2.5 text-xs">
                    <p className="font-medium text-slate-200">
                      {f.actionType} · {formatDateShort(f.date)} <span className="text-slate-500">by {f.loggedBy}</span>
                    </p>
                    <p className="text-slate-400 mt-0.5">{f.remark}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
