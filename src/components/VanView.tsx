import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Download,
  FileText,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Printer,
  Trash2,
  Users,
} from 'lucide-react';
import { AppData, FeeEntry, Student, StudentNote } from '../types';
import {
  downloadFile,
  FamilyGroupSummary,
  feeStatus,
  fmt,
  formatMonthLabel,
  getCurrentMonth,
  getExistingFamilyNames,
  getFamilyGroups,
  getStudentMonths,
  getToday,
  initials,
  removeCashbookLink,
  staffName,
  toCsv,
  totalFees,
  uid,
  upsertCashbookLink,
  vehicleName,
} from '../lib/data';
import {
  buildFamilyReceiptMsg,
  buildFamilyReminderMsg,
  buildStudentReceiptMsg,
  buildStudentReminderMsg,
} from '../lib/messaging';
import { ConfirmModal, Modal } from './Modal';
import { MessageShareModal } from './MessageShareModal';
import { PrintPreviewConfig, PrintPreviewModal } from './PrintPreviewModal';
import {
  btnDanger,
  btnGreen,
  btnLink,
  btnSecondary,
  btnSoft,
  EmptyState,
  Field,
  inputCls,
  Notice,
  PageHead,
  Panel,
  PanelHead,
  StatusPill,
} from './ui';

interface VanViewProps {
  data: AppData;
  updateData: (updater: (prev: AppData) => AppData, opts?: { undoable?: boolean }) => void;
  showToast: (msg: string, withUndo?: boolean) => void;
  subView: 'students' | 'fees' | 'families' | 'detail';
  setSubView: (s: 'students' | 'fees' | 'families' | 'detail') => void;
  selectedStudentId: string;
  setSelectedStudentId: (id: string) => void;
  feeMonth: string;
  setFeeMonth: (m: string) => void;
}

