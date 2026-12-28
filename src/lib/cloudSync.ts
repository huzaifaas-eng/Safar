import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AccessRequest,
  AppData,
  Attachment,
  AttendanceStatus,
  CloudAttachment,
  FeeEntry,
  PendingSubmission,
  StaffAccount,
  StaffPreapproval,
  StudentDirectoryItem,
  VanFeeSubmissionPayload,
  VehicleDirectoryItem,
  VehicleLog,
  VehicleLogSubmissionPayload,
} from '../types';
import { getDefaultData, normalizeData, uid, withSyncedAccruals } from './data';
import { db, handleFirestoreError, OperationType, sanitizeId } from './firebase';

const MAX_BATCH_OPS = 380;

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) out[k] = v;
  });
  return out;
}

function stripAttachments<T extends { attachments?: Attachment[] }>(item: T): Omit<T, 'attachments'> {
  const copy = { ...item };
  delete copy.attachments;
  return copy;
}

function computeMonthPaidMap(data: AppData, studentId: string): Record<string, number> {
  const map: Record<string, number> = {};
  data.fees
    .filter((f) => f.studentId === studentId && f.month)
    .forEach((f) => {
      map[f.month] = (map[f.month] || 0) + (Number(f.amount) || 0);
    });
  // Keep at most 36 most recent months to satisfy rule bound
  const keys = Object.keys(map).sort().slice(-36);
  const capped: Record<string, number> = {};
  keys.forEach((k) => {
    capped[k] = map[k];
  });
  return capped;
}

function buildVehicleDir(v: AppData['vehicles'][number]): Record<string, unknown> {
  return stripUndefined({
    id: sanitizeId(v.id),
    name: String(v.name || 'Vehicle').slice(0, 100),
    type: String(v.type || '').slice(0, 40),
    plate: String(v.plate || '').slice(0, 40),
    fuel: String(v.fuel || '').slice(0, 40),
    odo: Math.max(0, Math.min(10000000, Number(v.odo) || 0)),
    active: Boolean(v.active),
    updatedAt: serverTimestamp(),
  });
}

function buildStudentDir(data: AppData, s: AppData['students'][number]): Record<string, unknown> {
  return stripUndefined({
    id: sanitizeId(s.id),
    name: String(s.name || 'Student').slice(0, 100),
    school: String(s.school || '').slice(0, 100),
    pickup: String(s.pickup || '').slice(0, 120),
    fee: Math.max(0, Math.min(10000000, Number(s.fee) || 0)),
    familyGroup: String(s.familyGroup || '').slice(0, 100),
    active: Boolean(s.active),
    monthPaid: computeMonthPaidMap(data, s.id),
    updatedAt: serverTimestamp(),
  });
}

async function commitOpsInChunks(
  ops: Array<{
    type: 'set' | 'delete';
    path: string;
    id: string;
    data?: Record<string, unknown>;
  }>
) {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    chunk.forEach((op) => {
      const ref = doc(db, op.path, op.id);
      if (op.type === 'delete') {
        batch.delete(ref);
      } else {
        batch.set(ref, op.data || {});
      }
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, chunk[0]?.path || 'batch');
    }
  }
}

