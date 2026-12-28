import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Download,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Settings2,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AppData,
  Attachment,
  AttendanceStatus,
  PayrollEntry,
  Staff,
  StaffCustomField,
} from '../types';
import {
  DEFAULT_ROLE_TEMPLATES,
  downloadFile,
  fmt,
  getAllRoles,
  getCurrentMonth,
  getToday,
  initials,
  PAYROLL_KINDS,
  removeCashbookLink,
  staffAccount,
  staffBalanceLabel,
  staffName,
  toCsv,
  uid,
  upsertCashbookLink,
  vehicleName,
} from '../lib/data';
import { buildStaffBalanceMsg } from '../lib/messaging';
import { AttachmentManager } from './AttachmentManager';
import { ConfirmModal, Modal } from './Modal';
import { MessageShareModal } from './MessageShareModal';
import { PrintPreviewModal } from './PrintPreviewModal';
import {
  btnDanger,
  btnLink,
  btnOrange,
  btnPrimary,
  btnSecondary,
  btnSoft,
  EmptyState,
  Field,
  inputCls,
  Notice,
  PageHead,
  Panel,
  PanelHead,
  StatCard,
  StatusPill,
} from './ui';

interface StaffViewProps {
  data: AppData;
  updateData: (updater: (prev: AppData) => AppData, opts?: { undoable?: boolean }) => void;
  showToast: (msg: string, withUndo?: boolean) => void;
  subView: 'overview' | 'people' | 'attendance' | 'payroll' | 'detail';
  setSubView: (s: 'overview' | 'people' | 'attendance' | 'payroll' | 'detail') => void;
  selectedStaffId: string;
  setSelectedStaffId: (id: string) => void;
}

