import {
  AppData,
  CashbookLinkSource,
  FeeStatusSummary,
  Staff,
  StaffAccountSummary,
  Student,
  Vehicle,
  VehicleLog,
  VehicleReminder,
} from '../types';

export const STORE_KEY = 'fleet_school_manager_v2';
export const SYNC_CHANNEL = 'fleet_school_manager_sync';

export const DEFAULT_ROLES = [
  'Driver',
  'Conductor',
  'Mechanic',
  'Office staff',
  'Supervisor',
  'Helper',
  'Guard',
  'Other',
];

export const DEFAULT_ROLE_TEMPLATES: Record<string, string[]> = {
  Driver: ['CNIC', 'License Number', 'License Expiry', 'Assigned Vehicle', 'Emergency Contact'],
  Conductor: ['CNIC', 'Assigned Route', 'Shift Timing', 'Emergency Contact'],
  Mechanic: ['CNIC', 'Specialty', 'Workshop Location', 'Emergency Contact'],
  'Office staff': ['CNIC', 'Department', 'Email', 'Emergency Contact'],
  Supervisor: ['CNIC', 'Zone / Area', 'Shift Timing', 'Emergency Contact'],
  Helper: ['CNIC', 'Shift Timing', 'Emergency Contact'],
  Guard: ['CNIC', 'Duty Post', 'Shift Timing', 'Emergency Contact'],
  Other: ['CNIC', 'Emergency Contact', 'Notes'],
};

export const FUEL_TYPES = [
  'Petrol',
  'Premium Petrol',
  'Midgrade Petrol',
  'Diesel',
  'Premium Diesel',
  'CNG',
  'LPG',
  'Hybrid',
  'Electric (Fast)',
  'Electric (Slow)',
  'Ethanol',
  'AdBlue',
];

export const SERVICE_TYPES = [
  'Oil Change',
  'Oil Filter',
  'Air Filter',
  'Fuel Filter',
  'Battery',
  'Belts',
  'Brake Fluid',
  'Brake Pads',
  'Car Wash',
  'Air Conditioning',
  'Labour Cost',
  'Lights',
  'New Tyres',
  'Scheduled Maintenance',
  'Suspension/Shock Absorbers',
  'Tyres - Alignment/Balancing',
  'Tyres - Pressure',
  'Tyres - Rotation',
];

export const REMINDER_TEMPLATES = [
  { title: 'Oil Change', category: 'Service', hint: 'By distance or date' },
  { title: 'Scheduled Maintenance', category: 'Service', hint: 'By distance or date' },
  { title: 'Tyres - Rotation', category: 'Service', hint: 'By distance or date' },
  { title: 'Insurance', category: 'Insurance', hint: 'Annual due date' },
  { title: 'Vehicle taxes', category: 'Vehicle tax', hint: 'Annual due date' },
  { title: 'Licensing', category: 'Licensing', hint: 'Annual due date' },
];

export const PAYROLL_KINDS = [
  'Custom payment',
  'Advance',
  'Bonus',
  'Deduction',
  'Reimbursement',
  'Remittance',
  'Collection deposit',
  'Salary',
  'Salary earned',
] as const;

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDate = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

export const getToday = () => isoDate(new Date());
export const getCurrentMonth = () => monthKey(new Date());

export const fmt = (n: number | string | undefined) =>
  'Rs ' + Number(n || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 });

export const uid = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const initials = (s: string) =>
  String(s || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0] || '')
    .join('')
    .toUpperCase() || '--';

export function monthDistance(from: string, to: string): number {
  if (!/^\d{4}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}$/.test(to || '') || from > to) {
    return 0;
  }
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm) + 1;
}

export function formatMonthLabel(month: string): string {
  if (!/^\d{4}-\d{2}$/.test(month || '')) return month;
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-PK', {
    month: 'short',
    year: 'numeric',
  });
}

