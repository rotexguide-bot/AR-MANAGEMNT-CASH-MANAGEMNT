import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ArRecord, CollectionLog, FollowupLog } from '../types';
import {
  DEFAULT_BILLING_HELPLINE,
  formatDateShort,
  formatDateTime,
  formatDisplayDate,
  getAgeingBucket,
  getDaysOverdue,
  todayIso,
} from './format';

const IN_NUM = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Uses "Rs." prefix because built-in PDF Helvetica font does not include the Unicode ₹ glyph.
 */
function formatRs(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${IN_NUM.format(safe)}`;
}

function formatNumPlain(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return IN_NUM.format(safe);
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function drawReportHeader(
  doc: jsPDF,
  businessName: string,
  subtitle: string,
  billingHelpline: string,
  filterSummary: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const brand = (businessName || 'BHAGWATI TILES').toUpperCase();
  const helpline = (billingHelpline || DEFAULT_BILLING_HELPLINE).trim();

  // Corporate midnight header banner
  doc.setFillColor(14, 22, 38); // #0E1626
  doc.rect(0, 0, pageWidth, 24, 'F');

  // Subtle accent bar at bottom of header
  doc.setFillColor(16, 185, 129); // Emerald-500
  doc.rect(0, 24, pageWidth, 1.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(brand, 12, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225); // Slate-300
  doc.text(subtitle, 12, 17.5);

  // Right-side meta
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`Generated: ${formatDateTime(new Date().toISOString())}`, pageWidth - 12, 11, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(153, 246, 228); // Teal-200
  doc.text(`Bill Copy Helpline: ${helpline}`, pageWidth - 12, 17.5, { align: 'right' });

  // Filter summary bar
  let y = 31;
  doc.setFillColor(241, 245, 249); // Slate-100
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(12, y - 4, pageWidth - 24, 8, 1.5, 1.5, 'FD');

  doc.setTextColor(51, 65, 85); // Slate-700
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('FILTERS:', 15, y + 1.1);

  doc.setFont('helvetica', 'normal');
  const maxWidth = pageWidth - 46;
  const trimmed = doc.splitTextToSize(filterSummary || 'All Open Records', maxWidth)[0] || '';
  doc.text(trimmed, 30, y + 1.1);

  return y + 8;
}

function drawFooter(doc: jsPDF, businessName: string, billingHelpline: string): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const brand = (businessName || 'BHAGWATI TILES').toUpperCase();
  const helpline = (billingHelpline || DEFAULT_BILLING_HELPLINE).trim();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(12, pageHeight - 11, pageWidth - 12, pageHeight - 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${brand}  |  For duplicate bill / ledger copy, call ${helpline}  |  Bhagwati AR & Cash Management`,
      12,
      pageHeight - 6.5
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 12, pageHeight - 6.5, { align: 'right' });
  }
}

export interface FollowupQueuePdfOptions {
  businessName: string;
  billingHelpline?: string;
  records: ArRecord[];
  filterSummary: string;
  fileTag?: string;
}

