export type PageKey = 'dashboard' | 'vehicles' | 'staff' | 'van' | 'cashbook' | 'reports';

export type VehicleType = 'Car' | 'Van' | 'Bus' | 'Pickup' | 'Motorcycle' | 'Other';

export type VehicleLogType =
  | 'Refuelling'
  | 'Expense'
  | 'Income'
  | 'Service'
  | 'Route'
  | 'Reading'
  | 'Checklist'
  | 'Reminder';

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  createdAt: string;
}

export interface Vehicle {
  id: string;
  name: string;
  type?: VehicleType | string;
  make: string;
  model: string;
  year: string;
  plate: string;
  fuel: string;
  capacity: string;
  odo: number;
  active: boolean;
  notes: string;
  attachments?: Attachment[];
}

export interface VehicleLog {
  id: string;
  type: Exclude<VehicleLogType, 'Reminder'>;
  vehicleId: string;
  date: string;
  createdAt?: string;
  odo?: number;
  fuel?: string;
  litres?: number;
  price?: number;
  amount?: number;
  place?: string;
  driver?: string;
  fullTank?: boolean;
  origin?: string;
  destination?: string;
  startOdo?: number;
  endOdo?: number;
  distance?: number;
  duration?: number;
  title?: string;
  category?: string;
  method?: string;
  reason?: string;
  notes?: string;
  done?: boolean;
  paidToStaffId?: string;
  paidToStaffAmount?: number;
  paidByStaffId?: string;
  paidByStaffAmount?: number;
  fuelEntryMethod?: EntryMethod;
  odoEntryMethod?: EntryMethod;
  fuelScanOriginal?: FuelScanSnapshot;
  odoScanOriginal?: number;
  attachments?: Attachment[];
}

export type EntryMethod = 'camera' | 'camera_edited' | 'manual';

export interface FuelScanSnapshot {
  amount?: number;
  litres?: number;
  price?: number;
}

export interface VehicleReminder {
  id: string;
  vehicleId: string;
  title: string;
  category: string;
  dueDate: string;
  dueOdo: number;
  notes: string;
  done: boolean;
  repeatEvery?: string;
  createdAt?: string;
}

export interface StaffCustomField {
  id: string;
  label: string;
  value: string;
}

export interface Staff {
  id: string;
  name: string;
  phone: string;
  role: string;
  rate: number;
  period: 'Monthly' | 'Weekly' | 'Daily';
  workingDays: number;
  salaryStartMonth: string;
  active: boolean;
  customFields?: StaffCustomField[];
  attachments?: Attachment[];
}

export interface RoleTemplate {
  role: string;
  fields: string[];
}

export type AttendanceStatus = 'Present' | 'On Leave' | 'Absent';

export interface PayrollEntry {
  id: string;
  staffId: string;
  kind:
    | 'Custom payment'
    | 'Advance'
    | 'Bonus'
    | 'Deduction'
    | 'Reimbursement'
    | 'Remittance'
    | 'Collection deposit'
    | 'Salary'
    | 'Salary earned';
  amount: number;
  date: string;
  note: string;
  linkedVehicleLogId?: string;
}

export interface SalaryAccrual {
  id: string;
  staffId: string;
  month: string;
  baseRate: number;
  workingDays: number;
  absentDays: number;
  amount: number;
}

export interface StudentNote {
  id: string;
  studentId: string;
  date: string;
  category: 'General' | 'Pickup / Route' | 'Behaviour' | 'Leave' | 'Fee Note' | 'Contact';
  title: string;
  note: string;
}

export interface Student {
  id: string;
  name: string;
  school: string;
  pickup: string;
  parent: string;
  phone: string;
  fee: number;
  active: boolean;
  startMonth?: string;
  vehicleId?: string;
  familyGroup?: string;
  notes?: string;
}

export interface FeeEntry {
  id: string;
  studentId: string;
  month: string;
  amount: number;
  date: string;
  collectorStaffId?: string;
  note: string;
}

export interface CashbookLinkSource {
  kind: 'vehicle_log' | 'fee' | 'payroll';
  id: string;
}

export interface CashbookEntry {
  id: string;
  direction: 'In' | 'Out';
  date: string;
  amount: number;
  category: string;
  account: string;
  party: string;
  note: string;
  createdAt?: string;
  linkedSource?: CashbookLinkSource;
}

