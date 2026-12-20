export type UserRole = 'ADMIN' | 'EDITOR' | 'VIEWER';
export type UserStatus = 'ACTIVE' | 'PENDING' | 'BLOCKED';
export type InvoiceStatus = 'Pending' | 'Partial' | 'Settled' | 'Disputed';
export type AgeingBucket = '0-30' | '31-60' | '61-90' | '90+';
export type PaymentMode = 'Cash' | 'PhonePe' | 'UPI' | 'Bank/NEFT' | 'Cheque';
export type FollowupActionType = 'Call' | 'WhatsApp' | 'Visit';
export type ArEntryType = 'Debtor' | 'Pending';

export type ActiveTab =
  | 'register'
  | 'dashboard'
  | 'ar'
  | 'followups'
  | 'collections'
  | 'users'
  | 'audit'
  | 'danger';

export interface AppUser {
  userId: string;
  name: string;
  emailOrUsername: string;
  role: UserRole;
  status: UserStatus;
  lastLogin?: string;
  createdAt?: string;
}

export interface StoredLocalUser extends AppUser {
  pinHash: string;
}

export interface AuditLog {
  logId: string;
  timestamp: string;
  userName: string;
  role: UserRole | string;
  action: string;
  targetModule: string;
  details: string;
}

/**
 * Exact row model matching the BHAGWATI TILES Daily Cash Management & Receivables Register PDF.
 * Note: Column 8 is strictly `debtors` (Debtors only, NOT Creditors).
 */
export interface DailySheetRow {
  rowId: string;
  sno: number;
  particulars: string;
  voucherNo: string;
  category: string;
  cashIn: number;
  cashOut: number;
  phonePe: number;
  debtors: number;
  pending: number;
  statusAction: string;
  remarks: string;
  mobileNo?: string;
  highlight?: 'green' | 'amber' | 'rose' | '';
  collectionStatus?: 'Partial' | 'Settled' | '';
  collectedAmount?: number;
  collectedDate?: string; // YYYY-MM-DD of latest payment recovery
  collectedMode?: PaymentMode | '';
}

export interface DailyCashSheet {
  date: string; // YYYY-MM-DD
  openingCash: number;
  rows: DailySheetRow[];
  updatedAt: string;
}

export interface DayTotals {
  date: string;
  openingCash: number;
  cashIn: number;
  cashOut: number;
  netCash: number;
  phonePe: number;
  debtors: number;
  pending: number;
  totalDigitalRecoverable: number;
  rowCount: number;
}

export interface MonthlySummary {
  monthKey: string; // YYYY-MM
  label: string;
  days: DayTotals[];
  cashIn: number;
  cashOut: number;
  netCash: number;
  phonePe: number;
  debtors: number;
  pending: number;
  totalDigitalRecoverable: number;
  rowCount: number;
}

/**
 * Auto-derived AR receivable record built directly from DailyCashSheet rows
 * having Debtors > 0 or Pending > 0.
 */
export interface ArRecord {
  arId: string;
  sourceDate: string;
  rowId: string;
  partyName: string;
  voucherNo: string;
  type: ArEntryType;
  billDate: string;
  dueDate: string;
  originalAmount: number;
  paidAmount: number;
  balanceDue: number;
  status: InvoiceStatus;
  phone: string;
  nextFollowupDate: string;
  notes: string;
  updatedAt: string;
}

export interface FollowupLog {
  logId: string;
  invoiceId: string;
  partyName: string;
  date: string;
  actionType: FollowupActionType;
  remark: string;
  nextDate: string;
  loggedBy: string;
}

export interface CollectionLog {
  collectionId: string;
  arId: string;
  partyName: string;
  voucherNo: string;
  type: ArEntryType;
  sourceDate: string; // Original bill / cash sheet date (YYYY-MM-DD)
  collectionDate: string; // Date payment was received (YYYY-MM-DD)
  amount: number;
  paymentMode: PaymentMode;
  statusAfter: 'Partial' | 'Settled';
  balanceAfter: number;
  notes: string;
  recordedBy: string;
  createdAt: string;
}

export interface SyncConfig {
  webAppUrl: string;
  businessName: string;
  billingHelpline: string;
  lastSyncedAt: string | null;
  autoSync: boolean;
  googleSpreadsheetId?: string;
  googleSheetTitle?: string;
  googleSheetUrl?: string;
  googleAccountEmail?: string;
}

export interface BootstrapData {
  daySheets: DailyCashSheet[];
  arRecords: ArRecord[];
  followups: FollowupLog[];
  collectionLogs?: CollectionLog[];
  users?: AppUser[];
  auditLogs?: AuditLog[];
  syncedAt: string;
  businessName?: string;
  mode: 'sheets' | 'local';
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}
