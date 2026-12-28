import { Printer, X } from 'lucide-react';
import { AppData, Staff, Student } from '../types';
import {
  feeStatus,
  fmt,
  formatMonthLabel,
  getStudentMonths,
  staffAccount,
  staffBalanceLabel,
  staffName,
  totalFees,
  vehicleName,
} from '../lib/data';

export type PrintPreviewConfig =
  | { mode: 'fee-sheet'; month: string }
  | { mode: 'student-card'; student: Student; month: string }
  | { mode: 'staff-slip'; staff: Staff };

interface PrintPreviewModalProps {
  config: PrintPreviewConfig;
  data: AppData;
  onClose: () => void;
}

export function PrintPreviewModal({ config, data, onClose }: PrintPreviewModalProps) {
  const title =
    config.mode === 'fee-sheet'
      ? `Van Fee Sheet — ${formatMonthLabel(config.month)}`
      : config.mode === 'student-card'
      ? `Student Fee Card — ${config.student.name}`
      : `Salary Slip — ${config.staff.name}`;

  return (
    <div
      className="print-modal-root fixed inset-0 z-[90] flex flex-col bg-navy/60 p-2 backdrop-blur-[2px] sm:p-4"
      onClick={onClose}
    >
      <div
        className="print-modal-card mx-auto flex max-h-[95vh] w-full max-w-[900px] flex-col overflow-hidden rounded-[18px] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex items-center justify-between gap-2 border-b border-line bg-bg px-4 py-3">
          <div>
            <h2 className="text-sm font-extrabold text-navy">{title}</h2>
            <p className="text-[11px] text-muted">
              Print-ready A4 layout — click Print / Save PDF to export.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-shadow inline-flex items-center gap-1.5 rounded-[10px] bg-teal px-3.5 py-2 text-xs font-extrabold text-white hover:brightness-95"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-[10px] border border-line bg-white p-2 text-ink hover:bg-bg"
              aria-label="Close print preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[#e9eef3] p-3 sm:p-6">
          <div
            id="print-area"
            className="mx-auto max-w-[790px] bg-white p-5 text-[#172b3a] shadow-sm sm:p-8"
          >
            {config.mode === 'fee-sheet' && <FeeSheetTemplate data={data} month={config.month} />}
            {config.mode === 'student-card' && (
              <StudentCardTemplate data={data} student={config.student} month={config.month} />
            )}
            {config.mode === 'staff-slip' && <StaffSlipTemplate data={data} staff={config.staff} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function FeeSheetTemplate({ data, month }: { data: AppData; month: string }) {
  const mLabel = formatMonthLabel(month);
  const students = data.students;
  const activeStudents = students.filter((s) => s.active);
  const totals = totalFees(data, month);
  const monthlyFeeSum = students.reduce((a, s) => a + (Number(s.fee) || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between border-b-2 border-[#102a43] pb-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#102a43]">
            {data.settings.businessName || 'Fleet & School Manager'}
          </h1>
          <p className="text-xs font-semibold text-[#5a6b7c]">Van Management Report — {mLabel}</p>
        </div>
        <p className="text-right text-[11px] text-[#5a6b7c]">
          Generated: {new Date().toLocaleDateString('en-PK')}
        </p>
      </div>

      <section>
        <h2 className="mb-2 text-center text-base font-extrabold text-[#102a43]">
          Van Management - Students
        </h2>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-[#102a43] text-white">
              <th className="border border-[#102a43] px-2 py-1.5 text-left">No.</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-left">Student Name</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-left">School</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-left">Pickup Point</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-left">Parent Name</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-left">Parent Phone</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-right">Monthly Fee (PKR)</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-center">Active?</th>
            </tr>
          </thead>
          <tbody>
            {students.map((st, idx) => (
              <tr key={st.id} className={idx % 2 === 1 ? 'bg-[#f8fafc]' : ''}>
                <td className="border border-[#cbd5e1] px-2 py-1">{idx + 1}</td>
                <td className="border border-[#cbd5e1] px-2 py-1 font-semibold">{st.name}</td>
                <td className="border border-[#cbd5e1] px-2 py-1">{st.school}</td>
                <td className="border border-[#cbd5e1] px-2 py-1">{st.pickup}</td>
                <td className="border border-[#cbd5e1] px-2 py-1">{st.parent}</td>
                <td className="border border-[#cbd5e1] px-2 py-1">{st.phone}</td>
                <td className="border border-[#cbd5e1] px-2 py-1 text-right tabular-nums">
                  {Number(st.fee || 0).toLocaleString('en-PK')}
                </td>
                <td className="border border-[#cbd5e1] px-2 py-1 text-center">
                  {st.active ? 'Yes' : 'No'}
                </td>
              </tr>
            ))}
            <tr className="bg-[#f1f5f9] font-extrabold">
              <td colSpan={6} className="border border-[#cbd5e1] px-2 py-1.5 text-left">
                Total
              </td>
              <td className="border border-[#cbd5e1] px-2 py-1.5 text-right tabular-nums">
                {monthlyFeeSum.toLocaleString('en-PK')}
              </td>
              <td className="border border-[#cbd5e1] px-2 py-1.5" />
            </tr>
          </tbody>
        </table>
      </section>

      <section className="pt-2">
        <h2 className="mb-2 text-center text-base font-extrabold text-[#102a43]">
          Fees - {mLabel}
        </h2>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-[#102a43] text-white">
              <th className="border border-[#102a43] px-2 py-1.5 text-left">Month</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-left">Student</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-right">Fee Due (PKR)</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-right">Amount Paid (PKR)</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-left">Date Paid</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-right">Balance (PKR)</th>
              <th className="border border-[#102a43] px-2 py-1.5 text-center">Status</th>
            </tr>
          </thead>
          <tbody>
            {activeStudents.map((st, idx) => {
              const fs = feeStatus(data, st.id, month);
              const latestDate = fs.entries
                .map((e) => e.date)
                .sort()
                .pop();
              const statusBg =
                fs.status === 'Paid'
                  ? 'bg-[#c6efce] text-[#006100]'
                  : fs.status === 'Partial'
                  ? 'bg-[#ffeb9c] text-[#9c5700]'
                  : 'bg-[#ffc7ce] text-[#9c0006]';
              return (
                <tr key={st.id} className={idx % 2 === 1 ? 'bg-[#f8fafc]' : ''}>
                  <td className="border border-[#cbd5e1] px-2 py-1">{mLabel}</td>
                  <td className="border border-[#cbd5e1] px-2 py-1 font-semibold">{st.name}</td>
                  <td className="border border-[#cbd5e1] px-2 py-1 text-right tabular-nums">
                    {fs.due.toLocaleString('en-PK')}
                  </td>
                  <td className="border border-[#cbd5e1] px-2 py-1 text-right tabular-nums">
                    {fs.paid > 0 ? fs.paid.toLocaleString('en-PK') : ''}
                  </td>
                  <td className="border border-[#cbd5e1] px-2 py-1">{latestDate || ''}</td>
                  <td className="border border-[#cbd5e1] px-2 py-1 text-right tabular-nums">
                    {fs.balance > 0 ? fs.balance.toLocaleString('en-PK') : '-'}
                  </td>
                  <td
                    className={`border border-[#cbd5e1] px-2 py-1 text-center font-bold ${statusBg}`}
                  >
                    {fs.status}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-[#f1f5f9] font-extrabold">
              <td colSpan={2} className="border border-[#cbd5e1] px-2 py-1.5 text-left">
                Total
              </td>
              <td className="border border-[#cbd5e1] px-2 py-1.5 text-right tabular-nums">
                {totals.due.toLocaleString('en-PK')}
              </td>
              <td className="border border-[#cbd5e1] px-2 py-1.5 text-right tabular-nums">
                {totals.paid.toLocaleString('en-PK')}
              </td>
              <td className="border border-[#cbd5e1] px-2 py-1.5" />
              <td className="border border-[#cbd5e1] px-2 py-1.5 text-right tabular-nums">
                {totals.balance.toLocaleString('en-PK')}
              </td>
              <td className="border border-[#cbd5e1] px-2 py-1.5" />
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}

function StudentCardTemplate({
  data,
  student,
  month,
}: {
  data: AppData;
  student: Student;
  month: string;
}) {
  const months = getStudentMonths(data, student.id, month);
  const allPayments = data.fees
    .filter((f) => f.studentId === student.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const totalPaidAll = allPayments.reduce((a, f) => a + (Number(f.amount) || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between border-b-2 border-[#102a43] pb-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#102a43]">
            {data.settings.businessName || 'Fleet & School Manager'}
          </h1>
          <p className="text-xs font-semibold text-[#5a6b7c]">Student Van Fee Card</p>
        </div>
        <p className="text-right text-[11px] text-[#5a6b7c]">
          Printed: {new Date().toLocaleDateString('en-PK')}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-[10px] border border-[#cbd5e1] bg-[#f8fafc] p-3.5 text-xs">
        <div>
          <span className="font-bold text-[#5a6b7c]">Student: </span>
          <strong className="text-[#102a43]">{student.name}</strong>
        </div>
        <div>
          <span className="font-bold text-[#5a6b7c]">School: </span>
          <span>{student.school || '—'}</span>
        </div>
        <div>
          <span className="font-bold text-[#5a6b7c]">Parent: </span>
          <span>{student.parent || '—'}</span>
        </div>
        <div>
          <span className="font-bold text-[#5a6b7c]">Phone: </span>
          <span>{student.phone || '—'}</span>
        </div>
        <div>
          <span className="font-bold text-[#5a6b7c]">Pickup Point: </span>
          <span>{student.pickup || '—'}</span>
        </div>
        <div>
          <span className="font-bold text-[#5a6b7c]">Assigned Vehicle: </span>
          <span>{student.vehicleId ? vehicleName(data, student.vehicleId) : '—'}</span>
        </div>
        <div>
          <span className="font-bold text-[#5a6b7c]">Monthly Fee: </span>
          <strong className="tabular-nums">{fmt(student.fee)}</strong>
        </div>
        <div>
          <span className="font-bold text-[#5a6b7c]">Total Paid (All Time): </span>
          <strong className="tabular-nums text-[#23824b]">{fmt(totalPaidAll)}</strong>
        </div>
      </div>

      <section>
        <h2 className="mb-2 text-sm font-extrabold text-[#102a43]">Month-by-Month Summary</h2>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-[#102a43] text-white">
              <th className="border border-[#102a43] px-2.5 py-1.5 text-left">Month</th>
              <th className="border border-[#102a43] px-2.5 py-1.5 text-right">Due</th>
              <th className="border border-[#102a43] px-2.5 py-1.5 text-right">Paid</th>
              <th className="border border-[#102a43] px-2.5 py-1.5 text-right">Balance</th>
              <th className="border border-[#102a43] px-2.5 py-1.5 text-center">Status</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => {
              const fs = feeStatus(data, student.id, m);
              const statusBg =
                fs.status === 'Paid'
                  ? 'bg-[#c6efce] text-[#006100]'
                  : fs.status === 'Partial'
                  ? 'bg-[#ffeb9c] text-[#9c5700]'
                  : 'bg-[#ffc7ce] text-[#9c0006]';
              return (
                <tr key={m}>
                  <td className="border border-[#cbd5e1] px-2.5 py-1 font-semibold">
                    {formatMonthLabel(m)}
                  </td>
                  <td className="border border-[#cbd5e1] px-2.5 py-1 text-right tabular-nums">
                    {fmt(fs.due)}
                  </td>
                  <td className="border border-[#cbd5e1] px-2.5 py-1 text-right tabular-nums">
                    {fmt(fs.paid)}
                  </td>
                  <td className="border border-[#cbd5e1] px-2.5 py-1 text-right tabular-nums">
                    {fmt(fs.balance)}
                  </td>
                  <td
                    className={`border border-[#cbd5e1] px-2.5 py-1 text-center font-bold ${statusBg}`}
                  >
                    {fs.status}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-extrabold text-[#102a43]">Payment History</h2>
        {allPayments.length === 0 ? (
          <p className="text-xs text-[#5a6b7c]">No payments recorded yet.</p>
        ) : (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#f1f5f9] text-[#102a43]">
                <th className="border border-[#cbd5e1] px-2.5 py-1.5 text-left">Date</th>
                <th className="border border-[#cbd5e1] px-2.5 py-1.5 text-left">Month</th>
                <th className="border border-[#cbd5e1] px-2.5 py-1.5 text-left">Collector</th>
                <th className="border border-[#cbd5e1] px-2.5 py-1.5 text-left">Note</th>
                <th className="border border-[#cbd5e1] px-2.5 py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {allPayments.map((f) => (
                <tr key={f.id}>
                  <td className="border border-[#cbd5e1] px-2.5 py-1">{f.date}</td>
                  <td className="border border-[#cbd5e1] px-2.5 py-1">
                    {formatMonthLabel(f.month)}
                  </td>
                  <td className="border border-[#cbd5e1] px-2.5 py-1">
                    {f.collectorStaffId ? staffName(data, f.collectorStaffId) : 'Office / Direct'}
                  </td>
                  <td className="border border-[#cbd5e1] px-2.5 py-1">{f.note || '—'}</td>
                  <td className="border border-[#cbd5e1] px-2.5 py-1 text-right font-bold tabular-nums">
                    {fmt(f.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function StaffSlipTemplate({ data, staff }: { data: AppData; staff: Staff }) {
  const acc = staffAccount(data, staff);
  const ledger = data.payroll
    .filter((p) => p.staffId === staff.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between border-b-2 border-[#102a43] pb-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#102a43]">
            {data.settings.businessName || 'Fleet & School Manager'}
          </h1>
          <p className="text-xs font-semibold text-[#5a6b7c]">Staff Salary & Balance Slip</p>
        </div>
        <p className="text-right text-[11px] text-[#5a6b7c]">
          Printed: {new Date().toLocaleDateString('en-PK')}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-[10px] border border-[#cbd5e1] bg-[#f8fafc] p-3.5 text-xs">
        <div>
          <span className="font-bold text-[#5a6b7c]">Name: </span>
          <strong className="text-[#102a43]">{staff.name}</strong>
        </div>
        <div>
          <span className="font-bold text-[#5a6b7c]">Role: </span>
          <span>{staff.role}</span>
        </div>
        <div>
          <span className="font-bold text-[#5a6b7c]">Phone: </span>
          <span>{staff.phone || '—'}</span>
        </div>
        <div>
          <span className="font-bold text-[#5a6b7c]">Pay Rate: </span>
          <span className="tabular-nums">
            {fmt(staff.rate)} / {staff.period}
          </span>
        </div>
        {(staff.customFields || []).map((cf) => (
          <div key={cf.id}>
            <span className="font-bold text-[#5a6b7c]">{cf.label}: </span>
            <span>{cf.value || '—'}</span>
          </div>
        ))}
      </div>

      <section>
        <h2 className="mb-2 text-sm font-extrabold text-[#102a43]">Account Breakdown</h2>
        <table className="w-full border-collapse text-xs">
          <tbody>
            <tr>
              <td className="border border-[#cbd5e1] px-3 py-1.5">Salary Earned (Monthly Accruals)</td>
              <td className="border border-[#cbd5e1] px-3 py-1.5 text-right tabular-nums">
                {fmt(acc.earned)}
              </td>
            </tr>
            {acc.salaryEarnedEntries > 0 && (
              <tr>
                <td className="border border-[#cbd5e1] px-3 py-1.5">Manual Salary Earned</td>
                <td className="border border-[#cbd5e1] px-3 py-1.5 text-right tabular-nums">
                  {fmt(acc.salaryEarnedEntries)}
                </td>
              </tr>
            )}
            <tr>
              <td className="border border-[#cbd5e1] px-3 py-1.5">Bonuses</td>
              <td className="border border-[#cbd5e1] px-3 py-1.5 text-right tabular-nums">
                {fmt(acc.bonus)}
              </td>
            </tr>
            <tr>
              <td className="border border-[#cbd5e1] px-3 py-1.5">Reimbursements (Paid for Vehicle)</td>
              <td className="border border-[#cbd5e1] px-3 py-1.5 text-right tabular-nums">
                {fmt(acc.reimbursements)}
              </td>
            </tr>
            <tr>
              <td className="border border-[#cbd5e1] px-3 py-1.5">
                Absence Deductions ({acc.absent} absent day{acc.absent === 1 ? '' : 's'})
              </td>
              <td className="border border-[#cbd5e1] px-3 py-1.5 text-right tabular-nums text-[#bd424b]">
                -{fmt(acc.absenceDeduction)}
              </td>
            </tr>
            <tr>
              <td className="border border-[#cbd5e1] px-3 py-1.5">Other Deductions</td>
              <td className="border border-[#cbd5e1] px-3 py-1.5 text-right tabular-nums text-[#bd424b]">
                -{fmt(acc.deductions)}
              </td>
            </tr>
            <tr>
              <td className="border border-[#cbd5e1] px-3 py-1.5">Payments / Advances Issued</td>
              <td className="border border-[#cbd5e1] px-3 py-1.5 text-right tabular-nums">
                -{fmt(acc.payments)}
              </td>
            </tr>
            {acc.collectionHeld > 0 && (
              <tr>
                <td className="border border-[#cbd5e1] px-3 py-1.5">
                  Van Fees Held (Collected {fmt(acc.feesCollected)} − Deposited{' '}
                  {fmt(acc.collectionsDeposited)})
                </td>
                <td className="border border-[#cbd5e1] px-3 py-1.5 text-right tabular-nums text-[#bd424b]">
                  -{fmt(acc.collectionHeld)}
                </td>
              </tr>
            )}
            <tr className="bg-[#f1f5f9] text-sm font-extrabold">
              <td className="border border-[#cbd5e1] px-3 py-2">
                Remaining Balance ({staffBalanceLabel(acc.netBalance)})
              </td>
              <td
                className={`border border-[#cbd5e1] px-3 py-2 text-right tabular-nums ${
                  acc.netBalance < 0 ? 'text-[#bd424b]' : 'text-[#102a43]'
                }`}
              >
                {fmt(Math.abs(acc.netBalance))}
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-extrabold text-[#102a43]">Payroll & Payment Ledger</h2>
        {ledger.length === 0 ? (
          <p className="text-xs text-[#5a6b7c]">No ledger entries recorded.</p>
        ) : (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#102a43] text-white">
                <th className="border border-[#102a43] px-2.5 py-1.5 text-left">Date</th>
                <th className="border border-[#102a43] px-2.5 py-1.5 text-left">Type</th>
                <th className="border border-[#102a43] px-2.5 py-1.5 text-left">Note</th>
                <th className="border border-[#102a43] px-2.5 py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {ledger.map((p) => (
                <tr key={p.id}>
                  <td className="border border-[#cbd5e1] px-2.5 py-1">{p.date}</td>
                  <td className="border border-[#cbd5e1] px-2.5 py-1 font-semibold">{p.kind}</td>
                  <td className="border border-[#cbd5e1] px-2.5 py-1">{p.note || '—'}</td>
                  <td className="border border-[#cbd5e1] px-2.5 py-1 text-right font-bold tabular-nums">
                    {fmt(p.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div className="grid grid-cols-2 gap-12 pt-10 text-center text-xs text-[#5a6b7c]">
        <div className="border-t border-[#94a3b8] pt-1.5">Staff Signature</div>
        <div className="border-t border-[#94a3b8] pt-1.5">Authorized Signature</div>
      </div>
    </div>
  );
}