export function getDefaultData(): AppData {
  const today = getToday();
  const currentMonth = getCurrentMonth();
  return {
    schemaVersion: 8,
    updatedAt: new Date().toISOString(),
    vehicles: [
      {
        id: 'v_city',
        name: 'Honda City',
        type: 'Car',
        make: 'Honda',
        model: 'City',
        year: '',
        plate: '',
        fuel: 'Petrol',
        capacity: '',
        odo: 12345,
        active: true,
        notes: 'Initial odometer from reference screen.',
        attachments: [],
      },
    ],
    logs: [],
    reminders: [],
    staff: [
      {
        id: 's_bilal',
        name: 'Bilal Ahmed',
        phone: '+92-3004521890',
        rate: 42000,
        period: 'Monthly',
        role: 'Driver',
        workingDays: 26,
        salaryStartMonth: currentMonth,
        active: true,
        customFields: [
          { id: 'cf_b1', label: 'License Number', value: 'LHR-84219' },
          { id: 'cf_b2', label: 'Assigned Vehicle', value: 'Honda City' },
        ],
        attachments: [],
      },
      {
        id: 's_usman',
        name: 'Usman Tariq',
        phone: '+92-3218840231',
        rate: 55000,
        period: 'Monthly',
        role: 'Driver',
        workingDays: 26,
        salaryStartMonth: currentMonth,
        active: true,
        customFields: [{ id: 'cf_u1', label: 'License Number', value: 'LHR-55301' }],
        attachments: [],
      },
      {
        id: 's_ayesha',
        name: 'Ayesha Khan',
        phone: '+92-3331194022',
        rate: 75000,
        period: 'Monthly',
        role: 'Office staff',
        workingDays: 26,
        salaryStartMonth: currentMonth,
        active: true,
        customFields: [{ id: 'cf_a1', label: 'Department', value: 'Administration' }],
        attachments: [],
      },
      {
        id: 's_kamran',
        name: 'Kamran Siddiqui',
        phone: '+92-3456601234',
        rate: 2200,
        period: 'Daily',
        role: 'Driver',
        workingDays: 26,
        salaryStartMonth: currentMonth,
        active: true,
        customFields: [],
        attachments: [],
      },
      {
        id: 's_hamza',
        name: 'Hamza Malik',
        phone: '+92-3129034411',
        rate: 7500,
        period: 'Weekly',
        role: 'Conductor',
        workingDays: 26,
        salaryStartMonth: currentMonth,
        active: true,
        customFields: [],
        attachments: [],
      },
    ],
    attendance: {
      [today]: {
        s_bilal: 'Present',
        s_usman: 'Present',
        s_ayesha: 'Present',
        s_kamran: 'On Leave',
        s_hamza: 'Absent',
      },
    },
    payroll: [
      {
        id: 'p1',
        staffId: 's_bilal',
        kind: 'Advance',
        amount: 5000,
        date: '2026-12-22',
        note: 'Advance',
      },
      {
        id: 'p2',
        staffId: 's_usman',
        kind: 'Salary',
        amount: 55000,
        date: '2026-12-01',
        note: 'November salary',
      },
    ],
    salaryAccruals: [],
    students: [
      {
        id: 'st1',
        name: 'Ali Shar',
        school: 'BeaconHouse School',
        pickup: 'Chamman Abbas',
        parent: 'Zameer',
        phone: '',
        fee: 15000,
        active: true,
        startMonth: '2026-12',
        vehicleId: 'v_city',
        notes: '',
      },
      {
        id: 'st2',
        name: 'Ibrahim',
        school: 'BeaconHouse School',
        pickup: 'green city',
        parent: 'Shahid Saleem',
        phone: '',
        fee: 15000,
        active: true,
        startMonth: '2026-12',
        vehicleId: 'v_city',
        notes: '',
      },
      {
        id: 'st3',
        name: 'Dhodhal',
        school: 'BeaconHouse School',
        pickup: 'Chania Wala',
        parent: 'Dhodhal',
        phone: '',
        fee: 30000,
        active: true,
        startMonth: '2026-12',
        vehicleId: 'v_city',
        familyGroup: 'Dhodhal Family',
        notes: '',
      },
      {
        id: 'st4',
        name: 'Rub Nawaz',
        school: 'BeaconHouse School',
        pickup: 'mana kee',
        parent: 'Akhtar',
        phone: '',
        fee: 30000,
        active: true,
        startMonth: '2026-12',
        vehicleId: 'v_city',
        notes: '',
      },
      {
        id: 'st5',
        name: 'Big Dhodhal',
        school: 'Open',
        pickup: 'Chania Wala',
        parent: 'Dhodhal',
        phone: '',
        fee: 17000,
        active: true,
        startMonth: '2026-12',
        vehicleId: 'v_city',
        familyGroup: 'Dhodhal Family',
        notes: '',
      },
    ],
    studentNotes: [],
    fees: [
      { id: 'f1', studentId: 'st3', month: '2026-12', amount: 30000, date: '2026-12-20', note: '' },
      { id: 'f2', studentId: 'st2', month: '2026-12', amount: 10000, date: '2026-12-20', note: '' },
      { id: 'f3', studentId: 'st4', month: '2026-12', amount: 20000, date: '2026-12-20', note: '' },
    ],
    cashbook: [],
    settings: {
      businessName: 'Fleet & School Manager',
      currency: 'PKR',
      customRoles: [],
      roleTemplates: { ...DEFAULT_ROLE_TEMPLATES },
      autoLinkCashbook: false,
    },
  };
}

