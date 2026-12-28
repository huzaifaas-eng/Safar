import React, { useEffect, useState } from 'react';
import { Download, Link2, Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import { AppData, CashbookEntry } from '../types';
import { cashbookBalance, downloadFile, fmt, getToday, toCsv, uid } from '../lib/data';
import { ConfirmModal, Modal } from './Modal';
import {
  btnSecondary,
  btnTeal,
  EmptyState,
  Field,
  inputCls,
  Notice,
  PageHead,
  Panel,
  PanelHead,
  StatCard,
} from './ui';

interface CashbookViewProps {
  data: AppData;
  updateData: (updater: (prev: AppData) => AppData, opts?: { undoable?: boolean }) => void;
  showToast: (msg: string, withUndo?: boolean) => void;
  month: string;
  setMonth: (m: string) => void;
}

export function CashbookView({ data, updateData, showToast, month, setMonth }: CashbookViewProps) {
  const today = getToday();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CashbookEntry | null>(null);
  const [deleting, setDeleting] = useState<CashbookEntry | null>(null);

  const b = cashbookBalance(data, month);
  const rows = data.cashbook
    .filter((x) => (x.date || '').slice(0, 7) === month)
    .sort((a, z) => (z.date || '').localeCompare(a.date || ''));

  const handleExport = () => {
    const csvRows = [
      ['Date', 'Direction', 'Category', 'Account', 'Party', 'Amount PKR', 'Description'],
      ...data.cashbook
        .slice()
        .sort((a, z) => (a.date || '').localeCompare(z.date || ''))
        .map((x) => [x.date, x.direction, x.category, x.account, x.party, x.amount, x.note]),
    ];
    downloadFile(`cashbook-${today}.csv`, 'text/csv', toCsv(csvRows));
    showToast('Cashbook CSV exported');
  };

  return (
    <div>
      <PageHead
        eyebrow="Daily money ledger"
        title="Cashbook"
        subtitle="Track cash and digital account receipts and payments separately from vehicle profitability."
        action={
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            className={`${btnTeal} w-full sm:w-auto`}
          >
            <Plus className="h-3.5 w-3.5" /> New entry
          </button>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="text-[11px] font-bold text-muted">Month</label>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value || month)}
          className="max-w-[170px] rounded-[12px] border border-line bg-white px-3 py-2 text-[12px] text-ink"
        />
        <button type="button" onClick={handleExport} className={btnSecondary}>
          <Download className="h-3.5 w-3.5" /> CSV
        </button>
        <label className="ml-auto flex cursor-pointer items-center gap-2 rounded-[11px] border border-line bg-white px-3 py-2 text-[11px] font-bold text-ink">
          <input
            type="checkbox"
            checked={Boolean(data.settings.autoLinkCashbook)}
            onChange={(e) => {
              const checked = e.target.checked;
              updateData((prev) => ({
                ...prev,
                settings: { ...prev.settings, autoLinkCashbook: checked },
              }));
              showToast(
                checked
                  ? 'Cashbook sync enabled by default in new forms'
                  : 'Cashbook sync is now optional per entry'
              );
            }}
          />
          Auto-link new forms
        </label>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <StatCard label="Money in" value={fmt(b.incoming)} sub={`${b.count} entries`} valueColor="text-green" />
        <StatCard label="Money out" value={fmt(b.outgoing)} sub="Recorded payments" valueColor="text-orange" />
        <StatCard label="Net movement" value={fmt(b.net)} sub="In minus out" />
        <StatCard label="Transactions" value={b.count} sub={month} />
      </div>

      <Panel>
        <PanelHead title="Transaction history" subtitle="Newest first · all amounts in PKR" />
        {rows.length === 0 ? (
          <EmptyState
            title="No cashbook entries yet"
            description="Add money received or paid to start tracking cash flow."
          />
        ) : (
          <div>
            {rows.map((x, i) => (
              <div
                key={x.id}
                className={`flex flex-wrap items-center gap-3 py-3 ${
                  i > 0 ? 'border-t border-[#edf1f4]' : ''
                }`}
              >
                <div
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-[13px] ${
                    x.direction === 'In' ? 'bg-green-soft text-green' : 'bg-orange-soft text-orange'
                  }`}
                >
                  {x.direction === 'In' ? <Plus className="h-4 w-4" /> : <Minus className="h-4 w-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="truncate text-[12px] font-extrabold text-ink">
                      {x.category || 'Other'} · {x.party || x.account || ''}
                    </b>
                    {x.linkedSource && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-teal-soft px-2 py-0.5 text-[9px] font-extrabold text-teal">
                        <Link2 className="h-2.5 w-2.5" />
                        Auto-linked ·{' '}
                        {x.linkedSource.kind === 'fee'
                          ? 'Van fee'
                          : x.linkedSource.kind === 'vehicle_log'
                          ? 'Vehicle'
                          : 'Payroll'}
                      </span>
                    )}
                  </div>
                  <small className="mt-1 block text-[10px] text-muted">
                    {x.date} · {x.account || 'Cash'}
                    {x.note ? ` · ${x.note}` : ''}
                  </small>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <b
                    className={`tabular-nums text-[12px] font-extrabold ${
                      x.direction === 'In' ? 'text-green' : 'text-orange'
                    }`}
                  >
                    {x.direction === 'In' ? '+' : '−'}
                    {fmt(x.amount)}
                  </b>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(x);
                      setModalOpen(true);
                    }}
                    aria-label="Edit cash entry"
                    className="grid h-8 w-8 place-items-center rounded-[9px] border border-line text-navy hover:bg-[#f4f7fa]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(x)}
                    aria-label="Delete cash entry"
                    className="grid h-8 w-8 place-items-center rounded-[9px] bg-red-soft text-red hover:bg-[#f8d7dc]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Notice>
        <strong>Accounting note:</strong> Cashbook is a separate ledger. Do not enter the same
        vehicle or fee transaction here as well unless you intentionally want a cash reconciliation
        record; otherwise reports may double-count it.
      </Notice>

      <CashEntryModal
        open={modalOpen}
        editing={editing}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        onSave={(entry) => {
          updateData((prev) => {
            const exists = prev.cashbook.some((x) => x.id === entry.id);
            return {
              ...prev,
              cashbook: exists
                ? prev.cashbook.map((x) => (x.id === entry.id ? entry : x))
                : [...prev.cashbook, entry],
            };
          });
          showToast(editing ? 'Cashbook entry updated' : 'Cashbook entry saved');
          setModalOpen(false);
          setEditing(null);
        }}
        showToast={showToast}
      />

      <ConfirmModal
        open={!!deleting}
        title="Delete cashbook entry"
        message={
          deleting
            ? `Delete ${deleting.direction} entry "${deleting.category}" of ${fmt(deleting.amount)}?`
            : ''
        }
        confirmLabel="Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          updateData(
            (prev) => ({
              ...prev,
              cashbook: prev.cashbook.filter((x) => x.id !== deleting.id),
            }),
            { undoable: true }
          );
          setDeleting(null);
          showToast('Cashbook entry deleted', true);
        }}
      />
    </div>
  );
}

function CashEntryModal({
  open,
  editing,
  onClose,
  onSave,
  showToast,
}: {
  open: boolean;
  editing: CashbookEntry | null;
  onClose: () => void;
  onSave: (entry: CashbookEntry) => void;
  showToast: (msg: string) => void;
}) {
  const today = getToday();
  const [direction, setDirection] = useState<'In' | 'Out'>('In');
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Other');
  const [account, setAccount] = useState('Cash');
  const [party, setParty] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setDirection(editing.direction);
      setDate(editing.date);
      setAmount(String(editing.amount));
      setCategory(editing.category);
      setAccount(editing.account);
      setParty(editing.party || '');
      setNote(editing.note || '');
    } else {
      setDirection('In');
      setDate(today);
      setAmount('');
      setCategory('Other');
      setAccount('Cash');
      setParty('');
      setNote('');
    }
  }, [open, editing, today]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      showToast('Amount must be greater than zero');
      return;
    }
    onSave({
      id: editing?.id || uid(),
      direction,
      date,
      amount: num,
      category,
      account,
      party: party.trim(),
      note: note.trim(),
      createdAt: editing?.createdAt || new Date().toISOString(),
      linkedSource: editing?.linkedSource,
    });
  };

  return (
    <Modal open={open} title={editing ? 'Edit cashbook entry' : 'New cashbook entry'} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Field label="Direction">
            <select
              className={inputCls}
              value={direction}
              onChange={(e) => setDirection(e.target.value as 'In' | 'Out')}
            >
              <option value="In">In</option>
              <option value="Out">Out</option>
            </select>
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
          <Field label="Category">
            <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
              {[
                'Vehicle income',
                'Van fee',
                'Rental income',
                'Fuel',
                'Maintenance',
                'Payroll',
                'Office expense',
                'Personal withdrawal',
                'Other',
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Account">
            <select className={inputCls} value={account} onChange={(e) => setAccount(e.target.value)}>
              {['Cash', 'Bank', 'JazzCash', 'EasyPaisa', 'Other'].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </Field>
          <Field label="Reference / party">
            <input className={inputCls} value={party} onChange={(e) => setParty(e.target.value)} />
          </Field>
          <Field label="Description" full>
            <textarea
              className={`${inputCls} min-h-[68px]`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btnSecondary} min-w-[100px]`}>
            Cancel
          </button>
          <button type="submit" className={`${btnTeal} min-w-[120px]`}>
            Save entry
          </button>
        </div>
      </form>
    </Modal>
  );
}