export async function loadOwnerAppDataFromCloud(): Promise<{ data: AppData; hasCloudData: boolean }> {
  const fetchCol = async <T,>(colName: string, maxItems = 500): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, colName), limit(maxItems)));
      return snap.docs.map((d) => ({ ...d.data(), id: d.id } as T));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  let settingsDoc: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(doc(db, 'ownerMeta', 'settings'));
    settingsDoc = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'ownerMeta/settings');
  }

  const [
    vehicles,
    logs,
    reminders,
    staff,
    attendanceDocs,
    payroll,
    salaryAccruals,
    students,
    studentNotes,
    fees,
    cashbook,
    attachmentDocs,
  ] = await Promise.all([
    fetchCol<AppData['vehicles'][number]>('vehicles', 200),
    fetchCol<AppData['logs'][number]>('vehicleLogs', 800),
    fetchCol<AppData['reminders'][number]>('vehicleReminders', 300),
    fetchCol<AppData['staff'][number]>('staffMembers', 200),
    fetchCol<Record<string, unknown>>('attendanceDays', 500),
    fetchCol<AppData['payroll'][number]>('payrollEntries', 800),
    fetchCol<AppData['salaryAccruals'][number]>('salaryAccruals', 800),
    fetchCol<AppData['students'][number]>('students', 500),
    fetchCol<AppData['studentNotes'][number]>('studentNotes', 800),
    fetchCol<AppData['fees'][number]>('feeEntries', 1200),
    fetchCol<AppData['cashbook'][number]>('cashbookEntries', 1200),
    fetchCol<CloudAttachment>('attachments', 400),
  ]);

  const hasCloudData =
    Boolean(settingsDoc) ||
    vehicles.length > 0 ||
    staff.length > 0 ||
    students.length > 0 ||
    logs.length > 0 ||
    fees.length > 0 ||
    cashbook.length > 0;

  if (!hasCloudData) {
    return { data: withSyncedAccruals(getDefaultData()), hasCloudData: false };
  }

  // Group attachments by ownerType + ownerId
  const attMap = new Map<string, Attachment[]>();
  attachmentDocs.forEach((att) => {
    if (att.ownerType === 'submission') return;
    const key = `${att.ownerType}:${att.ownerId}`;
    const list = attMap.get(key) || [];
    list.push({
      id: att.id,
      name: att.name,
      mimeType: att.mimeType,
      dataUrl: att.dataUrl,
      createdAt: typeof att.createdAt === 'string' ? att.createdAt : new Date().toISOString(),
    });
    attMap.set(key, list);
  });

  const attendance: Record<string, Record<string, AttendanceStatus>> = {};
  attendanceDocs.forEach((docItem) => {
    const dateKey = String(docItem.id || '');
    if (!dateKey) return;
    const day: Record<string, AttendanceStatus> = {};
    Object.entries(docItem).forEach(([k, v]) => {
      if (k !== 'id' && (v === 'Present' || v === 'On Leave' || v === 'Absent')) {
        day[k] = v;
      }
    });
    if (Object.keys(day).length > 0) attendance[dateKey] = day;
  });

  const merged = normalizeData({
    schemaVersion: 8,
    updatedAt: typeof settingsDoc?.updatedAt === 'string' ? settingsDoc.updatedAt : new Date().toISOString(),
    vehicles: vehicles.map((v) => ({ ...v, attachments: attMap.get(`vehicle:${v.id}`) || [] })),
    logs: logs.map((l) => ({ ...l, attachments: attMap.get(`vehicle_log:${l.id}`) || [] })),
    reminders,
    staff: staff.map((s) => ({ ...s, attachments: attMap.get(`staff:${s.id}`) || [] })),
    attendance,
    payroll,
    salaryAccruals,
    students,
    studentNotes,
    fees,
    cashbook,
    settings: settingsDoc
      ? {
          businessName: String(settingsDoc.businessName || 'Fleet & School Manager'),
          currency: String(settingsDoc.currency || 'PKR'),
          customRoles: Array.isArray(settingsDoc.customRoles) ? settingsDoc.customRoles : undefined,
          roleTemplates:
            settingsDoc.roleTemplates && typeof settingsDoc.roleTemplates === 'object'
              ? (settingsDoc.roleTemplates as Record<string, string[]>)
              : undefined,
          lastBackupAt:
            typeof settingsDoc.lastBackupAt === 'string' ? settingsDoc.lastBackupAt : undefined,
          autoLinkCashbook:
            typeof settingsDoc.autoLinkCashbook === 'boolean' ? settingsDoc.autoLinkCashbook : true,
        }
      : getDefaultData().settings,
  });

  return { data: merged, hasCloudData: true };
}