export function exportFollowupQueuePdf({
  businessName,
  billingHelpline = DEFAULT_BILLING_HELPLINE,
  records,
  filterSummary,
  fileTag = 'all',
}: FollowupQueuePdfOptions): string {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  const afterHeaderY = drawReportHeader(
    doc,
    businessName,
    'FOLLOW-UP & RECOVERY QUEUE REPORT (DEBTORS & PENDING RECEIVABLES)',
    billingHelpline,
    filterSummary
  );

  const totalBalance = records.reduce((s, r) => s + r.balanceDue, 0);
  const totalOriginal = records.reduce((s, r) => s + r.originalAmount, 0);
  const totalPaid = records.reduce((s, r) => s + r.paidAmount, 0);
  const debtorTotal = records
    .filter((r) => r.type === 'Debtor')
    .reduce((s, r) => s + r.balanceDue, 0);
  const pendingTotal = records
    .filter((r) => r.type === 'Pending')
    .reduce((s, r) => s + r.balanceDue, 0);
  const debtorCount = records.filter((r) => r.type === 'Debtor').length;
  const pendingCount = records.filter((r) => r.type === 'Pending').length;

  // 4 compact KPI boxes
  const gap = 4;
  const boxWidth = (pageWidth - 24 - gap * 3) / 4;
  const boxY = afterHeaderY;
  const boxH = 15;

  const kpis = [
    {
      label: 'TOTAL ENTRIES',
      value: `${records.length} Party Bills`,
      sub: `${debtorCount} Debtors  ·  ${pendingCount} Pending`,
      accent: [37, 99, 235] as [number, number, number],
    },
    {
      label: 'TOTAL BALANCE DUE',
      value: formatRs(totalBalance),
      sub: `Orig: ${formatRs(totalOriginal)}`,
      accent: [16, 185, 129] as [number, number, number],
    },
    {
      label: 'DEBTORS OUTSTANDING',
      value: formatRs(debtorTotal),
      sub: `${debtorCount} debtor entries`,
      accent: [234, 88, 12] as [number, number, number],
    },
    {
      label: 'PENDING OUTSTANDING',
      value: formatRs(pendingTotal),
      sub: `${pendingCount} pending entries`,
      accent: [245, 158, 11] as [number, number, number],
    },
  ];

  kpis.forEach((k, idx) => {
    const x = 12 + idx * (boxWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, boxY, boxWidth, boxH, 1.5, 1.5, 'FD');

    doc.setFillColor(k.accent[0], k.accent[1], k.accent[2]);
    doc.rect(x, boxY, 1.3, boxH, 'F');

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.text(k.label, x + 3.5, boxY + 4.3);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(k.value, x + 3.5, boxY + 9.5);

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text(k.sub, x + 3.5, boxY + 13.2);
  });

  const body = records.map((r, i) => {
    const days = getDaysOverdue(r.dueDate, r.status);
    const bucket = getAgeingBucket(days);
    return [
      String(i + 1),
      r.partyName,
      r.type,
      formatDisplayDate(r.sourceDate),
      r.voucherNo ? `#${r.voucherNo}` : '—',
      `${days}d (${bucket})`,
      r.phone || 'Not Saved',
      r.nextFollowupDate ? formatDisplayDate(r.nextFollowupDate) : '—',
      formatNumPlain(r.originalAmount),
      formatNumPlain(r.paidAmount),
      formatNumPlain(r.balanceDue),
    ];
  });

  autoTable(doc, {
    startY: boxY + boxH + 5,
    margin: { left: 12, right: 12, bottom: 16 },
    head: [
      [
        '#',
        'Party Name',
        'Type',
        'Sheet Date',
        'Voucher',
        'Overdue',
        'Mobile / WA',
        'Next F/U',
        'Original (Rs.)',
        'Paid (Rs.)',
        'Balance Due (Rs.)',
      ],
    ],
    body,
    foot: [
      [
        '',
        'TOTAL',
        `${records.length} rows`,
        '',
        '',
        '',
        '',
        '',
        formatNumPlain(totalOriginal),
        formatNumPlain(totalPaid),
        formatNumPlain(totalBalance),
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { cellWidth: 52, fontStyle: 'bold' },
      2: { halign: 'center', cellWidth: 18 },
      3: { halign: 'center', cellWidth: 21 },
      4: { halign: 'center', cellWidth: 18 },
      5: { halign: 'center', cellWidth: 20 },
      6: { halign: 'center', cellWidth: 26 },
      7: { halign: 'center', cellWidth: 21 },
      8: { halign: 'right', cellWidth: 25 },
      9: { halign: 'right', cellWidth: 22 },
      10: { halign: 'right', cellWidth: 27, fontStyle: 'bold' },
    },
    didParseCell(data) {
      if (data.section === 'body') {
        const rec = records[data.row.index];
        if (data.column.index === 2 && rec) {
          data.cell.styles.textColor = rec.type === 'Debtor' ? [194, 65, 12] : [180, 83, 9];
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.column.index === 5 && rec) {
          const days = getDaysOverdue(rec.dueDate, rec.status);
          if (days > 90) data.cell.styles.textColor = [190, 18, 60];
          else if (days > 60) data.cell.styles.textColor = [194, 65, 12];
          else if (days > 30) data.cell.styles.textColor = [180, 83, 9];
          else data.cell.styles.textColor = [4, 120, 87];
        }
        if (data.column.index === 6 && rec && !rec.phone) {
          data.cell.styles.textColor = [148, 163, 184];
        }
      }
      if (data.section === 'foot' && data.column.index >= 8) {
        data.cell.styles.halign = 'right';
      }
    },
  });

  drawFooter(doc, businessName, billingHelpline);

  const safeTag = slugify(fileTag || 'all') || 'all';
  const filename = `bhagwati-followup-${safeTag}-${todayIso()}.pdf`;
  doc.save(filename);
  return filename;
}

export interface FollowupLogsPdfOptions {
  businessName: string;
  billingHelpline?: string;
  logs: FollowupLog[];
  filterSummary: string;
}

export function exportFollowupLogsPdf({
  businessName,
  billingHelpline = DEFAULT_BILLING_HELPLINE,
  logs,
  filterSummary,
}: FollowupLogsPdfOptions): string {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const afterHeaderY = drawReportHeader(
    doc,
    businessName,
    'FOLLOW-UP ACTIVITY LOGS REPORT',
    billingHelpline,
    filterSummary
  );

  const body = logs.map((l, idx) => [
    String(idx + 1),
    formatDateShort(l.date),
    l.partyName,
    l.actionType,
    l.remark,
    l.nextDate ? formatDateShort(l.nextDate) : '—',
    l.loggedBy,
  ]);

  autoTable(doc, {
    startY: afterHeaderY + 1,
    margin: { left: 12, right: 12, bottom: 16 },
    head: [['#', 'Date', 'Party Name', 'Channel', 'Remark / Notes', 'Next Follow-up', 'Logged By']],
    body: body.length
      ? body
      : [['', '', 'No follow-up logs match the selected filters.', '', '', '', '']],
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 26 },
      2: { cellWidth: 50, fontStyle: 'bold' },
      3: { halign: 'center', cellWidth: 24 },
      4: { cellWidth: 102 },
      5: { halign: 'center', cellWidth: 28 },
      6: { cellWidth: 33 },
    },
  });

  drawFooter(doc, businessName, billingHelpline);

  const filename = `bhagwati-followup-logs-${todayIso()}.pdf`;
  doc.save(filename);
  return filename;
}

