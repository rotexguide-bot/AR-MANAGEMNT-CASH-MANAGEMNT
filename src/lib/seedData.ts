import {
  ArRecord,
  AuditLog,
  DailyCashSheet,
  DailySheetRow,
  FollowupLog,
  StoredLocalUser,
} from '../types';
import { addDaysIso, deriveArFromDaySheets, todayIso } from './format';
import { hashPin } from './crypto';

export async function createSeedUsers(): Promise<StoredLocalUser[]> {
  const now = new Date().toISOString();
  return [
    {
      userId: 'USR-ADMIN-001',
      name: 'Bhagwati Tiles (Owner)',
      emailOrUsername: 'owner@khataflow.in',
      pinHash: await hashPin('2468'),
      role: 'ADMIN',
      status: 'ACTIVE',
      lastLogin: now,
      createdAt: addDaysIso(todayIso(), -180) + 'T09:00:00.000Z',
    },
    {
      userId: 'USR-EDIT-002',
      name: 'Raju Ji (Accountant)',
      emailOrUsername: 'accounts@khataflow.in',
      pinHash: await hashPin('1234'),
      role: 'EDITOR',
      status: 'ACTIVE',
      lastLogin: addDaysIso(todayIso(), -1) + 'T11:20:00.000Z',
      createdAt: addDaysIso(todayIso(), -120) + 'T10:30:00.000Z',
    },
    {
      userId: 'USR-VIEW-003',
      name: 'CA Auditor',
      emailOrUsername: 'auditor@khataflow.in',
      pinHash: await hashPin('1111'),
      role: 'VIEWER',
      status: 'ACTIVE',
      lastLogin: addDaysIso(todayIso(), -3) + 'T16:45:00.000Z',
      createdAt: addDaysIso(todayIso(), -90) + 'T14:00:00.000Z',
    },
    {
      userId: 'USR-PEND-004',
      name: 'Sales Staff (Pending)',
      emailOrUsername: 'staff@khataflow.in',
      pinHash: await hashPin('5678'),
      role: 'VIEWER',
      status: 'PENDING',
      lastLogin: '',
      createdAt: addDaysIso(todayIso(), -1) + 'T18:10:00.000Z',
    },
  ];
}

/**
 * Exact 31-row transcription of BHAGWATI TILES PDF (07-12-2026).
 * Verified Totals:
 *   Cash In  = ₹ 1,59,770.00
 *   Cash Out = ₹   11,395.00
 *   Net Cash = ₹ 1,48,375.00
 *   PhonePe  = ₹ 1,02,850.00
 *   Debtors  = ₹   72,048.00  (Debtors only — NOT Creditors)
 *   Pending  = ₹   37,478.00
 *   Total Digital & Recoverable (PhonePe + Debtors) = ₹ 1,74,898.00
 */