function collectAttachments(data: AppData): Map<string, { ownerType: 'vehicle' | 'vehicle_log' | 'staff'; ownerId: string; att: Attachment }> {
  const map = new Map<string, { ownerType: 'vehicle' | 'vehicle_log' | 'staff'; ownerId: string; att: Attachment }>();
  data.vehicles.forEach((v) =>
    (v.attachments || []).forEach((att) => map.set(sanitizeId(att.id), { ownerType: 'vehicle', ownerId: sanitizeId(v.id), att }))
  );
  data.logs.forEach((l) =>
    (l.attachments || []).forEach((att) => map.set(sanitizeId(att.id), { ownerType: 'vehicle_log', ownerId: sanitizeId(l.id), att }))
  );
  data.staff.forEach((s) =>
    (s.attachments || []).forEach((att) => map.set(sanitizeId(att.id), { ownerType: 'staff', ownerId: sanitizeId(s.id), att }))
  );
  return map;
}

export async function uploadFullAppDataToCloud(data: AppData, ownerUid: string): Promise<void> {
  const normalized = withSyncedAccruals(data);
  const ops: Array<{ type: 'set' | 'delete'; path: string; id: string; data?: Record<string, unknown> }> = [];

  normalized.vehicles.forEach((v) => {
    const id = sanitizeId(v.id);
    ops.push({ type: 'set', path: 'vehicles', id, data: stripUndefined({ ...stripAttachments(v), id }) });
    ops.push({ type: 'set', path: 'vehicleDirectory', id, data: buildVehicleDir(v) });
  });
  normalized.logs.forEach((l) => {
    const id = sanitizeId(l.id);
    ops.push({ type: 'set', path: 'vehicleLogs', id, data: stripUndefined({ ...stripAttachments(l), id }) });
  });
  normalized.reminders.forEach((r) => {
    const id = sanitizeId(r.id);
    ops.push({ type: 'set', path: 'vehicleReminders', id, data: stripUndefined({ ...r, id }) });
  });
  normalized.staff.forEach((s) => {
    const id = sanitizeId(s.id);
    ops.push({ type: 'set', path: 'staffMembers', id, data: stripUndefined({ ...stripAttachments(s), id }) });
  });
  Object.entries(normalized.attendance || {}).forEach(([dateKey, day]) => {
    if (!day || Object.keys(day).length === 0) return;
    ops.push({ type: 'set', path: 'attendanceDays', id: sanitizeId(dateKey), data: { ...day, id: sanitizeId(dateKey) } });
  });
  normalized.payroll.forEach((p) => {
    const id = sanitizeId(p.id);
    ops.push({ type: 'set', path: 'payrollEntries', id, data: stripUndefined({ ...p, id }) });
  });
  normalized.salaryAccruals.forEach((a) => {
    const id = sanitizeId(a.id);
    ops.push({ type: 'set', path: 'salaryAccruals', id, data: stripUndefined({ ...a, id }) });
  });
  normalized.students.forEach((s) => {
    const id = sanitizeId(s.id);
    ops.push({ type: 'set', path: 'students', id, data: stripUndefined({ ...s, id }) });
    ops.push({ type: 'set', path: 'studentDirectory', id, data: buildStudentDir(normalized, s) });
  });
  normalized.studentNotes.forEach((n) => {
    const id = sanitizeId(n.id);
    ops.push({ type: 'set', path: 'studentNotes', id, data: stripUndefined({ ...n, id }) });
  });
  normalized.fees.forEach((f) => {
    const id = sanitizeId(f.id);
    ops.push({ type: 'set', path: 'feeEntries', id, data: stripUndefined({ ...f, id }) });
  });
  normalized.cashbook.forEach((c) => {
    const id = sanitizeId(c.id);
    ops.push({ type: 'set', path: 'cashbookEntries', id, data: stripUndefined({ ...c, id }) });
  });

  const attEntries = collectAttachments(normalized);
  attEntries.forEach(({ ownerType, ownerId, att }, attId) => {
    if (att.dataUrl.length > 280000) return;
    ops.push({
      type: 'set',
      path: 'attachments',
      id: attId,
      data: {
        id: attId,
        ownerType,
        ownerId,
        name: String(att.name || 'receipt.jpg').slice(0, 120),
        mimeType: ['image/jpeg', 'image/png', 'image/webp'].includes(att.mimeType)
          ? att.mimeType
          : 'image/jpeg',
        dataUrl: att.dataUrl,
        uploadedByUid: ownerUid,
        createdAt: serverTimestamp(),
      },
    });
  });

  ops.push({
    type: 'set',
    path: 'ownerMeta',
    id: 'settings',
    data: stripUndefined({
      id: 'settings',
      ...normalized.settings,
      schemaVersion: 8,
      updatedAt: new Date().toISOString(),
    }),
  });

  await commitOpsInChunks(ops);
}