export interface AppSettings {
  businessName: string;
  currency: string;
  customRoles?: string[];
  roleTemplates?: Record<string, string[]>;
  lastBackupAt?: string;
  autoLinkCashbook?: boolean;
}

export interface AppData {
  schemaVersion: number;
  updatedAt?: string;
  vehicles: Vehicle[];
  logs: VehicleLog[];
  reminders: VehicleReminder[];
  staff: Staff[];
  attendance: Record<string, Record<string, AttendanceStatus>>;
  payroll: PayrollEntry[];
  salaryAccruals: SalaryAccrual[];
  students: Student[];
  studentNotes: StudentNote[];
  fees: FeeEntry[];
  cashbook: CashbookEntry[];
  settings: AppSettings;
}

export interface StaffAccountSummary {
  earned: number;
  absent: number;
  absenceDeduction: number;
  salaryEarnedEntries: number;
  bonus: number;
  reimbursements: number;
  deductions: number;
  payments: number;
  feesCollected: number;
  collectionsDeposited: number;
  collectionHeld: number;
  salaryBalance: number;
  netBalance: number;
  balance: number;
}

export interface FeeStatusSummary {
  due: number;
  paid: number;
  balance: number;
  overpaid: number;
  status: 'Paid' | 'Partial' | 'Unpaid';
  entries: FeeEntry[];
}

// ---- Cloud Access Control & Pending Approval Workflow ----

export type AuthRole = 'loading' | 'signed_out' | 'owner' | 'staff' | 'unassigned' | 'revoked';

export interface StaffAccount {
  uid: string;
  email: string;
  displayName: string;
  staffId: string;
  linkedStaffRecordId?: string;
  active: boolean;
  canSubmitVehicle: boolean;
  canCollectFees: boolean;
  quickPinHash?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffPreapproval {
  id: string;
  email: string;
  displayName: string;
  staffId: string;
  linkedStaffRecordId?: string;
  canSubmitVehicle: boolean;
  canCollectFees: boolean;
  quickPinHash?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AccessRequest {
  uid: string;
  email: string;
  displayName: string;
  requestedStaffId: string;
  note?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VehicleDirectoryItem {
  id: string;
  name: string;
  type?: string;
  plate?: string;
  fuel?: string;
  odo?: number;
  active: boolean;
  updatedAt?: unknown;
}

export interface StudentDirectoryItem {
  id: string;
  name: string;
  school?: string;
  pickup?: string;
  fee: number;
  familyGroup?: string;
  active: boolean;
  monthPaid?: Record<string, number>;
  updatedAt?: unknown;
}

export interface VehicleLogSubmissionPayload {
  logType: 'Refuelling' | 'Service' | 'Expense';
  vehicleId: string;
  odo?: number;
  fuel?: string;
  litres?: number;
  price?: number;
  amount: number;
  place?: string;
  title?: string;
  category?: string;
  method?: string;
  reason?: string;
  notes?: string;
  fullTank?: boolean;
  paidByStaff?: boolean;
  fuelEntryMethod?: EntryMethod;
  odoEntryMethod?: EntryMethod;
  fuelScanOriginal?: FuelScanSnapshot;
  odoScanOriginal?: number;
}

export interface FeeAllocationItem {
  studentId: string;
  studentName: string;
  amount: number;
}

export interface VanFeeSubmissionPayload {
  studentId?: string;
  studentIds?: string[];
  familyGroup?: string;
  month: string;
  amount: number;
  allocations?: FeeAllocationItem[];
  note?: string;
}

export interface PendingSubmission {
  id: string;
  kind: 'vehicle_log' | 'van_fee';
  status: 'pending' | 'approved' | 'rejected';
  submittedByUid: string;
  submittedByStaffId: string;
  submittedByName: string;
  targetId: string;
  targetLabel: string;
  summaryLabel: string;
  amount: number;
  date: string;
  payload: VehicleLogSubmissionPayload | VanFeeSubmissionPayload;
  attachmentIds: string[];
  reviewNote?: string;
  submittedAt?: unknown;
  updatedAt?: unknown;
  reviewedAt?: unknown;
}

export interface CloudAttachment {
  id: string;
  ownerType: 'vehicle' | 'vehicle_log' | 'staff' | 'submission';
  ownerId: string;
  name: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
  uploadedByUid: string;
  createdAt?: unknown;
}