export function normalizeData(raw: Partial<AppData> | null | undefined): AppData {
  const currentMonth = getCurrentMonth();
  const base = getDefaultData();
  if (
    !raw ||
    typeof raw !== 'object' ||
    !Array.isArray(raw.vehicles) ||
    !Array.isArray(raw.staff) ||
    !Array.isArray(raw.students)
  ) {
    return withSyncedAccruals(base);
  }
  const normalized: AppData = {
    schemaVersion: 8,
    updatedAt: raw.updatedAt || new Date().toISOString(),
    vehicles: raw.vehicles.map((v) => ({
      ...v,
      odo: Number(v.odo) || 0,
      active: v.active !== false,
      attachments: Array.isArray(v.attachments) ? v.attachments : [],
    })),
    logs: Array.isArray(raw.logs)
      ? raw.logs.map((l) => ({
          ...l,
          attachments: Array.isArray(l.attachments) ? l.attachments : [],
        }))
      : [],
    reminders: Array.isArray(raw.reminders) ? raw.reminders : [],
    staff: raw.staff.map((s) => ({
      ...s,
      rate: Number(s.rate) || 0,
      workingDays: Math.max(1, Math.min(31, Number(s.workingDays) || 26)),
      salaryStartMonth: s.salaryStartMonth || currentMonth,
      active: s.active !== false,
      role: s.role || 'Staff',
      customFields: Array.isArray(s.customFields) ? s.customFields : [],
      attachments: Array.isArray(s.attachments) ? s.attachments : [],
    })),
    attendance: raw.attendance && typeof raw.attendance === 'object' ? raw.attendance : {},
    payroll: Array.isArray(raw.payroll)
      ? raw.payroll.map((p) => ({
          ...p,
          kind: p.kind || 'Custom payment',
          amount: Number(p.amount) || 0,
        }))
      : [],
    salaryAccruals: Array.isArray(raw.salaryAccruals) ? raw.salaryAccruals : [],
    students: raw.students.map((st) => ({
      ...st,
      fee: Number(st.fee) || 0,
      active: st.active !== false,
      startMonth: st.startMonth || '2026-12',
      familyGroup: st.familyGroup || '',
      notes: st.notes || '',
    })),
    studentNotes: Array.isArray(raw.studentNotes) ? raw.studentNotes : [],
    fees: Array.isArray(raw.fees) ? raw.fees.map((f) => ({ ...f, amount: Number(f.amount) || 0 })) : [],
    cashbook: Array.isArray(raw.cashbook) ? raw.cashbook : [],
    settings: {
      businessName: raw.settings?.businessName || 'Fleet & School Manager',
      currency: raw.settings?.currency || 'PKR',
      customRoles: Array.isArray(raw.settings?.customRoles) ? raw.settings!.customRoles : [],
      roleTemplates: {
        ...DEFAULT_ROLE_TEMPLATES,
        ...(raw.settings?.roleTemplates || {}),
      },
      lastBackupAt: raw.settings?.lastBackupAt,
      autoLinkCashbook: Boolean(raw.settings?.autoLinkCashbook),
    },
  };
  return withSyncedAccruals(normalized);
}

