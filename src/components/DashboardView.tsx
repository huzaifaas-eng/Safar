import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Car,
  ChevronRight,
  Clock,
  Download,
  Fuel,
  Gauge,
  GraduationCap,
  Plus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { AppData, PageKey, VehicleLogType } from '../types';
import {
  computeVehiclePnL,
  daysSince,
  fmt,
  formatMonthLabel,
  getCurrentMonth,
  getToday,
  logLabel,
  reminderIsDue,
  totalFees,
  vehicleName,
} from '../lib/data';
import {
  btnLink,
  btnPrimary,
  btnSoft,
  EmptyState,
  Notice,
  PageHead,
  Panel,
  PanelHead,
  StatCard,
} from './ui';

interface DashboardViewProps {
  data: AppData;
  onNavigate: (page: PageKey) => void;
  onBackup: () => void;
  onQuickVehicleLog: (type: VehicleLogType) => void;
  onQuickCollectFee: () => void;
  onOpenVehicle: (id: string) => void;
  onOpenStaffAttendance: () => void;
  onOpenVehiclesList: () => void;
  pendingApprovalsCount?: number;
  pendingAccessRequestsCount?: number;
  onOpenApprovals?: () => void;
  onOpenStaffAccess?: () => void;
}

export function DashboardView({
  data,
  onNavigate,
  onBackup,
  onQuickVehicleLog,
  onQuickCollectFee,
  onOpenVehicle,
  onOpenStaffAttendance,
  onOpenVehiclesList,
  pendingApprovalsCount = 0,
  pendingAccessRequestsCount = 0,
  onOpenApprovals,
  onOpenStaffAccess,
}: DashboardViewProps) {
  const today = getToday();
  const currentMonth = getCurrentMonth();
  const activeStaff = data.staff.filter((s) => s.active);
  const presentCount = activeStaff.filter(
    (s) => (data.attendance[today] || {})[s.id] === 'Present'
  ).length;
  const activeVehicles = data.vehicles.filter((v) => v.active).length;
  const f = totalFees(data, currentMonth);

  const monthLogs = data.logs.filter((l) => (l.date || '').slice(0, 7) === currentMonth);
  const monthExpense = monthLogs
    .filter((l) => ['Expense', 'Service', 'Refuelling'].includes(l.type))
    .reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const monthIncome = monthLogs
    .filter((l) => ['Income', 'Route'].includes(l.type))
    .reduce((a, l) => a + (Number(l.amount) || 0), 0);

  const [dismissBackupBanner, setDismissBackupBanner] = useState(false);

  const dueReminders = data.reminders.filter((r) =>
    reminderIsDue(r, data.vehicles.find((v) => v.id === r.vehicleId))
  );

  const mileageAlerts = data.vehicles
    .filter((v) => v.active)
    .map((v) => computeVehiclePnL(data, v, currentMonth))
    .filter((p) => p.mileageDropAlert);

  const backupAge = daysSince(data.settings.lastBackupAt);
  const showBackupReminder = !dismissBackupBanner && (backupAge === null || backupAge >= 7);

  const recentLogs = [...data.logs]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 4);

  const feePct = f.due ? Math.min(100, (f.paid / f.due) * 100) : 0;

  return (
    <div>
      <PageHead
        eyebrow={`Business snapshot · ${new Date().toLocaleDateString('en-PK', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })}`}
        title="Overview"
        subtitle="Your vehicles, team and school van in one place."
        action={
          <button type="button" onClick={onBackup} className={`${btnPrimary} w-full sm:w-auto`}>
            <Download className="h-3.5 w-3.5" /> Backup
          </button>
        }
      />

      {/* Every KPI stat card/icon navigates directly to its specific section */}
      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={onOpenVehiclesList}
          className="text-left transition-transform active:scale-[0.98]"
        >
          <div className="rounded-[18px] transition-colors hover:ring-2 hover:ring-teal/30">
            <StatCard
              label="Active vehicles"
              value={activeVehicles}
              sub={`${data.vehicles.length} registered in app`}
              icon={<Car className="h-4 w-4" />}
              iconBg="bg-teal-soft text-teal"
            />
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenStaffAttendance}
          className="text-left transition-transform active:scale-[0.98]"
        >
          <div className="rounded-[18px] transition-colors hover:ring-2 hover:ring-orange/30">
            <StatCard
              label="Staff present"
              value={`${presentCount}/${activeStaff.length}`}
              sub="Attendance for today"
              icon={<Users className="h-4 w-4" />}
              iconBg="bg-orange-soft text-orange"
            />
          </div>
        </button>

        <button
          type="button"
          onClick={onQuickCollectFee}
          className="text-left transition-transform active:scale-[0.98]"
        >
          <div className="rounded-[18px] transition-colors hover:ring-2 hover:ring-green/30">
            <StatCard
              label="Monthly van fees"
              value={fmt(f.due)}
              sub={`${formatMonthLabel(currentMonth)} · total due`}
              icon={<GraduationCap className="h-4 w-4" />}
              iconBg="bg-green-soft text-green"
            />
          </div>
        </button>

        <button
          type="button"
          onClick={onQuickCollectFee}
          className="text-left transition-transform active:scale-[0.98]"
        >
          <div className="rounded-[18px] transition-colors hover:ring-2 hover:ring-gold/30">
            <StatCard
              label="Fees outstanding"
              value={fmt(f.balance)}
              sub={`${fmt(f.paid)} collected so far`}
              icon={<Clock className="h-4 w-4" />}
              iconBg="bg-gold-soft text-gold"
            />
          </div>
        </button>
      </div>

      {(pendingApprovalsCount > 0 || pendingAccessRequestsCount > 0) && (
        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {pendingApprovalsCount > 0 && onOpenApprovals && (
            <button
              type="button"
              onClick={onOpenApprovals}
              className="flex items-center justify-between gap-2 rounded-[14px] border border-gold/35 bg-gold-soft px-3.5 py-3 text-left text-[12px] text-[#6d4f0a] transition hover:brightness-97"
            >
              <span className="flex items-center gap-2 font-bold">
                <Clock className="h-4 w-4 shrink-0" />
                <span>
                  <strong className="font-extrabold">{pendingApprovalsCount}</strong> staff{' '}
                  {pendingApprovalsCount === 1 ? 'entry' : 'entries'} waiting for approval
                </span>
              </span>
              <span className="shrink-0 text-[11px] font-extrabold">Review →</span>
            </button>
          )}
          {pendingAccessRequestsCount > 0 && onOpenStaffAccess && (
            <button
              type="button"
              onClick={onOpenStaffAccess}
              className="flex items-center justify-between gap-2 rounded-[14px] border border-teal/35 bg-teal-soft px-3.5 py-3 text-left text-[12px] text-teal transition hover:brightness-97"
            >
              <span className="flex items-center gap-2 font-bold">
                <Users className="h-4 w-4 shrink-0" />
                <span>
                  <strong className="font-extrabold">{pendingAccessRequestsCount}</strong> staff
                  access {pendingAccessRequestsCount === 1 ? 'request' : 'requests'}
                </span>
              </span>
              <span className="shrink-0 text-[11px] font-extrabold">Approve →</span>
            </button>
          )}
        </div>
      )}

      {showBackupReminder && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 rounded-[14px] border border-gold/30 bg-gold-soft px-3.5 py-2.5 text-[11px] text-[#6d4f0a]">
          <div className="flex items-center gap-2">
            <Download className="h-4 w-4 shrink-0" />
            <span>
              <strong>Weekly backup reminder:</strong>{' '}
              {backupAge === null
                ? 'You have not exported a JSON backup yet.'
                : `Last backup was ${backupAge} days ago.`}{' '}
              Save a copy for safekeeping.
            </span>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onBackup}
              className="rounded-[9px] bg-navy px-3 py-1.5 text-[10px] font-extrabold text-white hover:brightness-110"
            >
              Backup now
            </button>
            <button
              type="button"
              onClick={() => setDismissBackupBanner(true)}
              aria-label="Dismiss backup reminder"
              className="rounded-[8px] p-1 text-[#6d4f0a] hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {mileageAlerts.length > 0 && (
        <button
          type="button"
          onClick={() => onOpenVehicle(mileageAlerts[0].vehicle.id)}
          className="mb-3 flex w-full items-start gap-2.5 rounded-[14px] border border-red/25 bg-red-soft px-3.5 py-2.5 text-left text-[11px] text-red transition hover:brightness-98"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <b className="font-extrabold">
              Fuel mileage drop detected ({mileageAlerts[0].vehicle.name})
            </b>
            <span className="mt-0.5 block opacity-90">
              Latest full-tank economy is{' '}
              <strong>{mileageAlerts[0].latestFuelEconomy?.toFixed(1)} km/L</strong> (&gt;15% below{' '}
              {mileageAlerts[0].fuelEconomyAvg?.toFixed(1)} km/L average). Tap to inspect →
            </span>
          </div>
        </button>
      )}

      {dueReminders.length > 0 && (
        <button
          type="button"
          onClick={() => onOpenVehicle(dueReminders[0].vehicleId)}
          className="block w-full text-left"
        >
          <Notice>
            <strong>Maintenance / renewal attention:</strong> {dueReminders.length} reminder(s) are
            due. Tap to review vehicle reminders →
          </Notice>
        </button>
      )}

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-[1.12fr_0.88fr]">
        <Panel className="mb-0">
          <PanelHead
            title="Quick actions"
            subtitle="Tap an icon to jump straight to that section."
          />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[
              {
                label: 'Refuelling',
                sub: 'Fuel log & scan',
                icon: <Fuel className="h-[18px] w-[18px] text-[#f59e0b]" />,
                onClick: () => onQuickVehicleLog('Refuelling'),
              },
              {
                label: 'Expense',
                sub: 'Vehicle cost',
                icon: <ArrowDownRight className="h-[18px] w-[18px] text-orange" />,
                onClick: () => onQuickVehicleLog('Expense'),
              },
              {
                label: 'Income',
                sub: 'Rental / trip',
                icon: <ArrowUpRight className="h-[18px] w-[18px] text-green" />,
                onClick: () => onQuickVehicleLog('Income'),
              },
              {
                label: 'Service',
                sub: 'Maintenance',
                icon: <Wrench className="h-[18px] w-[18px] text-[#795548]" />,
                onClick: () => onQuickVehicleLog('Service'),
              },
              {
                label: 'Odometer',
                sub: 'Reading & scan',
                icon: <Gauge className="h-[18px] w-[18px] text-[#c2185b]" />,
                onClick: () => onQuickVehicleLog('Reading'),
              },
              {
                label: 'Collect fee',
                sub: 'Student payment',
                icon: <Plus className="h-[18px] w-[18px] text-green" />,
                onClick: onQuickCollectFee,
              },
              {
                label: 'Cashbook',
                sub: 'Daily money ledger',
                icon: <Banknote className="h-[18px] w-[18px] text-teal" />,
                onClick: () => onNavigate('cashbook'),
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="min-h-[78px] rounded-[14px] border border-line bg-white p-2.5 text-left text-ink transition-colors hover:border-teal/40 hover:bg-[#f8fcfc] active:scale-[0.98] sm:min-h-[82px] sm:p-3"
              >
                <span className="block">{item.icon}</span>
                <b className="mt-2 block text-[11px] font-extrabold sm:text-[12px]">{item.label}</b>
                <span className="block text-[9px] text-muted sm:text-[10px]">{item.sub}</span>
              </button>
            ))}
          </div>
        </Panel>

        <Panel className="mb-0">
          <PanelHead
            title="Money overview · this month"
            subtitle="Vehicle income and outgoings only."
            action={
              <button type="button" onClick={() => onNavigate('reports')} className={btnLink}>
                Reports →
              </button>
            }
          />
          <div className="my-3 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onQuickVehicleLog('Income')}
              className="rounded-[10px] bg-[#f7f9fb] p-2.5 text-left transition-colors hover:bg-green-soft/60"
            >
              <small className="block text-[9px] text-muted">Income</small>
              <b className="tabular-nums mt-1 block text-[13px] font-extrabold text-green">
                {fmt(monthIncome)}
              </b>
            </button>
            <button
              type="button"
              onClick={() => onQuickVehicleLog('Expense')}
              className="rounded-[10px] bg-[#f7f9fb] p-2.5 text-left transition-colors hover:bg-orange-soft/60"
            >
              <small className="block text-[9px] text-muted">Vehicle costs</small>
              <b className="tabular-nums mt-1 block text-[13px] font-extrabold text-orange">
                {fmt(monthExpense)}
              </b>
            </button>
          </div>
          <Notice>
            Staff payroll and student fee collections are tracked separately to avoid mixing
            business categories.
          </Notice>
          <button type="button" onClick={onOpenVehiclesList} className={btnSoft}>
            Open vehicle records →
          </button>
        </Panel>
      </div>

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 md:grid-cols-[1.12fr_0.88fr]">
        <Panel className="mb-0">
          <PanelHead
            title="Vehicles"
            subtitle="Latest odometer and vehicle details."
            action={
              <button type="button" onClick={onOpenVehiclesList} className={btnLink}>
                View all →
              </button>
            }
          />
          {data.vehicles.length === 0 ? (
            <EmptyState description="No vehicles added yet." />
          ) : (
            <div>
              {data.vehicles.slice(0, 4).map((v, i) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onOpenVehicle(v.id)}
                  className={`flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-[#f9fbfc] ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-teal-soft text-teal">
                    <Car className="h-[18px] w-[18px]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-[12px] font-extrabold text-ink">{v.name}</b>
                    <small className="mt-1 block truncate text-[10px] text-muted">
                      {[v.make, v.model, v.plate].filter(Boolean).join(' · ') || 'Vehicle'}
                    </small>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 text-right">
                    <div>
                      <b className="tabular-nums block text-[12px] font-extrabold text-ink">
                        {Number(v.odo || 0).toLocaleString('en-PK')} km
                      </b>
                      <small className="block text-[10px] text-muted">
                        {v.active ? 'Active' : 'Inactive'}
                      </small>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-muted" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </Panel>

        <Panel className="mb-0">
          <PanelHead
            title="Latest activity"
            subtitle="Recent vehicle entries."
            action={
              <button type="button" onClick={onOpenVehiclesList} className={btnLink}>
                Open log →
              </button>
            }
          />
          {recentLogs.length === 0 ? (
            <EmptyState description="No vehicle activity recorded yet." />
          ) : (
            <div>
              {recentLogs.map((l, i) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onOpenVehicle(l.vehicleId)}
                  className={`flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-[#f9fbfc] ${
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
                    ) : (
                      <Gauge className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-[12px] font-extrabold text-ink">
                      {logLabel(l)}
                    </b>
                    <small className="mt-1 block truncate text-[10px] text-muted">
                      {vehicleName(data, l.vehicleId)} · {l.date || ''}
                    </small>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 text-right">
                    <div>
                      <b className="tabular-nums block text-[12px] font-extrabold text-ink">
                        {l.amount ? fmt(l.amount) : '—'}
                      </b>
                      <small className="block text-[10px] text-muted">{l.type}</small>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-muted" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Panel className="mt-3.5">
        <PanelHead
          title={`Van fee collection · ${currentMonth}`}
          subtitle="Monthly student fee status."
          action={
            <button type="button" onClick={onQuickCollectFee} className={btnLink}>
              Manage fees →
            </button>
          }
        />
        <button type="button" onClick={onQuickCollectFee} className="block w-full text-left">
          <div className="my-2.5 grid grid-cols-[80px_1fr_48px] items-center gap-2.5">
            <span className="text-[10px] font-semibold text-muted">Collected</span>
            <div className="h-2 overflow-hidden rounded-full bg-[#edf1f4]">
              <div
                className="h-full rounded-full bg-teal transition-all duration-300"
                style={{ width: `${feePct}%` }}
              />
            </div>
            <b className="tabular-nums text-right text-[11px] font-extrabold text-ink">
              {f.due ? Math.round((f.paid / f.due) * 100) : 0}%
            </b>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Due</small>
              <b className="tabular-nums mt-0.5 block text-[12px] font-extrabold text-ink">
                {fmt(f.due)}
              </b>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Received</small>
              <b className="tabular-nums mt-0.5 block text-[12px] font-extrabold text-green">
                {fmt(f.paid)}
              </b>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Remaining</small>
              <b className="tabular-nums mt-0.5 block text-[12px] font-extrabold text-red">
                {fmt(f.balance)}
              </b>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Students</small>
              <b className="tabular-nums mt-0.5 block text-[12px] font-extrabold text-ink">
                {data.students.filter((s) => s.active).length}
              </b>
            </div>
          </div>
        </button>
      </Panel>

      <p className="my-4 text-center text-[9px] text-[#9aa7b2]">
        Cloud sync active · Export JSON backup regularly for safekeeping.
      </p>
    </div>
  );
}