export async function syncAppDataDiff(prev: AppData, next: AppData, ownerUid: string): Promise<void> {
  const ops: Array<{ type: 'set' | 'delete'; path: string; id: string; data?: Record<string, unknown> }> = [];

  const diffList = <T extends { id: string }>(
    colName: string,
    prevArr: T[],
    nextArr: T[],
    transform?: (item: T) => Record<string, unknown>,
    extraOnSet?: (item: T) => void,
    extraOnDelete?: (id: string) => void
  ) => {
    const prevMap = new Map(prevArr.map((x) => [sanitizeId(x.id), x]));
    const nextMap = new Map(nextArr.map((x) => [sanitizeId(x.id), x]));
    nextMap.forEach((item, id) => {
      const old = prevMap.get(id);
      const serializedNext = JSON.stringify(transform ? transform(item) : stripUndefined({ ...item, id }));
      const serializedOld = old
        ? JSON.stringify(transform ? transform(old) : stripUndefined({ ...old, id }))
        : '';
      if (!old || serializedNext !== serializedOld) {
        const dataObj = transform ? transform(item) : stripUndefined({ ...item, id });
        ops.push({ type: 'set', path: colName, id, data: dataObj });
        extraOnSet?.(item);
      }
    });
    prevMap.forEach((_item, id) => {
      if (!nextMap.has(id)) {
        ops.push({ type: 'delete', path: colName, id });
        extraOnDelete?.(id);
      }
    });
  };

  const dirtyStudentDirs = new Set<string>();

  diffList(
    'vehicles',
    prev.vehicles,
    next.vehicles,
    (v) => stripUndefined({ ...stripAttachments(v), id: sanitizeId(v.id) }),
    (v) => ops.push({ type: 'set', path: 'vehicleDirectory', id: sanitizeId(v.id), data: buildVehicleDir(v) }),
    (id) => ops.push({ type: 'delete', path: 'vehicleDirectory', id })
  );
  diffList('vehicleLogs', prev.logs, next.logs, (l) => stripUndefined({ ...stripAttachments(l), id: sanitizeId(l.id) }));
  diffList('vehicleReminders', prev.reminders, next.reminders);
  diffList('staffMembers', prev.staff, next.staff, (s) => stripUndefined({ ...stripAttachments(s), id: sanitizeId(s.id) }));
  diffList('payrollEntries', prev.payroll, next.payroll);
  diffList('salaryAccruals', prev.salaryAccruals, next.salaryAccruals);
  diffList(
    'students',
    prev.students,
    next.students,
    (s) => stripUndefined({ ...s, id: sanitizeId(s.id) }),
    (s) => dirtyStudentDirs.add(sanitizeId(s.id)),
    (id) => ops.push({ type: 'delete', path: 'studentDirectory', id })
  );
  diffList('studentNotes', prev.studentNotes, next.studentNotes);
  diffList(
    'feeEntries',
    prev.fees,
    next.fees,
    undefined,
    (f) => dirtyStudentDirs.add(sanitizeId(f.studentId)),
    (id) => {
      const oldFee = prev.fees.find((f) => sanitizeId(f.id) === id);
      if (oldFee) dirtyStudentDirs.add(sanitizeId(oldFee.studentId));
    }
  );
  diffList('cashbookEntries', prev.cashbook, next.cashbook);

  // Sync dirty studentDirectory projections
  dirtyStudentDirs.forEach((studentId) => {
    const s = next.students.find((st) => sanitizeId(st.id) === studentId);
    if (s) {
      ops.push({ type: 'set', path: 'studentDirectory', id: studentId, data: buildStudentDir(next, s) });
    }
  });

  // Diff attendance days
  const allDates = new Set([
    ...Object.keys(prev.attendance || {}),
    ...Object.keys(next.attendance || {}),
  ]);
  allDates.forEach((dateKey) => {
    const oldDay = prev.attendance?.[dateKey] || {};
    const newDay = next.attendance?.[dateKey] || {};
    if (JSON.stringify(oldDay) !== JSON.stringify(newDay)) {
      const id = sanitizeId(dateKey);
      if (Object.keys(newDay).length === 0) {
        ops.push({ type: 'delete', path: 'attendanceDays', id });
      } else {
        ops.push({ type: 'set', path: 'attendanceDays', id, data: { ...newDay, id } });
      }
    }
  });

  // Diff attachments
  const prevAtts = collectAttachments(prev);
  const nextAtts = collectAttachments(next);
  nextAtts.forEach(({ ownerType, ownerId, att }, attId) => {
    if (!prevAtts.has(attId) && att.dataUrl.length <= 280000) {
      ops.push({
        type: 'set',
        path: 'attachments',
        id: attId,
        data: {
          id: attId,
          ownerType,
          ownerId,
          name: String(att.name || 'receipt.jpg').slice(0, 120),
          mimeType: ['image/jpeg', 'image/png', 'image/webp'].includes(att.mimeType)
            ? att.mimeType
            : 'image/jpeg',
          dataUrl: att.dataUrl,
          uploadedByUid: ownerUid,
          createdAt: serverTimestamp(),
        },
      });
    }
  });
  prevAtts.forEach((_val, attId) => {
    if (!nextAtts.has(attId)) {
      ops.push({ type: 'delete', path: 'attachments', id: attId });
    }
  });

  // Diff settings
  if (JSON.stringify(prev.settings) !== JSON.stringify(next.settings)) {
    ops.push({
      type: 'set',
      path: 'ownerMeta',
      id: 'settings',
      data: stripUndefined({
        id: 'settings',
        ...next.settings,
        schemaVersion: 8,
        updatedAt: new Date().toISOString(),
      }),
    });
  }

  if (ops.length > 0) {
    await commitOpsInChunks(ops);
  }
}

