import React, { useEffect, useMemo, useState } from 'react';
import { signOut } from 'firebase/auth';
import {
  ArrowDownRight,
  Bus,
  Camera,
  CheckCircle2,
  Clock,
  Fuel,
  GraduationCap,
  ListChecks,
  Lock,
  LogOut,
  PlusCircle,
  User,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  Attachment,
  EntryMethod,
  FuelScanSnapshot,
  PendingSubmission,
  StaffAccount,
  StudentDirectoryItem,
  VanFeeSubmissionPayload,
  VehicleDirectoryItem,
  VehicleLogSubmissionPayload,
} from '../types';
import { fmt, getCurrentMonth, getToday } from '../lib/data';
import { auth, formatTimestamp } from '../lib/firebase';
import { createStaffSubmission } from '../lib/cloudSync';
import { AttachmentManager } from './AttachmentManager';
import { Modal } from './Modal';
import { PWAInstallButton } from './PWAInstallButton';
import { ScannerModal } from './ScannerModal';
import { btnOrange, btnPrimary, btnSecondary, EmptyState, Field, inputCls, Notice, Panel, PanelHead } from './ui';

interface StaffPortalViewProps {
  account: StaffAccount;
  vehicles: VehicleDirectoryItem[];
  students: StudentDirectoryItem[];
  mySubmissions: PendingSubmission[];
  showToast: (msg: string) => void;
  onLockScreen?: () => void;
}

type StaffTab = 'submit' | 'entries' | 'account';
type ActiveForm = null | 'Refuelling' | 'Service' | 'Expense' | 'VanFee';