export function VanView({
  data,
  updateData,
  showToast,
  subView,
  setSubView,
  selectedStudentId,
  setSelectedStudentId,
  feeMonth,
  setFeeMonth,
}: VanViewProps) {
  const today = getToday();
  const [studentSearch, setStudentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Archived'>('All');

  // Modals
  const [studentModal, setStudentModal] = useState<{ open: boolean; editing: Student | null }>({
    open: false,
    editing: null,
  });
  const [feeModal, setFeeModal] = useState<{
    open: boolean;
    student: Student | null;
    editing: FeeEntry | null;
  }>({ open: false, student: null, editing: null });
  const [noteModal, setNoteModal] = useState<{
    open: boolean;
    student: Student | null;
    editing: StudentNote | null;
  }>({ open: false, student: null, editing: null });
  const [familyPayModal, setFamilyPayModal] = useState<FamilyGroupSummary | null>(null);
  const [waModal, setWaModal] = useState<{
    title: string;
    phone: string;
    message: string;
  } | null>(null);
  const [printConfig, setPrintConfig] = useState<PrintPreviewConfig | null>(null);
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

  const openStudentDetail = (id: string) => {
    setSelectedStudentId(id);
    setSubView('detail');
  };

  const exportFeesCsv = () => {
    const rows = [
      ['Month', 'Student', 'Fee due', 'Paid', 'Balance', 'Credit', 'Status', 'Collected by'],
      ...data.students
        .filter((s) => s.active)
        .map((s) => {
          const f = feeStatus(data, s.id, feeMonth);
          return [
            feeMonth,
            s.name,
            f.due,
            f.paid,
            f.balance,
            f.overpaid,
            f.status,
            f.entries.map((e) => staffName(data, e.collectorStaffId) || 'Owner').join('; '),
          ];
        }),
    ];
    downloadFile(`van-fees-${feeMonth}.csv`, 'text/csv', toCsv(rows));
    showToast('Fee report CSV exported');
  };

  const exportStudentsCsv = () => {
    const rows = [
      ['Student', 'School', 'Pickup point', 'Parent', 'Phone', 'Monthly fee PKR', 'Active'],
      ...data.students.map((s) => [
        s.name,
        s.school,
        s.pickup,
        s.parent,
        s.phone,
        s.fee,
        s.active ? 'Yes' : 'No',
      ]),
    ];
    downloadFile(`student-register-${today}.csv`, 'text/csv', toCsv(rows));
    showToast('Students CSV exported');
  };

  const requestArchiveStudent = (s: Student) => {
    setConfirmState({
      open: true,
      title: 'Archive student',
      message: `Archive ${s.name}? Existing fee payments and history will be retained.`,
      confirmLabel: 'Archive',
      onConfirm: () => {
        updateData((prev) => ({
          ...prev,
          students: prev.students.map((x) => (x.id === s.id ? { ...x, active: false } : x)),
        }));
        setConfirmState((st) => ({ ...st, open: false }));
        showToast('Student archived; history retained');
      },
    });
  };

  const requestDeleteStudent = (s: Student) => {
    const feeCount = data.fees.filter((f) => f.studentId === s.id).length;
    const noteCount = (data.studentNotes || []).filter((n) => n.studentId === s.id).length;
    setConfirmState({
      open: true,
      title: `Delete ${s.name} permanently?`,
      message: `This will permanently delete ${s.name}'s profile along with ${feeCount} fee payment(s) and ${noteCount} note(s).`,
      confirmLabel: 'Delete permanently',
      onConfirm: () => {
        updateData(
          (prev) => {
            const removedFeeIds = new Set(
              prev.fees.filter((f) => f.studentId === s.id).map((f) => f.id)
            );
            return {
              ...prev,
              students: prev.students.filter((x) => x.id !== s.id),
              fees: prev.fees.filter((f) => f.studentId !== s.id),
              studentNotes: (prev.studentNotes || []).filter((n) => n.studentId !== s.id),
              cashbook: prev.cashbook.filter(
                (c) => !(c.linkedSource?.kind === 'fee' && removedFeeIds.has(c.linkedSource.id))
              ),
            };
          },
          { undoable: true }
        );
        setConfirmState((st) => ({ ...st, open: false }));
        if (selectedStudentId === s.id) {
          setSelectedStudentId('');
          setSubView('students');
        }
        showToast('Student record deleted', true);
      },
    });
  };

  const requestDeleteFeeEntry = (f: FeeEntry) => {
    const stName = data.students.find((x) => x.id === f.studentId)?.name || 'Student';
    setConfirmState({
      open: true,
      title: 'Delete fee payment entry',
      message: `Delete payment of ${fmt(f.amount)} for ${stName} (${formatMonthLabel(f.month)}, paid on ${f.date})? Balances will recalculate immediately.`,
      confirmLabel: 'Delete',
      onConfirm: () => {
        updateData(
          (prev) => ({
            ...prev,
            fees: prev.fees.filter((x) => x.id !== f.id),
            cashbook: removeCashbookLink(prev.cashbook, 'fee', f.id),
          }),
          { undoable: true }
        );
        setConfirmState((st) => ({ ...st, open: false }));
        showToast('Fee payment deleted', true);
      },
    });
  };

  const requestDeleteNote = (n: StudentNote) => {
    setConfirmState({
      open: true,
      title: 'Delete student note',
      message: `Delete note "${n.title || n.category}"?`,
      confirmLabel: 'Delete',
      onConfirm: () => {
        updateData(
          (prev) => ({
            ...prev,
            studentNotes: (prev.studentNotes || []).filter((x) => x.id !== n.id),
          }),
          { undoable: true }
        );
        setConfirmState((st) => ({ ...st, open: false }));
        showToast('Student note deleted', true);
      },
    });
  };

  const openStudentReminder = (s: Student, month = feeMonth) => {
    const fs = feeStatus(data, s.id, month);
    setWaModal({
      title: `WhatsApp Fee Reminder — ${s.name}`,
      phone: s.phone || '',
      message: buildStudentReminderMsg(data.settings.businessName, s, month, fs),
    });
  };

  const openFeeReceipt = (s: Student, entry: FeeEntry) => {
    const fs = feeStatus(data, s.id, entry.month);
    setWaModal({
      title: `WhatsApp Receipt — ${s.name}`,
      phone: s.phone || '',
      message: buildStudentReceiptMsg(data.settings.businessName, s, entry.month, entry, fs.balance),
    });
  };

  // --- Students Register List ---
  const renderStudentsList = () => {
    const list = data.students.filter((s) => {
      const statusOk =
        statusFilter === 'All' || (statusFilter === 'Active' ? s.active : !s.active);
      const q = studentSearch.toLowerCase();
      return (
        statusOk &&
        `${s.name} ${s.school} ${s.pickup} ${s.parent} ${s.phone}`.toLowerCase().includes(q)
      );
    });

    return (
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={studentSearch}
            onChange={(e) => setStudentSearch(e.target.value)}
            placeholder="Search student, school, parent or pickup point…"
            className="min-w-[160px] flex-1 rounded-[12px] border border-line bg-white px-3 py-2.5 text-[12px] text-ink"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | 'Active' | 'Archived')}
            className="min-w-[115px] rounded-[11px] border border-line bg-white px-3 py-2.5 text-[12px] text-ink"
          >
            <option value="All">All</option>
            <option value="Active">Active</option>
            <option value="Archived">Archived</option>
          </select>
          <button type="button" onClick={exportStudentsCsv} className={btnSoft}>
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        </div>

        <Panel>
          {list.length === 0 ? (
            <EmptyState description="No matching students." />
          ) : (
            <div>
              {list.map((s, i) => {
                const st = feeStatus(data, s.id, feeMonth);
                return (
                  <div
                    key={s.id}
                    className={`flex flex-wrap items-center gap-3 py-3 ${
                      i > 0 ? 'border-t border-[#edf1f4]' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openStudentDetail(s.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-green-soft text-[12px] font-extrabold text-green">
                        {initials(s.name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <b className="truncate text-[12px] font-extrabold text-ink hover:underline">
                            {s.name}
                          </b>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
                        </div>
                        <small className="mt-1 block truncate text-[10px] text-muted">
                          {s.school || 'School not set'} · {s.pickup || 'Pickup not set'}
                        </small>
                        <small className="block truncate text-[10px] text-muted">
                          Parent: {s.parent || '—'} {s.phone ? `· ${s.phone}` : ''}
                        </small>
                      </div>
                    </button>

                    <div className="ml-auto flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <b className="tabular-nums block text-[12px] font-extrabold text-ink">
                          {fmt(s.fee)}
                        </b>
                        <small className="block text-[10px] text-muted">per month</small>
                        <div className="mt-1 flex items-center justify-end gap-1">
                          <StatusPill status={s.active ? st.status : 'Absent'} />
                        </div>
                      </div>
                      <div className="flex flex-col gap-1 sm:flex-row">
                        <button
                          type="button"
                          onClick={() => setStudentModal({ open: true, editing: s })}
                          aria-label={`Edit ${s.name}`}
                          className="rounded-[9px] border border-line px-2.5 py-1.5 text-[10px] font-bold text-navy hover:bg-[#f4f7fa]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeleteStudent(s)}
                          aria-label={`Delete ${s.name}`}
                          className="rounded-[9px] bg-red-soft px-2.5 py-1.5 text-[10px] font-bold text-red hover:bg-[#f8d7dc]"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
        <p className="my-4 text-center text-[9px] text-[#9aa7b2]">
          Tap any student to open their complete record, fee history, and notes. Every entry can be edited or deleted.
        </p>
      </div>
    );
  };

  // --- Fee Collection Tab ---
  const renderFees = () => {
    const f = totalFees(data, feeMonth);
    const pct = f.due ? Math.min(100, (f.paid / f.due) * 100) : 0;
    const activeStudents = data.students.filter((s) => s.active);

    return (
      <div>
        <Panel>
          <PanelHead
            title="Monthly fee collection"
            subtitle="Balances recalculate immediately as entries are added, edited, or deleted."
            action={
              <input
                type="month"
                value={feeMonth}
                onChange={(e) => setFeeMonth(e.target.value || getCurrentMonth())}
                className="max-w-[155px] rounded-[11px] border border-line bg-white px-2.5 py-2 text-[12px] text-ink"
              />
            }
          />
          <div className="mb-2 grid grid-cols-3 gap-2">
            <div className="rounded-[12px] border border-line bg-[#f9fbfc] p-2.5">
              <div className="text-[10px] font-semibold text-muted">Total due</div>
              <strong className="tabular-nums mt-1 block text-[14px] font-extrabold text-ink sm:text-[16px]">
                {fmt(f.due)}
              </strong>
            </div>
            <div className="rounded-[12px] border border-line bg-[#f9fbfc] p-2.5">
              <div className="text-[10px] font-semibold text-muted">Collected</div>
              <strong className="tabular-nums mt-1 block text-[14px] font-extrabold text-green sm:text-[16px]">
                {fmt(f.paid)}
              </strong>
            </div>
            <div className="rounded-[12px] border border-line bg-[#f9fbfc] p-2.5">
              <div className="text-[10px] font-semibold text-muted">Outstanding</div>
              <strong className="tabular-nums mt-1 block text-[14px] font-extrabold text-red sm:text-[16px]">
                {fmt(f.balance)}
              </strong>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-[88px_1fr_48px] items-center gap-2.5">
            <span className="text-[10px] font-semibold text-muted">Collection rate</span>
            <div className="h-2 overflow-hidden rounded-full bg-[#edf1f4]">
              <div
                className="h-full rounded-full bg-teal transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <b className="tabular-nums text-right text-[11px] font-extrabold text-ink">
              {f.due ? Math.round((f.paid / f.due) * 100) : 0}%
            </b>
          </div>
        </Panel>

        <Panel>
          <PanelHead
            title={`Students · ${formatMonthLabel(feeMonth)}`}
            subtitle="Tap a student to view all records, or edit/delete any payment entry below."
            action={
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPrintConfig({ mode: 'fee-sheet', month: feeMonth })}
                  className={btnSoft}
                >
                  <Printer className="h-3.5 w-3.5" /> Print sheet
                </button>
                <button type="button" onClick={exportFeesCsv} className={btnLink}>
                  Export CSV ↓
                </button>
              </div>
            }
          />
          {activeStudents.length === 0 ? (
            <EmptyState description="No active students yet." />
          ) : (
            <div>
              {activeStudents.map((s, i) => {
                const st = feeStatus(data, s.id, feeMonth);
                return (
                  <div
                    key={s.id}
                    className={`py-3 ${i > 0 ? 'border-t border-[#edf1f4]' : ''}`}
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openStudentDetail(s.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-green-soft text-[12px] font-extrabold text-green">
                          {initials(s.name)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <b className="truncate text-[12px] font-extrabold text-ink hover:underline">
                              {s.name}
                            </b>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
                          </div>
                          <small className="mt-1 block text-[10px] text-muted">
                            Due {fmt(st.due)} · Paid {fmt(st.paid)}
                          </small>
                          <small className="block text-[10px] text-muted">
                            Balance:{' '}
                            <b className={st.balance ? 'text-red' : 'text-green'}>
                              {fmt(st.balance)}
                            </b>
                            {st.overpaid > 0 ? ` · Credit ${fmt(st.overpaid)}` : ''}
                          </small>
                        </div>
                      </button>

                      <div className="ml-auto flex shrink-0 flex-col items-end gap-1.5">
                        <StatusPill status={st.status} />
                        <div className="flex gap-1">
                          {st.balance > 0 && (
                            <button
                              type="button"
                              onClick={() => openStudentReminder(s, feeMonth)}
                              title="Send WhatsApp fee reminder"
                              aria-label="Send WhatsApp fee reminder"
                              className="grid h-7 w-7 place-items-center rounded-[9px] bg-[#e7f5eb] text-[#1f8a4c] hover:brightness-95"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setFeeModal({ open: true, student: s, editing: null })
                            }
                            className="rounded-[9px] bg-green px-3 py-1.5 text-[10px] font-bold text-white hover:bg-[#1c6b3d]"
                          >
                            Collect
                          </button>
                          <button
                            type="button"
                            onClick={() => setStudentModal({ open: true, editing: s })}
                            className="rounded-[9px] border border-line px-2 py-1.5 text-[10px] font-bold text-navy"
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Editable/deletable payment entries right under the student row */}
                    {st.entries.length > 0 && (
                      <div className="mt-2 ml-0 space-y-1.5 rounded-[12px] bg-[#f7f9fb] p-2.5 sm:ml-[52px]">
                        {st.entries.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0 flex-1">
                              <b className="tabular-nums text-green">{fmt(entry.amount)}</b>
                              <span className="ml-2 text-[10px] text-muted">
                                {entry.date}
                                {entry.collectorStaffId
                                  ? ` · by ${staffName(data, entry.collectorStaffId)}`
                                  : ' · Owner'}
                                {entry.note ? ` · ${entry.note}` : ''}
                              </span>
                            </div>
                            <div className="flex shrink-0 gap-1">
                              <button
                                type="button"
                                onClick={() => openFeeReceipt(s, entry)}
                                title="Send WhatsApp receipt"
                                aria-label="Send WhatsApp receipt"
                                className="grid h-7 w-7 place-items-center rounded-[8px] bg-[#e7f5eb] text-[#1f8a4c] hover:brightness-95"
                              >
                                <MessageCircle className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setFeeModal({ open: true, student: s, editing: entry })
                                }
                                aria-label="Edit fee payment"
                                className="grid h-7 w-7 place-items-center rounded-[8px] border border-line bg-white text-navy hover:bg-[#edf3f6]"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeleteFeeEntry(entry)}
                                aria-label="Delete fee payment"
                                className="grid h-7 w-7 place-items-center rounded-[8px] bg-red-soft text-red hover:bg-[#f8d7dc]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    );
  };

  // --- Family / Sibling Groups Tab ---
  const renderFamilies = () => {
    const groups = getFamilyGroups(data, feeMonth);
    return (
      <div>
        <Panel>
          <PanelHead
            title={`Family & sibling groups · ${formatMonthLabel(feeMonth)}`}
            subtitle="Students sharing a Family Group name (or identical parent name) are grouped automatically for combined billing and receipts."
            action={
              <input
                type="month"
                value={feeMonth}
                onChange={(e) => setFeeMonth(e.target.value || getCurrentMonth())}
                className="max-w-[155px] rounded-[11px] border border-line bg-white px-2.5 py-2 text-[12px] text-ink"
              />
            }
          />
          {groups.length === 0 ? (
            <EmptyState description="No family groups yet. Edit a student and set a Family Group name (e.g. Khan Family) to combine sibling billing." />
          ) : (
            <div className="space-y-3">
              {groups.map((g) => {
                const status = g.balance === 0 ? 'Paid' : g.paid > 0 ? 'Partial' : 'Unpaid';
                return (
                  <div
                    key={g.key}
                    className="rounded-[14px] border border-line bg-[#f9fbfd] p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-teal-soft text-teal">
                            <Users className="h-4 w-4" />
                          </span>
                          <div>
                            <h4 className="m-0 text-[13px] font-extrabold text-navy">{g.label}</h4>
                            <small className="text-[10px] text-muted">
                              {g.students.length} sibling{g.students.length === 1 ? '' : 's'}
                              {g.parent ? ` · Parent: ${g.parent}` : ''}
                              {g.phone ? ` · ${g.phone}` : ''}
                            </small>
                          </div>
                        </div>
                      </div>
                      <StatusPill status={status} />
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {g.students.map((st) => {
                        const sfs = feeStatus(data, st.id, feeMonth);
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => openStudentDetail(st.id)}
                            className="inline-flex items-center gap-1.5 rounded-[9px] border border-line bg-white px-2.5 py-1.5 text-[11px] font-bold text-ink hover:border-teal"
                          >
                            <span>{st.name}</span>
                            <span
                              className={`tabular-nums text-[10px] font-extrabold ${
                                sfs.balance > 0 ? 'text-red' : 'text-green'
                              }`}
                            >
                              {sfs.balance > 0 ? fmt(sfs.balance) : 'Paid'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-[10px] bg-white p-2.5 text-center border border-line/70">
                      <div>
                        <small className="block text-[9px] font-semibold text-muted">Due</small>
                        <b className="tabular-nums text-[12px] font-extrabold text-ink">
                          {fmt(g.due)}
                        </b>
                      </div>
                      <div>
                        <small className="block text-[9px] font-semibold text-muted">Paid</small>
                        <b className="tabular-nums text-[12px] font-extrabold text-green">
                          {fmt(g.paid)}
                        </b>
                      </div>
                      <div>
                        <small className="block text-[9px] font-semibold text-muted">Balance</small>
                        <b
                          className={`tabular-nums text-[12px] font-extrabold ${
                            g.balance > 0 ? 'text-red' : 'text-green'
                          }`}
                        >
                          {fmt(g.balance)}
                        </b>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setWaModal({
                            title: `Family Reminder — ${g.label}`,
                            phone: g.phone,
                            message: buildFamilyReminderMsg(
                              data.settings.businessName,
                              g,
                              feeMonth,
                              data
                            ),
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#e7f5eb] px-3 py-1.5 text-[11px] font-extrabold text-[#1f8a4c] hover:brightness-95"
                      >
                        <MessageCircle className="h-3.5 w-3.5" /> WhatsApp reminder
                      </button>
                      {g.balance > 0 && (
                        <button
                          type="button"
                          onClick={() => setFamilyPayModal(g)}
                          className="rounded-[9px] bg-green px-3.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#1c6b3d]"
                        >
                          Collect combined
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    );
  };

  // --- Full Student Detail Record Page ---
  const renderStudentDetail = () => {
    const s = data.students.find((x) => x.id === selectedStudentId);
    if (!s) {
      return (
        <Panel>
          <EmptyState
            description="Student not found."
            action={
              <button type="button" onClick={() => setSubView('students')} className={btnSecondary}>
                Back to students
              </button>
            }
          />
        </Panel>
      );
    }

    const months = getStudentMonths(data, s.id, feeMonth);
    const allPayments = data.fees
      .filter((f) => f.studentId === s.id)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const totalPaidAllTime = allPayments.reduce((a, f) => a + (Number(f.amount) || 0), 0);
    const totalOutstandingAllTime = months.reduce(
      (sum, m) => sum + feeStatus(data, s.id, m).balance,
      0
    );
    const currentMonthStatus = feeStatus(data, s.id, feeMonth);
    const notes = (data.studentNotes || [])
      .filter((n) => n.studentId === s.id)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    return (
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setSubView('students')} className={btnSecondary}>
            <ArrowLeft className="h-3.5 w-3.5" /> Back to students
          </button>
          <button
            type="button"
            onClick={() => setFeeModal({ open: true, student: s, editing: null })}
            className={btnGreen}
          >
            <Plus className="h-3.5 w-3.5" /> Collect fee
          </button>
          <button
            type="button"
            onClick={() => openStudentReminder(s, feeMonth)}
            className="inline-flex items-center gap-1.5 rounded-[11px] bg-[#e7f5eb] px-3 py-2 text-[11px] font-extrabold text-[#1f8a4c] hover:brightness-95"
          >
            <MessageCircle className="h-3.5 w-3.5" /> Remind
          </button>
          <button
            type="button"
            onClick={() => setPrintConfig({ mode: 'student-card', student: s, month: feeMonth })}
            className={btnSoft}
          >
            <Printer className="h-3.5 w-3.5" /> Print card
          </button>
          <button
            type="button"
            onClick={() => setNoteModal({ open: true, student: s, editing: null })}
            className={btnSoft}
          >
            <FileText className="h-3.5 w-3.5" /> Add note
          </button>
          <button
            type="button"
            onClick={() => setStudentModal({ open: true, editing: s })}
            className={btnSoft}
          >
            <Pencil className="h-3.5 w-3.5" /> Edit profile
          </button>
          {s.active ? (
            <button type="button" onClick={() => requestArchiveStudent(s)} className={btnSoft}>
              Archive
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                updateData((prev) => ({
                  ...prev,
                  students: prev.students.map((x) =>
                    x.id === s.id ? { ...x, active: true } : x
                  ),
                }));
                showToast('Student restored');
              }}
              className={btnSecondary}
            >
              Restore
            </button>
          )}
          <button type="button" onClick={() => requestDeleteStudent(s)} className={btnDanger}>
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </button>
        </div>

        {/* Profile Card */}
        <Panel>
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-[15px] bg-green-soft text-[15px] font-extrabold text-green">
                {initials(s.name)}
              </div>
              <div className="min-w-0">
                <h3 className="m-0 text-[18px] font-extrabold text-ink">{s.name}</h3>
                <p className="m-0 mt-1 text-[11px] text-muted">
                  {s.school || 'School not set'} · {s.pickup || 'Pickup not set'}
                </p>
              </div>
            </div>
            <StatusPill status={s.active ? currentMonthStatus.status : 'Absent'} />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Monthly fee</small>
              <b className="tabular-nums mt-0.5 block text-[13px] font-extrabold text-ink">
                {fmt(s.fee)}
              </b>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Total paid (all time)</small>
              <b className="tabular-nums mt-0.5 block text-[13px] font-extrabold text-green">
                {fmt(totalPaidAllTime)}
              </b>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">
                Balance ({formatMonthLabel(feeMonth)})
              </small>
              <b
                className={`tabular-nums mt-0.5 block text-[13px] font-extrabold ${
                  currentMonthStatus.balance ? 'text-red' : 'text-green'
                }`}
              >
                {fmt(currentMonthStatus.balance)}
              </b>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Total pending</small>
              <b
                className={`tabular-nums mt-0.5 block text-[13px] font-extrabold ${
                  totalOutstandingAllTime ? 'text-red' : 'text-green'
                }`}
              >
                {fmt(totalOutstandingAllTime)}
              </b>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[#edf1f4] pt-3 sm:grid-cols-3">
            <div>
              <small className="block text-[9px] font-bold uppercase text-muted">
                Parent / guardian
              </small>
              <b className="mt-0.5 block text-[12px] font-bold text-ink">{s.parent || '—'}</b>
            </div>
            <div>
              <small className="block text-[9px] font-bold uppercase text-muted">Parent phone</small>
              <b className="mt-0.5 flex items-center gap-1 text-[12px] font-bold text-ink">
                {s.phone ? (
                  <a href={`tel:${s.phone}`} className="inline-flex items-center gap-1 text-teal hover:underline">
                    <Phone className="h-3 w-3" /> {s.phone}
                  </a>
                ) : (
                  'Not provided'
                )}
              </b>
            </div>
            <div>
              <small className="block text-[9px] font-bold uppercase text-muted">
                Assigned vehicle
              </small>
              <b className="mt-0.5 block text-[12px] font-bold text-ink">
                {s.vehicleId ? vehicleName(data, s.vehicleId) : 'Not assigned'}
              </b>
              {s.familyGroup && (
                <small className="mt-1 inline-block rounded-full bg-teal-soft px-2 py-0.5 text-[10px] font-bold text-teal">
                  Family: {s.familyGroup}
                </small>
              )}
            </div>
          </div>
          {s.notes && (
            <div className="mt-3 rounded-[10px] bg-[#f7f9fb] p-2.5 text-[11px] text-ink/85">
              <small className="mb-0.5 block text-[9px] font-bold uppercase text-muted">
                Profile notes
              </small>
              {s.notes}
            </div>
          )}
        </Panel>

        {/* Month-by-Month Ledger */}
        <Panel>
          <PanelHead
            title={`Month-by-month fee record (${months.length})`}
            subtitle="Tap any month to switch active collection month."
          />
          <div>
            {months.map((m, i) => {
              const ms = feeStatus(data, s.id, m);
              return (
                <div
                  key={m}
                  className={`flex flex-wrap items-center justify-between gap-2 py-2.5 ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setFeeMonth(m)}
                    className="text-left"
                  >
                    <b className="block text-[12px] font-extrabold text-ink hover:text-teal">
                      {formatMonthLabel(m)} {m === feeMonth ? '· Selected' : ''}
                    </b>
                    <small className="text-[10px] text-muted">
                      Due {fmt(ms.due)} · Paid {fmt(ms.paid)} · Balance{' '}
                      <span className={ms.balance ? 'font-bold text-red' : 'font-bold text-green'}>
                        {fmt(ms.balance)}
                      </span>
                      {ms.overpaid > 0 ? ` · Credit ${fmt(ms.overpaid)}` : ''}
                    </small>
                  </button>
                  <div className="flex items-center gap-2">
                    <StatusPill status={ms.status} />
                    <button
                      type="button"
                      onClick={() => {
                        setFeeMonth(m);
                        setFeeModal({ open: true, student: s, editing: null });
                      }}
                      className="rounded-[8px] border border-line px-2 py-1 text-[10px] font-bold text-navy hover:bg-[#f4f7fa]"
                    >
                      + Pay
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* All Fee Payment Entries */}
        <Panel>
          <PanelHead
            title={`All fee payment entries (${allPayments.length})`}
            subtitle="Every payment entry can be edited or deleted."
            action={
              <button
                type="button"
                onClick={() => setFeeModal({ open: true, student: s, editing: null })}
                className={btnLink}
              >
                + Record payment
              </button>
            }
          />
          {allPayments.length === 0 ? (
            <EmptyState description="No fee payments recorded for this student yet." />
          ) : (
            <div>
              {allPayments.map((f, i) => (
                <div
                  key={f.id}
                  className={`flex flex-wrap items-center justify-between gap-2.5 py-2.5 ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <b className="block text-[12px] font-extrabold text-ink">
                      {formatMonthLabel(f.month)} ·{' '}
                      <span className="tabular-nums text-green">{fmt(f.amount)}</span>
                    </b>
                    <small className="mt-0.5 block text-[10px] text-muted">
                      Paid on {f.date} ·{' '}
                      {f.collectorStaffId
                        ? `Collected by ${staffName(data, f.collectorStaffId)}`
                        : 'Owner / unassigned'}
                      {f.note ? ` · ${f.note}` : ''}
                    </small>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => openFeeReceipt(s, f)}
                      className="inline-flex items-center gap-1 rounded-[9px] bg-[#e7f5eb] px-2.5 py-1.5 text-[10px] font-bold text-[#1f8a4c] hover:brightness-95"
                    >
                      <MessageCircle className="h-3 w-3" /> Receipt
                    </button>
                    <button
                      type="button"
                      onClick={() => setFeeModal({ open: true, student: s, editing: f })}
                      className="inline-flex items-center gap-1 rounded-[9px] border border-line px-2.5 py-1.5 text-[10px] font-bold text-navy hover:bg-[#f4f7fa]"
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => requestDeleteFeeEntry(f)}
                      className="inline-flex items-center gap-1 rounded-[9px] bg-red-soft px-2.5 py-1.5 text-[10px] font-bold text-red hover:bg-[#f8d7dc]"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        {/* Student Notes / Activity Records */}
        <Panel>
          <PanelHead
            title={`Student notes & records (${notes.length})`}
            subtitle="Track route updates, leave notices, fee agreements, or parent calls."
            action={
              <button
                type="button"
                onClick={() => setNoteModal({ open: true, student: s, editing: null })}
                className={btnLink}
              >
                + Add note
              </button>
            }
          />
          {notes.length === 0 ? (
            <EmptyState description="No extra notes or record entries yet." />
          ) : (
            <div>
              {notes.map((n, i) => (
                <div
                  key={n.id}
                  className={`flex flex-wrap items-start justify-between gap-2.5 py-2.5 ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <b className="block text-[12px] font-extrabold text-ink">
                      {n.title || n.category}
                    </b>
                    <small className="mt-0.5 block text-[10px] text-muted">
                      {n.date} · {n.category}
                    </small>
                    {n.note && (
                      <p className="m-0 mt-1 text-[11px] leading-relaxed text-ink/85">{n.note}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNoteModal({ open: true, student: s, editing: n })}
                      className="inline-flex items-center gap-1 rounded-[9px] border border-line px-2.5 py-1.5 text-[10px] font-bold text-navy"
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => requestDeleteNote(n)}
                      className="inline-flex items-center gap-1 rounded-[9px] bg-red-soft px-2.5 py-1.5 text-[10px] font-bold text-red"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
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
        eyebrow="School transport"
        title="Van management"
        subtitle="Student register, monthly fees, complete student records, and collection history."
        action={
          subView === 'detail' ? null : (
            <button
              type="button"
              onClick={() => setStudentModal({ open: true, editing: null })}
              className={`${btnGreen} w-full sm:w-auto`}
            >
              <Plus className="h-3.5 w-3.5" /> Add student
            </button>
          )
        }
      />

      {subView !== 'detail' && (
        <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSubView('students')}
            className={`whitespace-nowrap rounded-full border px-3 py-2 text-[10px] font-extrabold transition-colors ${
              subView === 'students'
                ? 'border-navy bg-navy text-white'
                : 'border-line bg-white text-muted hover:text-ink'
            }`}
          >
            Students
          </button>
          <button
            type="button"
            onClick={() => setSubView('fees')}
            className={`whitespace-nowrap rounded-full border px-3 py-2 text-[10px] font-extrabold transition-colors ${
              subView === 'fees'
                ? 'border-navy bg-navy text-white'
                : 'border-line bg-white text-muted hover:text-ink'
            }`}
          >
            Fee collection
          </button>
          <button
            type="button"
            onClick={() => setSubView('families')}
            className={`whitespace-nowrap rounded-full border px-3 py-2 text-[10px] font-extrabold transition-colors ${
              subView === 'families'
                ? 'border-navy bg-navy text-white'
                : 'border-line bg-white text-muted hover:text-ink'
            }`}
          >
            Families
          </button>
        </div>
      )}

      {subView === 'students' && renderStudentsList()}
      {subView === 'fees' && renderFees()}
      {subView === 'families' && renderFamilies()}
      {subView === 'detail' && renderStudentDetail()}

      <StudentFormModal
        open={studentModal.open}
        editing={studentModal.editing}
        vehicles={data.vehicles}
        existingFamilies={getExistingFamilyNames(data)}
        onClose={() => setStudentModal({ open: false, editing: null })}
        onSave={(student) => {
          updateData((prev) => {
            const exists = prev.students.some((x) => x.id === student.id);
            return {
              ...prev,
              students: exists
                ? prev.students.map((x) => (x.id === student.id ? student : x))
                : [...prev.students, student],
            };
          });
          showToast(studentModal.editing ? 'Student updated' : 'Student added');
          setStudentModal({ open: false, editing: null });
        }}
        showToast={showToast}
      />

      <FeePaymentModal
        open={feeModal.open}
        student={feeModal.student}
        editing={feeModal.editing}
        defaultMonth={feeMonth}
        data={data}
        onClose={() => setFeeModal({ open: false, student: null, editing: null })}
        onSave={(entry, syncCashbook) => {
          const stName = feeModal.student?.name || 'Student';
          updateData((prev) => {
            const exists = prev.fees.some((x) => x.id === entry.id);
            const nextFees = exists
              ? prev.fees.map((x) => (x.id === entry.id ? entry : x))
              : [...prev.fees, entry];
            const nextCashbook = syncCashbook
              ? upsertCashbookLink(prev.cashbook, {
                  source: { kind: 'fee', id: entry.id },
                  direction: 'In',
                  date: entry.date,
                  amount: entry.amount,
                  category: 'Van fee',
                  account: entry.collectorStaffId ? 'Collector' : 'Cash',
                  party: stName,
                  note: `${formatMonthLabel(entry.month)}${entry.note ? ` · ${entry.note}` : ''}`,
                })
              : removeCashbookLink(prev.cashbook, 'fee', entry.id);
            return {
              ...prev,
              fees: nextFees,
              cashbook: nextCashbook,
            };
          });
          showToast(feeModal.editing ? 'Fee payment updated' : 'Fee payment recorded');
          setFeeModal({ open: false, student: null, editing: null });
        }}
        showToast={showToast}
      />

      {familyPayModal && (
        <FamilyPaymentModal
          family={familyPayModal}
          month={feeMonth}
          data={data}
          onClose={() => setFamilyPayModal(null)}
          onSave={(allocations, date, collectorStaffId, note, syncCashbook) => {
            const createdEntries: FeeEntry[] = [];
            updateData((prev) => {
              const nextFees = [...prev.fees];
              let nextCashbook = prev.cashbook;
              allocations.forEach((a) => {
                if (a.amount <= 0) return;
                const entry: FeeEntry = {
                  id: uid(),
                  studentId: a.studentId,
                  month: feeMonth,
                  amount: a.amount,
                  date,
                  collectorStaffId,
                  note: note || `Family payment (${familyPayModal.label})`,
                };
                createdEntries.push(entry);
                nextFees.push(entry);
                if (syncCashbook) {
                  nextCashbook = upsertCashbookLink(nextCashbook, {
                    source: { kind: 'fee', id: entry.id },
                    direction: 'In',
                    date: entry.date,
                    amount: entry.amount,
                    category: 'Van fee',
                    account: collectorStaffId ? 'Collector' : 'Cash',
                    party: a.name,
                    note: `${familyPayModal.label} · ${formatMonthLabel(feeMonth)}`,
                  });
                }
              });
              return { ...prev, fees: nextFees, cashbook: nextCashbook };
            });

            const totalPaid = allocations.reduce((s, a) => s + a.amount, 0);
            const remAfter = Math.max(0, familyPayModal.balance - totalPaid);
            const fam = familyPayModal;
            setFamilyPayModal(null);
            showToast(`Combined payment (${fmt(totalPaid)}) split across ${createdEntries.length} sibling(s)`);
            setWaModal({
              title: `WhatsApp Combined Receipt — ${fam.label}`,
              phone: fam.phone,
              message: buildFamilyReceiptMsg(
                data.settings.businessName,
                fam.label,
                fam.parent,
                feeMonth,
                totalPaid,
                date,
                allocations.filter((a) => a.amount > 0),
                remAfter
              ),
            });
          }}
          showToast={showToast}
        />
      )}

      <StudentNoteModal
        open={noteModal.open}
        student={noteModal.student}
        editing={noteModal.editing}
        onClose={() => setNoteModal({ open: false, student: null, editing: null })}
        onSave={(note) => {
          updateData((prev) => {
            const currentNotes = prev.studentNotes || [];
            const exists = currentNotes.some((x) => x.id === note.id);
            return {
              ...prev,
              studentNotes: exists
                ? currentNotes.map((x) => (x.id === note.id ? note : x))
                : [...currentNotes, note],
            };
          });
          showToast(noteModal.editing ? 'Student note updated' : 'Student note added');
          setNoteModal({ open: false, student: null, editing: null });
        }}
        showToast={showToast}
      />

      {waModal && (
        <MessageShareModal
          title={waModal.title}
          initialPhone={waModal.phone}
          initialMessage={waModal.message}
          onClose={() => setWaModal(null)}
          onToast={(m) => showToast(m)}
        />
      )}

      {printConfig && (
        <PrintPreviewModal
          config={printConfig}
          data={data}
          onClose={() => setPrintConfig(null)}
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

function StudentFormModal({
  open,
  editing,
  vehicles,
  existingFamilies,
  onClose,
  onSave,
  showToast,
}: {
  open: boolean;
  editing: Student | null;
  vehicles: AppData['vehicles'];
  existingFamilies: string[];
  onClose: () => void;
  onSave: (s: Student) => void;
  showToast: (msg: string) => void;
}) {
  const currentMonth = getCurrentMonth();
  const [name, setName] = useState('');
  const [school, setSchool] = useState('');
  const [pickup, setPickup] = useState('');
  const [parent, setParent] = useState('');
  const [phone, setPhone] = useState('');
  const [fee, setFee] = useState('');
  const [startMonth, setStartMonth] = useState(currentMonth);
  const [vehicleId, setVehicleId] = useState('');
  const [familyGroup, setFamilyGroup] = useState('');
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setSchool(editing.school || '');
      setPickup(editing.pickup || '');
      setParent(editing.parent || '');
      setPhone(editing.phone || '');
      setFee(String(editing.fee ?? 0));
      setStartMonth(editing.startMonth || currentMonth);
      setVehicleId(editing.vehicleId || '');
      setFamilyGroup(editing.familyGroup || '');
      setActive(editing.active !== false);
      setNotes(editing.notes || '');
    } else {
      setName('');
      setSchool('');
      setPickup('');
      setParent('');
      setPhone('');
      setFee('');
      setStartMonth(currentMonth);
      setVehicleId('');
      setFamilyGroup('');
      setActive(true);
      setNotes('');
    }
  }, [open, editing, currentMonth]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Enter student name');
      return;
    }
    const feeVal = Number(fee);
    if (!Number.isFinite(feeVal) || feeVal < 0) {
      showToast('Enter a valid monthly fee');
      return;
    }
    onSave({
      id: editing?.id || uid(),
      name: name.trim(),
      school: school.trim(),
      pickup: pickup.trim(),
      parent: parent.trim(),
      phone: phone.trim(),
      fee: feeVal,
      startMonth: startMonth || currentMonth,
      vehicleId,
      familyGroup: familyGroup.trim(),
      active,
      notes: notes.trim(),
    });
  };

  return (
    <Modal open={open} title={editing ? 'Edit student' : 'Add student'} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Field label="Student name">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <Field label="School">
            <input className={inputCls} value={school} onChange={(e) => setSchool(e.target.value)} />
          </Field>
          <Field label="Pickup point">
            <input className={inputCls} value={pickup} onChange={(e) => setPickup(e.target.value)} />
          </Field>
          <Field label="Parent / guardian">
            <input className={inputCls} value={parent} onChange={(e) => setParent(e.target.value)} />
          </Field>
          <Field label="Parent phone">
            <input className={inputCls} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field label="Monthly fee (PKR)">
            <input className={inputCls} type="number" min={0} value={fee} onChange={(e) => setFee(e.target.value)} required />
          </Field>
          <Field label="Fee start month">
            <input className={inputCls} type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} />
          </Field>
          <Field label="Assigned vehicle">
            <select className={inputCls} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
              <option value="">Not assigned</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Family group (for siblings)" full>
            <input
              className={inputCls}
              list="family-group-list"
              value={familyGroup}
              onChange={(e) => setFamilyGroup(e.target.value)}
              placeholder="e.g. Dhodhal Family (groups siblings for combined billing)"
            />
            <datalist id="family-group-list">
              {existingFamilies.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </Field>
          <Field label="Status" full>
            <label className="flex items-center gap-2 text-[12px] font-semibold text-ink">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
              Currently enrolled
            </label>
          </Field>
          <Field label="Notes" full>
            <textarea
              className={`${inputCls} min-h-[68px]`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional pickup instructions, sibling link, or fee agreement…"
            />
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btnSecondary} min-w-[100px]`}>
            Cancel
          </button>
          <button type="submit" className={`${btnGreen} min-w-[110px]`}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

function FeePaymentModal({
  open,
  student,
  editing,
  defaultMonth,
  data,
  onClose,
  onSave,
  showToast,
}: {
  open: boolean;
  student: Student | null;
  editing: FeeEntry | null;
  defaultMonth: string;
  data: AppData;
  onClose: () => void;
  onSave: (entry: FeeEntry, syncCashbook: boolean) => void;
  showToast: (msg: string) => void;
}) {
  const today = getToday();
  const [month, setMonth] = useState(defaultMonth);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [collectorStaffId, setCollectorStaffId] = useState('');
  const [note, setNote] = useState('');
  const [syncCashbook, setSyncCashbook] = useState(false);

  useEffect(() => {
    if (!open || !student) return;
    if (editing) {
      setMonth(editing.month);
      setAmount(String(editing.amount));
      setDate(editing.date);
      setCollectorStaffId(editing.collectorStaffId || '');
      setNote(editing.note || '');
      const isLinked = data.cashbook.some(
        (c) => c.linkedSource?.kind === 'fee' && c.linkedSource?.id === editing.id
      );
      setSyncCashbook(isLinked);
    } else {
      const st = feeStatus(data, student.id, defaultMonth);
      setMonth(defaultMonth);
      setAmount(String(st.balance || student.fee || ''));
      setDate(today);
      setCollectorStaffId('');
      setNote('');
      setSyncCashbook(Boolean(data.settings.autoLinkCashbook));
    }
  }, [open, student, editing, defaultMonth, data, today]);

  if (!student) return null;
  const st = feeStatus(data, student.id, month);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!num || num <= 0) {
      showToast('Enter a payment greater than zero');
      return;
    }
    onSave(
      {
        id: editing?.id || uid(),
        studentId: student.id,
        month,
        amount: num,
        date: date || today,
        collectorStaffId,
        note: note.trim(),
      },
      syncCashbook
    );
  };

  return (
    <Modal
      open={open}
      title={editing ? 'Edit student fee payment' : 'Collect student fee'}
      onClose={onClose}
    >
      <Notice>
        {student.name} · {formatMonthLabel(month)}
        <br />
        Monthly fee: <strong>{fmt(student.fee)}</strong> · Current remaining:{' '}
        <strong>{fmt(st.balance)}</strong>
      </Notice>
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Field label="Fee month">
            <input
              className={inputCls}
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              required
            />
          </Field>
          <Field label="Amount received (PKR)">
            <input
              className={inputCls}
              type="number"
              min={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </Field>
          <Field label="Date received">
            <input
              className={inputCls}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
          <Field label="Received by staff member">
            <select
              className={inputCls}
              value={collectorStaffId}
              onChange={(e) => setCollectorStaffId(e.target.value)}
            >
              <option value="">Not applicable / owner</option>
              {data.staff
                .filter((x) => x.active || x.id === collectorStaffId)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Payment note / reference" full>
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Field label="Cashbook sync" full>
            <label className="flex cursor-pointer items-center gap-2 rounded-[10px] border border-line bg-[#f9fbfd] px-3 py-2 text-[12px] font-semibold text-ink">
              <input
                type="checkbox"
                checked={syncCashbook}
                onChange={(e) => setSyncCashbook(e.target.checked)}
              />
              Also record as Cashbook “In” entry (no duplicates)
            </label>
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btnSecondary} min-w-[100px]`}>
            Cancel
          </button>
          <button type="submit" className={`${btnGreen} min-w-[130px]`}>
            {editing ? 'Update payment' : 'Record payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function FamilyPaymentModal({
  family,
  month,
  data,
  onClose,
  onSave,
  showToast,
}: {
  family: FamilyGroupSummary;
  month: string;
  data: AppData;
  onClose: () => void;
  onSave: (
    allocations: { studentId: string; name: string; amount: number }[],
    date: string,
    collectorStaffId: string,
    note: string,
    syncCashbook: boolean
  ) => void;
  showToast: (msg: string) => void;
}) {
  const today = getToday();
  const [totalAmount, setTotalAmount] = useState(String(family.balance));
  const [date, setDate] = useState(today);
  const [collectorStaffId, setCollectorStaffId] = useState('');
  const [note, setNote] = useState('');
  const [syncCashbook, setSyncCashbook] = useState(Boolean(data.settings.autoLinkCashbook));

  const siblingBalances = family.students.map((st) => {
    const fs = feeStatus(data, st.id, month);
    return { studentId: st.id, name: st.name, balance: fs.balance };
  });

  const computeAllocations = (amt: number) => {
    let left = Math.max(0, amt);
    return siblingBalances.map((sb) => {
      const pay = Math.min(left, sb.balance);
      left -= pay;
      return { studentId: sb.studentId, name: sb.name, amount: pay };
    });
  };

  const preview = computeAllocations(Number(totalAmount) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(totalAmount) || 0;
    if (num <= 0) {
      showToast('Enter a valid combined payment amount');
      return;
    }
    if (num > family.balance) {
      showToast(`Amount cannot exceed combined balance (${fmt(family.balance)})`);
      return;
    }
    onSave(preview, date || today, collectorStaffId, note.trim(), syncCashbook);
  };

  return (
    <Modal open title={`Collect Combined Fee — ${family.label}`} onClose={onClose}>
      <Notice>
        {formatMonthLabel(month)} · Combined remaining balance:{' '}
        <strong>{fmt(family.balance)}</strong>
        <br />
        Payment will automatically split across siblings below into individual fee entries.
      </Notice>
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Field label="Combined amount received (PKR)">
            <input
              className={inputCls}
              type="number"
              min={1}
              max={family.balance}
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
              required
            />
          </Field>
          <Field label="Date received">
            <input
              className={inputCls}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
          <Field label="Received by staff member">
            <select
              className={inputCls}
              value={collectorStaffId}
              onChange={(e) => setCollectorStaffId(e.target.value)}
            >
              <option value="">Not applicable / owner</option>
              {data.staff
                .filter((x) => x.active)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Note / reference">
            <input
              className={inputCls}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={`Family payment (${family.label})`}
            />
          </Field>
        </div>

        <div className="mt-3 rounded-[12px] border border-line bg-[#f9fbfd] p-3">
          <b className="mb-1.5 block text-[11px] font-extrabold text-navy">
            Split preview across siblings
          </b>
          <div className="space-y-1 text-[11px]">
            {preview.map((a, idx) => (
              <div key={a.studentId} className="flex items-center justify-between">
                <span>
                  {a.name}{' '}
                  <small className="text-muted">(due {fmt(siblingBalances[idx].balance)})</small>
                </span>
                <b className={`tabular-nums ${a.amount > 0 ? 'text-green' : 'text-muted'}`}>
                  {fmt(a.amount)}
                </b>
              </div>
            ))}
          </div>
        </div>

        <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-[10px] border border-line bg-[#f9fbfd] px-3 py-2 text-[12px] font-semibold text-ink">
          <input
            type="checkbox"
            checked={syncCashbook}
            onChange={(e) => setSyncCashbook(e.target.checked)}
          />
          Also record split payments in Cashbook
        </label>

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btnSecondary} min-w-[100px]`}>
            Cancel
          </button>
          <button type="submit" className={`${btnGreen} min-w-[150px]`}>
            Split &amp; Save + Receipt
          </button>
        </div>
      </form>
    </Modal>
  );
}

function StudentNoteModal({
  open,
  student,
  editing,
  onClose,
  onSave,
  showToast,
}: {
  open: boolean;
  student: Student | null;
  editing: StudentNote | null;
  onClose: () => void;
  onSave: (note: StudentNote) => void;
  showToast: (msg: string) => void;
}) {
  const today = getToday();
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState<StudentNote['category']>('General');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setDate(editing.date);
      setCategory(editing.category);
      setTitle(editing.title);
      setNote(editing.note);
    } else {
      setDate(today);
      setCategory('General');
      setTitle('');
      setNote('');
    }
  }, [open, editing, today]);

  if (!student) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !note.trim()) {
      showToast('Enter a title or note');
      return;
    }
    onSave({
      id: editing?.id || uid(),
      studentId: student.id,
      date: date || today,
      category,
      title: title.trim() || category,
      note: note.trim(),
    });
  };

  return (
    <Modal open={open} title={editing ? 'Edit student note' : 'Add student note'} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Field label="Date">
            <input
              className={inputCls}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
          <Field label="Category">
            <select
              className={inputCls}
              value={category}
              onChange={(e) => setCategory(e.target.value as StudentNote['category'])}
            >
              {['General', 'Pickup / Route', 'Behaviour', 'Leave', 'Fee Note', 'Contact'].map(
                (c) => (
                  <option key={c}>{c}</option>
                )
              )}
            </select>
          </Field>
          <Field label="Title" full>
            <input
              className={inputCls}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Changed pickup location"
            />
          </Field>
          <Field label="Details" full>
            <textarea
              className={`${inputCls} min-h-[82px]`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add details..."
            />
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btnSecondary} min-w-[100px]`}>
            Cancel
          </button>
          <button type="submit" className={`${btnGreen} min-w-[110px]`}>
            Save note
          </button>
        </div>
      </form>
    </Modal>
  );
}
