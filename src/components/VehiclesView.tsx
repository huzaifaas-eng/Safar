import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Camera,
  CheckSquare,
  Download,
  Fuel,
  Gauge,
  Paperclip,
  Pencil,
  Plus,
  Route,
  ScanLine,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  AppData,
  Attachment,
  Vehicle,
  VehicleLog,
  VehicleLogType,
  VehicleReminder,
} from '../types';
import {
  computeVehiclePnL,
  downloadFile,
  fmt,
  FUEL_TYPES,
  fuelEconomy,
  getCurrentMonth,
  getToday,
  logLabel,
  REMINDER_TEMPLATES,
  reminderIsDue,
  removeCashbookLink,
  SERVICE_TYPES,
  staffName,
  toCsv,
  uid,
  upsertCashbookLink,
  vehicleLogs,
  vehicleName,
} from '../lib/data';
import { AttachmentManager } from './AttachmentManager';
import { ConfirmModal, Modal } from './Modal';
import { ScannerModal } from './ScannerModal';
import {
  btnLink,
  btnPrimary,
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
  StatusPill,
} from './ui';

interface VehiclesViewProps {
  data: AppData;
  updateData: (updater: (prev: AppData) => AppData, opts?: { undoable?: boolean }) => void;
  showToast: (msg: string, withUndo?: boolean) => void;
  selectedVehicleId: string;
  setSelectedVehicleId: (id: string) => void;
  subView: 'list' | 'detail';
  setSubView: (sub: 'list' | 'detail') => void;
  pendingLogType: VehicleLogType | null;
  clearPendingLogType: () => void;
}

const LOG_ENTRY_BUTTONS: {
  type: VehicleLogType;
  label: string;
  color: string;
  icon: React.ReactNode;
}[] = [
  { type: 'Reminder', label: 'Reminder', color: '#6a1b9a', icon: <Bell className="h-5 w-5" /> },
  {
    type: 'Checklist',
    label: 'Checklist',
    color: '#1976d2',
    icon: <CheckSquare className="h-5 w-5" />,
  },
  { type: 'Reading', label: 'Reading', color: '#c2185b', icon: <Gauge className="h-5 w-5" /> },
  { type: 'Route', label: 'Route', color: '#607d8b', icon: <Route className="h-5 w-5" /> },
  { type: 'Service', label: 'Service', color: '#795548', icon: <Wrench className="h-5 w-5" /> },
  {
    type: 'Income',
    label: 'Income',
    color: '#2e7d32',
    icon: <ArrowUpRight className="h-5 w-5" />,
  },
  {
    type: 'Expense',
    label: 'Expense',
    color: '#ef6c00',
    icon: <ArrowDownRight className="h-5 w-5" />,
  },
  { type: 'Refuelling', label: 'Refuelling', color: '#f9a825', icon: <Fuel className="h-5 w-5" /> },
];

