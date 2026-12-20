import { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AppUser,
  ArRecord,
  AuditLog,
  CollectionLog,
  DailyCashSheet,
  FollowupLog,
  UserRole,
  UserStatus,
} from '../types';
import { generateId } from './crypto';
import { auth, db } from './googleAuth';

export const BOOTSTRAPPED_OWNER_EMAIL = 'rotexguide@gmail.com';

export function isBootstrappedOwnerEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase() === BOOTSTRAPPED_OWNER_EMAIL);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function clampStr(v: unknown, maxLen: number): string {
  return String(v ?? '').trim().slice(0, maxLen);
}

function safeId(v: unknown, fallbackPrefix = 'ID'): string {
  const cleaned = String(v ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  return cleaned || generateId(fallbackPrefix);
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function cleanDayRows(rows: DailyCashSheet['rows']): DailyCashSheet['rows'] {
  return rows.slice(0, 200).map((r, idx) => ({
    rowId: safeId(r.rowId, 'R'),
    sno: idx + 1,
    particulars: clampStr(r.particulars, 200),
    voucherNo: clampStr(r.voucherNo, 64),
    category: clampStr(r.category, 64),
    cashIn: Number.isFinite(Number(r.cashIn)) ? Number(r.cashIn) : 0,
    cashOut: Number.isFinite(Number(r.cashOut)) ? Number(r.cashOut) : 0,
    phonePe: Number.isFinite(Number(r.phonePe)) ? Number(r.phonePe) : 0,
    debtors: Number.isFinite(Number(r.debtors)) ? Number(r.debtors) : 0,
    pending: Number.isFinite(Number(r.pending)) ? Number(r.pending) : 0,
    statusAction: clampStr(r.statusAction, 160),
    remarks: clampStr(r.remarks, 400),
    mobileNo: clampStr(r.mobileNo || '', 24),
    highlight: r.highlight || '',
    collectionStatus: r.collectionStatus || '',
    collectedAmount: Number.isFinite(Number(r.collectedAmount || 0)) ? Number(r.collectedAmount || 0) : 0,
    collectedDate: clampStr(r.collectedDate || '', 10),
    collectedMode: r.collectedMode || '',
  }));
}

function buildArPayload(ar: ArRecord, actorUid: string) {
  return {
    arId: safeId(ar.arId, 'AR'),
    sourceDate: clampStr(ar.sourceDate, 10),
    rowId: clampStr(ar.rowId, 128),
    partyName: clampStr(ar.partyName || 'Unknown Party', 160),
    voucherNo: clampStr(ar.voucherNo, 64),
    type: ar.type === 'Debtor' ? ('Debtor' as const) : ('Pending' as const),
    billDate: clampStr(ar.billDate || ar.sourceDate, 10),
    dueDate: clampStr(ar.dueDate || ar.sourceDate, 10),
    originalAmount: Math.max(0, Number(ar.originalAmount || 0)),
    paidAmount: Math.max(0, Number(ar.paidAmount || 0)),
    balanceDue: Math.max(0, Number(ar.balanceDue || 0)),
    status: ar.status || 'Pending',
    phone: clampStr(ar.phone, 24),
    nextFollowupDate: clampStr(ar.nextFollowupDate, 10),
    notes: clampStr(ar.notes, 500),
    updatedAt: serverTimestamp(),
    updatedByUid: actorUid,
  };
}

export async function ensureCloudUserProfile(firebaseUser: User): Promise<AppUser> {
  const uid = safeId(firebaseUser.uid, 'U');
  const path = `appUsers/${uid}`;
  const ref = doc(db, 'appUsers', uid);
  try {
    const snap = await getDoc(ref);
    const nowIso = new Date().toISOString();
    if (snap.exists()) {
      const data = snap.data();
      await updateDoc(ref, {
        lastLogin: nowIso.slice(0, 40),
        updatedAt: serverTimestamp(),
      });
      return {
        userId: uid,
        name: clampStr(data.name || firebaseUser.displayName || 'Team Member', 120),
        emailOrUsername: clampStr(data.emailOrUsername || firebaseUser.email || '', 160),
        role: (data.role as UserRole) || 'VIEWER',
        status: (data.status as UserStatus) || 'PENDING',
        lastLogin: nowIso,
        createdAt: tsToIso(data.createdAt),
      };
    }

    const isOwner = isBootstrappedOwnerEmail(firebaseUser.email);
    const role: UserRole = isOwner ? 'ADMIN' : 'VIEWER';
    const status: UserStatus = isOwner ? 'ACTIVE' : 'PENDING';
    const name = clampStr(
      firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Team Member',
      120
    );
    const email = clampStr(firebaseUser.email || '', 160);

    await setDoc(ref, {
      userId: uid,
      name,
      emailOrUsername: email,
      role,
      status,
      lastLogin: nowIso.slice(0, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      userId: uid,
      name,
      emailOrUsername: email,
      role,
      status,
      lastLogin: nowIso,
      createdAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CloudListenersCallbacks {
  onDaySheets: (sheets: DailyCashSheet[]) => void;
  onArRecords: (records: ArRecord[]) => void;
  onFollowups: (logs: FollowupLog[]) => void;
  onCollections: (logs: CollectionLog[]) => void;
  onUsers?: (users: AppUser[]) => void;
  onAuditLogs?: (logs: AuditLog[]) => void;
  onBusinessSettings?: (s: { businessName: string; billingHelpline: string }) => void;
  onError?: (err: Error) => void;
}

export function subscribeCloudData(
  currentUser: AppUser,
  cb: CloudListenersCallbacks
): () => void {
  if (!auth.currentUser || currentUser.status !== 'ACTIVE') {
    return () => {};
  }

  const reportErr = (op: OperationType, path: string) => (error: unknown) => {
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      cb.onError?.(wrapped as Error);
    }
  };

  const unsubs: Array<() => void> = [];

  unsubs.push(
    onSnapshot(
      query(collection(db, 'daySheets'), orderBy('date', 'desc'), limit(200)),
      (snap) => {
        const sheets: DailyCashSheet[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              date: String(data.date || d.id),
              openingCash: Number(data.openingCash || 0),
              rows: Array.isArray(data.rows) ? (data.rows as DailyCashSheet['rows']) : [],
              updatedAt: tsToIso(data.updatedAt),
            };
          })
          .sort((a, b) => b.date.localeCompare(a.date));
        cb.onDaySheets(sheets);
      },
      reportErr(OperationType.LIST, 'daySheets')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'arRecords'), orderBy('sourceDate', 'desc'), limit(500)),
      (snap) => {
        const records: ArRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            arId: String(data.arId || d.id),
            sourceDate: String(data.sourceDate || ''),
            rowId: String(data.rowId || ''),
            partyName: String(data.partyName || ''),
            voucherNo: String(data.voucherNo || ''),
            type: data.type === 'Debtor' ? ('Debtor' as const) : ('Pending' as const),
            billDate: String(data.billDate || ''),
            dueDate: String(data.dueDate || ''),
            originalAmount: Number(data.originalAmount || 0),
            paidAmount: Number(data.paidAmount || 0),
            balanceDue: Number(data.balanceDue || 0),
            status: (data.status as ArRecord['status']) || 'Pending',
            phone: String(data.phone || ''),
            nextFollowupDate: String(data.nextFollowupDate || ''),
            notes: String(data.notes || ''),
            updatedAt: tsToIso(data.updatedAt),
          };
        });
        cb.onArRecords(records);
      },
      reportErr(OperationType.LIST, 'arRecords')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'followups'), orderBy('date', 'desc'), limit(300)),
      (snap) => {
        const logs: FollowupLog[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              logId: String(data.logId || d.id),
              invoiceId: String(data.invoiceId || ''),
              partyName: String(data.partyName || ''),
              date: String(data.date || ''),
              actionType: (data.actionType as FollowupLog['actionType']) || 'Call',
              remark: String(data.remark || ''),
              nextDate: String(data.nextDate || ''),
              loggedBy: String(data.loggedBy || ''),
            };
          })
          .sort((a, b) => b.date.localeCompare(a.date));
        cb.onFollowups(logs);
      },
      reportErr(OperationType.LIST, 'followups')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'collections'), orderBy('collectionDate', 'desc'), limit(300)),
      (snap) => {
        const logs: CollectionLog[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              collectionId: String(data.collectionId || d.id),
              arId: String(data.arId || ''),
              partyName: String(data.partyName || ''),
              voucherNo: String(data.voucherNo || ''),
              type: data.type === 'Debtor' ? ('Debtor' as const) : ('Pending' as const),
              sourceDate: String(data.sourceDate || ''),
              collectionDate: String(data.collectionDate || ''),
              amount: Number(data.amount || 0),
              paymentMode: (data.paymentMode as CollectionLog['paymentMode']) || 'Cash',
              statusAfter: data.statusAfter === 'Partial' ? ('Partial' as const) : ('Settled' as const),
              balanceAfter: Number(data.balanceAfter || 0),
              notes: String(data.notes || ''),
              recordedBy: String(data.recordedBy || ''),
              createdAt: tsToIso(data.createdAt),
            };
          })
          .sort((a, b) => b.collectionDate.localeCompare(a.collectionDate) || b.createdAt.localeCompare(a.createdAt));
        cb.onCollections(logs);
      },
      reportErr(OperationType.LIST, 'collections')
    )
  );

  if (cb.onBusinessSettings) {
    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'business'),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            cb.onBusinessSettings?.({
              businessName: String(data.businessName || 'BHAGWATI TILES'),
              billingHelpline: String(data.billingHelpline || '9950113960'),
            });
          }
        },
        reportErr(OperationType.GET, 'settings/business')
      )
    );
  }

  if (currentUser.role === 'ADMIN') {
    if (cb.onUsers) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'appUsers'), limit(100)),
          (snap) => {
            const list: AppUser[] = snap.docs
              .map((d) => {
                const data = d.data();
                return {
                  userId: String(data.userId || d.id),
                  name: String(data.name || ''),
                  emailOrUsername: String(data.emailOrUsername || ''),
                  role: (data.role as UserRole) || 'VIEWER',
                  status: (data.status as UserStatus) || 'PENDING',
                  lastLogin: data.lastLogin ? String(data.lastLogin) : undefined,
                  createdAt: tsToIso(data.createdAt),
                };
              })
              .sort((a, b) => {
                if (a.status === 'PENDING' && b.status !== 'PENDING') return -1;
                if (b.status === 'PENDING' && a.status !== 'PENDING') return 1;
                return a.name.localeCompare(b.name);
              });
            cb.onUsers?.(list);
          },
          reportErr(OperationType.LIST, 'appUsers')
        )
      );
    }

    if (cb.onAuditLogs) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'auditLogs'), limit(200)),
          (snap) => {
            const list: AuditLog[] = snap.docs
              .map((d) => {
                const data = d.data();
                return {
                  logId: String(data.logId || d.id),
                  timestamp: tsToIso(data.timestamp),
                  userName: String(data.userName || ''),
                  role: (data.role as UserRole) || 'VIEWER',
                  action: String(data.action || ''),
                  targetModule: String(data.targetModule || ''),
                  details: String(data.details || ''),
                };
              })
              .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
            cb.onAuditLogs?.(list);
          },
          reportErr(OperationType.LIST, 'auditLogs')
        )
      );
    }
  }

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