export function StaffView({
  data,
  updateData,
  showToast,
  subView,
  setSubView,
  selectedStaffId,
  setSelectedStaffId,
}: StaffViewProps) {
  const today = getToday();
  const currentMonth = getCurrentMonth();

  const [staffFilter, setStaffFilter] = useState<'All' | 'Present' | 'On Leave' | 'Absent' | 'Archived'>('All');
  const [staffSearch, setStaffSearch] = useState('');
  const [attendanceDate, setAttendanceDate] = useState(today);

  // Modals
  const [staffModal, setStaffModal] = useState<{ open: boolean; editing: Staff | null }>({
    open: false,
    editing: null,
  });
  const [payrollModal, setPayrollModal] = useState<{
    open: boolean;
    editing: PayrollEntry | null;
    defaultStaffId?: string;
  }>({ open: false, editing: null });
  const [roleTemplateModalOpen, setRoleTemplateModalOpen] = useState(false);
  const [waStaff, setWaStaff] = useState<Staff | null>(null);
  const [printStaff, setPrintStaff] = useState<Staff | null>(null);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    message: '',
    confirmLabel: 'Confirm',
    onConfirm: () => {},
  });

  const statusForDate = (id: string, date = today): AttendanceStatus | 'Not marked' =>
    (data.attendance[date] || {})[id] || 'Not marked';

  const setAttendance = (staffId: string, status: AttendanceStatus, date = attendanceDate) => {
    updateData((prev) => ({
      ...prev,
      attendance: {
        ...prev.attendance,
        [date]: {
          ...(prev.attendance[date] || {}),
          [staffId]: status,
        },
      },
    }));
  };

  const markAllPresent = () => {
    updateData((prev) => {
      const nextDay = { ...(prev.attendance[attendanceDate] || {}) };
      prev.staff
        .filter((s) => s.active)
        .forEach((s) => {
          nextDay[s.id] = 'Present';
        });
      return {
        ...prev,
        attendance: { ...prev.attendance, [attendanceDate]: nextDay },
      };
    });
    showToast('All active staff marked present');
  };

  const openStaffDetail = (id: string) => {
    setSelectedStaffId(id);
    setSubView('detail');
  };

  const exportPayrollCsv = () => {
    const rows = [
      ['Date', 'Staff', 'Entry type', 'Amount PKR', 'Notes'],
      ...data.payroll
        .slice()
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
        .map((p) => [p.date, staffName(data, p.staffId), p.kind, p.amount, p.note]),
    ];
    downloadFile(`payroll-${today}.csv`, 'text/csv', toCsv(rows));
    showToast('Payroll CSV exported');
  };

  const requestArchiveStaff = (s: Staff) => {
    setConfirmState({
      open: true,
      title: 'Archive staff member',
      message: `Archive ${s.name}? Existing history and payments are retained.`,
      confirmLabel: 'Archive',
      onConfirm: () => {
        updateData((prev) => ({
          ...prev,
          staff: prev.staff.map((x) => (x.id === s.id ? { ...x, active: false } : x)),
        }));
        setConfirmState((st) => ({ ...st, open: false }));
        showToast('Staff member archived; history retained');
      },
    });
  };

  const requestPermanentDeleteStaff = (s: Staff) => {
    if (s.active) {
      showToast('Archive this staff member before permanently deleting.');
      return;
    }
    const linkedPayroll = data.payroll.filter((x) => x.staffId === s.id).length;
    const linkedFees = data.fees.filter((x) => x.collectorStaffId === s.id).length;
    const linkedLogs = data.logs.filter(
      (x) => x.driver === s.id || x.paidToStaffId === s.id || x.paidByStaffId === s.id
    ).length;

    setConfirmState({
      open: true,
      title: `Permanently delete ${s.name}?`,
      message: `This cannot be undone.\n\nLinked records: ${linkedPayroll} payroll entries, ${linkedFees} fee collections, ${linkedLogs} vehicle records. All linked staff references will be removed.`,
      confirmLabel: 'Delete permanently',
      onConfirm: () => {
        updateData(
          (prev) => {
            const removedPayrollIds = new Set(
              prev.payroll.filter((x) => x.staffId === s.id).map((x) => x.id)
            );
            const nextAttendance: AppData['attendance'] = {};
            Object.entries(prev.attendance || {}).forEach(([date, day]) => {
              if (!day) return;
              const copy = { ...day };
              delete copy[s.id];
              nextAttendance[date] = copy;
            });
            return {
              ...prev,
              staff: prev.staff.filter((x) => x.id !== s.id),
              payroll: prev.payroll.filter((x) => x.staffId !== s.id),
              salaryAccruals: prev.salaryAccruals.filter((x) => x.staffId !== s.id),
              cashbook: prev.cashbook.filter(
                (c) => !(c.linkedSource?.kind === 'payroll' && removedPayrollIds.has(c.linkedSource.id))
              ),
              fees: prev.fees.map((f) =>
                f.collectorStaffId === s.id ? { ...f, collectorStaffId: '' } : f
              ),
              attendance: nextAttendance,
              logs: prev.logs.map((l) => {
                const next = { ...l };
                if (next.driver === s.id) next.driver = '';
                if (next.paidToStaffId === s.id) {
                  delete next.paidToStaffId;
                  delete next.paidToStaffAmount;
                }
                if (next.paidByStaffId === s.id) {
                  delete next.paidByStaffId;
                  delete next.paidByStaffAmount;
                }
                return next;
              }),
            };
          },
          { undoable: true }
        );
        setConfirmState((st) => ({ ...st, open: false }));
        setSelectedStaffId('');
        setSubView('people');
        showToast('Staff profile deleted', true);
      },
    });
  };

  // --- Sub-views ---
  const renderOverview = () => {
    const active = data.staff.filter((s) => s.active);
    const present = active.filter((s) => statusForDate(s.id, today) === 'Present').length;
    const totalRemaining = active.reduce((sum, s) => sum + staffAccount(data, s).netBalance, 0);
    const advThisMonth = data.payroll
      .filter((p) => p.kind === 'Advance' && (p.date || '').slice(0, 7) === currentMonth)
      .reduce((sum, p) => sum + p.amount, 0);

    return (
      <div>
        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <StatCard
            label="Present today"
            value={`${present}/${active.length}`}
            sub={today}
            icon="✓"
            iconBg="bg-green-soft text-green"
          />
          <StatCard
            label="Staff balance remaining"
            value={fmt(totalRemaining)}
            sub="All-time net position"
            icon={<Wallet className="h-4 w-4" />}
            iconBg="bg-orange-soft text-orange"
          />
          <StatCard
            label="Advances this month"
            value={fmt(advThisMonth)}
            sub="Recorded advances"
            icon={<ArrowUpRight className="h-4 w-4" />}
            iconBg="bg-gold-soft text-gold"
          />
          <StatCard
            label="Team members"
            value={active.length}
            sub="Active profiles"
            icon={<Users className="h-4 w-4" />}
            iconBg="bg-teal-soft text-teal"
          />
        </div>

        <Panel>
          <PanelHead
            title="Staff remaining balances · all time"
            subtitle="Running balance: salary due less payments, adjusted separately for un-deposited fees collected."
            action={
              <button type="button" onClick={() => setSubView('people')} className={btnLink}>
                Staff list →
              </button>
            }
          />
          {active.length === 0 ? (
            <EmptyState description="No active staff." />
          ) : (
            <div>
              {active.map((s, i) => {
                const a = staffAccount(data, s);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => openStaffDetail(s.id)}
                    className={`flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-[#fafcfd] ${
                      i > 0 ? 'border-t border-[#edf1f4]' : ''
                    }`}
                  >
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-orange-soft text-[12px] font-extrabold text-orange">
                      {initials(s.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <b className="block truncate text-[12px] font-extrabold text-ink">{s.name}</b>
                      <small className="mt-1 block text-[10px] text-muted">
                        {s.role || 'Staff'} · {a.absent} absent day(s)
                      </small>
                    </div>
                    <div className="shrink-0 text-right">
                      <b
                        className={`tabular-nums block text-[13px] font-extrabold ${
                          a.netBalance < 0 ? 'text-red' : 'text-green'
                        }`}
                      >
                        {fmt(Math.abs(a.netBalance))}
                      </b>
                      <small className="block text-[10px] text-muted">
                        {staffBalanceLabel(a.netBalance)}
                      </small>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHead
            title="Today's attendance"
            subtitle="Showing remaining balance for each active staff member."
            action={
              <button type="button" onClick={() => setSubView('attendance')} className={btnLink}>
                Manage →
              </button>
            }
          />
          {active.length === 0 ? (
            <EmptyState description="No active staff." />
          ) : (
            <div>
              {active.map((s, i) => {
                const a = staffAccount(data, s);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => openStaffDetail(s.id)}
                    className={`flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-[#fafcfd] ${
                      i > 0 ? 'border-t border-[#edf1f4]' : ''
                    }`}
                  >
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-orange-soft text-[12px] font-extrabold text-orange">
                      {initials(s.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <b className="block truncate text-[12px] font-extrabold text-ink">{s.name}</b>
                      <small className="mt-1 block text-[10px] text-muted">
                        {s.role || 'Staff'} · Balance:{' '}
                        <span
                          className={`tabular-nums font-bold ${
                            a.netBalance < 0 ? 'text-red' : 'text-green'
                          }`}
                        >
                          {fmt(Math.abs(a.netBalance))}
                        </span>{' '}
                        ({staffBalanceLabel(a.netBalance)})
                      </small>
                    </div>
                    <StatusPill status={statusForDate(s.id, today)} />
                  </button>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHead
            title="Account breakdown"
            subtitle="All-time running account, from each staff member's salary start month."
          />
          {active.length === 0 ? (
            <EmptyState description="No staff records." />
          ) : (
            <div>
              {active.map((s, i) => {
                const a = staffAccount(data, s);
                return (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between gap-3 py-3 ${
                      i > 0 ? 'border-t border-[#edf1f4]' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <b className="block truncate text-[12px] font-extrabold text-ink">{s.name}</b>
                      <small className="mt-1 block text-[10px] text-muted">
                        Salary earned {fmt(a.earned + a.salaryEarnedEntries + a.bonus + a.reimbursements)} · Payments / deductions {fmt(a.payments + a.deductions)}
                      </small>
                      <small className="block text-[10px] text-muted">
                        Fees collected {fmt(a.feesCollected)} · Deposited {fmt(a.collectionsDeposited)} · Held {fmt(a.collectionHeld)}
                      </small>
                    </div>
                    <div className="shrink-0 text-right">
                      <b className="tabular-nums block text-[12px] font-extrabold text-ink">
                        {fmt(Math.abs(a.netBalance))}
                      </b>
                      <small className="block text-[10px] text-muted">
                        {staffBalanceLabel(a.netBalance)}
                      </small>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Notice>
          <strong>Accounting rule:</strong> Salary payable and un-deposited fee collections are
          tracked separately. The remaining balance offsets fee money still held by staff against
          salary due. Record <strong>Collection deposit</strong> when the staff member hands
          collected fees to the business.
        </Notice>
      </div>
    );
  };

  const renderPeople = () => {
    const filtered = data.staff.filter((s) => {
      const statusOk =
        staffFilter === 'All' ||
        (s.active ? statusForDate(s.id, today) : 'Archived') === staffFilter;
      const customText = (s.customFields || [])
        .map((cf) => `${cf.label} ${cf.value}`)
        .join(' ');
      const q = staffSearch.toLowerCase();
      return statusOk && `${s.name} ${s.phone} ${s.role} ${customText}`.toLowerCase().includes(q);
    });

    return (
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={staffSearch}
            onChange={(e) => setStaffSearch(e.target.value)}
            placeholder="Search staff name, phone, role or custom field…"
            className="min-w-[160px] flex-1 rounded-[12px] border border-line bg-white px-3 py-2.5 text-[12px] text-ink"
          />
          <select
            value={staffFilter}
            onChange={(e) =>
              setStaffFilter(
                e.target.value as 'All' | 'Present' | 'On Leave' | 'Absent' | 'Archived'
              )
            }
            className="min-w-[125px] rounded-[11px] border border-line bg-white px-3 py-2.5 text-[12px] text-ink"
          >
            {['All', 'Present', 'On Leave', 'Absent', 'Archived'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setRoleTemplateModalOpen(true)}
            className={btnSoft}
          >
            <Settings2 className="h-3.5 w-3.5" /> Role fields
          </button>
        </div>

        <Panel>
          {filtered.length === 0 ? (
            <EmptyState description="No matching staff." />
          ) : (
            <div>
              {filtered.map((s, i) => {
                const a = staffAccount(data, s);
                const cfPreview = (s.customFields || []).filter((f) => f.value.trim()).slice(0, 2);
                return (
                  <div
                    key={s.id}
                    className={`grid grid-cols-[42px_minmax(0,1fr)] gap-x-3 gap-y-2 py-3.5 sm:grid-cols-[42px_minmax(0,1fr)_minmax(155px,auto)] sm:items-center ${
                      i > 0 ? 'border-t border-[#edf1f4]' : ''
                    }`}
                  >
                    <div className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[13px] bg-orange-soft text-[12px] font-extrabold text-orange">
                      {initials(s.name)}
                    </div>
                    <button
                      type="button"
                      onClick={() => openStaffDetail(s.id)}
                      className="min-w-0 text-left"
                    >
                      <b className="block break-words text-[13px] font-extrabold text-ink">
                        {s.name}
                      </b>
                      <small className="mt-1 block text-[11px] leading-snug text-muted">
                        {s.phone || 'No phone'} · {s.role || 'Staff'} ·{' '}
                        {s.active ? 'Active' : 'Archived'}
                      </small>
                      {cfPreview.length > 0 && (
                        <small className="mt-0.5 block text-[10px] text-teal">
                          {cfPreview.map((cf) => `${cf.label}: ${cf.value}`).join(' · ')}
                        </small>
                      )}
                    </button>
                    <div className="col-start-2 text-left sm:col-start-auto sm:text-right">
                      <b
                        className={`tabular-nums block text-[13px] font-extrabold ${
                          a.netBalance < 0 ? 'text-red' : 'text-green'
                        }`}
                      >
                        {fmt(Math.abs(a.netBalance))}
                      </b>
                      <small className="mt-0.5 block text-[10px] leading-snug text-muted">
                        {staffBalanceLabel(a.netBalance)}
                        <br />
                        Salary {fmt(a.salaryBalance)} · Fees held {fmt(a.collectionHeld)}
                      </small>
                    </div>
                    <div className="col-start-2 flex flex-wrap justify-start gap-1.5 sm:col-span-2 sm:col-start-2 sm:justify-end">
                      <button
                        type="button"
                        onClick={() => openStaffDetail(s.id)}
                        className="rounded-[9px] bg-[#edf3f6] px-2.5 py-1.5 text-[10px] font-bold text-navy hover:bg-[#e1eaee]"
                      >
                        Full record
                      </button>
                      <button
                        type="button"
                        onClick={() => setStaffModal({ open: true, editing: s })}
                        className="rounded-[9px] border border-line px-2.5 py-1.5 text-[10px] font-bold text-navy hover:bg-[#f4f7fa]"
                      >
                        Edit
                      </button>
                      {s.active ? (
                        <button
                          type="button"
                          onClick={() => requestArchiveStaff(s)}
                          className="rounded-[9px] bg-red-soft px-2.5 py-1.5 text-[10px] font-bold text-red hover:bg-[#f8d7dc]"
                        >
                          Archive
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              updateData((prev) => ({
                                ...prev,
                                staff: prev.staff.map((x) =>
                                  x.id === s.id ? { ...x, active: true } : x
                                ),
                              }));
                              showToast('Staff member restored');
                            }}
                            className="rounded-[9px] bg-[#edf3f6] px-2.5 py-1.5 text-[10px] font-bold text-navy"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => requestPermanentDeleteStaff(s)}
                            className="rounded-[9px] bg-red-soft px-2.5 py-1.5 text-[10px] font-bold text-red"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
        <p className="my-4 text-center text-[9px] text-[#9aa7b2]">
          Tap a staff member to open their complete history, custom role fields, and account ledger.
        </p>
      </div>
    );
  };

  const renderDetail = () => {
    const s = data.staff.find((x) => x.id === selectedStaffId);
    if (!s) {
      return (
        <Panel>
          <EmptyState
            description="Staff member not found."
            action={
              <button type="button" onClick={() => setSubView('people')} className={btnSecondary}>
                Back to staff list
              </button>
            }
          />
        </Panel>
      );
    }

    const a = staffAccount(data, s);
    const payments = data.payroll
      .filter((p) => p.staffId === s.id)
      .sort((x, y) => (y.date || '').localeCompare(x.date || ''));
    const accruals = data.salaryAccruals
      .filter((x) => x.staffId === s.id)
      .sort((x, y) => (y.month || '').localeCompare(x.month || ''));
    const attendance = Object.entries(data.attendance || {})
      .flatMap(([date, items]) => (items && items[s.id] ? [{ date, status: items[s.id] }] : []))
      .sort((x, y) => y.date.localeCompare(x.date));
    const fees = data.fees
      .filter((f) => f.collectorStaffId === s.id)
      .sort((x, y) => (y.date || '').localeCompare(x.date || ''));
    const vehicleEntries = data.logs
      .filter(
        (l) => l.driver === s.id || l.paidToStaffId === s.id || l.paidByStaffId === s.id
      )
      .sort((x, y) => (y.date || '').localeCompare(x.date || ''));

    return (
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setSubView('people')} className={btnSecondary}>
            <ArrowLeft className="h-3.5 w-3.5" /> Back to staff list
          </button>
          <button
            type="button"
            onClick={() => setWaStaff(s)}
            className="inline-flex items-center gap-1.5 rounded-[11px] bg-[#e7f5eb] px-3 py-2 text-[11px] font-extrabold text-[#1f8a4c] hover:brightness-95"
          >
            <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
          </button>
          <button
            type="button"
            onClick={() => setPrintStaff(s)}
            className={btnSoft}
          >
            <Printer className="h-3.5 w-3.5" /> Print slip
          </button>
          <button
            type="button"
            onClick={() => setStaffModal({ open: true, editing: s })}
            className={btnSoft}
          >
            <Pencil className="h-3.5 w-3.5" /> Edit profile
          </button>
          <button
            type="button"
            onClick={() =>
              setPayrollModal({ open: true, editing: null, defaultStaffId: s.id })
            }
            className={btnOrange}
          >
            <Plus className="h-3.5 w-3.5" /> Add entry
          </button>
          {s.active ? (
            <button type="button" onClick={() => requestArchiveStaff(s)} className={btnDanger}>
              Archive
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  updateData((prev) => ({
                    ...prev,
                    staff: prev.staff.map((x) => (x.id === s.id ? { ...x, active: true } : x)),
                  }));
                  showToast('Staff member restored');
                }}
                className={btnSecondary}
              >
                Restore
              </button>
              <button
                type="button"
                onClick={() => requestPermanentDeleteStaff(s)}
                className={btnDanger}
              >
                Delete
              </button>
            </>
          )}
        </div>

        <Panel>
          <div className="mb-3.5 flex items-center gap-3">
            <div className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-[15px] bg-orange-soft text-[15px] font-extrabold text-orange">
              {initials(s.name)}
            </div>
            <div className="min-w-0">
              <h3 className="m-0 text-[17px] font-extrabold text-ink">{s.name}</h3>
              <p className="m-0 mt-1 text-[11px] text-muted">
                {s.role || 'Staff'} · {s.phone || 'No phone'} · {s.active ? 'Active' : 'Archived'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Salary balance</small>
              <b className="tabular-nums mt-0.5 block text-[12px] font-extrabold text-ink">
                {fmt(a.salaryBalance)}
              </b>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Fees held</small>
              <b className="tabular-nums mt-0.5 block text-[12px] font-extrabold text-ink">
                {fmt(a.collectionHeld)}
              </b>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Remaining balance</small>
              <b
                className={`tabular-nums mt-0.5 block text-[12px] font-extrabold ${
                  a.netBalance < 0 ? 'text-red' : 'text-green'
                }`}
              >
                {fmt(Math.abs(a.netBalance))}
              </b>
              <small className="block text-[9px] text-muted">
                {staffBalanceLabel(a.netBalance)}
              </small>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Absent days</small>
              <b className="tabular-nums mt-0.5 block text-[12px] font-extrabold text-ink">
                {a.absent}
              </b>
            </div>
          </div>

          {(s.customFields || []).length > 0 && (
            <div className="mt-3.5 border-t border-[#edf1f4] pt-3">
              <div className="mb-2 flex items-center justify-between">
                <b className="text-[11px] font-extrabold text-ink">
                  Custom role fields ({s.role})
                </b>
                <button
                  type="button"
                  onClick={() => setStaffModal({ open: true, editing: s })}
                  className={btnLink}
                >
                  Edit fields
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(s.customFields || []).map((cf) => (
                  <div key={cf.id} className="rounded-[10px] bg-[#f7f9fb] px-3 py-2">
                    <small className="block text-[9px] font-bold uppercase tracking-wide text-muted">
                      {cf.label}
                    </small>
                    <b className="mt-0.5 block break-words text-[12px] font-bold text-ink">
                      {cf.value || '—'}
                    </b>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-3.5 border-t border-[#edf1f4] pt-3">
            <AttachmentManager
              attachments={s.attachments || []}
              label="Documents & ID cards"
              hint="Store CNIC front/back, driving license, or contract photos."
              onChange={(next) => {
                updateData((prev) => ({
                  ...prev,
                  staff: prev.staff.map((x) =>
                    x.id === s.id ? { ...x, attachments: next } : x
                  ),
                }));
                showToast('Staff documents updated');
              }}
              onError={(m) => showToast(m)}
            />
          </div>
        </Panel>

        <Panel>
          <PanelHead title={`All payroll and payment entries (${payments.length})`} />
          {payments.length === 0 ? (
            <EmptyState description="No payroll or payment entries recorded." />
          ) : (
            <div>
              {payments.map((p, i) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-3 py-2.5 ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <b className="block text-[11px] font-extrabold text-ink">{p.kind}</b>
                    <small className="mt-0.5 block text-[10px] text-muted">
                      {p.date || 'Date not set'} · {p.note || 'No note'}
                    </small>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="tabular-nums text-[11px] font-extrabold text-ink">
                      {['Deduction', 'Collection deposit', 'Remittance'].includes(p.kind) ? '− ' : ''}
                      {fmt(p.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPayrollModal({ open: true, editing: p })}
                      aria-label="Edit payroll entry"
                      className="grid h-7 w-7 place-items-center rounded-[8px] border border-line text-navy"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          open: true,
                          title: 'Delete payroll entry',
                          message: `Delete ${p.kind} of ${fmt(p.amount)} for ${s.name}?`,
                          confirmLabel: 'Delete',
                          onConfirm: () => {
                            updateData(
                              (prev) => ({
                                ...prev,
                                payroll: prev.payroll.filter((x) => x.id !== p.id),
                                cashbook: removeCashbookLink(prev.cashbook, 'payroll', p.id),
                              }),
                              { undoable: true }
                            );
                            setConfirmState((st) => ({ ...st, open: false }));
                            showToast('Payroll entry deleted', true);
                          },
                        })
                      }
                      aria-label="Delete payroll entry"
                      className="grid h-7 w-7 place-items-center rounded-[8px] bg-red-soft text-red"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHead title={`Salary accrual history (${accruals.length})`} />
          {accruals.length === 0 ? (
            <EmptyState description="No automatic salary accruals recorded." />
          ) : (
            <div>
              {accruals.map((x, i) => (
                <div
                  key={x.id}
                  className={`flex items-center justify-between gap-3 py-2.5 ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <div>
                    <b className="block text-[11px] font-extrabold text-ink">
                      Salary accrued · {x.month}
                    </b>
                    <small className="mt-0.5 block text-[10px] text-muted">
                      Rate {fmt(x.baseRate)} · {x.workingDays} working days · {x.absentDays} absent
                    </small>
                  </div>
                  <span className="tabular-nums text-[11px] font-extrabold text-ink">
                    {fmt(x.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHead title={`Attendance history (${attendance.length})`} />
          {attendance.length === 0 ? (
            <EmptyState description="No attendance entries recorded." />
          ) : (
            <div>
              {attendance.map((x, i) => (
                <div
                  key={x.date}
                  className={`flex items-center justify-between gap-3 py-2.5 ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <div>
                    <b className="block text-[11px] font-extrabold text-ink">{x.date}</b>
                  </div>
                  <StatusPill status={x.status} />
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHead title={`Student fees collected (${fees.length})`} />
          <Notice>
            Collected {fmt(a.feesCollected)} · Deposited {fmt(a.collectionsDeposited)} · Still held{' '}
            {fmt(a.collectionHeld)}
          </Notice>
          {fees.length === 0 ? (
            <EmptyState description="No student fee collections assigned to this staff member." />
          ) : (
            <div>
              {fees.map((f, i) => (
                <div
                  key={f.id}
                  className={`flex items-center justify-between gap-3 py-2.5 ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <div>
                    <b className="block text-[11px] font-extrabold text-ink">
                      Fee received ·{' '}
                      {data.students.find((st) => st.id === f.studentId)?.name || 'Student record'}
                    </b>
                    <small className="mt-0.5 block text-[10px] text-muted">
                      {f.date} · {f.month}
                      {f.note ? ` · ${f.note}` : ''}
                    </small>
                  </div>
                  <span className="tabular-nums text-[11px] font-extrabold text-green">
                    + {fmt(f.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHead title={`Vehicle records and staff payments (${vehicleEntries.length})`} />
          {vehicleEntries.length === 0 ? (
            <EmptyState description="No vehicle entries linked to this staff member." />
          ) : (
            <div>
              {vehicleEntries.map((l, i) => (
                <div
                  key={l.id}
                  className={`flex items-center justify-between gap-3 py-2.5 ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <div>
                    <b className="block text-[11px] font-extrabold text-ink">
                      {l.type} · {l.title || l.category || 'Vehicle entry'}
                    </b>
                    <small className="mt-0.5 block text-[10px] text-muted">
                      {l.date} · {vehicleName(data, l.vehicleId)}
                      {l.driver === s.id ? ' · Assigned driver' : ''}
                      {l.paidToStaffId === s.id ? ' · Payment received' : ''}
                      {l.paidByStaffId === s.id ? ' · Paid by staff (reimbursable)' : ''}
                    </small>
                  </div>
                  <span className="tabular-nums text-[11px] font-extrabold text-ink">
                    {l.paidToStaffId === s.id
                      ? `Paid ${fmt(l.paidToStaffAmount || 0)}`
                      : l.paidByStaffId === s.id
                      ? `Reimb. ${fmt(l.paidByStaffAmount || l.amount || 0)}`
                      : l.amount != null
                      ? fmt(l.amount)
                      : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    );
  };

  const renderAttendance = () => {
    const active = data.staff.filter((s) => s.active);
    return (
      <Panel>
        <PanelHead
          title="Attendance register"
          subtitle="Choose one status for each staff member."
          action={
            <button type="button" onClick={markAllPresent} className={btnSoft}>
              All present
            </button>
          }
        />
        <div className="mb-3 flex items-center gap-2">
          <label className="text-[10px] font-extrabold text-muted">Date</label>
          <input
            type="date"
            value={attendanceDate}
            onChange={(e) => setAttendanceDate(e.target.value || today)}
            className="max-w-[170px] rounded-[12px] border border-line bg-white px-3 py-2 text-[12px] text-ink"
          />
        </div>
        {active.map((s, i) => {
          const cur = statusForDate(s.id, attendanceDate);
          const a = staffAccount(data, s);
          return (
            <div
              key={s.id}
              className={`py-3 ${i > 0 ? 'border-t border-[#edf1f4]' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openStaffDetail(s.id)}
                  className="text-left"
                >
                  <b className="text-[12px] font-extrabold text-ink hover:underline">{s.name}</b>
                  <small className="ml-2 text-[10px] text-muted">{s.role}</small>
                </button>
                <small
                  className={`tabular-nums text-[10px] font-bold ${
                    a.netBalance < 0 ? 'text-red' : 'text-green'
                  }`}
                >
                  Balance: {fmt(Math.abs(a.netBalance))}
                </small>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {(['Present', 'On Leave', 'Absent'] as AttendanceStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setAttendance(s.id, st, attendanceDate)}
                    className={`rounded-full border px-3 py-1.5 text-[10px] font-extrabold transition-colors ${
                      cur === st
                        ? st === 'Present'
                          ? 'border-green bg-green-soft text-green'
                          : st === 'On Leave'
                          ? 'border-gold bg-gold-soft text-gold'
                          : 'border-red bg-red-soft text-red'
                        : 'border-line bg-white text-muted hover:text-ink'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </Panel>
    );
  };

  const renderPayroll = () => {
    const rows = data.payroll.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const total = rows
      .filter((p) => ['Salary', 'Custom payment', 'Advance'].includes(p.kind))
      .reduce((a, p) => a + (Number(p.amount) || 0), 0);
    const advances = rows
      .filter((p) => p.kind === 'Advance')
      .reduce((a, p) => a + (Number(p.amount) || 0), 0);
    const deductions = rows
      .filter((p) => p.kind === 'Deduction')
      .reduce((a, p) => a + (Number(p.amount) || 0), 0);

    return (
      <div>
        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <StatCard
            label="Payments logged"
            value={fmt(total)}
            sub="Cash paid to staff"
            icon="₨"
            iconBg="bg-green-soft text-green"
          />
          <StatCard
            label="Deductions"
            value={fmt(deductions)}
            sub="Recorded deductions"
            icon={<ArrowDownLeft className="h-4 w-4" />}
            iconBg="bg-orange-soft text-orange"
          />
          <StatCard
            label="Net paid"
            value={fmt(total)}
            sub="Cash paid (excludes accrual)"
            icon="₨"
            iconBg="bg-teal-soft text-teal"
          />
          <StatCard
            label="Advance entries"
            value={fmt(advances)}
            sub="Gross advances issued"
            icon={<ArrowUpRight className="h-4 w-4" />}
            iconBg="bg-gold-soft text-gold"
          />
        </div>

        <Panel>
          <PanelHead
            title="Payroll ledger"
            subtitle="Record cash payments, salary earned, bonuses, deductions and fee deposits."
            action={
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={exportPayrollCsv} className={btnSoft}>
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => setPayrollModal({ open: true, editing: null })}
                  className={btnOrange}
                >
                  <Plus className="h-3.5 w-3.5" /> Add entry
                </button>
              </div>
            }
          />
          {rows.length === 0 ? (
            <EmptyState description="No payroll entries yet." />
          ) : (
            <div>
              {rows.map((p, i) => (
                <div
                  key={p.id}
                  className={`flex flex-wrap items-center gap-3 py-3 ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-orange-soft text-[14px] font-extrabold text-orange">
                    {p.kind === 'Advance' ? '↗' : p.kind === 'Deduction' ? '↘' : '₨'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-[12px] font-extrabold text-ink">
                      {p.kind} — {staffName(data, p.staffId)}
                    </b>
                    <small className="mt-1 block text-[10px] text-muted">
                      {p.note || 'Payroll entry'} · {p.date}
                    </small>
                  </div>
                  <div className="ml-auto flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <b className="tabular-nums block text-[12px] font-extrabold text-ink">
                        {fmt(p.amount)}
                      </b>
                      <small className="block text-[10px] text-muted">
                        {p.kind === 'Advance'
                          ? 'Advance'
                          : p.kind === 'Custom payment'
                          ? 'Payment'
                          : ['Remittance', 'Collection deposit'].includes(p.kind)
                          ? 'Fee deposit'
                          : 'Payroll'}
                      </small>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPayrollModal({ open: true, editing: p })}
                      aria-label="Edit payroll entry"
                      className="grid h-8 w-8 place-items-center rounded-[9px] border border-line text-navy"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          open: true,
                          title: 'Delete payroll entry',
                          message: `Delete ${p.kind} of ${fmt(p.amount)} for ${staffName(data, p.staffId)}?`,
                          confirmLabel: 'Delete',
                          onConfirm: () => {
                            updateData(
                              (prev) => ({
                                ...prev,
                                payroll: prev.payroll.filter((x) => x.id !== p.id),
                                cashbook: removeCashbookLink(prev.cashbook, 'payroll', p.id),
                              }),
                              { undoable: true }
                            );
                            setConfirmState((st) => ({ ...st, open: false }));
                            showToast('Payroll entry deleted', true);
                          },
                        })
                      }
                      aria-label="Delete payroll entry"
                      className="grid h-8 w-8 place-items-center rounded-[9px] bg-red-soft text-red"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    );
  };

  return (
    <div>
      <PageHead
        eyebrow="Team management"
        title="Staff"
        subtitle="Profiles, custom role fields, daily attendance, advances and remaining balances."
        action={
          subView === 'detail' ? null : (
            <button
              type="button"
              onClick={() => setStaffModal({ open: true, editing: null })}
              className={`${btnOrange} w-full sm:w-auto`}
            >
              <Plus className="h-3.5 w-3.5" /> Add staff
            </button>
          )
        }
      />

      {subView !== 'detail' && (
        <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
          {[
            { key: 'overview', label: 'Overview' },
            { key: 'people', label: 'Staff list' },
            { key: 'attendance', label: 'Attendance' },
            { key: 'payroll', label: 'Payroll' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubView(t.key as typeof subView)}
              className={`whitespace-nowrap rounded-full border px-3 py-2 text-[10px] font-extrabold transition-colors ${
                subView === t.key
                  ? 'border-navy bg-navy text-white'
                  : 'border-line bg-white text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {subView === 'overview' && renderOverview()}
      {subView === 'people' && renderPeople()}
      {subView === 'attendance' && renderAttendance()}
      {subView === 'payroll' && renderPayroll()}
      {subView === 'detail' && renderDetail()}

      <StaffFormModal
        open={staffModal.open}
        editing={staffModal.editing}
        data={data}
        onClose={() => setStaffModal({ open: false, editing: null })}
        onOpenRoleTemplates={() => setRoleTemplateModalOpen(true)}
        onSave={(staffRecord, newCustomRole) => {
          updateData((prev) => {
            const exists = prev.staff.some((x) => x.id === staffRecord.id);
            const nextStaff = exists
              ? prev.staff.map((x) => (x.id === staffRecord.id ? staffRecord : x))
              : [...prev.staff, staffRecord];
            const prevRoles = prev.settings.customRoles || [];
            const nextCustomRoles =
              newCustomRole && !prevRoles.includes(newCustomRole)
                ? [...prevRoles, newCustomRole]
                : prevRoles;
            return {
              ...prev,
              staff: nextStaff,
              settings: { ...prev.settings, customRoles: nextCustomRoles },
            };
          });
          showToast(staffModal.editing ? 'Staff details updated' : 'Staff member added');
          setStaffModal({ open: false, editing: null });
        }}
        showToast={showToast}
      />

      <PayrollFormModal
        open={payrollModal.open}
        editing={payrollModal.editing}
        defaultStaffId={payrollModal.defaultStaffId}
        staff={data.staff}
        cashbook={data.cashbook}
        defaultAutoLink={Boolean(data.settings.autoLinkCashbook)}
        onClose={() => setPayrollModal({ open: false, editing: null })}
        onSave={(entry, syncCashbook) => {
          updateData((prev) => {
            const exists = prev.payroll.some((x) => x.id === entry.id);
            const nextPayroll = exists
              ? prev.payroll.map((x) => (x.id === entry.id ? entry : x))
              : [...prev.payroll, entry];
            const isCashIn = ['Collection deposit', 'Remittance'].includes(entry.kind);
            const isNonCash = ['Salary earned', 'Deduction'].includes(entry.kind);
            const nextCashbook =
              syncCashbook && !isNonCash
                ? upsertCashbookLink(prev.cashbook, {
                    source: { kind: 'payroll', id: entry.id },
                    direction: isCashIn ? 'In' : 'Out',
                    date: entry.date,
                    amount: entry.amount,
                    category: isCashIn ? 'Fee deposit' : 'Staff payroll',
                    account: 'Cash',
                    party: staffName(prev, entry.staffId),
                    note: `${entry.kind}${entry.note ? ` · ${entry.note}` : ''}`,
                  })
                : removeCashbookLink(prev.cashbook, 'payroll', entry.id);
            return {
              ...prev,
              payroll: nextPayroll,
              cashbook: nextCashbook,
            };
          });
          showToast(payrollModal.editing ? 'Payroll entry updated' : 'Payroll entry saved');
          setPayrollModal({ open: false, editing: null });
        }}
        showToast={showToast}
      />

      <RoleTemplatesModal
        open={roleTemplateModalOpen}
        data={data}
        onClose={() => setRoleTemplateModalOpen(false)}
        onSave={(customRoles, roleTemplates) => {
          updateData((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              customRoles,
              roleTemplates,
            },
          }));
          showToast('Role templates saved');
          setRoleTemplateModalOpen(false);
        }}
      />

      {waStaff && (
        <MessageShareModal
          title={`WhatsApp Balance Summary — ${waStaff.name}`}
          initialPhone={waStaff.phone || ''}
          initialMessage={buildStaffBalanceMsg(
            data.settings.businessName,
            waStaff,
            staffAccount(data, waStaff)
          )}
          onClose={() => setWaStaff(null)}
          onToast={(m) => showToast(m)}
        />
      )}

      {printStaff && (
        <PrintPreviewModal
          config={{ mode: 'staff-slip', staff: printStaff }}
          data={data}
          onClose={() => setPrintStaff(null)}
        />
      )}

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        onCancel={() => setConfirmState((s) => ({ ...s, open: false }))}
        onConfirm={confirmState.onConfirm}
      />
    </div>
  );
}

function StaffFormModal({
  open,
  editing,
  data,
  onClose,
  onOpenRoleTemplates,
  onSave,
  showToast,
}: {
  open: boolean;
  editing: Staff | null;
  data: AppData;
  onClose: () => void;
  onOpenRoleTemplates: () => void;
  onSave: (s: Staff, newCustomRole?: string) => void;
  showToast: (msg: string) => void;
}) {
  const currentMonth = getCurrentMonth();
  const allRoles = getAllRoles(data);
  const templates = data.settings.roleTemplates || DEFAULT_ROLE_TEMPLATES;

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('Driver');
  const [customRoleInput, setCustomRoleInput] = useState('');
  const [rate, setRate] = useState('');
  const [period, setPeriod] = useState<'Monthly' | 'Weekly' | 'Daily'>('Monthly');
  const [workingDays, setWorkingDays] = useState('26');
  const [salaryStartMonth, setSalaryStartMonth] = useState(currentMonth);
  const [active, setActive] = useState(true);
  const [customFields, setCustomFields] = useState<StaffCustomField[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setPhone(editing.phone || '');
      setRole(editing.role || 'Driver');
      setCustomRoleInput('');
      setRate(String(editing.rate ?? 0));
      setPeriod(editing.period || 'Monthly');
      setWorkingDays(String(editing.workingDays || 26));
      setSalaryStartMonth(editing.salaryStartMonth || currentMonth);
      setActive(editing.active !== false);
      setCustomFields(editing.customFields ? editing.customFields.map((c) => ({ ...c })) : []);
      setAttachments(editing.attachments || []);
    } else {
      setName('');
      setPhone('');
      setRole('Driver');
      setCustomRoleInput('');
      setRate('');
      setPeriod('Monthly');
      setWorkingDays('26');
      setSalaryStartMonth(currentMonth);
      setActive(true);
      const driverFields = templates['Driver'] || [];
      setCustomFields(driverFields.map((label) => ({ id: uid(), label, value: '' })));
      setAttachments([]);
    }
  }, [open, editing, currentMonth, templates]);

  const applyRoleTemplate = (nextRole: string) => {
    setRole(nextRole);
    const tplFields = templates[nextRole] || [];
    if (tplFields.length === 0) return;
    setCustomFields((prev) => {
      const existingLabels = new Set(prev.map((f) => f.label.toLowerCase()));
      const additions = tplFields
        .filter((l) => !existingLabels.has(l.toLowerCase()))
        .map((label) => ({ id: uid(), label, value: '' }));
      // Remove empty fields that came from another template? Keep user-filled ones!
      const kept = prev.filter((f) => f.value.trim().length > 0 || tplFields.includes(f.label));
      return [...kept, ...additions];
    });
  };

  const addCustomFieldRow = () => {
    setCustomFields((prev) => [...prev, { id: uid(), label: '', value: '' }]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Enter staff member name');
      return;
    }
    const rNum = Number(rate);
    if (!Number.isFinite(rNum) || rNum < 0) {
      showToast('Pay rate must be zero or more');
      return;
    }
    const isNewRole = role === '__custom__';
    const finalRole = isNewRole ? customRoleInput.trim() || 'Other' : role;
    const cleanedFields = customFields
      .map((cf) => ({ ...cf, label: cf.label.trim(), value: cf.value.trim() }))
      .filter((cf) => cf.label.length > 0);

    onSave(
      {
        id: editing?.id || uid(),
        name: name.trim(),
        phone: phone.trim(),
        role: finalRole,
        rate: rNum,
        period,
        workingDays: Math.max(1, Math.min(31, Number(workingDays) || 26)),
        salaryStartMonth: salaryStartMonth || currentMonth,
        active,
        customFields: cleanedFields,
        attachments,
      },
      isNewRole && customRoleInput.trim() ? customRoleInput.trim() : undefined
    );
  };

  return (
    <Modal open={open} title={editing ? 'Edit staff member' : 'Add staff member'} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Field label="Full name">
            <input
              className={inputCls}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </Field>
          <Field label="Phone number">
            <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field label="Role">
            <select
              className={inputCls}
              value={role}
              onChange={(e) => {
                if (e.target.value === '__custom__') {
                  setRole('__custom__');
                } else {
                  applyRoleTemplate(e.target.value);
                }
              }}
            >
              {allRoles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              <option value="__custom__">+ Create custom role…</option>
            </select>
          </Field>
          {role === '__custom__' ? (
            <Field label="Custom role name">
              <input
                className={inputCls}
                value={customRoleInput}
                onChange={(e) => setCustomRoleInput(e.target.value)}
                placeholder="e.g. Van Helper, Coordinator"
                required
              />
            </Field>
          ) : (
            <Field label="Pay rate (PKR)">
              <input
                className={inputCls}
                type="number"
                min={0}
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                required
              />
            </Field>
          )}
          {role === '__custom__' && (
            <Field label="Pay rate (PKR)">
              <input
                className={inputCls}
                type="number"
                min={0}
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                required
              />
            </Field>
          )}
          <Field label="Pay period">
            <select
              className={inputCls}
              value={period}
              onChange={(e) => setPeriod(e.target.value as 'Monthly' | 'Weekly' | 'Daily')}
            >
              <option>Monthly</option>
              <option>Weekly</option>
              <option>Daily</option>
            </select>
          </Field>
          <Field
            label="Working days per month"
            hint="Used to calculate monthly salary deductions for absences."
          >
            <input
              className={inputCls}
              type="number"
              min={1}
              max={31}
              value={workingDays}
              onChange={(e) => setWorkingDays(e.target.value)}
            />
          </Field>
          <Field label="Salary starts from month">
            <input
              className={inputCls}
              type="month"
              value={salaryStartMonth}
              onChange={(e) => setSalaryStartMonth(e.target.value)}
              required
            />
          </Field>
          <Field label="Active" full>
            <label className="flex items-center gap-2 text-[12px] font-semibold text-ink">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />
              Currently employed
            </label>
          </Field>
        </div>

        {/* Custom fields section */}
        <div className="mt-4 rounded-[14px] border border-line bg-[#f8fafc] p-3">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <b className="block text-[12px] font-extrabold text-ink">Custom fields for role</b>
              <small className="text-[10px] text-muted">
                Add any extra details like CNIC, License #, Shift, or Assigned Vehicle.
              </small>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={onOpenRoleTemplates}
                className="rounded-[9px] border border-line bg-white px-2.5 py-1.5 text-[10px] font-bold text-navy hover:bg-[#edf3f6]"
              >
                Role templates
              </button>
              <button
                type="button"
                onClick={addCustomFieldRow}
                className="rounded-[9px] bg-teal px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-[#0a8786]"
              >
                + Add field
              </button>
            </div>
          </div>

          {customFields.length === 0 ? (
            <p className="m-0 py-2 text-center text-[11px] text-muted">
              No custom fields yet. Click “+ Add field” to add one.
            </p>
          ) : (
            <div className="space-y-2">
              {customFields.map((cf, idx) => (
                <div key={cf.id} className="grid grid-cols-[1fr_1.2fr_34px] items-center gap-1.5">
                  <input
                    className={`${inputCls} py-2 text-[11px]`}
                    placeholder="Field name"
                    value={cf.label}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomFields((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, label: val } : row))
                      );
                    }}
                  />
                  <input
                    className={`${inputCls} py-2 text-[11px]`}
                    placeholder="Value"
                    value={cf.value}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomFields((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, value: val } : row))
                      );
                    }}
                  />
                  <button
                    type="button"
                    aria-label="Remove custom field"
                    onClick={() =>
                      setCustomFields((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="grid h-[34px] w-[34px] place-items-center rounded-[10px] bg-red-soft text-red hover:bg-[#f8d7dc]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-3">
          <AttachmentManager
            attachments={attachments}
            onChange={setAttachments}
            label="ID cards & documents"
            hint="Attach CNIC, license card, or employment documents."
            onError={(m) => showToast(m)}
          />
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btnSecondary} min-w-[100px]`}>
            Cancel
          </button>
          <button type="submit" className={`${btnPrimary} min-w-[110px]`}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PayrollFormModal({
  open,
  editing,
  defaultStaffId,
  staff,
  cashbook,
  defaultAutoLink,
  onClose,
  onSave,
  showToast,
}: {
  open: boolean;
  editing: PayrollEntry | null;
  defaultStaffId?: string;
  staff: Staff[];
  cashbook: AppData['cashbook'];
  defaultAutoLink: boolean;
  onClose: () => void;
  onSave: (entry: PayrollEntry, syncCashbook: boolean) => void;
  showToast: (msg: string) => void;
}) {
  const today = getToday();
  const activeStaff = staff.filter((s) => s.active);
  const [staffId, setStaffId] = useState('');
  const [kind, setKind] = useState<PayrollEntry['kind']>('Custom payment');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [syncCashbook, setSyncCashbook] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setStaffId(editing.staffId);
      setKind(editing.kind);
      setAmount(String(editing.amount));
      setDate(editing.date || today);
      setNote(editing.note || '');
      setSyncCashbook(
        cashbook.some(
          (c) => c.linkedSource?.kind === 'payroll' && c.linkedSource?.id === editing.id
        )
      );
    } else {
      setStaffId(defaultStaffId || activeStaff[0]?.id || staff[0]?.id || '');
      setKind('Custom payment');
      setAmount('');
      setDate(today);
      setNote('');
      setSyncCashbook(defaultAutoLink);
    }
  }, [open, editing, defaultStaffId, activeStaff, staff, today, cashbook, defaultAutoLink]);

  const isNonCash = kind === 'Salary earned' || kind === 'Deduction';
  const isCashIn = kind === 'Collection deposit' || kind === 'Remittance';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!staffId) {
      showToast('Select a staff member');
      return;
    }
    if (!amt || amt <= 0) {
      showToast('Enter a valid amount');
      return;
    }
    onSave(
      {
        id: editing?.id || uid(),
        staffId,
        kind,
        amount: amt,
        date: date || today,
        note: note.trim(),
        linkedVehicleLogId: editing?.linkedVehicleLogId,
      },
      !isNonCash && syncCashbook
    );
  };

  return (
    <Modal open={open} title={editing ? 'Edit payroll entry' : 'Add payroll entry'} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Field label="Staff member">
            <select className={inputCls} value={staffId} onChange={(e) => setStaffId(e.target.value)}>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {!s.active ? ' (Archived)' : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Entry type">
            <select
              className={inputCls}
              value={kind}
              onChange={(e) => setKind(e.target.value as PayrollEntry['kind'])}
            >
              {PAYROLL_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </Field>
          <Field label="Amount (PKR)">
            <input
              className={inputCls}
              type="number"
              min={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </Field>
          <Field label="Date">
            <input
              className={inputCls}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
          <Field label="Notes" full>
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {!isNonCash && (
            <label className="col-span-full flex cursor-pointer items-center gap-2 rounded-[10px] border border-line bg-[#f9fbfd] px-3 py-2 text-[12px] font-semibold text-ink">
              <input
                type="checkbox"
                checked={syncCashbook}
                onChange={(e) => setSyncCashbook(e.target.checked)}
              />
              Also record as Cashbook “{isCashIn ? 'In' : 'Out'}” entry (no duplicates)
            </label>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btnSecondary} min-w-[100px]`}>
            Cancel
          </button>
          <button type="submit" className={`${btnOrange} min-w-[110px]`}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RoleTemplatesModal({
  open,
  data,
  onClose,
  onSave,
}: {
  open: boolean;
  data: AppData;
  onClose: () => void;
  onSave: (customRoles: string[], roleTemplates: Record<string, string[]>) => void;
}) {
  const [roles, setRoles] = useState<string[]>([]);
  const [templates, setTemplates] = useState<Record<string, string[]>>({});
  const [selectedRole, setSelectedRole] = useState('Driver');
  const [newRoleName, setNewRoleName] = useState('');
  const [newFieldName, setNewFieldName] = useState('');

  useEffect(() => {
    if (!open) return;
    const mergedRoles = getAllRoles(data);
    setRoles(mergedRoles);
    setTemplates({
      ...DEFAULT_ROLE_TEMPLATES,
      ...(data.settings.roleTemplates || {}),
    });
    setSelectedRole(mergedRoles[0] || 'Driver');
    setNewRoleName('');
    setNewFieldName('');
  }, [open, data]);

  const currentFields = templates[selectedRole] || [];

  const handleAddRole = () => {
    const clean = newRoleName.trim();
    if (!clean) return;
    if (!roles.includes(clean)) {
      setRoles((prev) => [...prev, clean]);
    }
    setTemplates((prev) => ({
      ...prev,
      [clean]: prev[clean] || ['CNIC', 'Emergency Contact'],
    }));
    setSelectedRole(clean);
    setNewRoleName('');
  };

  const handleAddField = () => {
    const clean = newFieldName.trim();
    if (!clean) return;
    if (currentFields.includes(clean)) return;
    setTemplates((prev) => ({
      ...prev,
      [selectedRole]: [...(prev[selectedRole] || []), clean],
    }));
    setNewFieldName('');
  };

  const handleRemoveField = (fieldName: string) => {
    setTemplates((prev) => ({
      ...prev,
      [selectedRole]: (prev[selectedRole] || []).filter((f) => f !== fieldName),
    }));
  };

  return (
    <Modal open={open} title="Manage roles & custom fields" onClose={onClose}>
      <p className="mb-3 text-[11px] text-muted">
        Configure default custom fields that appear automatically whenever you add or edit a staff
        member with that role.
      </p>

      <div className="mb-3 flex gap-1.5">
        <input
          className={inputCls}
          placeholder="New custom role (e.g. Van Helper)"
          value={newRoleName}
          onChange={(e) => setNewRoleName(e.target.value)}
        />
        <button type="button" onClick={handleAddRole} className={btnPrimary}>
          Add role
        </button>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {roles.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setSelectedRole(r)}
            className={`rounded-full border px-3 py-1.5 text-[10px] font-extrabold ${
              selectedRole === r
                ? 'border-navy bg-navy text-white'
                : 'border-line bg-white text-muted hover:text-ink'
            }`}
          >
            {r}
          </button>
        ))}
      </div>

      <div className="rounded-[14px] border border-line bg-[#f8fafc] p-3">
        <b className="mb-2 block text-[12px] font-extrabold text-ink">
          Fields for “{selectedRole}”
        </b>
        <div className="mb-2.5 flex gap-1.5">
          <input
            className={inputCls}
            placeholder="Add field (e.g. License Expiry, Blood Group)"
            value={newFieldName}
            onChange={(e) => setNewFieldName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddField();
              }
            }}
          />
          <button type="button" onClick={handleAddField} className={btnSecondary}>
            Add
          </button>
        </div>
        {currentFields.length === 0 ? (
          <p className="m-0 py-2 text-[11px] text-muted">No default fields for this role.</p>
        ) : (
          <div className="space-y-1.5">
            {currentFields.map((f) => (
              <div
                key={f}
                className="flex items-center justify-between rounded-[10px] border border-line bg-white px-3 py-2"
              >
                <span className="text-[12px] font-bold text-ink">{f}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveField(f)}
                  aria-label={`Remove ${f}`}
                  className="text-red hover:opacity-75"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={`${btnSecondary} min-w-[100px]`}>
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            const customOnly = roles.filter((r) => !DEFAULT_ROLE_TEMPLATES[r]);
            onSave(customOnly, templates);
          }}
          className={`${btnPrimary} min-w-[130px]`}
        >
          Save templates
        </button>
      </div>
    </Modal>
  );
}