export function withSyncedAccruals(data: AppData): AppData {
  const currentMonth = getCurrentMonth();
  const nextAccruals = [...(data.salaryAccruals || [])];
  let changed = false;

  data.staff
    .filter((s) => s.active && s.period === 'Monthly')
    .forEach((s) => {
      const start = s.salaryStartMonth || currentMonth;
      const count = monthDistance(start, currentMonth);
      for (let i = 0; i < count; i++) {
        const [y, m] = start.split('-').map(Number);
        const d = new Date(y, m - 1 + i, 1);
        const month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
        const wd = Math.max(1, Math.min(31, Number(s.workingDays) || 26));
        const absent = Object.entries(data.attendance || {}).filter(
          ([date, items]) => date.slice(0, 7) === month && items && items[s.id] === 'Absent'
        ).length;
        const cappedAbsent = Math.min(absent, wd);
        const amount = Math.max(
          0,
          (Number(s.rate) || 0) - ((Number(s.rate) || 0) / wd) * cappedAbsent
        );
        const idx = nextAccruals.findIndex((x) => x.staffId === s.id && x.month === month);
        if (idx === -1) {
          nextAccruals.push({
            id: uid(),
            staffId: s.id,
            month,
            baseRate: Number(s.rate) || 0,
            workingDays: wd,
            absentDays: cappedAbsent,
            amount,
          });
          changed = true;
        } else if (
          month === currentMonth &&
          (nextAccruals[idx].amount !== amount ||
            nextAccruals[idx].baseRate !== Number(s.rate) ||
            nextAccruals[idx].workingDays !== wd ||
            nextAccruals[idx].absentDays !== cappedAbsent)
        ) {
          nextAccruals[idx] = {
            ...nextAccruals[idx],
            baseRate: Number(s.rate) || 0,
            workingDays: wd,
            absentDays: cappedAbsent,
            amount,
          };
          changed = true;
        }
      }
    });

  return changed ? { ...data, salaryAccruals: nextAccruals } : data;
}

export function getAllRoles(data: AppData): string[] {
  const set = new Set<string>([
    ...DEFAULT_ROLES,
    ...(data.settings.customRoles || []),
    ...Object.keys(data.settings.roleTemplates || {}),
    ...data.staff.map((s) => s.role).filter(Boolean),
  ]);
  return Array.from(set);
}

export function staffAccount(data: AppData, s: Staff): StaffAccountSummary {
  const accruals = (data.salaryAccruals || []).filter((x) => x.staffId === s.id);
  const earned = accruals.reduce((a, x) => a + (Number(x.amount) || 0), 0);
  const absenceDeduction = accruals.reduce(
    (a, x) => a + Math.max(0, (Number(x.baseRate) || 0) - (Number(x.amount) || 0)),
    0
  );
  const absent = accruals.reduce((a, x) => a + (Number(x.absentDays) || 0), 0);
  const entries = data.payroll.filter((p) => p.staffId === s.id);
  const sum = (kinds: string[]) =>
    entries.filter((p) => kinds.includes(p.kind)).reduce((a, p) => a + (Number(p.amount) || 0), 0);

  const salaryEarnedEntries = sum(['Salary earned']);
  const bonus = sum(['Bonus']);
  const reimbursements = sum(['Reimbursement']);
  const deductions = sum(['Deduction']);
  const payments = sum(['Salary', 'Advance', 'Custom payment', 'Payment']);
  const feesCollected = data.fees
    .filter((f) => f.collectorStaffId === s.id)
    .reduce((a, f) => a + (Number(f.amount) || 0), 0);
  const collectionsDeposited = sum(['Collection deposit', 'Remittance']);
  const salaryBalance =
    earned + salaryEarnedEntries + bonus + reimbursements - deductions - payments;
  const collectionHeld = Math.max(0, feesCollected - collectionsDeposited);
  const netBalance = salaryBalance - collectionHeld;

  return {
    earned,
    absent,
    absenceDeduction,
    salaryEarnedEntries,
    bonus,
    reimbursements,
    deductions,
    payments,
    feesCollected,
    collectionsDeposited,
    collectionHeld,
    salaryBalance,
    netBalance,
    balance: netBalance,
  };
}

export function staffBalanceLabel(n: number): string {
  if (n === 0) return 'Settled';
  return n < 0 ? 'Staff owes business' : 'Business owes staff';
}

