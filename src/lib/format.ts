import { AgeingBucket, ArRecord, DailyCashSheet, DayTotals, MonthlySummary } from '../types';

const INR_INT = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const INR_DEC = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return INR_INT.format(Math.round(safe));
}

export function formatINRDec(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return INR_DEC.format(safe);
}

export function formatINRCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  return formatINR(safe);
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(dateIso: string, days: number): string {
  const base = parseDateIso(dateIso);
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateIso(dateIso: string): Date {
  const clean = String(dateIso || '').slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  return new Date();
}

export function formatDisplayDate(dateIso: string): string {
  const clean = String(dateIso || '').slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function formatDateShort(dateIso: string): string {
  if (!dateIso) return '—';
  const d = parseDateIso(dateIso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = String(monthKey || '').split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getDaysOverdue(dueDateIso: string, status?: string): number {
  if (status === 'Settled') return 0;
  const due = parseDateIso(dueDateIso);
  const today = parseDateIso(todayIso());
  const diffMs = today.getTime() - due.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function getAgeingBucket(daysOverdue: number): AgeingBucket {
  if (daysOverdue <= 30) return '0-30';
  if (daysOverdue <= 60) return '31-60';
  if (daysOverdue <= 90) return '61-90';
  return '90+';
}

export function getBucketMeta(bucket: AgeingBucket): {
  label: string;
  shortLabel: string;
  textClass: string;
  barColor: string;
} {
  switch (bucket) {
    case '0-30':
      return {
        label: '0–30 Days · Current',
        shortLabel: 'Current',
        textClass: 'text-emerald-400',
        barColor: '#10B981',
      };
    case '31-60':
      return {
        label: '31–60 Days · Watch',
        shortLabel: 'Watch',
        textClass: 'text-amber-400',
        barColor: '#F59E0B',
      };
    case '61-90':
      return {
        label: '61–90 Days · Overdue',
        shortLabel: 'Overdue',
        textClass: 'text-orange-400',
        barColor: '#F97316',
      };
    case '90+':
      return {
        label: '90+ Days · Critical',
        shortLabel: 'Critical',
        textClass: 'text-rose-400',
        barColor: '#F43F5E',
      };
  }
}

export function computeDayTotals(sheet: DailyCashSheet): DayTotals {
  let cashIn = 0;
  let cashOut = 0;
  let phonePe = 0;
  let debtors = 0;
  let pending = 0;

  for (const r of sheet.rows) {
    cashIn += Number(r.cashIn || 0);
    cashOut += Number(r.cashOut || 0);
    phonePe += Number(r.phonePe || 0);
    debtors += Number(r.debtors || 0);
    pending += Number(r.pending || 0);
  }

  return {
    date: sheet.date,
    openingCash: Number(sheet.openingCash || 0),
    cashIn,
    cashOut,
    netCash: cashIn - cashOut,
    phonePe,
    debtors,
    pending,
    totalDigitalRecoverable: phonePe + debtors,
    rowCount: sheet.rows.length,
  };
}

export function computeMonthlySummaries(daySheets: DailyCashSheet[]): MonthlySummary[] {
  const byMonth = new Map<string, DayTotals[]>();
  for (const sheet of daySheets) {
    const key = sheet.date.slice(0, 7);
    const list = byMonth.get(key) || [];
    list.push(computeDayTotals(sheet));
    byMonth.set(key, list);
  }

  return Array.from(byMonth.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([monthKey, days]) => {
      days.sort((a, b) => a.date.localeCompare(b.date));
      const sum = days.reduce(
        (acc, d) => {
          acc.cashIn += d.cashIn;
          acc.cashOut += d.cashOut;
          acc.phonePe += d.phonePe;
          acc.debtors += d.debtors;
          acc.pending += d.pending;
          acc.rowCount += d.rowCount;
          return acc;
        },
        { cashIn: 0, cashOut: 0, phonePe: 0, debtors: 0, pending: 0, rowCount: 0 }
      );
      return {
        monthKey,
        label: formatMonthLabel(monthKey),
        days,
        cashIn: sum.cashIn,
        cashOut: sum.cashOut,
        netCash: sum.cashIn - sum.cashOut,
        phonePe: sum.phonePe,
        debtors: sum.debtors,
        pending: sum.pending,
        totalDigitalRecoverable: sum.phonePe + sum.debtors,
        rowCount: sum.rowCount,
      };
    });
}

/**
 * Automatically derives AR Ageing / Pending & Debtors List strictly from all DailyCashSheet rows.
 * Merges with existing metadata (phone, paidAmount, nextFollowupDate, status).
 */
export function deriveArFromDaySheets(
  daySheets: DailyCashSheet[],
  existingArRecords: ArRecord[]
): ArRecord[] {
  const metaMap = new Map<string, ArRecord>();
  for (const rec of existingArRecords) {
    metaMap.set(rec.arId, rec);
  }

  const out: ArRecord[] = [];
  const sorted = [...daySheets].sort((a, b) => b.date.localeCompare(a.date));

  for (const sheet of sorted) {
    sheet.rows.forEach((row, idx) => {
      const sno = idx + 1;
      if (Number(row.debtors || 0) > 0) {
        const arId = `AR-D-${sheet.date}-${row.rowId}`;
        const prev = metaMap.get(arId);
        const orig = Number(row.debtors);
        const paid = Math.min(orig, Number(prev?.paidAmount || 0));
        const bal = Math.max(0, orig - paid);
        const status =
          prev?.status === 'Disputed'
            ? 'Disputed'
            : bal === 0
            ? 'Settled'
            : paid > 0
            ? 'Partial'
            : 'Pending';

        out.push({
          arId,
          sourceDate: sheet.date,
          rowId: row.rowId,
          partyName: row.particulars?.trim() || row.statusAction?.trim() || `Debtor Entry #${sno}`,
          voucherNo: row.voucherNo || '',
          type: 'Debtor',
          billDate: prev?.billDate || sheet.date,
          dueDate: prev?.dueDate || addDaysIso(sheet.date, 15),
          originalAmount: orig,
          paidAmount: paid,
          balanceDue: bal,
          status,
          phone: (row.mobileNo && row.mobileNo.trim()) || prev?.phone || '',
          nextFollowupDate: prev?.nextFollowupDate || sheet.date,
          notes: prev?.notes || row.remarks || row.statusAction || '',
          updatedAt: prev?.updatedAt || sheet.updatedAt,
        });
      }

      if (Number(row.pending || 0) > 0) {
        const arId = `AR-P-${sheet.date}-${row.rowId}`;
        const prev = metaMap.get(arId);
        const orig = Number(row.pending);
        const paid = Math.min(orig, Number(prev?.paidAmount || 0));
        const bal = Math.max(0, orig - paid);
        const status =
          prev?.status === 'Disputed'
            ? 'Disputed'
            : bal === 0
            ? 'Settled'
            : paid > 0
            ? 'Partial'
            : 'Pending';

        out.push({
          arId,
          sourceDate: sheet.date,
          rowId: row.rowId,
          partyName:
            row.statusAction?.trim() ||
            row.particulars?.trim() ||
            `Pending Entry #${sno}`,
          voucherNo: row.voucherNo || '',
          type: 'Pending',
          billDate: prev?.billDate || sheet.date,
          dueDate: prev?.dueDate || sheet.date,
          originalAmount: orig,
          paidAmount: paid,
          balanceDue: bal,
          status,
          phone: (row.mobileNo && row.mobileNo.trim()) || prev?.phone || '',
          nextFollowupDate: prev?.nextFollowupDate || todayIso(),
          notes: prev?.notes || `${row.particulars}${row.remarks ? ` — ${row.remarks}` : ''}`,
          updatedAt: prev?.updatedAt || sheet.updatedAt,
        });
      }
    });
  }

  return out;
}

export type WhatsAppLang = 'bilingual' | 'english' | 'hindi';

export const DEFAULT_BILLING_HELPLINE = '9950113960';

export function buildWhatsAppMessage(
  record: ArRecord,
  lang: WhatsAppLang,
  businessName: string,
  options?: { includeBillHelpline?: boolean; helplineNumber?: string }
): string {
  const brand = (businessName || 'BHAGWATI TILES').toUpperCase();
  const includeHelp = options?.includeBillHelpline !== false;
  const helpline = (options?.helplineNumber || DEFAULT_BILLING_HELPLINE).trim();
  const days = getDaysOverdue(record.dueDate, record.status);
  const amt = formatINRDec(record.balanceDue);
  const billRefEn = record.voucherNo
    ? `Voucher / Bill No.: *${record.voucherNo}*`
    : `Register Date: *${formatDisplayDate(record.sourceDate)}*`;
  const billRefHi = record.voucherNo
    ? `वाउचर / बिल नंबर: *${record.voucherNo}*`
    : `रजिस्टर तिथि: *${formatDisplayDate(record.sourceDate)}*`;
  const typeHi = record.type === 'Debtor' ? 'देनदार (Debtor)' : 'बकाया (Pending)';
  const dueEn = days > 0 ? `*${days} days overdue*` : `due on *${formatDateShort(record.dueDate)}*`;
  const dueHi = days > 0 ? `*${days} दिन से बकाया (Overdue)* है` : `*${formatDateShort(record.dueDate)}* तक देय है`;

  const helpEn = includeHelp
    ? `\n*Need a copy of your Bill / Invoice?*\nFor duplicate bill, ledger statement, or any billing assistance, please call: *${helpline}*\n`
    : '';
  const helpHi = includeHelp
    ? `\n*क्या आपको अपने बिल की कॉपी चाहिए?*\nबिल / इनवॉइस की कॉपी या किसी भी बिलिंग सहायता के लिए कृपया *${helpline}* पर कॉल करें।\n`
    : '';

  if (lang === 'bilingual') {
    return `*${brand}*
Accounts & Billing Department
────────────────────

Dear *${record.partyName}*,
This is a courteous payment reminder regarding your pending account balance.

• ${billRefEn}
• Account Type: *${record.type}*
• Pending Amount: *${amt}*
• Status: ${dueEn}

Kindly arrange the payment at the earliest via *PhonePe / UPI / NEFT / Cash* and share the payment confirmation with us.
${helpEn}
────────────────────
*${brand}*
लेखा एवं बिलिंग विभाग

नमस्ते *${record.partyName}* जी,
यह *${brand}* की ओर से आपके बकाया खाते के संबंध में विनम्र भुगतान अनुस्मारक (Payment Reminder) है।

• ${billRefHi}
• खाते का प्रकार: *${typeHi}*
• बकाया राशि: *${amt}*
• स्थिति: ${dueHi}

कृपया *PhonePe / UPI / NEFT या नकद (Cash)* के माध्यम से शीघ्र भुगतान करें और भुगतान की रसीद/पुष्टि हमारे साथ साझा करें।
${helpHi}
_Please ignore this message if payment has already been made._
_यदि आप भुगतान पहले ही कर चुके हैं, तो कृपया इस संदेश को अनदेखा करें।_

Warm Regards / सादर,
*${brand}*
Accounts & Collections Desk | लेखा एवं वसूली विभाग`;
  }

  if (lang === 'english') {
    return `*${brand}*
Accounts & Billing Department
────────────────────

Dear *${record.partyName}*,

We hope you are doing well. This is a polite payment reminder regarding your outstanding balance with *${brand}*.

• ${billRefEn}
• Account Type: *${record.type}*
• Pending Balance: *${amt}*
• Status: ${dueEn}

We kindly request you to clear the outstanding amount at your earliest convenience via *PhonePe / UPI / Bank Transfer (NEFT/RTGS) / Cash* and share the payment confirmation with our accounts team.
${helpEn}
_If you have already made this payment, please disregard this reminder and accept our thanks._

Warm Regards,
*${brand}*
Accounts & Collections Desk`;
  }

  return `*${brand}*
लेखा एवं बिलिंग विभाग
────────────────────

नमस्ते *${record.partyName}* जी,

आशा है आप कुशल मंगल होंगे। यह *${brand}* की ओर से आपके बकाया खाते के संबंध में एक विनम्र भुगतान अनुस्मारक (Payment Reminder) है:

• ${billRefHi}
• खाते का प्रकार: *${typeHi}*
• बकाया राशि: *${amt}*
• स्थिति: ${dueHi}

कृपया सुविधा अनुसार *PhonePe / UPI / बैंक ट्रांसफर (NEFT/RTGS) या नकद (Cash)* के माध्यम से शीघ्र भुगतान करें और भुगतान की रसीद/पुष्टि हमारी लेखा टीम के साथ साझा करें।
${helpHi}
_यदि आप यह भुगतान पहले ही कर चुके हैं, तो कृपया इस संदेश को अनदेखा करें। आपके सहयोग के लिए धन्यवाद।_

सादर,
*${brand}*
लेखा एवं वसूली विभाग`;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  const withCountry = digits.length === 10 ? `91${digits}` : digits;
  const encoded = encodeURIComponent(message);
  return withCountry
    ? `https://wa.me/${withCountry}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function sanitizeAppsScriptUrl(url: string): string | null {
  const trimmed = String(url || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' || parsed.hostname === 'script.googleusercontent.com')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function escapeCsvCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename: string, headers: string[], rows: unknown[][]): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
