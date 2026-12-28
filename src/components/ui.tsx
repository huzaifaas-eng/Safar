import React from 'react';
import { statusClass } from '../lib/data';

export function PageHead({
  eyebrow,
  title,
  subtitle,
  action,
  backButton,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  backButton?: React.ReactNode;
}) {
  return (
    <div className="mx-0.5 mb-4 mt-1 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
      <div className="min-w-0">
        {backButton && <div className="mb-1">{backButton}</div>}
        <div className="text-[10px] font-extrabold uppercase tracking-[1.4px] text-teal">
          {eyebrow}
        </div>
        <h2 className="m-0 mt-1 text-[21px] font-extrabold leading-tight tracking-[-0.5px] text-ink sm:text-[24px]">
          {title}
        </h2>
        {subtitle && <p className="m-0 mt-1 text-[12px] text-muted">{subtitle}</p>}
      </div>
      {action && <div className="w-full shrink-0 sm:w-auto">{action}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  iconBg = 'bg-teal-soft text-teal',
  valueColor = 'text-ink',
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon?: React.ReactNode;
  iconBg?: string;
  valueColor?: string;
}) {
  return (
    <div className="card-shadow min-h-[92px] rounded-[18px] border border-line bg-card p-[13px] sm:min-h-[102px] sm:p-[15px]">
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-muted">
        <span className="truncate">{label}</span>
        {icon && (
          <span
            className={`grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[10px] text-[15px] ${iconBg}`}
          >
            {icon}
          </span>
        )}
      </div>
      <strong
        className={`tabular-nums mt-2 block text-[20px] font-extrabold tracking-[-0.6px] sm:text-[22px] ${valueColor}`}
      >
        {value}
      </strong>
      {sub && <small className="mt-0.5 block text-[10px] text-muted">{sub}</small>}
    </div>
  );
}

export function Panel({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`card-shadow mb-3.5 min-w-0 rounded-[18px] border border-line bg-card p-4 ${className}`}
    >
      {children}
    </section>
  );
}

export function PanelHead({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
      <div className="min-w-0">
        <h3 className="m-0 text-[14px] font-extrabold text-ink">{title}</h3>
        {subtitle && <p className="m-0 mt-1 text-[10px] text-muted">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-3 rounded-[12px] border border-[#d7ecec] bg-[#eff8fa] px-3 py-2.5 text-[10px] leading-relaxed text-[#31656a]">
      {children}
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-extrabold ${statusClass(
        status
      )}`}
    >
      {status}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title?: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="px-3 py-7 text-center text-[12px] text-muted">
      {title && <strong className="mb-1 block text-[14px] font-extrabold text-ink">{title}</strong>}
      <p className="m-0">{description}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Field({
  label,
  hint,
  full,
  children,
}: {
  label: string;
  hint?: string;
  full?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`min-w-0 ${full ? 'col-span-full' : ''}`}>
      <label className="mb-1.5 block text-[10px] font-extrabold text-muted">{label}</label>
      {children}
      {hint && <div className="mt-1 text-[9px] text-muted">{hint}</div>}
    </div>
  );
}

export const inputCls =
  'w-full rounded-[11px] border border-line bg-white px-3 py-2.5 text-[12px] text-ink placeholder:text-muted/70 transition-colors focus:border-teal';
export const btnPrimary =
  'btn-shadow inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[13px] bg-navy px-[15px] py-[11px] text-[12px] font-bold text-white transition-colors hover:bg-navy2';
export const btnTeal =
  'btn-shadow inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[13px] bg-teal px-[15px] py-[11px] text-[12px] font-bold text-white transition-colors hover:bg-[#0a8786]';
export const btnOrange =
  'btn-shadow inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[13px] bg-orange px-[15px] py-[11px] text-[12px] font-bold text-white transition-colors hover:bg-[#d95623]';
export const btnGreen =
  'btn-shadow inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[13px] bg-green px-[15px] py-[11px] text-[12px] font-bold text-white transition-colors hover:bg-[#1c6b3d]';
export const btnSecondary =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[13px] bg-[#edf3f6] px-[14px] py-[10px] text-[12px] font-bold text-navy transition-colors hover:bg-[#e1eaee]';
export const btnSoft =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[11px] border border-line bg-transparent px-3 py-2 text-[11px] font-bold text-navy transition-colors hover:bg-[#f4f7fa]';
export const btnDanger =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[11px] bg-red-soft px-3 py-2 text-[11px] font-bold text-red transition-colors hover:bg-[#f9dce0]';
export const btnLink =
  'bg-transparent p-0 text-[11px] font-extrabold text-teal whitespace-nowrap hover:underline';