export function createSeedDaySheets(): DailyCashSheet[] {
  const now = new Date().toISOString();

  const dec07Rows: DailySheetRow[] = [
    { rowId: 'R-01', sno: 1, particulars: 'OPENING CASH', voucherNo: '', category: 'Opening', cashIn: 660, cashOut: 0, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-02', sno: 2, particulars: 'CASH RECEIVED', voucherNo: '3652', category: 'Cash Sale', cashIn: 670, cashOut: 0, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-03', sno: 3, particulars: 'PHONE PAY', voucherNo: '3654', category: 'Digital Sale', cashIn: 200, cashOut: 0, phonePe: 14400, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-04', sno: 4, particulars: 'GIRAJ JI DEBTORS', voucherNo: '3653', category: 'Debtor Note', cashIn: 0, cashOut: 0, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-05', sno: 5, particulars: 'BHAGWATI STUDIO', voucherNo: '3655', category: 'Digital Sale', cashIn: 0, cashOut: 0, phonePe: 19950, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-06', sno: 6, particulars: 'CASH RECEIVED', voucherNo: '3656', category: 'Part Pending', cashIn: 22850, cashOut: 0, phonePe: 0, debtors: 0, pending: 21850, statusAction: 'ASKING FOR DHARTI', remarks: '', highlight: 'green' },
    { rowId: 'R-07', sno: 7, particulars: 'PHONE PAY', voucherNo: '3657', category: 'Part Pending', cashIn: 0, cashOut: 0, phonePe: 8000, debtors: 0, pending: 5888, statusAction: 'ASKING FOR LALMOHAN', remarks: '' },
    { rowId: 'R-08', sno: 8, particulars: 'CASH RECEIVED', voucherNo: '3658', category: 'Cash Sale', cashIn: 1300, cashOut: 0, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-09', sno: 9, particulars: 'CASH RECEIVED', voucherNo: '3659', category: 'Cash Sale', cashIn: 39000, cashOut: 0, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-10', sno: 10, particulars: 'FOR CHAI', voucherNo: '', category: 'Expense', cashIn: 0, cashOut: 30, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '', highlight: 'green' },
    { rowId: 'R-11', sno: 11, particulars: 'CASH RECEIVED', voucherNo: '3660', category: 'Cash Sale', cashIn: 1000, cashOut: 0, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-12', sno: 12, particulars: 'GIVE TO RAJU JI', voucherNo: '', category: 'Advance', cashIn: 0, cashOut: 100, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-13', sno: 13, particulars: 'FOR CHAI', voucherNo: '', category: 'Expense', cashIn: 0, cashOut: 50, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-14', sno: 14, particulars: 'STOCK RETURN', voucherNo: '', category: 'Return', cashIn: 0, cashOut: 265, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-15', sno: 15, particulars: 'FOR CHAI', voucherNo: '', category: 'Expense', cashIn: 0, cashOut: 20, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-16', sno: 16, particulars: 'CASH RECEIVED', voucherNo: '3661', category: 'Cash Sale', cashIn: 33100, cashOut: 0, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-17', sno: 17, particulars: 'HEMRAJ JI', voucherNo: '3662', category: 'Digital Sale', cashIn: 0, cashOut: 0, phonePe: 26700, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-18', sno: 18, particulars: 'CASH RECEIVED', voucherNo: '3663', category: 'Cash Sale', cashIn: 17800, cashOut: 0, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-19', sno: 19, particulars: 'CASH RECEIVED', voucherNo: '3664', category: 'Cash Sale', cashIn: 690, cashOut: 0, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-20', sno: 20, particulars: 'WAGES CHARGES', voucherNo: '', category: 'Expense', cashIn: 0, cashOut: 800, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-21', sno: 21, particulars: 'DHARTI FREIGHT CHARGES', voucherNo: '', category: 'Freight', cashIn: 0, cashOut: 1000, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-22', sno: 22, particulars: 'FOR CHAI', voucherNo: '', category: 'Expense', cashIn: 0, cashOut: 30, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-23', sno: 23, particulars: 'UNLOADING CHARGES', voucherNo: '', category: 'Expense', cashIn: 0, cashOut: 6000, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-24', sno: 24, particulars: 'IMAN FREIGHT CHARGES', voucherNo: '', category: 'Freight', cashIn: 0, cashOut: 1000, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-25', sno: 25, particulars: 'DISPOSAL / DISPATCH', voucherNo: '', category: 'Expense', cashIn: 0, cashOut: 1000, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-26', sno: 26, particulars: 'NARESH JI PAPPU JI', voucherNo: '3665', category: 'Debtor', cashIn: 0, cashOut: 0, phonePe: 0, debtors: 72048, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-27', sno: 27, particulars: 'CASH & PENDING', voucherNo: '3666', category: 'Part Pending', cashIn: 10000, cashOut: 0, phonePe: 0, debtors: 0, pending: 9740, statusAction: 'ASKING FOR RAJU JI', remarks: '' },
    { rowId: 'R-28', sno: 28, particulars: 'COMMISSION PAID AGAINST BILL NO. 3647', voucherNo: '', category: 'Commission', cashIn: 0, cashOut: 1000, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-29', sno: 29, particulars: 'FOR CHAI & DOG FOOD', voucherNo: '', category: 'Expense', cashIn: 0, cashOut: 100, phonePe: 0, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-30', sno: 30, particulars: 'CASH & PHONE PAY', voucherNo: '3667', category: 'Mixed Sale', cashIn: 7500, cashOut: 0, phonePe: 600, debtors: 0, pending: 0, statusAction: '', remarks: '' },
    { rowId: 'R-31', sno: 31, particulars: 'CASH & PHONE PAY', voucherNo: '3668', category: 'Mixed Sale', cashIn: 25000, cashOut: 0, phonePe: 33200, debtors: 0, pending: 0, statusAction: '', remarks: '' },
  ];

  return [
    {
      date: '2026-12-07',
      openingCash: 660,
      rows: dec07Rows,
      updatedAt: now,
    },
  ];
}

export function createSeedArRecords(daySheets: DailyCashSheet[]): ArRecord[] {
  return deriveArFromDaySheets(daySheets, []);
}

export function createSeedFollowups(): FollowupLog[] {
  return [
    {
      logId: 'FLW-101',
      invoiceId: 'AR-D-2026-12-07-R-26',
      partyName: 'NARESH JI PAPPU JI',
      date: '2026-12-08',
      actionType: 'Call',
      remark: 'Voucher #3665 debtor balance ₹72,048 — requested settlement schedule.',
      nextDate: todayIso(),
      loggedBy: 'Raju Ji (Accountant)',
    },
    {
      logId: 'FLW-102',
      invoiceId: 'AR-P-2026-12-07-R-06',
      partyName: 'ASKING FOR DHARTI',
      date: '2026-12-09',
      actionType: 'WhatsApp',
      remark: 'Sent pending balance reminder of ₹21,850 for Voucher #3656.',
      nextDate: todayIso(),
      loggedBy: 'Bhagwati Tiles (Owner)',
    },
  ];
}

export function createSeedAuditLogs(): AuditLog[] {
  return [
    {
      logId: 'AUD-1002',
      timestamp: new Date().toISOString(),
      userName: 'Bhagwati Tiles (Owner)',
      role: 'ADMIN',
      action: 'IMPORT_PDF_REGISTER',
      targetModule: 'DAY_2026-12-07',
      details: 'Loaded 31 rows from Bhagwati Tiles register (Cash In ₹1,59,770 · Net ₹1,48,375 · Debtors ₹72,048 · Pending ₹37,478)',
    },
    {
      logId: 'AUD-1001',
      timestamp: addDaysIso(todayIso(), -1) + 'T18:10:00.000Z',
      userName: 'Sales Staff (Pending)',
      role: 'VIEWER',
      action: 'SIGNUP_REQUEST',
      targetModule: 'Auth',
      details: 'Pending approval request submitted for staff@khataflow.in',
    },
  ];
}