export function VehiclesView({
  data,
  updateData,
  showToast,
  selectedVehicleId,
  setSelectedVehicleId,
  subView,
  setSubView,
  pendingLogType,
  clearPendingLogType,
}: VehiclesViewProps) {
  const today = getToday();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Inactive'>('All');
  const [logFilter, setLogFilter] = useState<string>('All');

  // Modals
  const [vehicleModal, setVehicleModal] = useState<{ open: boolean; editing: Vehicle | null }>({
    open: false,
    editing: null,
  });
  const [logModal, setLogModal] = useState<{
    open: boolean;
    type: VehicleLogType;
    editingLog: VehicleLog | null;
    editingReminder: VehicleReminder | null;
    presetTitle?: string;
    presetCategory?: string;
  }>({
    open: false,
    type: 'Refuelling',
    editingLog: null,
    editingReminder: null,
  });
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

  // Trigger quick-log modal from Dashboard
  useEffect(() => {
    if (!pendingLogType) return;
    if (data.vehicles.length === 0) {
      setVehicleModal({ open: true, editing: null });
    } else {
      if (!selectedVehicleId || !data.vehicles.some((v) => v.id === selectedVehicleId)) {
        setSelectedVehicleId(data.vehicles[0].id);
      }
      setLogModal({
        open: true,
        type: pendingLogType,
        editingLog: null,
        editingReminder: null,
      });
    }
    clearPendingLogType();
  }, [pendingLogType, clearPendingLogType, data.vehicles, selectedVehicleId, setSelectedVehicleId]);

  const activeCount = data.vehicles.filter((v) => v.active).length;
  const filteredVehicles = data.vehicles.filter((v) => {
    const statusOk =
      statusFilter === 'All' || (statusFilter === 'Active' ? v.active : !v.active);
    const q = search.toLowerCase();
    const textOk = `${v.name} ${v.make} ${v.model} ${v.plate}`.toLowerCase().includes(q);
    return statusOk && textOk;
  });

  const currentVehicle =
    data.vehicles.find((v) => v.id === selectedVehicleId) || data.vehicles[0] || null;

  const exportVehicleCsv = (v: Vehicle) => {
    const rows = [
      [
        'Date',
        'Vehicle',
        'Type',
        'Title',
        'Odometer',
        'Litres',
        'Price/L',
        'Amount',
        'Place',
        'Driver',
        'Paid by staff',
        'Staff paid amount',
        'Notes',
      ],
      ...vehicleLogs(data, v.id).map((l) => [
        l.date,
        vehicleName(data, l.vehicleId),
        l.type,
        logLabel(l),
        l.odo,
        l.litres,
        l.price,
        l.amount,
        l.place,
        staffName(data, l.driver),
        l.paidByStaffId ? staffName(data, l.paidByStaffId) : '',
        l.paidByStaffAmount || '',
        l.notes,
      ]),
    ];
    downloadFile(`vehicle-${v.id}-${today}.csv`, 'text/csv', toCsv(rows));
    showToast('Vehicle CSV exported');
  };

  // --- Vehicle Detail View ---
  const renderDetail = () => {
    if (!currentVehicle) {
      return null;
    }
    const v = currentVehicle;
    const allLogs = vehicleLogs(data, v.id).sort((a, b) =>
      (b.date || '').localeCompare(a.date || '')
    );
    const shownLogs = logFilter === 'All' ? allLogs : allLogs.filter((l) => l.type === logFilter);
    const economy = fuelEconomy(data, v.id);
    const pnl = computeVehiclePnL(data, v, getCurrentMonth());
    const totalExpense = allLogs
      .filter((l) => ['Expense', 'Service', 'Refuelling'].includes(l.type))
      .reduce((a, l) => a + (Number(l.amount) || 0), 0);
    const totalIncome = allLogs
      .filter((l) => ['Income', 'Route'].includes(l.type))
      .reduce((a, l) => a + (Number(l.amount) || 0), 0);
    const reminders = data.reminders
      .filter((r) => r.vehicleId === v.id)
      .slice()
      .sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0));

    const filterTabs = [
      'All',
      'Refuelling',
      'Expense',
      'Income',
      'Service',
      'Route',
      'Reading',
      'Checklist',
    ];

    return (
      <div>
        <PageHead
          backButton={
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="inline-flex items-center gap-1 text-[11px] font-extrabold text-teal hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> All vehicles
            </button>
          }
          eyebrow="Vehicle file"
          title={v.name}
          subtitle={[v.make, v.model, v.plate].filter(Boolean).join(' · ') || 'Vehicle record'}
          action={
            <button
              type="button"
              onClick={() => setVehicleModal({ open: true, editing: v })}
              className={`${btnTeal} w-full sm:w-auto`}
            >
              <Pencil className="h-3.5 w-3.5" /> Edit vehicle
            </button>
          }
        />

        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <StatCard
            label="Odometer"
            value={Number(v.odo || 0).toLocaleString('en-PK')}
            sub="kilometres"
            icon={<Gauge className="h-4 w-4" />}
            iconBg="bg-teal-soft text-teal"
          />
          <StatCard
            label="Fuel economy"
            value={economy ? `${economy.toFixed(1)} km/L` : '—'}
            sub={economy ? 'Full-tank method' : 'Record 2 full tanks'}
            icon={<Fuel className="h-4 w-4" />}
            iconBg="bg-gold-soft text-gold"
          />
          <StatCard
            label="Expenses"
            value={fmt(totalExpense)}
            sub="recorded costs"
            icon={<ArrowDownRight className="h-4 w-4" />}
            iconBg="bg-orange-soft text-orange"
          />
          <StatCard
            label="Income"
            value={fmt(totalIncome)}
            sub="recorded income"
            icon={<ArrowUpRight className="h-4 w-4" />}
            iconBg="bg-green-soft text-green"
          />
        </div>

        {pnl.mileageDropAlert && pnl.latestFuelEconomy && pnl.fuelEconomyAvg && (
          <div className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-red/25 bg-red-soft p-3 text-xs text-red">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <b className="font-extrabold">Fuel mileage drop alert</b>
              <p className="mt-0.5 text-[11px] opacity-90">
                Latest full-tank economy is <strong>{pnl.latestFuelEconomy.toFixed(1)} km/L</strong>{' '}
                — more than 15% below the previous average of{' '}
                <strong>{pnl.fuelEconomyAvg.toFixed(1)} km/L</strong>. Consider checking tyre
                pressure, air filter, or servicing.
              </p>
            </div>
          </div>
        )}

        <Panel>
          <PanelHead
            title="Documents & papers"
            subtitle="Store registration, insurance, token tax, or fitness certificate photos."
          />
          <AttachmentManager
            attachments={v.attachments || []}
            label="Vehicle papers"
            hint="Tap Camera or Upload to store vehicle documents safely on this device."
            onChange={(next) => {
              updateData((prev) => ({
                ...prev,
                vehicles: prev.vehicles.map((x) =>
                  x.id === v.id ? { ...x, attachments: next } : x
                ),
              }));
              showToast('Vehicle documents updated');
            }}
            onError={(m) => showToast(m)}
          />
        </Panel>

        <Panel>
          <PanelHead title="Record an entry" subtitle="Choose what happened to this vehicle." />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {LOG_ENTRY_BUTTONS.map((btn) => (
              <button
                key={btn.type}
                type="button"
                onClick={() =>
                  setLogModal({
                    open: true,
                    type: btn.type,
                    editingLog: null,
                    editingReminder: null,
                  })
                }
                className="flex min-h-[82px] flex-col items-start justify-center rounded-[14px] border border-line bg-white p-3 text-left transition-colors hover:bg-[#f8fafc]"
              >
                <span
                  className="grid h-10 w-10 place-items-center rounded-full text-white"
                  style={{ backgroundColor: btn.color }}
                >
                  {btn.icon}
                </span>
                <b className="mt-2 block text-[12px] font-extrabold text-ink">{btn.label}</b>
              </button>
            ))}
          </div>
        </Panel>

        <Panel>
          <PanelHead
            title="Vehicle history"
            subtitle={`${allLogs.length} total entries.`}
            action={
              <button type="button" onClick={() => exportVehicleCsv(v)} className={btnLink}>
                Export CSV ↓
              </button>
            }
          />
          <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
            {filterTabs.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setLogFilter(t)}
                className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-[10px] font-extrabold transition-colors ${
                  logFilter === t
                    ? 'border-navy bg-navy text-white'
                    : 'border-line bg-white text-muted hover:text-ink'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {shownLogs.length === 0 ? (
            <EmptyState description="No entries for this filter." />
          ) : (
            <div>
              {shownLogs.map((l, i) => (
                <div
                  key={l.id}
                  className={`flex flex-wrap items-center gap-3 py-3 ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <div
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-[13px] ${
                      l.type === 'Income'
                        ? 'bg-green-soft text-green'
                        : l.type === 'Expense' || l.type === 'Refuelling'
                        ? 'bg-orange-soft text-orange'
                        : 'bg-teal-soft text-teal'
                    }`}
                  >
                    {l.type === 'Refuelling' ? (
                      <Fuel className="h-4 w-4" />
                    ) : l.type === 'Service' ? (
                      <Wrench className="h-4 w-4" />
                    ) : l.type === 'Income' ? (
                      <ArrowUpRight className="h-4 w-4" />
                    ) : l.type === 'Expense' ? (
                      <ArrowDownRight className="h-4 w-4" />
                    ) : l.type === 'Route' ? (
                      <Route className="h-4 w-4" />
                    ) : l.type === 'Checklist' ? (
                      <CheckSquare className="h-4 w-4" />
                    ) : (
                      <Gauge className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <b
                        className={`block truncate text-[12px] font-extrabold ${
                          l.type === 'Checklist' && l.done ? 'text-muted line-through' : 'text-ink'
                        }`}
                      >
                        {logLabel(l)}
                      </b>
                      {(l.attachments?.length || 0) > 0 && (
                        <span
                          title={`${l.attachments!.length} attachment(s)`}
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-teal-soft px-1.5 py-0.5 text-[9px] font-extrabold text-teal"
                        >
                          <Paperclip className="h-2.5 w-2.5" />
                          {l.attachments!.length}
                        </span>
                      )}
                    </div>
                    <small className="mt-1 block text-[10px] text-muted">
                      {l.date || ''}
                      {l.odo ? ` · ${Number(l.odo).toLocaleString('en-PK')} km` : ''}
                      {l.litres ? ` · ${l.litres} L` : ''}
                      {l.price ? ` @ ${fmt(l.price)}/L` : ''}
                      {l.driver ? ` · ${staffName(data, l.driver)}` : ''}
                      {l.paidToStaffId
                        ? ` · Paid ${fmt(l.paidToStaffAmount)} to ${staffName(data, l.paidToStaffId)}`
                        : ''}
                    </small>
                    {(l.fuelEntryMethod || l.odoEntryMethod) && (
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[9px] font-extrabold">
                        {l.fuelEntryMethod && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 ${
                              l.fuelEntryMethod === 'camera'
                                ? 'bg-green-soft text-green'
                                : l.fuelEntryMethod === 'camera_edited'
                                ? 'bg-gold-soft text-[#8a6409]'
                                : 'bg-[#edf3f6] text-muted'
                            }`}
                          >
                            Pump:{' '}
                            {l.fuelEntryMethod === 'camera'
                              ? 'Camera scan'
                              : l.fuelEntryMethod === 'camera_edited'
                              ? 'Camera (edited)'
                              : 'Manual'}
                          </span>
                        )}
                        {l.odoEntryMethod && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 ${
                              l.odoEntryMethod === 'camera'
                                ? 'bg-green-soft text-green'
                                : l.odoEntryMethod === 'camera_edited'
                                ? 'bg-gold-soft text-[#8a6409]'
                                : 'bg-[#edf3f6] text-muted'
                            }`}
                          >
                            Odo:{' '}
                            {l.odoEntryMethod === 'camera'
                              ? 'Camera scan'
                              : l.odoEntryMethod === 'camera_edited'
                              ? 'Camera (edited)'
                              : 'Manual'}
                          </span>
                        )}
                      </div>
                    )}
                    {l.paidByStaffId && (
                      <small className="mt-0.5 block text-[10px] font-bold text-orange">
                        Paid by {staffName(data, l.paidByStaffId)} ({fmt(l.paidByStaffAmount || l.amount || 0)}) · added to staff balance
                      </small>
                    )}
                    {l.notes && (
                      <small className="mt-0.5 block text-[10px] text-muted">{l.notes}</small>
                    )}
                  </div>
                  <div className="ml-auto flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <b className="tabular-nums block text-[12px] font-extrabold text-ink">
                        {l.amount ? fmt(l.amount) : l.distance ? `${l.distance} km` : '—'}
                      </b>
                      <small className="block text-[10px] text-muted">{l.type}</small>
                    </div>
                    {l.type === 'Checklist' && (
                      <button
                        type="button"
                        onClick={() => {
                          updateData((prev) => ({
                            ...prev,
                            logs: prev.logs.map((x) =>
                              x.id === l.id ? { ...x, done: !x.done } : x
                            ),
                          }));
                          showToast(l.done ? 'Checklist item reopened' : 'Checklist item completed');
                        }}
                        className="rounded-[9px] border border-line px-2 py-1 text-[10px] font-bold text-navy hover:bg-[#f4f7fa]"
                      >
                        {l.done ? 'Undo' : 'Done'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setLogModal({
                          open: true,
                          type: l.type,
                          editingLog: l,
                          editingReminder: null,
                        })
                      }
                      aria-label="Edit entry"
                      className="grid h-8 w-8 place-items-center rounded-[9px] border border-line text-navy hover:bg-[#f4f7fa]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          open: true,
                          title: 'Delete vehicle entry',
                          message: `Delete "${logLabel(l)}" (${l.type}) from ${v.name}? Any linked staff payment or reimbursement entry will also be removed.`,
                          confirmLabel: 'Delete',
                          onConfirm: () => {
                            updateData(
                              (prev) => ({
                                ...prev,
                                logs: prev.logs.filter((x) => x.id !== l.id),
                                payroll: prev.payroll.filter((p) => p.linkedVehicleLogId !== l.id),
                                cashbook: removeCashbookLink(prev.cashbook, 'vehicle_log', l.id),
                              }),
                              { undoable: true }
                            );
                            setConfirmState((s) => ({ ...s, open: false }));
                            showToast('Vehicle entry deleted', true);
                          },
                        })
                      }
                      aria-label="Delete entry"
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

        <Panel>
          <PanelHead
            title="Reminders"
            subtitle="Service and renewal reminders for this vehicle."
            action={
              <button
                type="button"
                onClick={() =>
                  setLogModal({
                    open: true,
                    type: 'Reminder',
                    editingLog: null,
                    editingReminder: null,
                  })
                }
                className={btnLink}
              >
                + Add reminder
              </button>
            }
          />
          {reminders.length === 0 ? (
            <EmptyState description="No reminders set for this vehicle." />
          ) : (
            <div className="mb-3">
              {reminders.map((r, i) => {
                const isDue = reminderIsDue(r, v);
                return (
                  <div
                    key={r.id}
                    className={`flex flex-wrap items-center gap-3 py-3 ${
                      i > 0 ? 'border-t border-[#edf1f4]' : ''
                    }`}
                  >
                    <div
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-[13px] ${
                        r.done ? 'bg-green-soft text-green' : 'bg-orange-soft text-orange'
                      }`}
                    >
                      <Bell className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <b className="block truncate text-[12px] font-extrabold text-ink">{r.title}</b>
                      <small className="mt-1 block text-[10px] text-muted">
                        {r.category || 'Reminder'} · {r.dueDate || 'No date'}
                        {r.dueOdo ? ` · ${Number(r.dueOdo).toLocaleString('en-PK')} km` : ''}
                      </small>
                      {r.notes && <small className="block text-[10px] text-muted">{r.notes}</small>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <StatusPill status={r.done ? 'Paid' : isDue ? 'Unpaid' : 'Partial'} />
                      <button
                        type="button"
                        onClick={() => {
                          updateData((prev) => ({
                            ...prev,
                            reminders: prev.reminders.map((x) =>
                              x.id === r.id ? { ...x, done: !x.done } : x
                            ),
                          }));
                          showToast(r.done ? 'Reminder reopened' : 'Reminder completed');
                        }}
                        className="rounded-[9px] border border-line px-2.5 py-1.5 text-[10px] font-bold text-navy hover:bg-[#f4f7fa]"
                      >
                        {r.done ? 'Reopen' : 'Mark done'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: 'Delete reminder',
                            message: `Delete reminder "${r.title}"?`,
                            confirmLabel: 'Delete',
                            onConfirm: () => {
                              updateData(
                                (prev) => ({
                                  ...prev,
                                  reminders: prev.reminders.filter((x) => x.id !== r.id),
                                }),
                                { undoable: true }
                              );
                              setConfirmState((s) => ({ ...s, open: false }));
                              showToast('Reminder deleted', true);
                            },
                          })
                        }
                        aria-label="Delete reminder"
                        className="grid h-8 w-8 place-items-center rounded-[9px] bg-red-soft text-red"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-3 border-t border-[#edf1f4] pt-3">
            <div className="mb-2 text-[11px] font-extrabold text-muted">Quick setup reminders</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {REMINDER_TEMPLATES.map((tpl) => (
                <div
                  key={tpl.title}
                  className="flex items-center justify-between gap-2 rounded-[12px] border border-line bg-[#fafcfd] px-3 py-2"
                >
                  <div>
                    <b className="block text-[11px] font-extrabold text-ink">{tpl.title}</b>
                    <small className="text-[10px] text-muted">{tpl.hint}</small>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setLogModal({
                        open: true,
                        type: 'Reminder',
                        editingLog: null,
                        editingReminder: null,
                        presetTitle: tpl.title,
                        presetCategory: tpl.category,
                      })
                    }
                    className="rounded-full border border-[#6a1b9a]/30 px-3 py-1 text-[10px] font-extrabold text-[#6a1b9a] hover:bg-[#6a1b9a]/5"
                  >
                    Set up
                  </button>
                </div>
              ))}
            </div>
          </div>
        </Panel>
      </div>
    );
  };

  return (
    <div>
      {subView === 'detail' && currentVehicle ? (
        renderDetail()
      ) : (
        <div>
          <PageHead
            eyebrow="Fleet management"
            title="Vehicles"
            subtitle={`${activeCount} active vehicle${activeCount === 1 ? '' : 's'} · maintenance and running costs.`}
            action={
              <button
                type="button"
                onClick={() => setVehicleModal({ open: true, editing: null })}
                className={`${btnTeal} w-full sm:w-auto`}
              >
                <Plus className="h-3.5 w-3.5" /> Add vehicle
              </button>
            }
          />

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search vehicle or registration…"
              className="min-w-[160px] flex-1 rounded-[12px] border border-line bg-white px-3 py-2.5 text-[12px] text-ink"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | 'Active' | 'Inactive')}
              className="min-w-[125px] rounded-[11px] border border-line bg-white px-3 py-2.5 text-[12px] text-ink"
            >
              <option value="All">All vehicles</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          {filteredVehicles.length === 0 ? (
            <Panel>
              <EmptyState
                title="No vehicle records found"
                description="Add your first vehicle to start tracking fuel, service and running costs."
              />
            </Panel>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredVehicles.map((v) => {
                const vLogs = vehicleLogs(data, v.id);
                const exp = vLogs
                  .filter((l) => ['Expense', 'Service', 'Refuelling'].includes(l.type))
                  .reduce((a, l) => a + (Number(l.amount) || 0), 0);
                return (
                  <article
                    key={v.id}
                    className="card-shadow rounded-[16px] border border-line bg-white p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="m-0 text-[14px] font-extrabold text-ink">{v.name}</h3>
                        <p className="m-0 mt-1 text-[10px] text-muted">
                          {[v.make, v.model, v.year, v.plate].filter(Boolean).join(' · ') ||
                            'Vehicle profile'}
                        </p>
                      </div>
                      <StatusPill status={v.active ? 'Present' : 'Absent'} />
                    </div>

                    <div className="my-3 grid grid-cols-2 gap-2">
                      <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
                        <small className="block text-[9px] text-muted">Odometer</small>
                        <b className="tabular-nums mt-0.5 block text-[11px] font-extrabold text-ink">
                          {Number(v.odo || 0).toLocaleString('en-PK')} km
                        </b>
                      </div>
                      <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
                        <small className="block text-[9px] text-muted">Fuel</small>
                        <b className="mt-0.5 block text-[11px] font-extrabold text-ink">
                          {v.fuel || 'Not set'}
                        </b>
                      </div>
                      <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
                        <small className="block text-[9px] text-muted">Expenses logged</small>
                        <b className="tabular-nums mt-0.5 block text-[11px] font-extrabold text-ink">
                          {fmt(exp)}
                        </b>
                      </div>
                      <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
                        <small className="block text-[9px] text-muted">Entries</small>
                        <b className="tabular-nums mt-0.5 block text-[11px] font-extrabold text-ink">
                          {vLogs.length}
                        </b>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedVehicleId(v.id);
                          setSubView('detail');
                        }}
                        className="rounded-[9px] bg-teal px-3 py-1.5 text-[10px] font-bold text-white hover:bg-[#0a8786]"
                      >
                        Open records
                      </button>
                      <button
                        type="button"
                        onClick={() => setVehicleModal({ open: true, editing: v })}
                        className="rounded-[9px] border border-line px-3 py-1.5 text-[10px] font-bold text-navy hover:bg-[#f4f7fa]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => exportVehicleCsv(v)}
                        className="rounded-[9px] border border-line px-2.5 py-1.5 text-[10px] font-bold text-navy hover:bg-[#f4f7fa]"
                      >
                        <Download className="h-3 w-3" />
                      </button>
                      {v.active ? (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              open: true,
                              title: 'Archive vehicle',
                              message: `Archive ${v.name}? Existing history and entries are retained.`,
                              confirmLabel: 'Archive',
                              onConfirm: () => {
                                updateData((prev) => ({
                                  ...prev,
                                  vehicles: prev.vehicles.map((x) =>
                                    x.id === v.id ? { ...x, active: false } : x
                                  ),
                                }));
                                setConfirmState((s) => ({ ...s, open: false }));
                                showToast('Vehicle archived; history retained');
                              },
                            })
                          }
                          className="rounded-[9px] bg-red-soft px-3 py-1.5 text-[10px] font-bold text-red hover:bg-[#f8d7dc]"
                        >
                          Archive
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            updateData((prev) => ({
                              ...prev,
                              vehicles: prev.vehicles.map((x) =>
                                x.id === v.id ? { ...x, active: true } : x
                              ),
                            }));
                            showToast('Vehicle restored');
                          }}
                          className="rounded-[9px] bg-[#edf3f6] px-3 py-1.5 text-[10px] font-bold text-navy"
                        >
                          Restore
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <p className="my-4 text-center text-[9px] text-[#9aa7b2]">
            Record fuel, expenses, income, service, routes, readings and reminders for each vehicle.
          </p>
        </div>
      )}

      {/* Add / Edit Vehicle Modal */}
      <VehicleFormModal
        open={vehicleModal.open}
        editing={vehicleModal.editing}
        onClose={() => setVehicleModal({ open: false, editing: null })}
        onSave={(payload) => {
          if (vehicleModal.editing) {
            updateData((prev) => ({
              ...prev,
              vehicles: prev.vehicles.map((x) =>
                x.id === vehicleModal.editing!.id ? { ...x, ...payload } : x
              ),
            }));
            showToast('Vehicle updated');
          } else {
            const newId = uid();
            updateData((prev) => ({
              ...prev,
              vehicles: [...prev.vehicles, { ...payload, id: newId }],
            }));
            setSelectedVehicleId(newId);
            showToast('Vehicle added');
          }
          setVehicleModal({ open: false, editing: null });
        }}
        showToast={showToast}
      />

      {/* Add / Edit Log or Reminder Modal */}
      {currentVehicle && (
        <VehicleLogModal
          open={logModal.open}
          type={logModal.type}
          vehicle={currentVehicle}
          staff={data.staff}
          cashbook={data.cashbook}
          defaultAutoLink={Boolean(data.settings.autoLinkCashbook)}
          editingLog={logModal.editingLog}
          presetTitle={logModal.presetTitle}
          presetCategory={logModal.presetCategory}
          onClose={() =>
            setLogModal((m) => ({ ...m, open: false, editingLog: null, editingReminder: null }))
          }
          onSaveLog={(log, staffLink, syncCashbook) => {
            updateData((prev) => {
              const exists = prev.logs.some((x) => x.id === log.id);
              const nextLogs = exists
                ? prev.logs.map((x) => (x.id === log.id ? log : x))
                : [...prev.logs, log];
              const maxOdo = Math.max(
                prev.vehicles.find((v) => v.id === log.vehicleId)?.odo || 0,
                Number(log.odo) || 0,
                Number(log.endOdo) || 0
              );
              const nextVehicles = prev.vehicles.map((v) =>
                v.id === log.vehicleId ? { ...v, odo: maxOdo } : v
              );
              // Keep linked payroll entry in sync (Custom payment for Income, Reimbursement for paid-by-staff costs)
              let nextPayroll = prev.payroll.filter((p) => p.linkedVehicleLogId !== log.id);
              if (staffLink && staffLink.amount > 0 && staffLink.staffId) {
                nextPayroll = [
                  ...nextPayroll,
                  {
                    id: uid(),
                    staffId: staffLink.staffId,
                    kind: staffLink.kind,
                    amount: staffLink.amount,
                    date: log.date,
                    note: staffLink.note,
                    linkedVehicleLogId: log.id,
                  },
                ];
              }
              const amt = Number(log.amount) || 0;
              const isIn = log.type === 'Income' || log.type === 'Route';
              const nextCashbook =
                syncCashbook && amt > 0
                  ? upsertCashbookLink(prev.cashbook, {
                      source: { kind: 'vehicle_log', id: log.id },
                      direction: isIn ? 'In' : 'Out',
                      date: log.date,
                      amount: amt,
                      category: log.type === 'Refuelling' ? 'Fuel' : log.type,
                      account: log.paidByStaffId
                        ? `Paid by ${staffName(prev, log.paidByStaffId)}`
                        : log.method || 'Cash',
                      party: currentVehicle.name,
                      note: logLabel(log),
                    })
                  : removeCashbookLink(prev.cashbook, 'vehicle_log', log.id);
              return {
                ...prev,
                logs: nextLogs,
                vehicles: nextVehicles,
                payroll: nextPayroll,
                cashbook: nextCashbook,
              };
            });
            showToast(logModal.editingLog ? `${log.type} updated` : `${log.type} entry saved`);
            setLogModal((m) => ({ ...m, open: false, editingLog: null }));
          }}
          onSaveReminder={(rem) => {
            updateData((prev) => ({ ...prev, reminders: [...prev.reminders, rem] }));
            showToast('Reminder saved');
            setLogModal((m) => ({ ...m, open: false }));
          }}
          showToast={showToast}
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

function VehicleFormModal({
  open,
  editing,
  onClose,
  onSave,
  showToast,
}: {
  open: boolean;
  editing: Vehicle | null;
  onClose: () => void;
  onSave: (v: Omit<Vehicle, 'id'>) => void;
  showToast: (msg: string) => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState('Car');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [plate, setPlate] = useState('');
  const [fuel, setFuel] = useState('Petrol');
  const [capacity, setCapacity] = useState('');
  const [odo, setOdo] = useState('0');
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setType(editing.type || 'Car');
      setMake(editing.make || '');
      setModel(editing.model || '');
      setYear(editing.year || '');
      setPlate(editing.plate || '');
      setFuel(editing.fuel || 'Petrol');
      setCapacity(editing.capacity || '');
      setOdo(String(editing.odo ?? 0));
      setActive(editing.active !== false);
      setNotes(editing.notes || '');
      setAttachments(editing.attachments || []);
    } else {
      setName('');
      setType('Car');
      setMake('');
      setModel('');
      setYear('');
      setPlate('');
      setFuel('Petrol');
      setCapacity('');
      setOdo('0');
      setActive(true);
      setNotes('');
      setAttachments([]);
    }
  }, [open, editing]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Enter a vehicle name');
      return;
    }
    const nextOdo = Number(odo) || 0;
    if (editing && nextOdo < Number(editing.odo)) {
      showToast('Odometer cannot be reduced below the existing reading');
      return;
    }
    onSave({
      name: name.trim(),
      type,
      make: make.trim(),
      model: model.trim(),
      year: year.trim(),
      plate: plate.trim(),
      fuel,
      capacity: capacity.trim(),
      odo: nextOdo,
      active,
      notes: notes.trim(),
      attachments,
    });
  };

  return (
    <>
      <Modal open={open} title={editing ? 'Edit vehicle' : 'Add vehicle'} onClose={onClose}>
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Field label="Vehicle name">
              <input
                className={inputCls}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="e.g. Honda City"
              />
            </Field>
            <Field label="Vehicle type">
              <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
                {['Car', 'Van', 'Bus', 'Pickup', 'Motorcycle', 'Other'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Manufacturer">
              <input className={inputCls} value={make} onChange={(e) => setMake(e.target.value)} />
            </Field>
            <Field label="Model">
              <input className={inputCls} value={model} onChange={(e) => setModel(e.target.value)} />
            </Field>
            <Field label="Year">
              <input
                className={inputCls}
                type="number"
                min={1900}
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </Field>
            <Field label="Registration number">
              <input className={inputCls} value={plate} onChange={(e) => setPlate(e.target.value)} />
            </Field>
            <Field label="Fuel type">
              <select className={inputCls} value={fuel} onChange={(e) => setFuel(e.target.value)}>
                {FUEL_TYPES.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </Field>
            <Field label="Fuel capacity (L)">
              <input
                className={inputCls}
                type="number"
                step="0.1"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </Field>
            <Field label="Current odometer (km)">
              <div className="flex gap-1.5">
                <input
                  className={inputCls}
                  type="number"
                  min={0}
                  value={odo}
                  onChange={(e) => setOdo(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  title="Scan odometer via camera"
                  aria-label="Scan odometer via camera"
                  className="grid h-[40px] w-[42px] shrink-0 place-items-center rounded-[11px] bg-teal-soft text-teal transition-colors hover:bg-[#cfeceb]"
                >
                  <Camera className="h-4 w-4" />
                </button>
              </div>
            </Field>
            <Field label="Active">
              <label className="mt-2 flex items-center gap-2 text-[12px] font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
                Vehicle is active
              </label>
            </Field>
            <Field label="Notes" full>
              <textarea
                className={`${inputCls} min-h-[70px]`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
            <div className="col-span-full">
              <AttachmentManager
                attachments={attachments}
                onChange={setAttachments}
                label="Vehicle papers & documents"
                hint="Upload registration book, insurance, or fitness certificate photos."
                onError={(m) => showToast(m)}
              />
            </div>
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

      <ScannerModal
        open={scannerOpen}
        mode="odometer"
        onClose={() => setScannerOpen(false)}
        onApplyOdometer={(km) => {
          setOdo(String(km));
          showToast(`Odometer filled: ${km.toLocaleString('en-PK')} km`);
        }}
      />
    </>
  );
}

function VehicleLogModal({
  open,
  type,
  vehicle,
  staff,
  cashbook,
  defaultAutoLink,
  editingLog,
  presetTitle,
  presetCategory,
  onClose,
  onSaveLog,
  onSaveReminder,
  showToast,
}: {
  open: boolean;
  type: VehicleLogType;
  vehicle: Vehicle;
  staff: AppData['staff'];
  cashbook: AppData['cashbook'];
  defaultAutoLink: boolean;
  editingLog: VehicleLog | null;
  presetTitle?: string;
  presetCategory?: string;
  onClose: () => void;
  onSaveLog: (
    log: VehicleLog,
    staffLink?: {
      staffId: string;
      amount: number;
      kind: 'Custom payment' | 'Reimbursement';
      note: string;
    },
    syncCashbook?: boolean
  ) => void;
  onSaveReminder: (rem: VehicleReminder) => void;
  showToast: (msg: string) => void;
}) {
  const today = getToday();
  const [date, setDate] = useState(today);
  const [odo, setOdo] = useState(String(vehicle.odo || 0));
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [fuel, setFuel] = useState(vehicle.fuel || 'Petrol');
  const [litres, setLitres] = useState('');
  const [price, setPrice] = useState('');
  const [fullTank, setFullTank] = useState(false);
  const [place, setPlace] = useState('');
  const [driver, setDriver] = useState('');
  const [method, setMethod] = useState('Cash');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startOdo, setStartOdo] = useState(String(vehicle.odo || 0));
  const [endOdo, setEndOdo] = useState(String(vehicle.odo || 0));
  const [duration, setDuration] = useState('0');
  const [dueDate, setDueDate] = useState('');
  const [dueOdo, setDueOdo] = useState('');

  // Income paid to staff (reduces remaining balance)
  const [staffPayment, setStaffPayment] = useState('0');
  const [paidStaffId, setPaidStaffId] = useState('');

  // Expense / Service / Refuelling paid BY staff (Reimbursement — increases remaining balance)
  const [isPaidByStaff, setIsPaidByStaff] = useState(false);
  const [paidByStaffId, setPaidByStaffId] = useState('');
  const [paidByStaffAmount, setPaidByStaffAmount] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [syncCashbook, setSyncCashbook] = useState(false);

  // Scanner state
  const [scanner, setScanner] = useState<{
    open: boolean;
    mode: 'odometer' | 'fuel-pump';
    target: 'odo' | 'startOdo' | 'endOdo';
  }>({ open: false, mode: 'odometer', target: 'odo' });

  useEffect(() => {
    if (!open) return;
    if (editingLog) {
      setDate(editingLog.date || today);
      setOdo(String(editingLog.odo ?? vehicle.odo ?? 0));
      setTitle(editingLog.title || '');
      setCategory(editingLog.category || '');
      setAmount(editingLog.amount != null ? String(editingLog.amount) : '');
      setFuel(editingLog.fuel || vehicle.fuel || 'Petrol');
      setLitres(editingLog.litres != null ? String(editingLog.litres) : '');
      setPrice(editingLog.price != null ? String(editingLog.price) : '');
      setFullTank(Boolean(editingLog.fullTank));
      setPlace(editingLog.place || '');
      setDriver(editingLog.driver || '');
      setMethod(editingLog.method || 'Cash');
      setReason(editingLog.reason || '');
      setNotes(editingLog.notes || '');
      setOrigin(editingLog.origin || '');
      setDestination(editingLog.destination || '');
      setStartOdo(String(editingLog.startOdo ?? vehicle.odo ?? 0));
      setEndOdo(String(editingLog.endOdo ?? vehicle.odo ?? 0));
      setDuration(String(editingLog.duration ?? 0));
      setStaffPayment(String(editingLog.paidToStaffAmount || 0));
      setPaidStaffId(editingLog.paidToStaffId || '');
      setIsPaidByStaff(Boolean(editingLog.paidByStaffId));
      setPaidByStaffId(editingLog.paidByStaffId || '');
      setPaidByStaffAmount(
        editingLog.paidByStaffAmount != null ? String(editingLog.paidByStaffAmount) : ''
      );
      setAttachments(editingLog.attachments || []);
      setSyncCashbook(
        cashbook.some(
          (c) => c.linkedSource?.kind === 'vehicle_log' && c.linkedSource?.id === editingLog.id
        )
      );
    } else {
      setDate(today);
      setOdo(String(vehicle.odo || 0));
      setTitle(presetTitle || '');
      setCategory(
        presetCategory ||
          (type === 'Service'
            ? 'Oil Change'
            : type === 'Checklist'
            ? 'Inspection'
            : type === 'Reminder'
            ? 'Service'
            : '')
      );
      setAmount('');
      setFuel(vehicle.fuel || 'Petrol');
      setLitres('');
      setPrice('');
      setFullTank(false);
      setPlace('');
      setDriver('');
      setMethod('Cash');
      setReason('');
      setNotes('');
      setOrigin('');
      setDestination('');
      setStartOdo(String(vehicle.odo || 0));
      setEndOdo(String(vehicle.odo || 0));
      setDuration('0');
      setDueDate('');
      setDueOdo('');
      setStaffPayment('0');
      setPaidStaffId('');
      setIsPaidByStaff(false);
      setPaidByStaffId('');
      setPaidByStaffAmount('');
      setAttachments([]);
      setSyncCashbook(defaultAutoLink);
    }
  }, [open, type, editingLog, vehicle, presetTitle, presetCategory, today, cashbook, defaultAutoLink]);

  const computeEffectiveCost = () => {
    if (type === 'Refuelling') {
      return Number(amount) || (Number(litres) || 0) * (Number(price) || 0);
    }
    return Number(amount) || 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (type === 'Reminder') {
      if (!title.trim()) {
        showToast('Enter a reminder title');
        return;
      }
      onSaveReminder({
        id: uid(),
        vehicleId: vehicle.id,
        title: title.trim(),
        category: category || 'Service',
        dueDate,
        dueOdo: Number(dueOdo) || 0,
        notes: notes.trim(),
        done: false,
        createdAt: new Date().toISOString(),
      });
      return;
    }

    const base: VehicleLog = {
      id: editingLog?.id || uid(),
      type,
      vehicleId: vehicle.id,
      date: date || today,
      createdAt: editingLog?.createdAt || new Date().toISOString(),
      attachments,
    };

    // Validate "Payment by staff" for Refuelling, Service, Expense
    const isCostType = type === 'Refuelling' || type === 'Service' || type === 'Expense';
    const effectiveCost = computeEffectiveCost();
    const staffReimbAmount = isPaidByStaff ? Number(paidByStaffAmount) || effectiveCost : 0;
    if (isCostType && isPaidByStaff) {
      if (!paidByStaffId) {
        showToast('Select the staff member who made this payment');
        return;
      }
      if (staffReimbAmount <= 0) {
        showToast('Enter a valid amount paid by staff');
        return;
      }
    }

    if (type === 'Refuelling') {
      const lVal = Number(litres) || 0;
      const pVal = Number(price) || 0;
      const aVal = Number(amount) || (lVal && pVal ? Number((lVal * pVal).toFixed(2)) : 0);
      if (!lVal && !aVal) {
        showToast('Enter litres or total cost');
        return;
      }
      onSaveLog(
        {
          ...base,
          odo: Number(odo) || vehicle.odo,
          fuel,
          litres: lVal,
          price: pVal,
          amount: aVal,
          place,
          driver,
          fullTank,
          notes,
          ...(isPaidByStaff
            ? { paidByStaffId, paidByStaffAmount: staffReimbAmount }
            : {}),
        },
        isPaidByStaff
          ? {
              staffId: paidByStaffId,
              amount: staffReimbAmount,
              kind: 'Reimbursement',
              note: `Fuel paid by staff (${vehicle.name}): ${lVal ? `${lVal} L` : ''}${place ? ` · ${place}` : ''}`,
            }
          : undefined,
        syncCashbook
      );
      return;
    }

    if (type === 'Route') {
      const sO = Number(startOdo) || 0;
      const eO = Number(endOdo) || 0;
      if (eO < sO) {
        showToast('End odometer must be greater than or equal to start odometer');
        return;
      }
      onSaveLog(
        {
          ...base,
          origin,
          destination,
          startOdo: sO,
          endOdo: eO,
          distance: Math.max(0, eO - sO),
          amount: Number(amount) || 0,
          duration: Number(duration) || 0,
          driver,
          notes,
        },
        undefined,
        syncCashbook
      );
      return;
    }

    if (type === 'Reading') {
      onSaveLog({
        ...base,
        odo: Number(odo) || 0,
        driver,
        notes,
      });
      return;
    }

    if (type === 'Checklist') {
      onSaveLog({
        ...base,
        title: title.trim(),
        category: category || 'Inspection',
        notes,
        done: editingLog?.done || false,
      });
      return;
    }

    // Service, Expense, Income
    const amt = Number(amount) || 0;
    const sp = Number(staffPayment) || 0;
    if (type === 'Income' && sp > 0) {
      if (sp > amt) {
        showToast('Staff payment must be between zero and the income amount');
        return;
      }
      if (!paidStaffId) {
        showToast('Select the staff member who received this payment');
        return;
      }
    }

    const staffLink =
      type === 'Income' && sp > 0
        ? {
            staffId: paidStaffId,
            amount: sp,
            kind: 'Custom payment' as const,
            note: `Vehicle income payment: ${title.trim() || category.trim() || 'Income'}`,
          }
        : isCostType && isPaidByStaff
        ? {
            staffId: paidByStaffId,
            amount: staffReimbAmount,
            kind: 'Reimbursement' as const,
            note: `${type} paid by staff (${vehicle.name}): ${title.trim() || category.trim()}`,
          }
        : undefined;

    onSaveLog(
      {
        ...base,
        odo: Number(odo) || vehicle.odo,
        title: title.trim(),
        category: category.trim(),
        amount: amt,
        place,
        driver,
        method,
        reason,
        notes,
        ...(type === 'Income' && sp > 0 ? { paidToStaffId: paidStaffId, paidToStaffAmount: sp } : {}),
        ...(isCostType && isPaidByStaff
          ? { paidByStaffId, paidByStaffAmount: staffReimbAmount }
          : {}),
      },
      staffLink,
      syncCashbook
    );
  };

  const activeStaff = staff.filter((s) => s.active);

  const renderPaidByStaffSection = () => (
    <div className="col-span-full mt-1 rounded-[12px] border border-line bg-[#fafcfd] p-3">
      <label className="flex cursor-pointer items-center gap-2 text-[12px] font-extrabold text-ink">
        <input
          type="checkbox"
          checked={isPaidByStaff}
          onChange={(e) => {
            const checked = e.target.checked;
            setIsPaidByStaff(checked);
            if (checked && !paidByStaffId && driver) {
              setPaidByStaffId(driver);
            }
            if (checked && !paidByStaffAmount) {
              const c = computeEffectiveCost();
              if (c > 0) setPaidByStaffAmount(String(c));
            }
          }}
        />
        Payment by staff member?
      </label>
      <p className="m-0 mt-1 text-[10px] text-muted">
        If a staff member paid from their own pocket, this records a linked reimbursement and adds it to their remaining balance.
      </p>
      {isPaidByStaff && (
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="Staff member who paid">
            <select
              className={inputCls}
              value={paidByStaffId}
              onChange={(e) => setPaidByStaffId(e.target.value)}
              required
            >
              <option value="">Select staff member</option>
              {activeStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Amount paid by staff (PKR)">
            <input
              className={inputCls}
              type="number"
              min={1}
              step="0.01"
              value={paidByStaffAmount}
              onChange={(e) => setPaidByStaffAmount(e.target.value)}
              placeholder={String(computeEffectiveCost() || '')}
            />
          </Field>
        </div>
      )}
    </div>
  );

  const renderOdoInputWithScan = (
    label: string,
    value: string,
    onChange: (val: string) => void,
    target: 'odo' | 'startOdo' | 'endOdo',
    required = false
  ) => (
    <Field label={label}>
      <div className="flex gap-1.5">
        <input
          className={inputCls}
          type="number"
          min={0}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
        />
        <button
          type="button"
          onClick={() => setScanner({ open: true, mode: 'odometer', target })}
          title="Scan odometer via camera"
          aria-label="Scan odometer via camera"
          className="inline-flex h-[40px] shrink-0 items-center gap-1 rounded-[11px] bg-teal-soft px-2.5 text-[11px] font-extrabold text-teal transition-colors hover:bg-[#cfeceb]"
        >
          <Camera className="h-4 w-4" />
          <span className="hidden sm:inline">Scan</span>
        </button>
      </div>
    </Field>
  );

  return (
    <>
      <Modal
        open={open}
        title={`${editingLog ? 'Edit' : 'Add'} ${type.toLowerCase()}`}
        onClose={onClose}
      >
        <Notice>
          Vehicle: <strong>{vehicle.name}</strong> (Last odometer:{' '}
          {Number(vehicle.odo || 0).toLocaleString('en-PK')} km)
        </Notice>

        {/* Fuel Pump Scanner Banner in Refuelling */}
        {type === 'Refuelling' && (
          <button
            type="button"
            onClick={() => setScanner({ open: true, mode: 'fuel-pump', target: 'odo' })}
            className="mb-3 flex w-full items-center justify-between gap-3 rounded-[14px] border border-[#f59e0b]/40 bg-[#fff8e6] px-3.5 py-2.5 text-left transition-colors hover:bg-[#ffefc7]"
          >
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-[#f59e0b] text-white">
                <ScanLine className="h-4 w-4" />
              </span>
              <div>
                <b className="block text-[12px] font-extrabold text-[#7c4a03]">
                  Scan fuel pump machine
                </b>
                <small className="block text-[10px] text-[#9b6b1f]">
                  Auto-extract total amount, litres, and price per litre
                </small>
              </div>
            </div>
            <Camera className="h-4 w-4 shrink-0 text-[#b45309]" />
          </button>
        )}

        {/* Odometer Scanner Banner in Reading */}
        {type === 'Reading' && (
          <button
            type="button"
            onClick={() => setScanner({ open: true, mode: 'odometer', target: 'odo' })}
            className="mb-3 flex w-full items-center justify-between gap-3 rounded-[14px] border border-[#c2185b]/30 bg-[#fdf2f6] px-3.5 py-2.5 text-left transition-colors hover:bg-[#fae4ec]"
          >
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-[#c2185b] text-white">
                <Camera className="h-4 w-4" />
              </span>
              <div>
                <b className="block text-[12px] font-extrabold text-[#880e4f]">
                  Scan odometer with camera
                </b>
                <small className="block text-[10px] text-[#ad1457]">
                  Take a photo of the dashboard to fill km automatically
                </small>
              </div>
            </div>
            <ScanLine className="h-4 w-4 shrink-0 text-[#c2185b]" />
          </button>
        )}

        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {type !== 'Reminder' && (
              <Field label="Date">
                <input
                  className={inputCls}
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </Field>
            )}

            {type === 'Refuelling' && (
              <>
                {renderOdoInputWithScan('Odometer (km)', odo, setOdo, 'odo', true)}
                <Field label="Fuel type">
                  <select
                    className={inputCls}
                    value={fuel}
                    onChange={(e) => setFuel(e.target.value)}
                  >
                    {FUEL_TYPES.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Total cost (PKR)">
                  <input
                    className={inputCls}
                    type="number"
                    step="0.01"
                    min={0}
                    value={amount}
                    onChange={(e) => {
                      const nextAmt = e.target.value;
                      setAmount(nextAmt);
                      if (isPaidByStaff && (!paidByStaffAmount || paidByStaffAmount === amount)) {
                        setPaidByStaffAmount(nextAmt);
                      }
                      const aN = Number(nextAmt);
                      const pN = Number(price);
                      if (aN > 0 && pN > 0 && !litres) {
                        setLitres((aN / pN).toFixed(2));
                      }
                    }}
                    placeholder="Auto from litres × price"
                  />
                </Field>
                <Field label="Litres">
                  <input
                    className={inputCls}
                    type="number"
                    step="0.01"
                    min={0.01}
                    value={litres}
                    onChange={(e) => {
                      const nextL = e.target.value;
                      setLitres(nextL);
                      const lN = Number(nextL);
                      const pN = Number(price);
                      if (lN > 0 && pN > 0) {
                        const calc = (lN * pN).toFixed(2);
                        setAmount(calc);
                        if (isPaidByStaff && (!paidByStaffAmount || paidByStaffAmount === amount)) {
                          setPaidByStaffAmount(calc);
                        }
                      }
                    }}
                  />
                </Field>
                <Field label="Price per litre (PKR)">
                  <input
                    className={inputCls}
                    type="number"
                    step="0.01"
                    min={0}
                    value={price}
                    onChange={(e) => {
                      const nextP = e.target.value;
                      setPrice(nextP);
                      const lN = Number(litres);
                      const pN = Number(nextP);
                      if (lN > 0 && pN > 0) {
                        const calc = (lN * pN).toFixed(2);
                        setAmount(calc);
                        if (isPaidByStaff && (!paidByStaffAmount || paidByStaffAmount === amount)) {
                          setPaidByStaffAmount(calc);
                        }
                      }
                    }}
                  />
                </Field>
                <Field label="Petrol station">
                  <input
                    className={inputCls}
                    value={place}
                    onChange={(e) => setPlace(e.target.value)}
                  />
                </Field>
                <Field label="Driver">
                  <select
                    className={inputCls}
                    value={driver}
                    onChange={(e) => setDriver(e.target.value)}
                  >
                    <option value="">Not selected</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Full tank?">
                  <label className="mt-2 flex items-center gap-2 text-[12px] font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={fullTank}
                      onChange={(e) => setFullTank(e.target.checked)}
                    />
                    Filled the tank
                  </label>
                </Field>
                {renderPaidByStaffSection()}
              </>
            )}

            {type === 'Route' && (
              <>
                <Field label="Driver">
                  <select
                    className={inputCls}
                    value={driver}
                    onChange={(e) => setDriver(e.target.value)}
                  >
                    <option value="">Not selected</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Origin">
                  <input
                    className={inputCls}
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Destination">
                  <input
                    className={inputCls}
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    required
                  />
                </Field>
                {renderOdoInputWithScan('Start odometer (km)', startOdo, setStartOdo, 'startOdo')}
                {renderOdoInputWithScan('End odometer (km)', endOdo, setEndOdo, 'endOdo')}
                <Field label="Income / value (PKR)">
                  <input
                    className={inputCls}
                    type="number"
                    min={0}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </Field>
                <Field label="Duration (minutes)">
                  <input
                    className={inputCls}
                    type="number"
                    min={0}
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                  />
                </Field>
                <Field label="Notes" full>
                  <textarea
                    className={`${inputCls} min-h-[64px]`}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </Field>
              </>
            )}

            {type === 'Reading' && (
              <>
                {renderOdoInputWithScan('Odometer (km)', odo, setOdo, 'odo', true)}
                <Field label="Driver">
                  <select
                    className={inputCls}
                    value={driver}
                    onChange={(e) => setDriver(e.target.value)}
                  >
                    <option value="">Not selected</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Notes" full>
                  <textarea
                    className={`${inputCls} min-h-[64px]`}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </Field>
              </>
            )}

            {type === 'Checklist' && (
              <>
                <Field label="Category">
                  <select
                    className={inputCls}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {['Inspection', 'Cleaning', 'Documents', 'Safety', 'Other'].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Checklist item" full>
                  <input
                    className={inputCls}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Notes" full>
                  <textarea
                    className={`${inputCls} min-h-[64px]`}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </Field>
              </>
            )}

            {type === 'Reminder' && (
              <>
                <Field label="Reminder title">
                  <input
                    className={inputCls}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Category">
                  <select
                    className={inputCls}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {['Service', 'Expense', 'Insurance', 'Vehicle tax', 'Licensing', 'Other'].map(
                      (c) => (
                        <option key={c}>{c}</option>
                      )
                    )}
                  </select>
                </Field>
                <Field label="Due date">
                  <input
                    className={inputCls}
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </Field>
                <Field label="Due odometer (km)">
                  <input
                    className={inputCls}
                    type="number"
                    min={0}
                    value={dueOdo}
                    onChange={(e) => setDueOdo(e.target.value)}
                  />
                </Field>
                <Field label="Notes" full>
                  <textarea
                    className={`${inputCls} min-h-[64px]`}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </Field>
              </>
            )}

            {(type === 'Service' || type === 'Expense' || type === 'Income') && (
              <>
                {renderOdoInputWithScan('Odometer (km)', odo, setOdo, 'odo')}
                <Field label="Title">
                  <input
                    className={inputCls}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </Field>
                <Field
                  label={
                    type === 'Service'
                      ? 'Type of service'
                      : type === 'Expense'
                      ? 'Type of expense'
                      : 'Type of income'
                  }
                >
                  <input
                    className={inputCls}
                    list={type === 'Service' ? 'service-types-list' : undefined}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    required
                  />
                  {type === 'Service' && (
                    <datalist id="service-types-list">
                      {SERVICE_TYPES.map((st) => (
                        <option key={st} value={st} />
                      ))}
                    </datalist>
                  )}
                </Field>
                <Field label="Amount (PKR)">
                  <input
                    className={inputCls}
                    type="number"
                    min={0}
                    value={amount}
                    onChange={(e) => {
                      const nextAmt = e.target.value;
                      setAmount(nextAmt);
                      if (isPaidByStaff && (!paidByStaffAmount || paidByStaffAmount === amount)) {
                        setPaidByStaffAmount(nextAmt);
                      }
                    }}
                    required
                  />
                </Field>
                <Field label="Place / workshop">
                  <input
                    className={inputCls}
                    value={place}
                    onChange={(e) => setPlace(e.target.value)}
                  />
                </Field>
                <Field label="Driver">
                  <select
                    className={inputCls}
                    value={driver}
                    onChange={(e) => setDriver(e.target.value)}
                  >
                    <option value="">Not selected</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Payment method">
                  <select
                    className={inputCls}
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                  >
                    {['Cash', 'Bank transfer', 'Card', 'Other'].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </Field>
                {type === 'Expense' && (
                  <Field label="Reason">
                    <input
                      className={inputCls}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </Field>
                )}
                {type === 'Income' && (
                  <>
                    <Field
                      label="Amount paid to staff (PKR)"
                      hint="Reduces the selected staff member's remaining balance."
                    >
                      <input
                        className={inputCls}
                        type="number"
                        min={0}
                        value={staffPayment}
                        onChange={(e) => setStaffPayment(e.target.value)}
                      />
                    </Field>
                    <Field label="Staff member paid">
                      <select
                        className={inputCls}
                        value={paidStaffId}
                        onChange={(e) => setPaidStaffId(e.target.value)}
                      >
                        <option value="">Select staff member</option>
                        {activeStaff.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </>
                )}
                {(type === 'Service' || type === 'Expense') && renderPaidByStaffSection()}
                <Field label="Notes" full>
                  <textarea
                    className={`${inputCls} min-h-[64px]`}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </Field>
              </>
            )}

            {type !== 'Reminder' && (
              <div className="col-span-full mt-1">
                <AttachmentManager
                  attachments={attachments}
                  onChange={setAttachments}
                  label="Receipt & entry photos"
                  hint="Attach fuel slips, workshop bills, or dashboard photos."
                  onError={(m) => showToast(m)}
                />
              </div>
            )}

            {['Refuelling', 'Service', 'Expense', 'Income', 'Route'].includes(type) && (
              <label className="col-span-full flex cursor-pointer items-center gap-2 rounded-[10px] border border-line bg-[#f9fbfd] px-3 py-2 text-[12px] font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={syncCashbook}
                  onChange={(e) => setSyncCashbook(e.target.checked)}
                />
                Also record as Cashbook “
                {type === 'Income' || type === 'Route' ? 'In' : 'Out'}” entry (no duplicates)
              </label>
            )}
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

      <ScannerModal
        open={scanner.open}
        mode={scanner.mode}
        onClose={() => setScanner((s) => ({ ...s, open: false }))}
        onApplyOdometer={(km) => {
          if (scanner.target === 'startOdo') setStartOdo(String(km));
          else if (scanner.target === 'endOdo') setEndOdo(String(km));
          else setOdo(String(km));
          showToast(`Odometer filled: ${km.toLocaleString('en-PK')} km`);
        }}
        onApplyFuelPump={({ totalAmount, litres: l, pricePerLitre }) => {
          if (totalAmount) {
            setAmount(totalAmount);
            if (isPaidByStaff) setPaidByStaffAmount(totalAmount);
          }
          if (l) setLitres(l);
          if (pricePerLitre) setPrice(pricePerLitre);
          showToast('Fuel pump values extracted and filled');
        }}
      />
    </>
  );
}