export async function writeCloudAudit(
  user: AppUser,
  action: string,
  targetModule: string,
  details: string
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const logId = generateId('AUD');
  const path = `auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      logId,
      timestamp: serverTimestamp(),
      userName: clampStr(user.name, 120),
      actorUid: uid,
      role: user.role,
      action: clampStr(action, 80),
      targetModule: clampStr(targetModule, 80),
      details: clampStr(details, 600),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveCloudDaySheet(
  user: AppUser,
  sheet: DailyCashSheet,
  arRecordsForSheet: ArRecord[],
  prevArIdsForSheet: string[] = []
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `daySheets/${sheet.date}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'daySheets', sheet.date), {
      date: sheet.date,
      openingCash: Number(sheet.openingCash || 0),
      rows: cleanDayRows(sheet.rows),
      updatedAt: serverTimestamp(),
      updatedByUid: uid,
      updatedByName: clampStr(user.name, 120),
    });

    const keepIds = new Set<string>();
    for (const ar of arRecordsForSheet) {
      if (ar.sourceDate === sheet.date) {
        const cleanId = safeId(ar.arId, 'AR');
        keepIds.add(cleanId);
        batch.set(doc(db, 'arRecords', cleanId), buildArPayload({ ...ar, arId: cleanId }, uid));
      }
    }

    // Only Admins can delete stale AR records per Firestore rules
    if (user.role === 'ADMIN') {
      for (const oldId of prevArIdsForSheet) {
        const cleanOld = safeId(oldId, 'AR');
        if (!keepIds.has(cleanOld)) {
          batch.delete(doc(db, 'arRecords', cleanOld));
        }
      }
    }

    await batch.commit();
    await writeCloudAudit(
      user,
      'SAVE_DAY_SHEET',
      `DAY_${sheet.date}`,
      `Saved ${sheet.rows.length} rows on ${sheet.date} cash sheet`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordCloudRecovery(
  user: AppUser,
  payload: {
    recoverySheet: DailyCashSheet;
    sourceSheet?: DailyCashSheet;
    updatedAr: ArRecord;
    collectionLog: CollectionLog;
  }
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `collections/${payload.collectionLog.collectionId}`;
  try {
    const batch = writeBatch(db);
    const colId = safeId(payload.collectionLog.collectionId, 'COL');
    batch.set(doc(db, 'collections', colId), {
      collectionId: colId,
      arId: clampStr(payload.collectionLog.arId, 128),
      partyName: clampStr(payload.collectionLog.partyName, 160),
      voucherNo: clampStr(payload.collectionLog.voucherNo, 64),
      type: payload.collectionLog.type === 'Debtor' ? 'Debtor' : 'Pending',
      sourceDate: clampStr(payload.collectionLog.sourceDate, 10),
      collectionDate: clampStr(payload.collectionLog.collectionDate, 10),
      amount: Math.max(0.01, Number(payload.collectionLog.amount || 0)),
      paymentMode: payload.collectionLog.paymentMode,
      statusAfter: payload.collectionLog.statusAfter,
      balanceAfter: Math.max(0, Number(payload.collectionLog.balanceAfter || 0)),
      notes: clampStr(payload.collectionLog.notes, 500),
      recordedBy: clampStr(user.name, 120),
      recordedByUid: uid,
      createdAt: serverTimestamp(),
    });

    const arId = safeId(payload.updatedAr.arId, 'AR');
    batch.set(doc(db, 'arRecords', arId), buildArPayload({ ...payload.updatedAr, arId }, uid));

    batch.set(doc(db, 'daySheets', payload.recoverySheet.date), {
      date: payload.recoverySheet.date,
      openingCash: Number(payload.recoverySheet.openingCash || 0),
      rows: cleanDayRows(payload.recoverySheet.rows),
      updatedAt: serverTimestamp(),
      updatedByUid: uid,
      updatedByName: clampStr(user.name, 120),
    });

    if (payload.sourceSheet && payload.sourceSheet.date !== payload.recoverySheet.date) {
      batch.set(doc(db, 'daySheets', payload.sourceSheet.date), {
        date: payload.sourceSheet.date,
        openingCash: Number(payload.sourceSheet.openingCash || 0),
        rows: cleanDayRows(payload.sourceSheet.rows),
        updatedAt: serverTimestamp(),
        updatedByUid: uid,
        updatedByName: clampStr(user.name, 120),
      });
    }

    await batch.commit();
    await writeCloudAudit(
      user,
      'RECORD_AR_RECOVERY',
      'Collections',
      `Collected ₹${payload.collectionLog.amount.toLocaleString('en-IN')} (${payload.collectionLog.paymentMode}) from ${payload.collectionLog.partyName}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudArMeta(
  user: AppUser,
  arRecord: ArRecord,
  sourceSheet?: DailyCashSheet
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const arId = safeId(arRecord.arId, 'AR');
  const path = `arRecords/${arId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'arRecords', arId), buildArPayload({ ...arRecord, arId }, uid));
    if (sourceSheet) {
      batch.set(doc(db, 'daySheets', sourceSheet.date), {
        date: sourceSheet.date,
        openingCash: Number(sourceSheet.openingCash || 0),
        rows: cleanDayRows(sourceSheet.rows),
        updatedAt: serverTimestamp(),
        updatedByUid: uid,
        updatedByName: clampStr(user.name, 120),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addCloudFollowup(
  user: AppUser,
  log: FollowupLog,
  updatedAr?: ArRecord
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const logId = safeId(log.logId, 'FLW');
  const path = `followups/${logId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'followups', logId), {
      logId,
      invoiceId: clampStr(log.invoiceId, 128),
      partyName: clampStr(log.partyName, 160),
      date: clampStr(log.date, 10),
      actionType: log.actionType,
      remark: clampStr(log.remark || 'Follow-up logged', 600),
      nextDate: clampStr(log.nextDate, 10),
      loggedBy: clampStr(user.name, 120),
      loggedByUid: uid,
      createdAt: serverTimestamp(),
    });
    if (updatedAr) {
      const arId = safeId(updatedAr.arId, 'AR');
      batch.set(doc(db, 'arRecords', arId), buildArPayload({ ...updatedAr, arId }, uid));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudDay(
  user: AppUser,
  date: string,
  arIds: string[]
): Promise<void> {
  const path = `daySheets/${date}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'daySheets', date));
    for (const id of arIds) {
      batch.delete(doc(db, 'arRecords', safeId(id, 'AR')));
    }
    await batch.commit();
    await writeCloudAudit(user, 'DELETE_DAY_SHEET', `DAY_${date}`, `Deleted ${date} sheet & ${arIds.length} linked AR rows`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteCloudMonth(
  user: AppUser,
  monthKey: string,
  dayDates: string[],
  arIds: string[]
): Promise<void> {
  const path = `daySheets/${monthKey}`;
  try {
    const batch = writeBatch(db);
    for (const d of dayDates) batch.delete(doc(db, 'daySheets', d));
    for (const id of arIds) batch.delete(doc(db, 'arRecords', safeId(id, 'AR')));
    await batch.commit();
    await writeCloudAudit(user, 'DELETE_MONTH', `MONTH_${monthKey}`, `Deleted ${dayDates.length} daily sheets`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function wipeCloudAll(
  user: AppUser,
  ids: { dayDates: string[]; arIds: string[]; followupIds: string[]; collectionIds: string[] }
): Promise<void> {
  const path = 'daySheets';
  try {
    const ops: Array<{ col: string; id: string }> = [
      ...ids.dayDates.map((id) => ({ col: 'daySheets', id })),
      ...ids.arIds.map((id) => ({ col: 'arRecords', id: safeId(id, 'AR') })),
      ...ids.followupIds.map((id) => ({ col: 'followups', id: safeId(id, 'FLW') })),
      ...ids.collectionIds.map((id) => ({ col: 'collections', id: safeId(id, 'COL') })),
    ];
    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of ops.slice(i, i + 400)) {
        batch.delete(doc(db, item.col, item.id));
      }
      await batch.commit();
    }
    await writeCloudAudit(user, 'WIPE_ALL_DATA', 'Danger_Zone', 'Wiped all cloud sheets, AR, follow-ups, and collections');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateCloudUserStatus(
  admin: AppUser,
  targetUid: string,
  status: UserStatus,
  role?: UserRole
): Promise<void> {
  const path = `appUsers/${targetUid}`;
  try {
    const patch: Record<string, unknown> = { status, updatedAt: serverTimestamp() };
    if (role) patch.role = role;
    await updateDoc(doc(db, 'appUsers', targetUid), patch);
    await writeCloudAudit(admin, 'UPDATE_USER_STATUS', 'App_Users', `Set ${targetUid} -> ${status}${role ? ` (${role})` : ''}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudUserRole(
  admin: AppUser,
  targetUid: string,
  role: UserRole
): Promise<void> {
  const path = `appUsers/${targetUid}`;
  try {
    await updateDoc(doc(db, 'appUsers', targetUid), { role, updatedAt: serverTimestamp() });
    await writeCloudAudit(admin, 'UPDATE_USER_ROLE', 'App_Users', `Changed role for ${targetUid} -> ${role}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudUser(admin: AppUser, targetUid: string): Promise<void> {
  const path = `appUsers/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'appUsers', targetUid));
    await writeCloudAudit(admin, 'DELETE_USER', 'App_Users', `Removed user ${targetUid}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCloudBusinessSettings(
  admin: AppUser,
  businessName: string,
  billingHelpline: string
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = 'settings/business';
  try {
    await setDoc(doc(db, 'settings', 'business'), {
      businessName: clampStr(businessName || 'BHAGWATI TILES', 120),
      billingHelpline: clampStr(billingHelpline || '9950113960', 24),
      updatedAt: serverTimestamp(),
      updatedByUid: uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function uploadLocalSnapshotToCloud(
  admin: AppUser,
  snapshot: {
    daySheets: DailyCashSheet[];
    arRecords: ArRecord[];
    followups: FollowupLog[];
    collectionLogs: CollectionLog[];
    businessName: string;
    billingHelpline: string;
  }
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = 'daySheets';
  try {
    const batch = writeBatch(db);
    for (const s of snapshot.daySheets.slice(0, 100)) {
      batch.set(doc(db, 'daySheets', s.date), {
        date: s.date,
        openingCash: Number(s.openingCash || 0),
        rows: cleanDayRows(s.rows),
        updatedAt: serverTimestamp(),
        updatedByUid: uid,
        updatedByName: clampStr(admin.name, 120),
      });
    }
    for (const ar of snapshot.arRecords.slice(0, 150)) {
      const arId = safeId(ar.arId, 'AR');
      batch.set(doc(db, 'arRecords', arId), buildArPayload({ ...ar, arId }, uid));
    }
    for (const f of snapshot.followups.slice(0, 100)) {
      const logId = safeId(f.logId, 'FLW');
      batch.set(doc(db, 'followups', logId), {
        logId,
        invoiceId: clampStr(f.invoiceId, 128),
        partyName: clampStr(f.partyName, 160),
        date: clampStr(f.date, 10),
        actionType: f.actionType,
        remark: clampStr(f.remark || 'Follow-up logged', 600),
        nextDate: clampStr(f.nextDate, 10),
        loggedBy: clampStr(f.loggedBy || admin.name, 120),
        loggedByUid: uid,
        createdAt: serverTimestamp(),
      });
    }
    for (const c of snapshot.collectionLogs.slice(0, 100)) {
      const colId = safeId(c.collectionId, 'COL');
      batch.set(doc(db, 'collections', colId), {
        collectionId: colId,
        arId: clampStr(c.arId, 128),
        partyName: clampStr(c.partyName, 160),
        voucherNo: clampStr(c.voucherNo, 64),
        type: c.type === 'Debtor' ? 'Debtor' : 'Pending',
        sourceDate: clampStr(c.sourceDate, 10),
        collectionDate: clampStr(c.collectionDate, 10),
        amount: Math.max(0.01, Number(c.amount || 0)),
        paymentMode: c.paymentMode,
        statusAfter: c.statusAfter,
        balanceAfter: Math.max(0, Number(c.balanceAfter || 0)),
        notes: clampStr(c.notes, 500),
        recordedBy: clampStr(c.recordedBy || admin.name, 120),
        recordedByUid: uid,
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'settings', 'business'), {
      businessName: clampStr(snapshot.businessName || 'BHAGWATI TILES', 120),
      billingHelpline: clampStr(snapshot.billingHelpline || '9950113960', 24),
      updatedAt: serverTimestamp(),
      updatedByUid: uid,
    });
    await batch.commit();
    await writeCloudAudit(
      admin,
      'UPLOAD_CLOUD_SNAPSHOT',
      'Firebase_Cloud',
      `Uploaded ${snapshot.daySheets.length} daily sheets & ${snapshot.arRecords.length} AR entries to shared Firebase database`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