export interface CollectionsPdfOptions {
  businessName: string;
  billingHelpline?: string;
  collections: CollectionLog[];
  filterSummary: string;
}

export function exportCollectionsPdf({
  businessName,
  billingHelpline = DEFAULT_BILLING_HELPLINE,
  collections,
  filterSummary,
}: CollectionsPdfOptions): string {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  const afterHeaderY = drawReportHeader(
    doc,
    businessName,
    'PAYMENT COLLECTION LEDGER REPORT (DEBTORS & PENDING RECOVERIES)',
    billingHelpline,
    filterSummary
  );

  const totalCollected = collections.reduce((s, c) => s + c.amount, 0);
  const cashTotal = collections
    .filter((c) => c.paymentMode === 'Cash')
    .reduce((s, c) => s + c.amount, 0);
  const digitalTotal = totalCollected - cashTotal;
  const settledCount = collections.filter((c) => c.statusAfter === 'Settled').length;
  const partialCount = collections.length - settledCount;

  const gap = 4;
  const boxWidth = (pageWidth - 24 - gap * 3) / 4;
  const boxY = afterHeaderY;
  const boxH = 15;

  const kpis = [
    {
      label: 'TOTAL COLLECTED',
      value: formatRs(totalCollected),
      sub: `${collections.length} receipts recorded`,
      accent: [16, 185, 129] as [number, number, number],
    },
    {
      label: 'CASH RECEIVED',
      value: formatRs(cashTotal),
      sub: 'Posted to Cash In',
      accent: [37, 99, 235] as [number, number, number],
    },
    {
      label: 'PHONEPE / DIGITAL',
      value: formatRs(digitalTotal),
      sub: 'PhonePe / UPI / Bank / Cheque',
      accent: [14, 165, 233] as [number, number, number],
    },
    {
      label: 'SETTLEMENT STATUS',
      value: `${settledCount} Settled / ${partialCount} Partial`,
      sub: 'Auto-marked on source sheets',
      accent: [245, 158, 11] as [number, number, number],
    },
  ];

  kpis.forEach((k, idx) => {
    const x = 12 + idx * (boxWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, boxY, boxWidth, boxH, 1.5, 1.5, 'FD');
    doc.setFillColor(k.accent[0], k.accent[1], k.accent[2]);
    doc.rect(x, boxY, 1.3, boxH, 'F');
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.text(k.label, x + 3.5, boxY + 4.3);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(k.value, x + 3.5, boxY + 9.5);
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text(k.sub, x + 3.5, boxY + 13.2);
  });

  const body = collections.map((c, idx) => [
    String(idx + 1),
    formatDisplayDate(c.collectionDate),
    formatDisplayDate(c.sourceDate),
    c.partyName,
    c.type,
    c.voucherNo ? `#${c.voucherNo}` : '—',
    c.paymentMode,
    formatNumPlain(c.amount),
    formatNumPlain(c.balanceAfter),
    c.statusAfter,
    c.notes ? `${c.notes} (${c.recordedBy})` : c.recordedBy,
  ]);

  autoTable(doc, {
    startY: boxY + boxH + 5,
    margin: { left: 12, right: 12, bottom: 16 },
    head: [
      [
        '#',
        'Collected On',
        'Original Sheet',
        'Party Name',
        'Type',
        'Voucher',
        'Mode',
        'Collected (Rs.)',
        'Balance (Rs.)',
        'Status',
        'Notes / Recorded By',
      ],
    ],
    body,
    foot: [
      [
        '',
        'TOTAL',
        `${collections.length} receipts`,
        '',
        '',
        '',
        '',
        formatNumPlain(totalCollected),
        '',
        '',
        '',
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'center', cellWidth: 22, fontStyle: 'bold' },
      2: { halign: 'center', cellWidth: 22 },
      3: { cellWidth: 44, fontStyle: 'bold' },
      4: { halign: 'center', cellWidth: 16 },
      5: { halign: 'center', cellWidth: 16 },
      6: { halign: 'center', cellWidth: 18 },
      7: { halign: 'right', cellWidth: 24, fontStyle: 'bold' },
      8: { halign: 'right', cellWidth: 21 },
      9: { halign: 'center', cellWidth: 17 },
      10: { cellWidth: 65 },
    },
    didParseCell(data) {
      if (data.section === 'body') {
        const rec = collections[data.row.index];
        if (data.column.index === 7) data.cell.styles.textColor = [4, 120, 87];
        if (data.column.index === 9 && rec) {
          data.cell.styles.textColor =
            rec.statusAfter === 'Settled' ? [4, 120, 87] : [180, 83, 9];
          data.cell.styles.fontStyle = 'bold';
        }
      }
      if (data.section === 'foot' && data.column.index === 7) {
        data.cell.styles.halign = 'right';
      }
    },
  });

  drawFooter(doc, businessName, billingHelpline);

  const filename = `bhagwati-collections-${todayIso()}.pdf`;
  doc.save(filename);
  return filename;
}

