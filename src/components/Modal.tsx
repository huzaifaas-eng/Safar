import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidthClass = 'max-w-[600px]',
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[#091826]/55 p-3 sm:items-center sm:p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${maxWidthClass} max-h-[92vh] overflow-y-auto rounded-[22px] bg-white p-[18px] pb-[calc(18px+env(safe-area-inset-bottom))] shadow-[0_20px_70px_rgba(0,0,0,0.25)]`}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="m-0 text-[17px] font-extrabold text-ink">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-[#eff3f6] text-muted transition-colors hover:bg-[#e2e9ef] hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = true,
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidthClass="max-w-[440px]">
      <p className="whitespace-pre-line text-[13px] leading-relaxed text-ink/85">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-w-[100px] items-center justify-center rounded-[13px] bg-[#edf3f6] px-4 py-2.5 text-[12px] font-bold text-navy transition-colors hover:bg-[#e2ebef]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`inline-flex min-w-[110px] items-center justify-center rounded-[13px] px-4 py-2.5 text-[12px] font-bold transition-colors ${
            danger
              ? 'bg-red text-white hover:bg-[#a3363e]'
              : 'bg-navy text-white hover:bg-navy2'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
