import React, { useState } from 'react';
import { Camera, Check, CheckCircle2, Clock, Image as ImageIcon, Keyboard, Pencil, XCircle } from 'lucide-react';
import {
  AppData,
  Attachment,
  PendingSubmission,
  StaffAccount,
  VanFeeSubmissionPayload,
  VehicleLogSubmissionPayload,
} from '../types';
import { fmt, removeCashbookLink, uid, upsertCashbookLink } from '../lib/data';
import { formatTimestamp } from '../lib/firebase';
import {
  buildFeeEntriesFromSubmission,
  buildVehicleLogFromSubmission,
  fetchSubmissionAttachments,
  markSubmissionApprovedInCloud,
  rejectSubmissionInCloud,
} from '../lib/cloudSync';
import { Modal } from './Modal';
import { AttachmentManager } from './AttachmentManager';
import { btnPrimary, btnSecondary, EmptyState, Field, inputCls } from './ui';

interface PendingApprovalsModalProps {
  open: boolean;
  onClose: () => void;
  submissions: PendingSubmission[];
  staffAccounts: StaffAccount[];
  data: AppData;
  updateData: (updater: (prev: AppData) => AppData) => void;
  showToast: (msg: string) => void;
}

export function PendingApprovalsModal({
  open,
  onClose,
  submissions,
  staffAccounts,
  data,
  updateData,
  showToast,
}: PendingApprovalsModalProps) {
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PendingSubmission | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [editTarget, setEditTarget] = useState<PendingSubmission | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [loadedAttachments, setLoadedAttachments] = useState<Record<string, Attachment[]>>({});
  const [loadingAttId, setLoadingAttId] = useState<string | null>(null);

  const filtered = submissions.filter((s) => s.status === filter);

  const loadPhotos = async (sub: PendingSubmission) => {
    if (!sub.attachmentIds.length || loadedAttachments[sub.id]) return;
    setLoadingAttId(sub.id);
    try {
      const list = await fetchSubmissionAttachments(sub.attachmentIds);
      setLoadedAttachments((prev) => ({ ...prev, [sub.id]: list }));
    } catch {
      showToast('Could not load receipt photos.');
    } finally {
      setLoadingAttId(null);
    }
  };

  const approveSubmission = async (
    sub: PendingSubmission,
    override?: { amount: number; date: string; note: string }
  ) => {
    setBusyId(sub.id);
    try {
      const acc = staffAccounts.find((a) => a.uid === sub.submittedByUid);
      const linkedStaffId = acc?.linkedStaffRecordId || undefined;
      const finalAmount = override ? override.amount : sub.amount;
      const finalDate = override ? override.date : sub.date;
      const reviewNote = override?.note || 'Approved';

      const attachments =
        sub.attachmentIds.length > 0
          ? loadedAttachments[sub.id] || (await fetchSubmissionAttachments(sub.attachmentIds))
          : [];

      if (sub.kind === 'vehicle_log') {
        const rawPayload = sub.payload as VehicleLogSubmissionPayload;
        const nextPayload: VehicleLogSubmissionPayload = {
          ...rawPayload,
          amount: finalAmount,
          notes: override?.note ? override.note : rawPayload.notes,
        };
        const newLogId = `log_${uid()}`;
        const newLog = buildVehicleLogFromSubmission(
          { ...sub, date: finalDate, amount: finalAmount },
          nextPayload,
          linkedStaffId,
          attachments,
          newLogId
        );

        await markSubmissionApprovedInCloud({
          submission: sub,
          reviewNote,
          reparentToLogId: newLogId,
          overrideAmount: finalAmount,
          overrideDate: finalDate,
          overridePayload: nextPayload,
        });

        updateData((prev) => {
          const nextLogs = [newLog, ...prev.logs];
          const nextVehicles = prev.vehicles.map((v) =>
            v.id === newLog.vehicleId && newLog.odo && newLog.odo > (v.odo || 0)
              ? { ...v, odo: newLog.odo }
              : v
          );
          let nextPayroll = prev.payroll;
          if (newLog.paidByStaffId && newLog.paidByStaffAmount) {
            nextPayroll = [
              {
                id: `pay_${uid()}`,
                staffId: newLog.paidByStaffId,
                kind: 'Reimbursement',
                amount: newLog.paidByStaffAmount,
                date: newLog.date,
                note: `Paid for ${newLog.type} (${newLog.title || 'Vehicle'})`,
                linkedVehicleLogId: newLog.id,
              },
              ...prev.payroll,
            ];
          }
          let nextCashbook = prev.cashbook;
          if (prev.settings.autoLinkCashbook !== false && !newLog.paidByStaffId) {
            nextCashbook = upsertCashbookLink(
              removeCashbookLink(prev.cashbook, 'vehicle_log', newLog.id),
              {
                direction: 'Out',
                date: newLog.date,
                amount: newLog.amount || 0,
                category: newLog.type === 'Refuelling' ? 'Fuel' : newLog.type,
                account: 'Cash',
                party: sub.targetLabel,
                note: newLog.title || newLog.notes || 'Approved staff entry',
                source: { kind: 'vehicle_log', id: newLog.id },
              }
            );
          }
          return {
            ...prev,
            logs: nextLogs,
            vehicles: nextVehicles,
            payroll: nextPayroll,
            cashbook: nextCashbook,
          };
        });
      } else {
        const rawPayload = sub.payload as VanFeeSubmissionPayload;
        const nextPayload: VanFeeSubmissionPayload = {
          ...rawPayload,
          amount: finalAmount,
          note: override?.note ? override.note : rawPayload.note,
        };
        const entries = buildFeeEntriesFromSubmission(
          { ...sub, date: finalDate, amount: finalAmount },
          nextPayload,
          linkedStaffId
        );

        await markSubmissionApprovedInCloud({
          submission: sub,
          reviewNote,
          overrideAmount: finalAmount,
          overrideDate: finalDate,
          overridePayload: nextPayload,
        });

        updateData((prev) => {
          let nextCashbook = prev.cashbook;
          if (prev.settings.autoLinkCashbook !== false) {
            entries.forEach((entry) => {
              nextCashbook = upsertCashbookLink(nextCashbook, {
                direction: 'In',
                date: entry.date,
                amount: entry.amount,
                category: 'Van Fee',
                account: linkedStaffId ? 'Staff Held' : 'Cash',
                party:
                  prev.students.find((st) => st.id === entry.studentId)?.name || sub.targetLabel,
                note: entry.note || `Approved fee (${entry.month})`,
                source: { kind: 'fee', id: entry.id },
              });
            });
          }
          return {
            ...prev,
            fees: [...entries, ...prev.fees],
            cashbook: nextCashbook,
          };
        });
      }

      setEditTarget(null);
      showToast('Approved and added to live totals');
    } catch {
      showToast('Could not approve submission. Please retry.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmReject = async () => {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      await rejectSubmissionInCloud(rejectTarget.id, rejectReason.trim() || 'Declined by owner');
      setRejectTarget(null);
      setRejectReason('');
      showToast('Submission rejected');
    } catch {
      showToast('Could not reject submission.');
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = submissions.filter((s) => s.status === 'pending').length;

  return (
    <>
      <Modal
        open={open}
        title={`Approvals Queue${pendingCount > 0 ? ` (${pendingCount} pending)` : ''}`}
        onClose={onClose}
        maxWidthClass="max-w-[680px]"
      >
        <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-[12px] bg-[#edf3f6] p-1">
          {(['pending', 'approved', 'rejected'] as const).map((k) => {
            const count = submissions.filter((s) => s.status === k).length;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`rounded-[9px] py-2 text-[11px] font-extrabold capitalize ${
                  filter === k ? 'bg-white text-navy shadow-sm' : 'text-muted'
                }`}
              >
                {k} ({count})
              </button>
            );
          })}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            description={
              filter === 'pending'
                ? 'All caught up — no staff entries waiting for approval.'
                : `No ${filter} entries yet.`
            }
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((sub) => {
              const p = sub.payload as VehicleLogSubmissionPayload;
              const photos = loadedAttachments[sub.id];
              return (
                <div key={sub.id} className="rounded-[14px] border border-line bg-[#f9fbfd] p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            sub.kind === 'van_fee'
                              ? 'bg-green-soft text-green'
                              : 'bg-orange-soft text-orange'
                          }`}
                        >
                          {sub.kind === 'van_fee' ? 'Van Fee' : p.logType}
                        </span>
                        <b className="text-[13px] font-extrabold text-ink">{sub.targetLabel}</b>
                        {sub.kind === 'vehicle_log' && p.paidByStaff && (
                          <span className="rounded-full bg-gold-soft px-2 py-0.5 text-[10px] font-extrabold text-[#8a6409]">
                            Paid by staff
                          </span>
                        )}
                      </div>
                      <p className="m-0 mt-1 text-[11px] text-muted">
                        {sub.summaryLabel} · {sub.date}
                      </p>
                      <p className="m-0 mt-0.5 text-[10px] font-bold text-navy">
                        By {sub.submittedByName} ({sub.submittedByStaffId})
                        {formatTimestamp(sub.submittedAt) ? ` · ${formatTimestamp(sub.submittedAt)}` : ''}
                      </p>
                    </div>
                    <b className="tabular-nums text-[15px] font-extrabold text-ink">
                      {fmt(sub.amount)}
                    </b>
                  </div>

                  {sub.kind === 'vehicle_log' && (
                    <div className="mt-2 space-y-1.5">
                      <div className="flex flex-wrap gap-1.5 text-[10px] font-extrabold">
                        {p.logType === 'Refuelling' && (() => {
                          const fm = p.fuelEntryMethod || 'manual';
                          return (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                                fm === 'camera'
                                  ? 'bg-green-soft text-green'
                                  : fm === 'camera_edited'
                                  ? 'bg-gold-soft text-[#8a6409]'
                                  : 'bg-[#edf3f6] text-muted'
                              }`}
                            >
                              {fm === 'manual' ? (
                                <Keyboard className="h-3 w-3" />
                              ) : (
                                <Camera className="h-3 w-3" />
                              )}
                              Pump:{' '}
                              {fm === 'camera'
                                ? 'Camera scan'
                                : fm === 'camera_edited'
                                ? 'Camera (edited)'
                                : 'Manual'}
                            </span>
                          );
                        })()}
                        {p.odoEntryMethod && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                              p.odoEntryMethod === 'camera'
                                ? 'bg-green-soft text-green'
                                : p.odoEntryMethod === 'camera_edited'
                                ? 'bg-gold-soft text-[#8a6409]'
                                : 'bg-[#edf3f6] text-muted'
                            }`}
                          >
                            {p.odoEntryMethod === 'manual' ? (
                              <Keyboard className="h-3 w-3" />
                            ) : (
                              <Camera className="h-3 w-3" />
                            )}
                            Odo:{' '}
                            {p.odoEntryMethod === 'camera'
                              ? 'Camera scan'
                              : p.odoEntryMethod === 'camera_edited'
                              ? 'Camera (edited)'
                              : 'Manual'}
                          </span>
                        )}
                      </div>

                      {p.fuelEntryMethod === 'camera_edited' && p.fuelScanOriginal && (
                        <div className="rounded-[9px] border border-gold/30 bg-gold-soft/60 px-2.5 py-1.5 text-[10px] font-semibold text-[#6d4f0a]">
                          <strong>Changed after pump scan:</strong> Camera read{' '}
                          {p.fuelScanOriginal.amount != null ? fmt(p.fuelScanOriginal.amount) : '—'}
                          {p.fuelScanOriginal.litres != null ? ` · ${p.fuelScanOriginal.litres} L` : ''}
                          {p.fuelScanOriginal.price != null ? ` · ₨${p.fuelScanOriginal.price}/L` : ''}
                        </div>
                      )}

                      {p.odoEntryMethod === 'camera_edited' && p.odoScanOriginal != null && (
                        <div className="rounded-[9px] border border-gold/30 bg-gold-soft/60 px-2.5 py-1.5 text-[10px] font-semibold text-[#6d4f0a]">
                          <strong>Changed after odometer scan:</strong> Camera read{' '}
                          {p.odoScanOriginal.toLocaleString('en-PK')} km → submitted{' '}
                          {p.odo != null ? `${p.odo.toLocaleString('en-PK')} km` : 'blank'}
                        </div>
                      )}

                      {(p.odo || p.litres || p.price || p.place) && (
                        <div className="flex flex-wrap gap-2 text-[10px] text-muted">
                          {p.odo ? <span className="rounded-md bg-white px-2 py-0.5">Odo: {p.odo.toLocaleString('en-PK')} km</span> : null}
                          {p.litres ? <span className="rounded-md bg-white px-2 py-0.5">{p.litres} L</span> : null}
                          {p.price ? <span className="rounded-md bg-white px-2 py-0.5">₨{p.price}/L</span> : null}
                          {p.place ? <span className="rounded-md bg-white px-2 py-0.5">{p.place}</span> : null}
                        </div>
                      )}
                    </div>
                  )}

                  {sub.reviewNote && sub.status !== 'pending' && (
                    <p className="m-0 mt-2 rounded-[8px] bg-white px-2.5 py-1.5 text-[11px] text-muted">
                      Note: {sub.reviewNote}
                    </p>
                  )}

                  {sub.attachmentIds.length > 0 && (
                    <div className="mt-2.5">
                      {!photos ? (
                        <button
                          type="button"
                          onClick={() => loadPhotos(sub)}
                          disabled={loadingAttId === sub.id}
                          className="inline-flex items-center gap-1.5 rounded-[9px] border border-line bg-white px-2.5 py-1.5 text-[11px] font-bold text-navy hover:bg-bg"
                        >
                          <ImageIcon className="h-3.5 w-3.5 text-teal" />
                          {loadingAttId === sub.id
                            ? 'Loading photo…'
                            : `View ${sub.attachmentIds.length} receipt photo(s)`}
                        </button>
                      ) : (
                        <AttachmentManager attachments={photos} readOnly label="Receipt photos" />
                      )}
                    </div>
                  )}

                  {sub.status === 'pending' && (
                    <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-line/70 pt-2.5">
                      <button
                        type="button"
                        disabled={busyId === sub.id}
                        onClick={() => {
                          setRejectTarget(sub);
                          setRejectReason('');
                        }}
                        className="inline-flex items-center gap-1 rounded-[10px] bg-red-soft px-3 py-1.5 text-[11px] font-extrabold text-red hover:brightness-95"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                      <button
                        type="button"
                        disabled={busyId === sub.id}
                        onClick={() => {
                          setEditTarget(sub);
                          setEditAmount(String(sub.amount));
                          setEditDate(sub.date);
                          setEditNote('');
                        }}
                        className="inline-flex items-center gap-1 rounded-[10px] border border-line bg-white px-3 py-1.5 text-[11px] font-extrabold text-navy hover:bg-bg"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit &amp; approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === sub.id}
                        onClick={() => approveSubmission(sub)}
                        className="inline-flex items-center gap-1 rounded-[10px] bg-green px-3.5 py-1.5 text-[11px] font-extrabold text-white hover:brightness-95 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {busyId === sub.id ? 'Saving…' : 'Approve'}
                      </button>
                    </div>
                  )}

                  {sub.status !== 'pending' && (
                    <div className="mt-2 flex items-center gap-1 text-[10px] font-bold text-muted">
                      {sub.status === 'approved' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-green" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 text-red" />
                      )}
                      Reviewed {formatTimestamp(sub.reviewedAt)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        title="Reject submission"
        onClose={() => setRejectTarget(null)}
        maxWidthClass="max-w-[420px]"
      >
        <p className="m-0 text-[12px] text-muted">
          Add an optional short reason so the staff member knows what to fix.
        </p>
        <div className="mt-3">
          <Field label="Reason">
            <input
              className={inputCls}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Unclear receipt photo"
              maxLength={300}
            />
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setRejectTarget(null)} className={btnSecondary}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busyId === rejectTarget?.id}
            onClick={confirmReject}
            className="inline-flex items-center justify-center rounded-[12px] bg-red px-4 py-2.5 text-[12px] font-extrabold text-white"
          >
            Reject entry
          </button>
        </div>
      </Modal>

      {/* Edit & Approve Modal */}
      <Modal
        open={Boolean(editTarget)}
        title="Edit & approve entry"
        onClose={() => setEditTarget(null)}
        maxWidthClass="max-w-[440px]"
      >
        <div className="space-y-3">
          <Field label="Approved amount (PKR)">
            <input
              type="number"
              min={0}
              step="any"
              className={`${inputCls} tabular-nums font-extrabold`}
              value={editAmount}
              onChange={(e) => setEditAmount(e.target.value)}
            />
          </Field>
          <Field label="Date">
            <input
              type="date"
              className={inputCls}
              value={editDate}
              onChange={(e) => setEditDate(e.target.value)}
            />
          </Field>
          <Field label="Owner note (optional)">
            <input
              className={inputCls}
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              placeholder="e.g. Adjusted amount to match receipt"
            />
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setEditTarget(null)} className={btnSecondary}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busyId === editTarget?.id}
            onClick={() => {
              if (!editTarget) return;
              approveSubmission(editTarget, {
                amount: Math.max(0, Number(editAmount) || 0),
                date: editDate || editTarget.date,
                note: editNote.trim(),
              });
            }}
            className={btnPrimary}
          >
            Save &amp; approve
          </button>
        </div>
      </Modal>
    </>
  );
}