export function StaffPortalView({
  account,
  vehicles,
  students,
  mySubmissions,
  showToast,
  onLockScreen,
}: StaffPortalViewProps) {
  const [tab, setTab] = useState<StaffTab>('submit');
  const [activeForm, setActiveForm] = useState<ActiveForm>(null);
  const [submitting, setSubmitting] = useState(false);

  // Vehicle form state
  const activeVehicles = useMemo(() => vehicles.filter((v) => v.active), [vehicles]);
  const [vehicleId, setVehicleId] = useState(activeVehicles[0]?.id || '');
  const [date, setDate] = useState(getToday());
  const [odo, setOdo] = useState('');
  const [fuel, setFuel] = useState('Petrol');
  const [litres, setLitres] = useState('');
  const [price, setPrice] = useState('');
  const [amount, setAmount] = useState('');
  const [place, setPlace] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('General');
  const [notes, setNotes] = useState('');
  const [fullTank, setFullTank] = useState(true);
  const [paidByStaff, setPaidByStaff] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [scannerMode, setScannerMode] = useState<'odometer' | 'fuel-pump' | null>(null);
  const [fuelScanSnapshot, setFuelScanSnapshot] = useState<FuelScanSnapshot | null>(null);
  const [odoScanSnapshot, setOdoScanSnapshot] = useState<number | null>(null);

  // Van fee form state
  const activeStudents = useMemo(() => students.filter((s) => s.active), [students]);
  const [feeMode, setFeeMode] = useState<'single' | 'family'>('single');
  const [selectedStudentId, setSelectedStudentId] = useState(activeStudents[0]?.id || '');
  const [selectedFamily, setSelectedFamily] = useState('');
  const [feeMonth, setFeeMonth] = useState(getCurrentMonth());
  const [feeAmount, setFeeAmount] = useState('');
  const [feeNote, setFeeNote] = useState('');

  useEffect(() => {
    if (!vehicleId && activeVehicles[0]) setVehicleId(activeVehicles[0].id);
  }, [activeVehicles, vehicleId]);

  useEffect(() => {
    if (!selectedStudentId && activeStudents[0]) setSelectedStudentId(activeStudents[0].id);
  }, [activeStudents, selectedStudentId]);

  const familyGroups = useMemo(() => {
    const map = new Map<string, StudentDirectoryItem[]>();
    activeStudents.forEach((s) => {
      const g = (s.familyGroup || '').trim();
      if (!g) return;
      const list = map.get(g) || [];
      list.push(s);
      map.set(g, list);
    });
    return Array.from(map.entries()).map(([name, members]) => ({ name, members }));
  }, [activeStudents]);

  const resetForms = () => {
    setDate(getToday());
    setOdo('');
    setLitres('');
    setPrice('');
    setAmount('');
    setPlace('');
    setTitle('');
    setCategory('General');
    setNotes('');
    setFullTank(true);
    setPaidByStaff(false);
    setFeeAmount('');
    setFeeNote('');
    setAttachments([]);
    setFuelScanSnapshot(null);
    setOdoScanSnapshot(null);
  };

  const numClose = (a: number | undefined, b: number | undefined): boolean => {
    if (a == null && b == null) return true;
    if (a == null || b == null) return false;
    return Math.abs(a - b) < 0.02;
  };

  const getFuelEntryMethod = (
    curAmt: number,
    curLitres: number | undefined,
    curPrice: number | undefined
  ): EntryMethod => {
    if (!fuelScanSnapshot) return 'manual';
    const same =
      numClose(fuelScanSnapshot.amount, curAmt) &&
      numClose(fuelScanSnapshot.litres, curLitres) &&
      numClose(fuelScanSnapshot.price, curPrice);
    return same ? 'camera' : 'camera_edited';
  };

  const getOdoEntryMethod = (curOdo: number | undefined): EntryMethod | undefined => {
    if (curOdo == null && odoScanSnapshot == null) return undefined;
    if (odoScanSnapshot == null) return 'manual';
    return curOdo != null && Math.round(curOdo) === Math.round(odoScanSnapshot)
      ? 'camera'
      : 'camera_edited';
  };

  const openForm = (form: ActiveForm) => {
    resetForms();
    const v = activeVehicles.find((x) => x.id === vehicleId) || activeVehicles[0];
    if (v) {
      setVehicleId(v.id);
      if (v.fuel) setFuel(v.fuel);
    }
    if (form === 'VanFee') {
      const st = activeStudents.find((x) => x.id === selectedStudentId) || activeStudents[0];
      if (st) {
        setSelectedStudentId(st.id);
        const alreadyPaid = st.monthPaid?.[feeMonth] || 0;
        const remaining = Math.max(0, st.fee - alreadyPaid);
        setFeeAmount(remaining > 0 ? String(remaining) : String(st.fee));
      }
      if (!selectedFamily && familyGroups[0]) setSelectedFamily(familyGroups[0].name);
    }
    setActiveForm(form);
  };

  // Auto-calculate fuel total when litres and price are typed
  const handleLitresChange = (val: string) => {
    setLitres(val);
    const l = Number(val);
    const p = Number(price);
    if (l > 0 && p > 0) setAmount(String(Math.round(l * p)));
  };

  const handlePriceChange = (val: string) => {
    setPrice(val);
    const l = Number(litres);
    const p = Number(val);
    if (l > 0 && p > 0) setAmount(String(Math.round(l * p)));
  };

  const handleSubmitVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeForm || activeForm === 'VanFee') return;
    const v = activeVehicles.find((x) => x.id === vehicleId);
    if (!v) {
      showToast('Please select a vehicle.');
      return;
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Enter a valid amount greater than zero.');
      return;
    }
    setSubmitting(true);
    try {
      const parsedOdo = odo.trim() ? Number(odo) : undefined;
      const parsedLitres = activeForm === 'Refuelling' && litres.trim() ? Number(litres) : undefined;
      const parsedPrice = activeForm === 'Refuelling' && price.trim() ? Number(price) : undefined;
      const fuelEntryMethod =
        activeForm === 'Refuelling'
          ? getFuelEntryMethod(amt, parsedLitres, parsedPrice)
          : undefined;
      const odoEntryMethod = getOdoEntryMethod(parsedOdo);

      const payload: VehicleLogSubmissionPayload = {
        logType: activeForm,
        vehicleId: v.id,
        odo: parsedOdo,
        fuel: activeForm === 'Refuelling' ? fuel : undefined,
        litres: parsedLitres,
        price: parsedPrice,
        amount: amt,
        place: place.trim() || undefined,
        title: title.trim() || undefined,
        category: activeForm !== 'Refuelling' ? category.trim() || 'General' : undefined,
        method: paidByStaff ? 'Paid by staff' : 'Cash',
        notes: notes.trim() || undefined,
        fullTank: activeForm === 'Refuelling' ? fullTank : undefined,
        paidByStaff,
        fuelEntryMethod,
        odoEntryMethod,
        fuelScanOriginal: fuelScanSnapshot || undefined,
        odoScanOriginal: odoScanSnapshot ?? undefined,
      };
      const summaryLabel =
        activeForm === 'Refuelling'
          ? `${fuel}${litres ? ` · ${litres} L` : ''}`
          : title.trim() || `${activeForm} · ${category}`;

      await createStaffSubmission({
        account,
        kind: 'vehicle_log',
        targetId: v.id,
        targetLabel: v.name,
        summaryLabel,
        amount: amt,
        date,
        payload,
        attachments,
      });
      setActiveForm(null);
      resetForms();
      setTab('entries');
      showToast('Sent for owner approval');
    } catch {
      showToast('Could not submit entry. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitFee = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(feeAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Enter a valid fee amount greater than zero.');
      return;
    }

    setSubmitting(true);
    try {
      if (feeMode === 'family' && selectedFamily) {
        const fam = familyGroups.find((g) => g.name === selectedFamily);
        if (!fam || fam.members.length === 0) {
          showToast('Select a valid family group.');
          setSubmitting(false);
          return;
        }
        // Split combined payment sequentially by remaining balance
        let remaining = amt;
        const allocations = fam.members.map((m) => {
          const paid = m.monthPaid?.[feeMonth] || 0;
          const due = Math.max(0, m.fee - paid);
          const alloc = Math.min(remaining, due > 0 ? due : m.fee);
          remaining -= alloc;
          return { studentId: m.id, studentName: m.name, amount: alloc };
        });
        if (remaining > 0 && allocations.length > 0) {
          allocations[allocations.length - 1].amount += remaining;
        }
        const payload: VanFeeSubmissionPayload = {
          familyGroup: fam.name,
          studentIds: fam.members.map((m) => m.id),
          month: feeMonth,
          amount: amt,
          allocations: allocations.filter((a) => a.amount > 0),
          note: feeNote.trim() || `Family payment (${fam.name})`,
        };
        await createStaffSubmission({
          account,
          kind: 'van_fee',
          targetId: `fam_${fam.name.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
          targetLabel: `${fam.name} (${fam.members.length} students)`,
          summaryLabel: `Van fee · ${feeMonth}`,
          amount: amt,
          date,
          payload,
          attachments,
        });
      } else {
        const st = activeStudents.find((s) => s.id === selectedStudentId);
        if (!st) {
          showToast('Please select a student.');
          setSubmitting(false);
          return;
        }
        const payload: VanFeeSubmissionPayload = {
          studentId: st.id,
          month: feeMonth,
          amount: amt,
          note: feeNote.trim() || undefined,
        };
        await createStaffSubmission({
          account,
          kind: 'van_fee',
          targetId: st.id,
          targetLabel: st.name,
          summaryLabel: `Van fee · ${feeMonth}`,
          amount: amt,
          date,
          payload,
          attachments,
        });
      }

      setActiveForm(null);
      resetForms();
      setTab('entries');
      showToast('Fee collection sent for approval');
    } catch {
      showToast('Could not submit fee collection. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const pendingCount = mySubmissions.filter((s) => s.status === 'pending').length;

  const selectedVehicle = activeVehicles.find((v) => v.id === vehicleId);
  const selectedStudent = activeStudents.find((s) => s.id === selectedStudentId);

  return (
    <div className="min-h-screen bg-bg text-ink">
      {/* Staff Header */}
      <header className="header-gradient sticky top-0 z-20 px-[18px] pb-4 pt-[calc(14px+env(safe-area-inset-top))] text-white shadow-[0_5px_18px_rgba(16,42,67,0.17)]">
        <div className="mx-auto flex max-w-[760px] items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[13px] bg-white/15">
              <Bus className="h-[22px] w-[22px] text-white" />
            </div>
            <div>
              <h1 className="m-0 text-[15px] font-extrabold leading-tight">
                {account.displayName}
              </h1>
              <p className="m-0 mt-0.5 text-[11px] text-[#c7dce7]">
                Staff ID: <strong className="text-white">{account.staffId}</strong> · Limited Access
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {account.quickPinHash && onLockScreen && (
              <button
                type="button"
                onClick={onLockScreen}
                title="Lock screen"
                aria-label="Lock screen"
                className="grid h-[38px] w-[38px] place-items-center rounded-[12px] border border-white/25 bg-white/10 text-white hover:bg-white/20"
              >
                <Lock className="h-4 w-4" />
              </button>
            )}
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => signOut(auth).catch(() => {})}
              title="Sign out"
              aria-label="Sign out"
              className="grid h-[38px] w-[38px] place-items-center rounded-[12px] border border-white/25 bg-white/10 text-white hover:bg-white/20"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[760px] px-3.5 pb-24 pt-5 sm:px-4">
        {tab === 'submit' && (
          <div>
            <div className="mb-4">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-teal">
                Daily entries
              </span>
              <h2 className="m-0 mt-0.5 text-[22px] font-extrabold text-ink">
                Submit a new entry
              </h2>
              <p className="m-0 mt-1 text-[12px] text-muted">
                Every entry goes to the owner for approval before official totals update.
              </p>
            </div>

            {!account.canSubmitVehicle && !account.canCollectFees && (
              <Notice>
                No submission permissions are enabled for your account yet. Ask the owner to enable
                Vehicle entries or Van fee collection.
              </Notice>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {account.canSubmitVehicle && (
                <>
                  <button
                    type="button"
                    onClick={() => openForm('Refuelling')}
                    className="card-shadow flex items-center gap-3.5 rounded-[18px] bg-white p-4 text-left transition hover:ring-2 hover:ring-teal/30 active:scale-[0.99]"
                  >
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-gold-soft text-[#d97706]">
                      <Fuel className="h-6 w-6" />
                    </div>
                    <div>
                      <b className="block text-[14px] font-extrabold text-ink">Log Refuelling</b>
                      <small className="mt-0.5 block text-[11px] text-muted">
                        Scan fuel pump machine &amp; attach receipt
                      </small>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openForm('Service')}
                    className="card-shadow flex items-center gap-3.5 rounded-[18px] bg-white p-4 text-left transition hover:ring-2 hover:ring-teal/30 active:scale-[0.99]"
                  >
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-orange-soft text-[#795548]">
                      <Wrench className="h-6 w-6" />
                    </div>
                    <div>
                      <b className="block text-[14px] font-extrabold text-ink">Log Service</b>
                      <small className="mt-0.5 block text-[11px] text-muted">
                        Oil change, tyres, repair &amp; bill photo
                      </small>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openForm('Expense')}
                    className="card-shadow flex items-center gap-3.5 rounded-[18px] bg-white p-4 text-left transition hover:ring-2 hover:ring-teal/30 active:scale-[0.99]"
                  >
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-red-soft text-orange">
                      <ArrowDownRight className="h-6 w-6" />
                    </div>
                    <div>
                      <b className="block text-[14px] font-extrabold text-ink">Log Expense</b>
                      <small className="mt-0.5 block text-[11px] text-muted">
                        Toll, parking, wash or road expense
                      </small>
                    </div>
                  </button>
                </>
              )}

              {account.canCollectFees && (
                <button
                  type="button"
                  onClick={() => openForm('VanFee')}
                  className="card-shadow flex items-center gap-3.5 rounded-[18px] bg-white p-4 text-left transition hover:ring-2 hover:ring-green/30 active:scale-[0.99]"
                >
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-green-soft text-green">
                    <GraduationCap className="h-6 w-6" />
                  </div>
                  <div>
                    <b className="block text-[14px] font-extrabold text-ink">Collect Van Fee</b>
                    <small className="mt-0.5 block text-[11px] text-muted">
                      Record single student or family payment
                    </small>
                  </div>
                </button>
              )}
            </div>

            {pendingCount > 0 && (
              <button
                type="button"
                onClick={() => setTab('entries')}
                className="mt-4 flex w-full items-center justify-between rounded-[14px] border border-gold/30 bg-gold-soft px-4 py-3 text-left text-[12px] font-bold text-[#6d4f0a]"
              >
                <span className="flex items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0" />
                  {pendingCount} entry(s) waiting for owner approval
                </span>
                <span className="font-extrabold">View →</span>
              </button>
            )}
          </div>
        )}

        {tab === 'entries' && (
          <Panel>
            <PanelHead
              title={`My submitted entries (${mySubmissions.length})`}
              subtitle="Live status updates when the owner reviews your entries."
            />
            {mySubmissions.length === 0 ? (
              <EmptyState description="You haven't submitted any entries yet." />
            ) : (
              <div>
                {mySubmissions.map((sub, i) => (
                  <div
                    key={sub.id}
                    className={`py-3 ${i > 0 ? 'border-t border-[#edf1f4]' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <b className="text-[12px] font-extrabold text-ink">
                            {sub.targetLabel}
                          </b>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              sub.status === 'approved'
                                ? 'bg-green-soft text-green'
                                : sub.status === 'rejected'
                                ? 'bg-red-soft text-red'
                                : 'bg-gold-soft text-gold'
                            }`}
                          >
                            {sub.status === 'approved' ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : sub.status === 'rejected' ? (
                              <XCircle className="h-3 w-3" />
                            ) : (
                              <Clock className="h-3 w-3" />
                            )}
                            {sub.status === 'approved'
                              ? 'Approved'
                              : sub.status === 'rejected'
                              ? 'Rejected'
                              : 'Pending'}
                          </span>
                        </div>
                        <small className="mt-1 block text-[11px] text-muted">
                          {sub.summaryLabel} · {sub.date}
                          {formatTimestamp(sub.submittedAt) ? ` · Sent ${formatTimestamp(sub.submittedAt)}` : ''}
                        </small>
                        {sub.reviewNote && (
                          <p
                            className={`m-0 mt-1.5 rounded-[8px] px-2.5 py-1.5 text-[11px] font-semibold ${
                              sub.status === 'rejected'
                                ? 'bg-red-soft text-red'
                                : 'bg-[#f4f7fa] text-navy'
                            }`}
                          >
                            Owner note: {sub.reviewNote}
                          </p>
                        )}
                      </div>
                      <b className="tabular-nums shrink-0 text-[13px] font-extrabold text-ink">
                        {fmt(sub.amount)}
                      </b>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        )}

        {tab === 'account' && (
          <Panel>
            <PanelHead title="Your staff account" subtitle="Access managed by the owner." />
            <div className="space-y-2.5 text-[12px]">
              <div className="flex justify-between rounded-[12px] bg-[#f7f9fb] px-3.5 py-2.5">
                <span className="text-muted">Name</span>
                <b className="text-ink">{account.displayName}</b>
              </div>
              <div className="flex justify-between rounded-[12px] bg-[#f7f9fb] px-3.5 py-2.5">
                <span className="text-muted">Staff ID</span>
                <b className="text-navy">{account.staffId}</b>
              </div>
              <div className="flex justify-between rounded-[12px] bg-[#f7f9fb] px-3.5 py-2.5">
                <span className="text-muted">Email</span>
                <b className="text-ink">{account.email}</b>
              </div>
              <div className="flex justify-between rounded-[12px] bg-[#f7f9fb] px-3.5 py-2.5">
                <span className="text-muted">Vehicle entries</span>
                <b className={account.canSubmitVehicle ? 'text-green' : 'text-muted'}>
                  {account.canSubmitVehicle ? 'Enabled' : 'Disabled'}
                </b>
              </div>
              <div className="flex justify-between rounded-[12px] bg-[#f7f9fb] px-3.5 py-2.5">
                <span className="text-muted">Van fee collection</span>
                <b className={account.canCollectFees ? 'text-green' : 'text-muted'}>
                  {account.canCollectFees ? 'Enabled' : 'Disabled'}
                </b>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {account.quickPinHash && onLockScreen && (
                <button type="button" onClick={onLockScreen} className={btnSecondary}>
                  <Lock className="h-3.5 w-3.5" /> Lock with PIN
                </button>
              )}
              <button
                type="button"
                onClick={() => signOut(auth).catch(() => {})}
                className="inline-flex items-center gap-1.5 rounded-[12px] bg-red-soft px-4 py-2.5 text-[12px] font-bold text-red hover:brightness-95"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </div>
            <div className="mt-4">
              <PWAInstallButton variant="card" />
            </div>
          </Panel>
        )}
      </main>

      {/* Focused 3-tab bottom navigation for staff */}
      <nav
        aria-label="Staff navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-3 border-t border-line bg-white/95 px-2 pb-[calc(7px+env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md md:left-1/2 md:right-auto md:w-[min(460px,92vw)] md:-translate-x-1/2 md:rounded-t-[18px] md:border md:border-b-0 md:shadow-[0_-4px_24px_rgba(16,42,67,0.08)]"
      >
        {[
          { key: 'submit' as const, label: 'Submit', icon: <PlusCircle className="h-[18px] w-[18px]" /> },
          {
            key: 'entries' as const,
            label: pendingCount > 0 ? `My Entries (${pendingCount})` : 'My Entries',
            icon: <ListChecks className="h-[18px] w-[18px]" />,
          },
          { key: 'account' as const, label: 'Account', icon: <User className="h-[18px] w-[18px]" /> },
        ].map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`flex flex-col items-center gap-[3px] px-1 py-1 text-[10px] font-bold ${
                active ? 'text-teal' : 'text-[#8997a3] hover:text-navy'
              }`}
            >
              <span
                className={`grid h-[26px] w-[34px] place-items-center rounded-[9px] ${
                  active ? 'bg-teal-soft' : ''
                }`}
              >
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Vehicle Submission Modal */}
      <Modal
        open={activeForm === 'Refuelling' || activeForm === 'Service' || activeForm === 'Expense'}
        title={`Submit ${activeForm || ''}`}
        onClose={() => setActiveForm(null)}
      >
        <form onSubmit={handleSubmitVehicle} className="space-y-3">
          {activeForm === 'Refuelling' && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setScannerMode('fuel-pump')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-[#fff3d6] px-3 py-2.5 text-[11px] font-extrabold text-[#b45309] hover:brightness-95"
                >
                  <Camera className="h-4 w-4" /> Scan fuel pump machine
                </button>
                <button
                  type="button"
                  onClick={() => setScannerMode('odometer')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-teal-soft px-3 py-2.5 text-[11px] font-extrabold text-teal hover:brightness-95"
                >
                  <Camera className="h-4 w-4" /> Scan odometer
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                {(() => {
                  const fm = getFuelEntryMethod(
                    Number(amount) || 0,
                    litres.trim() ? Number(litres) : undefined,
                    price.trim() ? Number(price) : undefined
                  );
                  return (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${
                        fm === 'camera'
                          ? 'bg-green-soft text-green'
                          : fm === 'camera_edited'
                          ? 'bg-gold-soft text-gold'
                          : 'bg-[#edf3f6] text-muted'
                      }`}
                    >
                      Pump:{' '}
                      {fm === 'camera'
                        ? 'Camera scan'
                        : fm === 'camera_edited'
                        ? 'Camera (edited)'
                        : 'Manual entry'}
                    </span>
                  );
                })()}
                {(() => {
                  const om = getOdoEntryMethod(odo.trim() ? Number(odo) : undefined);
                  if (!om) return null;
                  return (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${
                        om === 'camera'
                          ? 'bg-green-soft text-green'
                          : om === 'camera_edited'
                          ? 'bg-gold-soft text-gold'
                          : 'bg-[#edf3f6] text-muted'
                      }`}
                    >
                      Odometer:{' '}
                      {om === 'camera'
                        ? 'Camera scan'
                        : om === 'camera_edited'
                        ? 'Camera (edited)'
                        : 'Manual entry'}
                    </span>
                  );
                })()}
              </div>
            </div>
          )}

          {activeForm !== 'Refuelling' && (
            <button
              type="button"
              onClick={() => setScannerMode('odometer')}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-[12px] bg-teal-soft px-3 py-2.5 text-[11px] font-extrabold text-teal hover:brightness-95"
            >
              <Camera className="h-4 w-4" /> Scan odometer reading
            </button>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Field label="Vehicle">
              <select
                className={inputCls}
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                required
              >
                {activeVehicles.length === 0 && <option value="">No vehicles available</option>}
                {activeVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} {v.plate ? `(${v.plate})` : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input
                type="date"
                className={inputCls}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Field
              label="Odometer (km)"
              hint={selectedVehicle?.odo ? `Last: ${selectedVehicle.odo.toLocaleString('en-PK')} km` : undefined}
            >
              <input
                type="number"
                min={0}
                className={`${inputCls} tabular-nums`}
                value={odo}
                onChange={(e) => setOdo(e.target.value)}
                placeholder="Optional"
              />
            </Field>
            <Field label="Total amount (PKR)">
              <input
                type="number"
                min={1}
                step="any"
                className={`${inputCls} tabular-nums font-extrabold`}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </Field>
          </div>

          {activeForm === 'Refuelling' ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Field label="Fuel">
                  <select className={inputCls} value={fuel} onChange={(e) => setFuel(e.target.value)}>
                    {['Petrol', 'Diesel', 'CNG', 'Hi-Octane'].map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Litres (L)">
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className={`${inputCls} tabular-nums`}
                    value={litres}
                    onChange={(e) => handleLitresChange(e.target.value)}
                  />
                </Field>
                <Field label="Price / L">
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className={`${inputCls} tabular-nums`}
                    value={price}
                    onChange={(e) => handlePriceChange(e.target.value)}
                  />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-[12px] font-bold text-ink">
                <input
                  type="checkbox"
                  checked={fullTank}
                  onChange={(e) => setFullTank(e.target.checked)}
                />
                Filled full tank
              </label>
            </>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Field label="Title">
                <input
                  className={inputCls}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={activeForm === 'Service' ? 'e.g. Oil change' : 'e.g. Toll tax'}
                />
              </Field>
              <Field label="Category">
                <input
                  className={inputCls}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Maintenance / Toll / Wash"
                />
              </Field>
            </div>
          )}

          <Field label={activeForm === 'Refuelling' ? 'Petrol station' : 'Place / workshop'}>
            <input
              className={inputCls}
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              placeholder="Optional"
            />
          </Field>

          <label className="flex items-center gap-2.5 rounded-[12px] border border-orange/25 bg-orange-soft px-3 py-2.5 text-[12px] font-bold text-[#9c3a14]">
            <input
              type="checkbox"
              checked={paidByStaff}
              onChange={(e) => setPaidByStaff(e.target.checked)}
            />
            Paid from my own pocket (request reimbursement upon approval)
          </label>

          <AttachmentManager
            attachments={attachments}
            onChange={(next) => setAttachments(next.slice(0, 3))}
            label="Receipt photos (max 3)"
            hint="Snap the pump display or paper bill."
            onError={(m) => showToast(m)}
          />

          <Field label="Notes (optional)">
            <textarea
              className={`${inputCls} min-h-[60px]`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any details for the owner…"
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setActiveForm(null)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className={`${btnOrange} disabled:opacity-50`}>
              {submitting ? 'Sending…' : 'Send for approval'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Van Fee Collection Modal */}
      <Modal
        open={activeForm === 'VanFee'}
        title="Collect student van fee"
        onClose={() => setActiveForm(null)}
      >
        <form onSubmit={handleSubmitFee} className="space-y-3">
          {familyGroups.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 rounded-[12px] bg-[#edf3f6] p-1">
              <button
                type="button"
                onClick={() => setFeeMode('single')}
                className={`rounded-[9px] py-2 text-[11px] font-extrabold ${
                  feeMode === 'single' ? 'bg-white text-navy shadow-sm' : 'text-muted'
                }`}
              >
                Single student
              </button>
              <button
                type="button"
                onClick={() => setFeeMode('family')}
                className={`rounded-[9px] py-2 text-[11px] font-extrabold ${
                  feeMode === 'family' ? 'bg-white text-navy shadow-sm' : 'text-muted'
                }`}
              >
                Family group
              </button>
            </div>
          )}

          {feeMode === 'single' ? (
            <Field label="Student">
              <select
                className={inputCls}
                value={selectedStudentId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedStudentId(id);
                  const st = activeStudents.find((x) => x.id === id);
                  if (st) {
                    const paid = st.monthPaid?.[feeMonth] || 0;
                    const rem = Math.max(0, st.fee - paid);
                    setFeeAmount(rem > 0 ? String(rem) : String(st.fee));
                  }
                }}
                required
              >
                {activeStudents.length === 0 && <option value="">No active students</option>}
                {activeStudents.map((s) => {
                  const paid = s.monthPaid?.[feeMonth] || 0;
                  const rem = Math.max(0, s.fee - paid);
                  return (
                    <option key={s.id} value={s.id}>
                      {s.name} — Due {fmt(rem)} ({s.school || 'School'})
                    </option>
                  );
                })}
              </select>
            </Field>
          ) : (
            <Field label="Family group">
              <select
                className={inputCls}
                value={selectedFamily}
                onChange={(e) => {
                  const name = e.target.value;
                  setSelectedFamily(name);
                  const fam = familyGroups.find((g) => g.name === name);
                  if (fam) {
                    const totalRem = fam.members.reduce(
                      (sum, m) => sum + Math.max(0, m.fee - (m.monthPaid?.[feeMonth] || 0)),
                      0
                    );
                    setFeeAmount(String(totalRem));
                  }
                }}
                required
              >
                {familyGroups.map((g) => {
                  const totalRem = g.members.reduce(
                    (sum, m) => sum + Math.max(0, m.fee - (m.monthPaid?.[feeMonth] || 0)),
                    0
                  );
                  return (
                    <option key={g.name} value={g.name}>
                      {g.name} ({g.members.length} students) — Due {fmt(totalRem)}
                    </option>
                  );
                })}
              </select>
            </Field>
          )}

          {feeMode === 'single' && selectedStudent && (
            <div className="rounded-[12px] bg-[#f4f7fa] p-3 text-[11px]">
              <div className="flex justify-between">
                <span className="text-muted">Monthly fee</span>
                <b className="tabular-nums text-ink">{fmt(selectedStudent.fee)}</b>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-muted">Already approved ({feeMonth})</span>
                <b className="tabular-nums text-green">
                  {fmt(selectedStudent.monthPaid?.[feeMonth] || 0)}
                </b>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-muted">Remaining</span>
                <b className="tabular-nums text-red">
                  {fmt(Math.max(0, selectedStudent.fee - (selectedStudent.monthPaid?.[feeMonth] || 0)))}
                </b>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Fee month">
              <input
                type="month"
                className={inputCls}
                value={feeMonth}
                onChange={(e) => setFeeMonth(e.target.value)}
                required
              />
            </Field>
            <Field label="Collection date">
              <input
                type="date"
                className={inputCls}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </Field>
          </div>

          <Field label="Amount received (PKR)">
            <input
              type="number"
              min={1}
              step="any"
              className={`${inputCls} tabular-nums text-[16px] font-extrabold`}
              value={feeAmount}
              onChange={(e) => setFeeAmount(e.target.value)}
              required
            />
          </Field>

          <AttachmentManager
            attachments={attachments}
            onChange={(next) => setAttachments(next.slice(0, 3))}
            label="Payment slip photo (optional, max 3)"
            onError={(m) => showToast(m)}
          />

          <Field label="Note (optional)">
            <input
              className={inputCls}
              value={feeNote}
              onChange={(e) => setFeeNote(e.target.value)}
              placeholder="e.g. Received cash from father"
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setActiveForm(null)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className={`${btnPrimary} disabled:opacity-50`}>
              {submitting ? 'Sending…' : 'Send for approval'}
            </button>
          </div>
        </form>
      </Modal>

      <ScannerModal
        open={scannerMode !== null}
        mode={scannerMode || 'odometer'}
        onClose={() => setScannerMode(null)}
        onApplyOdometer={(km) => {
          const rounded = Math.round(km);
          setOdo(String(rounded));
          setOdoScanSnapshot(rounded);
          showToast(`Odometer set to ${rounded.toLocaleString('en-PK')} km`);
        }}
        onApplyFuelPump={({ totalAmount, litres: l, pricePerLitre }) => {
          if (totalAmount) setAmount(totalAmount);
          if (l) setLitres(l);
          if (pricePerLitre) setPrice(pricePerLitre);
          setFuelScanSnapshot({
            amount: totalAmount ? Number(totalAmount) : undefined,
            litres: l ? Number(l) : undefined,
            price: pricePerLitre ? Number(pricePerLitre) : undefined,
          });
          showToast('Fuel pump values applied');
        }}
      />
    </div>
  );
}