// ---- Staff Directory Reads ----
export async function fetchVehicleDirectory(): Promise<VehicleDirectoryItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'vehicleDirectory'), limit(200)));
    return snap.docs.map((d) => ({ ...(d.data() as VehicleDirectoryItem), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'vehicleDirectory');
  }
}

export async function fetchStudentDirectory(): Promise<StudentDirectoryItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'studentDirectory'), limit(400)));
    return snap.docs.map((d) => ({ ...(d.data() as StudentDirectoryItem), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'studentDirectory');
  }
}

// ---- Staff Access Management ----
export async function submitAccessRequest(params: {
  userUid: string;
  email: string;
  displayName: string;
  requestedStaffId: string;
  note?: string;
}): Promise<void> {
  const path = `accessRequests/${params.userUid}`;
  try {
    await setDoc(doc(db, 'accessRequests', params.userUid), {
      uid: params.userUid,
      email: params.email.slice(0, 120),
      displayName: (params.displayName || 'Staff member').slice(0, 80),
      requestedStaffId: params.requestedStaffId.trim().slice(0, 32),
      note: (params.note || '').trim().slice(0, 200),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveStaffPreapproval(pre: {
  id?: string;
  email: string;
  displayName: string;
  staffId: string;
  linkedStaffRecordId?: string;
  canSubmitVehicle: boolean;
  canCollectFees: boolean;
  quickPinHash?: string;
}): Promise<void> {
  const id = sanitizeId(pre.id || `pre_${uid()}`);
  const path = `staffPreapprovals/${id}`;
  try {
    const existing = await getDoc(doc(db, 'staffPreapprovals', id));
    const base = {
      id,
      email: pre.email.trim().toLowerCase().slice(0, 120),
      displayName: pre.displayName.trim().slice(0, 80),
      staffId: pre.staffId.trim().slice(0, 32),
      linkedStaffRecordId: (pre.linkedStaffRecordId || '').slice(0, 128),
      canSubmitVehicle: Boolean(pre.canSubmitVehicle),
      canCollectFees: Boolean(pre.canCollectFees),
      quickPinHash: (pre.quickPinHash || '').slice(0, 128),
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(doc(db, 'staffPreapprovals', id), base);
    } else {
      await setDoc(doc(db, 'staffPreapprovals', id), { ...base, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStaffPreapproval(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staffPreapprovals', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staffPreapprovals/${id}`);
  }
}

export async function approveAccessRequest(
  req: AccessRequest,
  config: {
    staffId: string;
    displayName: string;
    linkedStaffRecordId?: string;
    canSubmitVehicle: boolean;
    canCollectFees: boolean;
    quickPinHash?: string;
    preapprovalIdToRemove?: string;
  }
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'staffAccounts', req.uid), {
    uid: req.uid,
    email: req.email,
    displayName: config.displayName.trim().slice(0, 80) || req.displayName,
    staffId: config.staffId.trim().slice(0, 32),
    linkedStaffRecordId: (config.linkedStaffRecordId || '').slice(0, 128),
    active: true,
    canSubmitVehicle: Boolean(config.canSubmitVehicle),
    canCollectFees: Boolean(config.canCollectFees),
    quickPinHash: (config.quickPinHash || '').slice(0, 128),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'accessRequests', req.uid), {
    status: 'approved',
    requestedStaffId: config.staffId.trim().slice(0, 32),
    reviewNote: 'Approved',
    updatedAt: serverTimestamp(),
  });
  if (config.preapprovalIdToRemove) {
    batch.delete(doc(db, 'staffPreapprovals', config.preapprovalIdToRemove));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staffAccounts/${req.uid}`);
  }
}

export async function rejectAccessRequest(reqUid: string, reviewNote = ''): Promise<void> {
  try {
    await updateDoc(doc(db, 'accessRequests', reqUid), {
      status: 'rejected',
      reviewNote: reviewNote.slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `accessRequests/${reqUid}`);
  }
}

export async function updateStaffAccount(
  account: StaffAccount,
  patch: Partial<Pick<StaffAccount, 'active' | 'canSubmitVehicle' | 'canCollectFees' | 'staffId' | 'displayName' | 'linkedStaffRecordId' | 'quickPinHash'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'staffAccounts', account.uid), {
      email: account.email,
      displayName: (patch.displayName ?? account.displayName).slice(0, 80),
      staffId: (patch.staffId ?? account.staffId).slice(0, 32),
      linkedStaffRecordId: (patch.linkedStaffRecordId ?? account.linkedStaffRecordId ?? '').slice(0, 128),
      active: patch.active ?? account.active,
      canSubmitVehicle: patch.canSubmitVehicle ?? account.canSubmitVehicle,
      canCollectFees: patch.canCollectFees ?? account.canCollectFees,
      quickPinHash: (patch.quickPinHash ?? account.quickPinHash ?? '').slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `staffAccounts/${account.uid}`);
  }
}

// ---- Staff Submissions ----
export async function createStaffSubmission(params: {
  account: StaffAccount;
  kind: 'vehicle_log' | 'van_fee';
  targetId: string;
  targetLabel: string;
  summaryLabel: string;
  amount: number;
  date: string;
  payload: VehicleLogSubmissionPayload | VanFeeSubmissionPayload;
  attachments: Attachment[];
}): Promise<string> {
  const submissionId = sanitizeId(`sub_${uid()}`);
  const uploadedIds: string[] = [];

  for (const att of params.attachments.slice(0, 3)) {
    if (!att.dataUrl || att.dataUrl.length > 280000) continue;
    const attId = sanitizeId(`att_${uid()}`);
    const mimeType = ['image/jpeg', 'image/png', 'image/webp'].includes(att.mimeType)
      ? att.mimeType
      : 'image/jpeg';
    try {
      await setDoc(doc(db, 'attachments', attId), {
        id: attId,
        ownerType: 'submission',
        ownerId: submissionId,
        name: String(att.name || 'receipt.jpg').slice(0, 120),
        mimeType,
        dataUrl: att.dataUrl,
        uploadedByUid: params.account.uid,
        createdAt: serverTimestamp(),
      });
      uploadedIds.push(attId);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `attachments/${attId}`);
    }
  }

  try {
    await setDoc(doc(db, 'pendingSubmissions', submissionId), {
      id: submissionId,
      kind: params.kind,
      status: 'pending',
      submittedByUid: params.account.uid,
      submittedByStaffId: params.account.staffId.slice(0, 32),
      submittedByName: params.account.displayName.slice(0, 80),
      targetId: sanitizeId(params.targetId),
      targetLabel: params.targetLabel.slice(0, 120),
      summaryLabel: params.summaryLabel.slice(0, 160),
      amount: Math.max(0, Number(params.amount) || 0),
      date: params.date.slice(0, 20),
      payload: stripUndefined(params.payload as unknown as Record<string, unknown>),
      attachmentIds: uploadedIds,
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `pendingSubmissions/${submissionId}`);
  }

  return submissionId;
}

export async function fetchSubmissionAttachments(attachmentIds: string[]): Promise<Attachment[]> {
  const results: Attachment[] = [];
  for (const attId of attachmentIds.slice(0, 3)) {
    try {
      const snap = await getDoc(doc(db, 'attachments', sanitizeId(attId)));
      if (snap.exists()) {
        const d = snap.data() as CloudAttachment;
        results.push({
          id: d.id,
          name: d.name,
          mimeType: d.mimeType,
          dataUrl: d.dataUrl,
          createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `attachments/${attId}`);
    }
  }
  return results;
}

export async function markSubmissionApprovedInCloud(params: {
  submission: PendingSubmission;
  reviewNote: string;
  reparentToLogId?: string;
  overrideAmount?: number;
  overrideDate?: string;
  overrideSummary?: string;
  overridePayload?: VehicleLogSubmissionPayload | VanFeeSubmissionPayload;
}): Promise<void> {
  const batch = writeBatch(db);
  const subRef = doc(db, 'pendingSubmissions', params.submission.id);
  batch.update(subRef, {
    status: 'approved',
    reviewNote: params.reviewNote.slice(0, 300),
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    amount: params.overrideAmount ?? params.submission.amount,
    date: params.overrideDate ?? params.submission.date,
    summaryLabel: (params.overrideSummary ?? params.submission.summaryLabel).slice(0, 160),
    payload: stripUndefined((params.overridePayload ?? params.submission.payload) as unknown as Record<string, unknown>),
  });

  if (params.reparentToLogId) {
    params.submission.attachmentIds.slice(0, 3).forEach((attId) => {
      batch.update(doc(db, 'attachments', sanitizeId(attId)), {
        ownerType: 'vehicle_log',
        ownerId: sanitizeId(params.reparentToLogId!),
      });
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `pendingSubmissions/${params.submission.id}`);
  }
}

export async function rejectSubmissionInCloud(submissionId: string, reviewNote: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'pendingSubmissions', submissionId), {
      status: 'rejected',
      reviewNote: reviewNote.slice(0, 300),
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `pendingSubmissions/${submissionId}`);
  }
}

export async function fetchOwnerStaffAccessData(): Promise<{
  accounts: StaffAccount[];
  preapprovals: StaffPreapproval[];
  requests: AccessRequest[];
}> {
  const [accSnap, preSnap, reqSnap] = await Promise.all([
    getDocs(query(collection(db, 'staffAccounts'), limit(200))),
    getDocs(query(collection(db, 'staffPreapprovals'), limit(200))),
    getDocs(query(collection(db, 'accessRequests'), where('status', '==', 'pending'), limit(100))),
  ]);
  return {
    accounts: accSnap.docs.map((d) => d.data() as StaffAccount),
    preapprovals: preSnap.docs.map((d) => d.data() as StaffPreapproval),
    requests: reqSnap.docs.map((d) => d.data() as AccessRequest),
  };
}

export function buildVehicleLogFromSubmission(
  sub: PendingSubmission,
  payload: VehicleLogSubmissionPayload,
  staffRecordId: string | undefined,
  attachments: Attachment[],
  newLogId: string
): VehicleLog {
  const amount = Math.max(0, Number(payload.amount) || 0);
  const paidByStaffId = payload.paidByStaff && staffRecordId ? staffRecordId : undefined;
  return {
    id: newLogId,
    type: payload.logType,
    vehicleId: payload.vehicleId,
    date: sub.date,
    createdAt: new Date().toISOString(),
    odo: payload.odo,
    fuel: payload.fuel,
    litres: payload.litres,
    price: payload.price,
    amount,
    place: payload.place,
    driver: staffRecordId || '',
    fullTank: payload.fullTank,
    title: payload.title || `${payload.logType} (${sub.submittedByStaffId})`,
    category: payload.category,
    method: payload.paidByStaff ? 'Paid by staff' : payload.method || 'Cash',
    reason: payload.reason,
    notes: [payload.notes, `Submitted by ${sub.submittedByName} (${sub.submittedByStaffId})`]
      .filter(Boolean)
      .join(' · '),
    paidByStaffId,
    paidByStaffAmount: paidByStaffId ? amount : undefined,
    fuelEntryMethod: payload.fuelEntryMethod,
    odoEntryMethod: payload.odoEntryMethod,
    fuelScanOriginal: payload.fuelScanOriginal,
    odoScanOriginal: payload.odoScanOriginal,
    attachments,
  };
}

export function buildFeeEntriesFromSubmission(
  sub: PendingSubmission,
  payload: VanFeeSubmissionPayload,
  staffRecordId: string | undefined
): FeeEntry[] {
  const noteSuffix = `Submitted by ${sub.submittedByName} (${sub.submittedByStaffId})`;
  const combinedNote = [payload.note, noteSuffix].filter(Boolean).join(' · ');

  if (payload.allocations && payload.allocations.length > 0) {
    return payload.allocations
      .filter((a) => Number(a.amount) > 0)
      .map((a) => ({
        id: `fee_${uid()}`,
        studentId: a.studentId,
        month: payload.month,
        amount: Number(a.amount),
        date: sub.date,
        collectorStaffId: staffRecordId || '',
        note: combinedNote,
      }));
  }

  return [
    {
      id: `fee_${uid()}`,
      studentId: payload.studentId || sub.targetId,
      month: payload.month,
      amount: Math.max(0, Number(payload.amount) || 0),
      date: sub.date,
      collectorStaffId: staffRecordId || '',
      note: combinedNote,
    },
  ];
}
