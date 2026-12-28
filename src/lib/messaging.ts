import {
  AppData,
  FeeEntry,
  FeeStatusSummary,
  Staff,
  StaffAccountSummary,
  Student,
} from '../types';
import {
  FamilyGroupSummary,
  feeStatus,
  fmt,
  formatMonthLabel,
  staffBalanceLabel,
} from './data';

/**
 * Normalizes Pakistani & international phone numbers into WhatsApp wa.me digits format.
 * e.g. "0300-4521890" -> "923004521890", "+92 300 4521890" -> "923004521890"
 */
export function normalizePkPhone(phone?: string): string {
  const raw = String(phone || '').trim();
  if (!raw) return '';
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length >= 10 && digits.length <= 12) {
    digits = '92' + digits.slice(1);
  }
  return digits.length >= 8 ? digits : '';
}

export function buildWhatsAppUrl(phone: string | undefined, text: string): string {
  const digits = normalizePkPhone(phone);
  const encoded = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildStudentReminderMsg(
  businessName: string,
  student: Student,
  month: string,
  summary: FeeStatusSummary
): string {
  const mLabel = formatMonthLabel(month);
  const parentGreeting = student.parent ? `Assalam-o-Alaikum ${student.parent},` : 'Assalam-o-Alaikum,';
  return [
    parentGreeting,
    '',
    `This is a gentle reminder from *${businessName}* regarding van fee for *${student.name}* (${student.school}) for *${mLabel}*.`,
    '',
    `Monthly Fee: ${fmt(summary.due)}`,
    `Paid so far: ${fmt(summary.paid)}`,
    `*Remaining Balance: ${fmt(summary.balance)}*`,
    '',
    `Thank you for your cooperation.`,
  ].join('\n');
}

export function buildStudentReceiptMsg(
  businessName: string,
  student: Student,
  month: string,
  entry: FeeEntry,
  balanceAfter: number
): string {
  const mLabel = formatMonthLabel(month);
  const parentGreeting = student.parent ? `Assalam-o-Alaikum ${student.parent},` : 'Assalam-o-Alaikum,';
  return [
    parentGreeting,
    '',
    `*Fee Payment Receipt — ${businessName}*`,
    `Student: *${student.name}*`,
    `Month: ${mLabel}`,
    `Amount Received: *${fmt(entry.amount)}*`,
    `Date: ${entry.date}`,
    entry.note ? `Note: ${entry.note}` : '',
    `Remaining Balance: *${balanceAfter > 0 ? fmt(balanceAfter) : 'Paid in Full (Rs 0)'}*`,
    '',
    `Thank you!`,
  ]
    .filter((line, i, arr) => line !== '' || (arr[i - 1] !== '' && arr[i + 1] !== ''))
    .join('\n');
}

export function buildFamilyReminderMsg(
  businessName: string,
  family: FamilyGroupSummary,
  month: string,
  data: AppData
): string {
  const mLabel = formatMonthLabel(month);
  const greeting = family.parent ? `Assalam-o-Alaikum ${family.parent},` : 'Assalam-o-Alaikum,';
  const lines = family.students.map((st) => {
    const fs = feeStatus(data, st.id, month);
    return `• ${st.name}: Due ${fmt(fs.due)}, Paid ${fmt(fs.paid)}, Bal ${fmt(fs.balance)}`;
  });
  return [
    greeting,
    '',
    `Gentle reminder from *${businessName}* for *${family.label}* van fees (*${mLabel}*):`,
    '',
    ...lines,
    '',
    `Total Due: ${fmt(family.due)}`,
    `Total Paid: ${fmt(family.paid)}`,
    `*Combined Balance: ${fmt(family.balance)}*`,
    '',
    `Thank you!`,
  ].join('\n');
}

export function buildFamilyReceiptMsg(
  businessName: string,
  familyLabel: string,
  parent: string,
  month: string,
  totalPaid: number,
  date: string,
  allocations: { name: string; amount: number }[],
  remainingBalance: number
): string {
  const mLabel = formatMonthLabel(month);
  const greeting = parent ? `Assalam-o-Alaikum ${parent},` : 'Assalam-o-Alaikum,';
  const lines = allocations.map((a) => `• ${a.name}: ${fmt(a.amount)}`);
  return [
    greeting,
    '',
    `*Combined Fee Receipt — ${businessName}*`,
    `Family: *${familyLabel}*`,
    `Month: ${mLabel}`,
    `Date: ${date}`,
    '',
    ...lines,
    '',
    `Total Received: *${fmt(totalPaid)}*`,
    `Remaining Family Balance: *${remainingBalance > 0 ? fmt(remainingBalance) : 'Paid in Full (Rs 0)'}*`,
    '',
    `Thank you!`,
  ].join('\n');
}

export function buildStaffBalanceMsg(
  businessName: string,
  staff: Staff,
  account: StaffAccountSummary
): string {
  const status = staffBalanceLabel(account.netBalance);
  return [
    `Assalam-o-Alaikum ${staff.name},`,
    '',
    `*Account Statement — ${businessName}*`,
    `Role: ${staff.role} (${staff.period})`,
    '',
    `Salary Earned: ${fmt(account.earned + account.salaryEarnedEntries)}`,
    account.bonus > 0 ? `Bonus: ${fmt(account.bonus)}` : '',
    account.reimbursements > 0 ? `Reimbursements: ${fmt(account.reimbursements)}` : '',
    account.absenceDeduction > 0
      ? `Absence Deductions (${account.absent}d): -${fmt(account.absenceDeduction)}`
      : '',
    account.deductions > 0 ? `Deductions: -${fmt(account.deductions)}` : '',
    `Payments Received: -${fmt(account.payments)}`,
    account.collectionHeld > 0 ? `Van Fees Held: -${fmt(account.collectionHeld)}` : '',
    '',
    `*Remaining Balance: ${fmt(Math.abs(account.netBalance))}* (${status})`,
  ]
    .filter(Boolean)
    .join('\n');
}