export function feeStatus(data: AppData, studentId: string, month: string): FeeStatusSummary {
  const s = data.students.find((x) => x.id === studentId);
  const due = s ? Number(s.fee) || 0 : 0;
  const entries = data.fees.filter((x) => x.studentId === studentId && x.month === month);
  const paid = entries.reduce((a, x) => a + (Number(x.amount) || 0), 0);
  const balance = Math.max(0, due - paid);
  const overpaid = Math.max(0, paid - due);
  return {
    due,
    paid,
    balance,
    overpaid,
    status:
      balance === 0 && due > 0
        ? 'Paid'
        : balance === 0 && due === 0
        ? 'Paid'
        : paid > 0
        ? 'Partial'
        : 'Unpaid',
    entries,
  };
}

export function totalFees(data: AppData, month: string) {
  return data.students
    .filter((s) => s.active)
    .reduce(
      (a, s) => {
        const f = feeStatus(data, s.id, month);
        return { due: a.due + f.due, paid: a.paid + f.paid, balance: a.balance + f.balance };
      },
      { due: 0, paid: 0, balance: 0 }
    );
}

export function getStudentMonths(data: AppData, studentId: string, referenceMonth: string): string[] {
  const student = data.students.find((x) => x.id === studentId);
  const months = new Set<string>([referenceMonth, getCurrentMonth()]);
  if (student?.startMonth && /^\d{4}-\d{2}$/.test(student.startMonth)) {
    const dist = monthDistance(student.startMonth, getCurrentMonth());
    const [sy, sm] = student.startMonth.split('-').map(Number);
    for (let i = 0; i < Math.min(dist, 36); i++) {
      const d = new Date(sy, sm - 1 + i, 1);
      months.add(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
    }
  }
  data.fees.filter((f) => f.studentId === studentId).forEach((f) => months.add(f.month));
  return Array.from(months).sort((a, b) => b.localeCompare(a));
}

export interface FamilyGroupSummary {
  key: string;
  label: string;
  parent: string;
  phone: string;
  students: Student[];
  due: number;
  paid: number;
  balance: number;
}

export function getFamilyGroups(data: AppData, month: string): FamilyGroupSummary[] {
  const active = data.students.filter((s) => s.active);
  const buckets = new Map<string, FamilyGroupSummary>();

  active.forEach((s) => {
    const explicit = (s.familyGroup || '').trim();
    const fallbackParent = (s.parent || '').trim();
    const label = explicit || (fallbackParent ? `${fallbackParent} Family` : '');
    if (!label) return;
    const key = explicit ? `grp:${explicit.toLowerCase()}` : `par:${fallbackParent.toLowerCase()}`;
    const existing = buckets.get(key);
    const fs = feeStatus(data, s.id, month);
    if (existing) {
      existing.students.push(s);
      existing.due += fs.due;
      existing.paid += fs.paid;
      existing.balance += fs.balance;
      if (!existing.phone && s.phone) existing.phone = s.phone;
    } else {
      buckets.set(key, {
        key,
        label,
        parent: s.parent || explicit,
        phone: s.phone || '',
        students: [s],
        due: fs.due,
        paid: fs.paid,
        balance: fs.balance,
      });
    }
  });

  // Include explicit family groups always, and parent-based groups with >= 2 siblings
  return Array.from(buckets.values()).filter(
    (g) => g.key.startsWith('grp:') || g.students.length >= 2
  );
}

export function getExistingFamilyNames(data: AppData): string[] {
  const names = new Set<string>();
  data.students.forEach((s) => {
    if (s.familyGroup?.trim()) names.add(s.familyGroup.trim());
  });
  return Array.from(names).sort();
}

export function vehicleLogs(data: AppData, vId: string): VehicleLog[] {
  return data.logs.filter((l) => l.vehicleId === vId);
}

export function fuelEconomySegments(data: AppData, vId: string): { date: string; kmPerL: number }[] {
  const allRefuels = vehicleLogs(data, vId).filter((l) => l.type === 'Refuelling' && Number(l.odo) > 0);
  const fullFills = allRefuels
    .filter((l) => l.fullTank)
    .sort((a, b) => Number(a.odo) - Number(b.odo));
  const segments: { date: string; kmPerL: number }[] = [];
  for (let i = 1; i < fullFills.length; i++) {
    const prev = fullFills[i - 1];
    const curr = fullFills[i];
    const dist = Number(curr.odo) - Number(prev.odo);
    const litres = allRefuels
      .filter((l) => Number(l.odo) > Number(prev.odo) && Number(l.odo) <= Number(curr.odo))
      .reduce((a, l) => a + (Number(l.litres) || 0), 0);
    if (dist > 0 && litres > 0) {
      segments.push({ date: curr.date, kmPerL: dist / litres });
    }
  }
  return segments;
}

export function fuelEconomy(data: AppData, vId: string): number | null {
  const segs = fuelEconomySegments(data, vId);
  if (!segs.length) return null;
  return segs[segs.length - 1].kmPerL;
}

export interface VehiclePnL {
  vehicle: Vehicle;
  month: string;
  tripIncome: number;
  vanFeesCollected: number;
  totalRevenue: number;
  fuelCost: number;
  serviceCost: number;
  otherExpense: number;
  totalCost: number;
  netProfit: number;
  distanceKm: number;
  costPerKm: number | null;
  avgFuelPrice: number | null;
  fuelEconomyAvg: number | null;
  latestFuelEconomy: number | null;
  mileageDropAlert: boolean;
}

export function computeVehiclePnL(data: AppData, vehicle: Vehicle, month: string): VehiclePnL {
  const mLogs = vehicleLogs(data, vehicle.id).filter((l) => (l.date || '').slice(0, 7) === month);
  const tripIncome = mLogs
    .filter((l) => ['Income', 'Route'].includes(l.type))
    .reduce((a, l) => a + (Number(l.amount) || 0), 0);

  const assignedStudentIds = new Set(
    data.students.filter((s) => s.vehicleId === vehicle.id).map((s) => s.id)
  );
  const vanFeesCollected = data.fees
    .filter((f) => f.month === month && assignedStudentIds.has(f.studentId))
    .reduce((a, f) => a + (Number(f.amount) || 0), 0);

  const fuelLogs = mLogs.filter((l) => l.type === 'Refuelling');
  const fuelCost = fuelLogs.reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const fuelLitres = fuelLogs.reduce((a, l) => a + (Number(l.litres) || 0), 0);
  const serviceCost = mLogs
    .filter((l) => l.type === 'Service')
    .reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const otherExpense = mLogs
    .filter((l) => l.type === 'Expense')
    .reduce((a, l) => a + (Number(l.amount) || 0), 0);

  const routeDist = mLogs
    .filter((l) => l.type === 'Route')
    .reduce((a, l) => a + (Number(l.distance) || 0), 0);
  const odoReadings = mLogs
    .map((l) => Number(l.odo) || 0)
    .filter((n) => n > 0)
    .sort((a, b) => a - b);
  const odoSpan = odoReadings.length >= 2 ? odoReadings[odoReadings.length - 1] - odoReadings[0] : 0;
  const distanceKm = Math.max(routeDist, odoSpan);

  const totalCost = fuelCost + serviceCost + otherExpense;
  const totalRevenue = tripIncome + vanFeesCollected;

  const segs = fuelEconomySegments(data, vehicle.id);
  const latestFuelEconomy = segs.length ? segs[segs.length - 1].kmPerL : null;
  const fuelEconomyAvg =
    segs.length >= 2
      ? segs.slice(0, -1).reduce((a, s) => a + s.kmPerL, 0) / (segs.length - 1)
      : latestFuelEconomy;
  const mileageDropAlert =
    segs.length >= 2 &&
    latestFuelEconomy !== null &&
    fuelEconomyAvg !== null &&
    latestFuelEconomy < fuelEconomyAvg * 0.85;

  return {
    vehicle,
    month,
    tripIncome,
    vanFeesCollected,
    totalRevenue,
    fuelCost,
    serviceCost,
    otherExpense,
    totalCost,
    netProfit: totalRevenue - totalCost,
    distanceKm,
    costPerKm: distanceKm > 0 && totalCost > 0 ? totalCost / distanceKm : null,
    avgFuelPrice: fuelLitres > 0 ? fuelCost / fuelLitres : null,
    fuelEconomyAvg,
    latestFuelEconomy,
    mileageDropAlert,
  };
}

export function reminderIsDue(r: VehicleReminder, v?: Vehicle): boolean {
  const today = getToday();
  return (
    !r.done &&
    ((Boolean(r.dueDate) && r.dueDate <= today) ||
      (Number(r.dueOdo) > 0 && Number(v?.odo || 0) >= Number(r.dueOdo)))
  );
}

export function cashbookBalance(data: AppData, month: string) {
  const rows = data.cashbook.filter((x) => (x.date || '').slice(0, 7) === month);
  const incoming = rows
    .filter((x) => x.direction === 'In')
    .reduce((a, x) => a + (Number(x.amount) || 0), 0);
  const outgoing = rows
    .filter((x) => x.direction === 'Out')
    .reduce((a, x) => a + (Number(x.amount) || 0), 0);
  return { incoming, outgoing, net: incoming - outgoing, count: rows.length };
}

export function upsertCashbookLink(
  cashbook: AppData['cashbook'],
  entry: {
    source: CashbookLinkSource;
    direction: 'In' | 'Out';
    date: string;
    amount: number;
    category: string;
    account: string;
    party: string;
    note: string;
  }
): AppData['cashbook'] {
  const idx = cashbook.findIndex(
    (c) =>
      c.linkedSource?.kind === entry.source.kind && c.linkedSource?.id === entry.source.id
  );
  if (idx >= 0) {
    return cashbook.map((c, i) =>
      i === idx
        ? {
            ...c,
            direction: entry.direction,
            date: entry.date,
            amount: entry.amount,
            category: entry.category,
            account: entry.account,
            party: entry.party,
            note: entry.note,
            linkedSource: entry.source,
          }
        : c
    );
  }
  return [
    ...cashbook,
    {
      id: uid(),
      direction: entry.direction,
      date: entry.date,
      amount: entry.amount,
      category: entry.category,
      account: entry.account,
      party: entry.party,
      note: entry.note,
      createdAt: new Date().toISOString(),
      linkedSource: entry.source,
    },
  ];
}

export function removeCashbookLink(
  cashbook: AppData['cashbook'],
  kind: CashbookLinkSource['kind'],
  id: string
): AppData['cashbook'] {
  return cashbook.filter((c) => !(c.linkedSource?.kind === kind && c.linkedSource?.id === id));
}

export function statusClass(s: string): string {
  if (s === 'Present' || s === 'Paid') return 'bg-green-soft text-green';
  if (s === 'On Leave' || s === 'Partial') return 'bg-gold-soft text-gold';
  if (s === 'Absent' || s === 'Unpaid') return 'bg-red-soft text-red';
  return 'bg-teal-soft text-teal';
}

export function toCsv(rows: (string | number | undefined | null)[][]): string {
  return rows
    .map((row) => row.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(','))
    .join('\r\n');
}

export function downloadFile(filename: string, mime: string, content: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function isValidBackup(x: unknown): x is Partial<AppData> {
  if (!x || typeof x !== 'object') return false;
  const obj = x as Record<string, unknown>;
  return (
    Array.isArray(obj.vehicles) &&
    Array.isArray(obj.logs) &&
    Array.isArray(obj.staff) &&
    Array.isArray(obj.students) &&
    Array.isArray(obj.fees) &&
    Array.isArray(obj.payroll) &&
    !!obj.attendance &&
    typeof obj.attendance === 'object'
  );
}

export function staffName(data: AppData, id?: string): string {
  if (!id) return '';
  return data.staff.find((s) => s.id === id)?.name || 'Unknown staff';
}

export function vehicleName(data: AppData, id?: string): string {
  if (!id) return '';
  return data.vehicles.find((v) => v.id === id)?.name || 'Unknown vehicle';
}

export function logLabel(l: VehicleLog): string {
  if (l.type === 'Route' && (l.origin || l.destination)) {
    return `${l.origin || 'Origin'} → ${l.destination || 'Destination'}`;
  }
  return l.title || l.category || l.type;
}

export function daysSince(iso?: string): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.floor((Date.now() - t) / (1000 * 60 * 60 * 24));
}
