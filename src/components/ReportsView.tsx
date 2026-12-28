import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckSquare,
  Clock,
  DollarSign,
  Download,
  Fuel,
  Gauge,
  Printer,
  Route,
  Upload,
  Wrench,
} from 'lucide-react';
import { AppData } from '../types';
import {
  computeVehiclePnL,
  daysSince,
  downloadFile,
  fmt,
  formatMonthLabel,
  getToday,
  logLabel,
  staffName,
  toCsv,
  totalFees,
  vehicleName,
} from '../lib/data';
import { PrintPreviewModal } from './PrintPreviewModal';
import { btnSecondary, btnTeal, EmptyState, PageHead, Panel, PanelHead } from './ui';

interface ReportsViewProps {
  data: AppData;
  month: string;
  setMonth: (m: string) => void;
  onBackup: () => void;
  onRestoreFile: (file: File) => void;
  showToast: (msg: string, withUndo?: boolean) => void;
}

const CATEGORIES = [
  'General',
  'Profit & Loss',
  'Refuelling',
  'Expense',
  'Income',
  'Service',
  'Route',
  'Reading',
  'Checklist',
] as const;

export function ReportsView({
  data,
  month,
  setMonth,
  onBackup,
  onRestoreFile,
  showToast,
}: ReportsViewProps) {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('General');
  const [printOpen, setPrintOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const today = getToday();
  const backupAge = daysSince(data.settings.lastBackupAt);

  const logs = data.logs.filter((x) => (x.date || '').slice(0, 7) === month);
  const selected = logs.filter((x) => category === 'General' || x.type === category);
  const fees = totalFees(data, month);

  const sumKey = (arr: typeof logs, key: 'amount' | 'distance' | 'litres' | 'duration') =>
    arr.reduce((a, x) => a + (Number(x[key]) || 0), 0);

  const totalCost = sumKey(
    selected.filter((x) => ['Expense', 'Service', 'Refuelling'].includes(x.type)),
    'amount'
  );
  const totalIncome = sumKey(
    selected.filter((x) => ['Income', 'Route'].includes(x.type)),
    'amount'
  );

  const daysInMonth = new Date(
    Number(month.slice(0, 4)),
    Number(month.slice(5, 7)),
    0
  ).getDate();

  let metrics: {
    title: string;
    color: string;
    icon: React.ReactNode;
    value: string;
    left: string;
    right: string;
  }[] = [];

  if (category === 'General') {
    metrics = [
      {
        title: 'Balance',
        color: '#008c95',
        icon: <ArrowDownRight className="h-4 w-4" />,
        value: fmt(totalIncome - totalCost),
        left: 'Income less costs',
        right: fmt(totalIncome),
      },
      {
        title: 'Distance',
        color: '#607d8b',
        icon: <Route className="h-4 w-4" />,
        value: `${sumKey(selected, 'distance')} km`,
        left: 'Total distance',
        right: selected.length
          ? `${Math.round(sumKey(selected, 'distance') / daysInMonth)} km/day`
          : '0 km',
      },
      {
        title: 'Cost',
        color: '#e65100',
        icon: <ArrowDownRight className="h-4 w-4" />,
        value: fmt(totalCost),
        left: 'Total',
        right: fmt(totalCost),
      },
      {
        title: 'Income',
        color: '#2e7d32',
        icon: <ArrowUpRight className="h-4 w-4" />,
        value: fmt(totalIncome),
        left: 'Total',
        right: fmt(totalIncome),
      },
    ];
  } else if (category === 'Refuelling') {
    const fuel = sumKey(selected, 'litres');
    const cost = sumKey(selected, 'amount');
    metrics = [
      {
        title: 'Cost',
        color: '#f59e0b',
        icon: <ArrowDownRight className="h-4 w-4" />,
        value: fmt(cost),
        left: 'Total',
        right: fmt(cost),
      },
      {
        title: 'Volume',
        color: '#f59e0b',
        icon: <Fuel className="h-4 w-4" />,
        value: `${fuel.toFixed(1)} L`,
        left: 'Per refuelling',
        right: selected.length ? `${(fuel / selected.length).toFixed(1)} L` : '0 L',
      },
      {
        title: 'Average price',
        color: '#f59e0b',
        icon: <DollarSign className="h-4 w-4" />,
        value: `${fmt(fuel ? cost / fuel : 0)}/L`,
        left: 'Price / litre',
        right: fmt(fuel ? cost / fuel : 0),
      },
      {
        title: 'Fuel entries',
        color: '#f59e0b',
        icon: <Gauge className="h-4 w-4" />,
        value: String(selected.length),
        left: 'Full tanks',
        right: String(selected.filter((x) => x.fullTank).length),
      },
    ];
  } else if (category === 'Expense' || category === 'Service') {
    metrics = [
      {
        title: 'Cost',
        color: category === 'Expense' ? '#ef6c00' : '#795548',
        icon: category === 'Expense' ? <ArrowDownRight className="h-4 w-4" /> : <Wrench className="h-4 w-4" />,
        value: fmt(totalCost),
        left: 'Total',
        right: `${selected.length} entries`,
      },
    ];
  } else if (category === 'Income') {
    metrics = [
      {
        title: 'Income',
        color: '#2e7d32',
        icon: <ArrowUpRight className="h-4 w-4" />,
        value: fmt(totalIncome),
        left: 'Total',
        right: `${selected.length} entries`,
      },
    ];
  } else if (category === 'Route') {
    metrics = [
      {
        title: 'Routes',
        color: '#607d8b',
        icon: <Route className="h-4 w-4" />,
        value: String(selected.length),
        left: 'Total routes',
        right: `${sumKey(selected, 'distance')} km`,
      },
      {
        title: 'Distance',
        color: '#607d8b',
        icon: <Gauge className="h-4 w-4" />,
        value: `${sumKey(selected, 'distance')} km`,
        left: 'Total distance',
        right: `${sumKey(selected, 'duration')} min`,
      },
      {
        title: 'Time',
        color: '#607d8b',
        icon: <Clock className="h-4 w-4" />,
        value: `${sumKey(selected, 'duration')} min`,
        left: 'Total time',
        right: fmt(totalIncome),
      },
      {
        title: 'Value',
        color: '#607d8b',
        icon: <DollarSign className="h-4 w-4" />,
        value: fmt(totalIncome),
        left: 'Per route avg',
        right: selected.length ? fmt(totalIncome / selected.length) : fmt(0),
      },
    ];
  } else if (category === 'Reading') {
    metrics = [
      {
        title: 'Distance',
        color: '#c2185b',
        icon: <Gauge className="h-4 w-4" />,
        value: `${sumKey(selected, 'distance')} km`,
        left: 'Readings',
        right: String(selected.length),
      },
    ];
  } else {
    metrics = [
      {
        title: 'Checklist items',
        color: '#1976d2',
        icon: <CheckSquare className="h-4 w-4" />,
        value: String(selected.length),
        left: 'Completed',
        right: String(selected.filter((x) => x.done).length),
      },
    ];
  }

  const daily = Array.from({ length: daysInMonth }, (_, i) =>
    selected
      .filter((x) => Number((x.date || '').slice(8, 10)) === i + 1)
      .reduce((a, x) => a + (Number(x.amount) || Number(x.distance) || 1), 0)
  );
  const maxDaily = Math.max(1, ...daily);
  const sortedDates = selected.map((x) => x.date).sort();

  const exportFeesCsv = () => {
    const rows = [
      ['Month', 'Student', 'Fee due', 'Paid', 'Balance', 'Credit', 'Status'],
      ...data.students
        .filter((s) => s.active)
        .map((s) => {
          const paid = data.fees
            .filter((f) => f.studentId === s.id && f.month === month)
            .reduce((a, f) => a + Number(f.amount || 0), 0);
          const bal = Math.max(0, s.fee - paid);
          return [
            month,
            s.name,
            s.fee,
            paid,
            bal,
            Math.max(0, paid - s.fee),
            bal === 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid',
          ];
        }),
    ];
    downloadFile(`van-fees-${month}.csv`, 'text/csv', toCsv(rows));
    showToast('Fee report CSV exported');
  };

  const exportAttendanceCsv = () => {
    const rows = [
      ['Date', 'Staff', 'Status'],
      ...Object.entries(data.attendance || {}).flatMap(([date, items]) =>
        Object.entries(items || {}).map(([id, status]) => [date, staffName(data, id), status])
      ),
    ];
    downloadFile(`attendance-${today}.csv`, 'text/csv', toCsv(rows));
    showToast('Attendance CSV exported');
  };

  return (
    <div>
      <PageHead
        eyebrow="Vehicle analytics"
        title="Reports"
        subtitle={`Performance summary · ${month}`}
        action={
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value || month)}
            className="w-full max-w-[155px] rounded-[12px] border border-line bg-white px-3 py-2 text-[12px] text-ink"
          />
        }
      />

      <div className="mb-3 flex gap-4 overflow-x-auto whitespace-nowrap border-b border-line px-0.5 pb-1">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`border-b-[3px] px-0.5 py-2 text-[11px] font-extrabold uppercase transition-colors ${
              category === c
                ? 'border-teal text-teal'
                : 'border-transparent text-[#8a969f] hover:text-ink'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {category === 'Profit & Loss' ? (
        <div className="space-y-3">
          {data.vehicles.length === 0 ? (
            <Panel>
              <EmptyState description="Add a vehicle to view monthly profit & loss analytics." />
            </Panel>
          ) : (
            data.vehicles.map((v) => {
              const pnl = computeVehiclePnL(data, v, month);
              const positive = pnl.netProfit >= 0;
              return (
                <Panel key={v.id} className="mb-0">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
                    <div>
                      <h3 className="m-0 text-[15px] font-extrabold text-navy">{v.name}</h3>
                      <p className="m-0 mt-0.5 text-[11px] text-muted">
                        {[v.make, v.model, v.plate].filter(Boolean).join(' · ') || 'Vehicle'} ·{' '}
                        {formatMonthLabel(month)}
                      </p>
                    </div>
                    <div className="text-right">
                      <small className="block text-[10px] font-bold uppercase text-muted">
                        Net {positive ? 'Profit' : 'Loss'}
                      </small>
                      <b
                        className={`tabular-nums text-[18px] font-extrabold ${
                          positive ? 'text-green' : 'text-red'
                        }`}
                      >
                        {positive ? '+' : '−'}
                        {fmt(Math.abs(pnl.netProfit))}
                      </b>
                    </div>
                  </div>

                  {pnl.mileageDropAlert && pnl.latestFuelEconomy && pnl.fuelEconomyAvg && (
                    <div className="mt-3 flex items-start gap-2 rounded-[11px] border border-red/25 bg-red-soft p-2.5 text-[11px] text-red">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        <strong>Mileage drop alert:</strong> Latest{' '}
                        {pnl.latestFuelEconomy.toFixed(1)} km/L is &gt;15% below historical average{' '}
                        ({pnl.fuelEconomyAvg.toFixed(1)} km/L).
                      </span>
                    </div>
                  )}

                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
                      <small className="block text-[9px] text-muted">Total revenue</small>
                      <b className="tabular-nums mt-0.5 block text-[13px] font-extrabold text-green">
                        {fmt(pnl.totalRevenue)}
                      </b>
                      <small className="block text-[9px] text-muted">
                        Trips {fmt(pnl.tripIncome)} · Fees {fmt(pnl.vanFeesCollected)}
                      </small>
                    </div>
                    <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
                      <small className="block text-[9px] text-muted">Total costs</small>
                      <b className="tabular-nums mt-0.5 block text-[13px] font-extrabold text-orange">
                        {fmt(pnl.totalCost)}
                      </b>
                      <small className="block text-[9px] text-muted">
                        Fuel {fmt(pnl.fuelCost)} · Svc {fmt(pnl.serviceCost + pnl.otherExpense)}
                      </small>
                    </div>
                    <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
                      <small className="block text-[9px] text-muted">Distance &amp; cost/km</small>
                      <b className="tabular-nums mt-0.5 block text-[13px] font-extrabold text-navy">
                        {pnl.distanceKm.toLocaleString('en-PK')} km
                      </b>
                      <small className="block text-[9px] text-muted">
                        {pnl.costPerKm !== null ? `${fmt(pnl.costPerKm)} / km` : 'Need distance'}
                      </small>
                    </div>
                    <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
                      <small className="block text-[9px] text-muted">Fuel economy</small>
                      <b className="tabular-nums mt-0.5 block text-[13px] font-extrabold text-navy">
                        {pnl.latestFuelEconomy ? `${pnl.latestFuelEconomy.toFixed(1)} km/L` : '—'}
                      </b>
                      <small className="block text-[9px] text-muted">
                        {pnl.avgFuelPrice ? `Avg ${fmt(pnl.avgFuelPrice)}/L` : 'No fuel logged'}
                      </small>
                    </div>
                  </div>
                </Panel>
              );
            })
          )}
        </div>
      ) : (
        <>
          <div className="mb-3 rounded-[14px] border border-line bg-white p-3 text-center text-[11px] font-extrabold text-ink">
            {selected.length} entries ({month} ·{' '}
            {selected.length ? `${sortedDates[0]} – ${sortedDates[sortedDates.length - 1]}` : 'no activity'})
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {metrics.map((m) => (
              <div
                key={m.title}
                className="card-shadow min-w-0 rounded-[19px] border border-line bg-white p-3.5"
              >
                <h3 className="m-0 mb-3 flex items-center gap-2 text-[12px] font-extrabold text-ink">
                  <span
                    className="grid h-[38px] w-[42px] place-items-center rounded-[12px] text-white"
                    style={{ backgroundColor: m.color }}
                  >
                    {m.icon}
                  </span>
                  {m.title}
                </h3>
                <small className="block text-[10px] text-muted">Total</small>
                <strong className="tabular-nums mt-0.5 block text-[20px] font-extrabold tracking-[-0.4px] text-ink">
                  {m.value}
                </strong>
                <div className="mt-2.5 flex justify-between border-t border-line pt-2 text-[10px] text-muted">
                  <span>{m.left}</span>
                  <b className="tabular-nums text-ink">{m.right}</b>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {category === 'General' && (
        <Panel className="mt-3">
          <PanelHead title="School van fees" />
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Due</small>
              <b className="tabular-nums mt-0.5 block text-[12px] font-extrabold">{fmt(fees.due)}</b>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Collected</small>
              <b className="tabular-nums mt-0.5 block text-[12px] font-extrabold text-green">
                {fmt(fees.paid)}
              </b>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Outstanding</small>
              <b className="tabular-nums mt-0.5 block text-[12px] font-extrabold text-red">
                {fmt(fees.balance)}
              </b>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fb] p-2.5">
              <small className="block text-[9px] text-muted">Collection rate</small>
              <b className="tabular-nums mt-0.5 block text-[12px] font-extrabold">
                {fees.due ? Math.round((fees.paid / fees.due) * 100) : 0}%
              </b>
            </div>
          </div>
        </Panel>
      )}

      <Panel className="mt-3">
        <PanelHead
          title={category === 'Reading' ? 'Odometer readings chart' : `${category} by day`}
        />
        <div className="flex h-[150px] items-end gap-[4px] border-b border-line px-1">
          {daily.map((v, i) => (
            <span
              key={i}
              title={`Day ${i + 1}: ${v ? fmt(v) : '0'}`}
              style={{ height: `${v ? Math.max(4, (v / maxDaily) * 100) : 0}%` }}
              className="min-w-[3px] flex-1 rounded-t-[5px] bg-teal opacity-80 transition-all"
            />
          ))}
        </div>
        <div className="mt-2.5 text-center text-[10px] text-muted">
          {category === 'Reading' ? 'Daily odometer / distance' : 'Daily recorded activity'} · {month}
        </div>
      </Panel>

      <Panel>
        <PanelHead title="Entries" subtitle="Records in selected category and month." />
        {selected.length === 0 ? (
          <EmptyState description="No entries in this category for the selected month." />
        ) : (
          <div>
            {selected
              .slice()
              .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
              .map((x, i) => (
                <div
                  key={x.id}
                  className={`flex items-center justify-between gap-3 py-2.5 ${
                    i > 0 ? 'border-t border-[#edf1f4]' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-[12px] font-extrabold text-ink">
                      {logLabel(x)}
                    </b>
                    <small className="text-[10px] text-muted">
                      {x.date} · {vehicleName(data, x.vehicleId)}
                    </small>
                  </div>
                  <b className="tabular-nums shrink-0 text-[12px] font-extrabold text-ink">
                    {x.amount ? fmt(x.amount) : x.distance ? `${x.distance} km` : '—'}
                  </b>
                </div>
              ))}
          </div>
        )}
      </Panel>

      <Panel>
        <PanelHead
          title="Export and backup"
          subtitle={
            backupAge === null
              ? 'No JSON backup exported yet — we recommend backing up weekly.'
              : backupAge === 0
              ? 'Last backup: today'
              : `Last backup: ${backupAge} day${backupAge === 1 ? '' : 's'} ago`
          }
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onBackup} className={btnTeal}>
            <Download className="h-3.5 w-3.5" /> Export full backup
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={btnSecondary}
          >
            <Upload className="h-3.5 w-3.5" /> Restore JSON backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onRestoreFile(file);
              e.target.value = '';
            }}
          />
          <button type="button" onClick={() => setPrintOpen(true)} className={btnSecondary}>
            <Printer className="h-3.5 w-3.5" /> Print fee sheet
          </button>
          <button type="button" onClick={exportFeesCsv} className={btnSecondary}>
            Fee report CSV
          </button>
          <button type="button" onClick={exportAttendanceCsv} className={btnSecondary}>
            Attendance CSV
          </button>
        </div>
      </Panel>

      {printOpen && (
        <PrintPreviewModal
          config={{ mode: 'fee-sheet', month }}
          data={data}
          onClose={() => setPrintOpen(false)}
        />
      )}
    </div>
  );
}
