import React, { useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { AccessRequest, Staff, StaffAccount, StaffPreapproval } from '../types';
import { hashQuickPin, isValidStaffIdFormat } from '../lib/firebase';
import {
  approveAccessRequest,
  deleteStaffPreapproval,
  rejectAccessRequest,
  saveStaffPreapproval,
  updateStaffAccount,
} from '../lib/cloudSync';
import { Modal } from './Modal';
import { btnPrimary, btnSecondary, EmptyState, Field, inputCls, Notice } from './ui';

interface StaffAccessModalProps {
  open: boolean;
  onClose: () => void;
  staffMembers: Staff[];
  accounts: StaffAccount[];
  preapprovals: StaffPreapproval[];
  requests: AccessRequest[];
  showToast: (msg: string) => void;
}

export function StaffAccessModal({
  open,
  onClose,
  staffMembers,
  accounts,
  preapprovals,
  requests,
  showToast,
}: StaffAccessModalProps) {
  const [preFormOpen, setPreFormOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [staffId, setStaffId] = useState('');
  const [linkedStaffRecordId, setLinkedStaffRecordId] = useState('');
  const [canSubmitVehicle, setCanSubmitVehicle] = useState(true);
  const [canCollectFees, setCanCollectFees] = useState(false);
  const [pin, setPin] = useState('');
  const [saving, setSaving] = useState(false);

  const [approveTarget, setApproveTarget] = useState<AccessRequest | null>(null);
  const [editAccountTarget, setEditAccountTarget] = useState<StaffAccount | null>(null);
  const [newPin, setNewPin] = useState('');

  const handleSavePreapproval = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = staffId.trim().toUpperCase();
    if (!isValidStaffIdFormat(cleanId)) {
      showToast('Staff ID can use letters, numbers, dashes, or underscores only.');
      return;
    }
    setSaving(true);
    try {
      const quickPinHash = pin.trim() ? await hashQuickPin(pin.trim(), cleanId) : '';
      await saveStaffPreapproval({
        email,
        displayName,
        staffId: cleanId,
        linkedStaffRecordId,
        canSubmitVehicle,
        canCollectFees,
        quickPinHash,
      });
      setPreFormOpen(false);
      setEmail('');
      setDisplayName('');
      setStaffId('');
      setLinkedStaffRecordId('');
      setPin('');
      showToast('Staff pre-approval saved');
    } catch {
      showToast('Could not save pre-approval.');
    } finally {
      setSaving(false);
    }
  };

  const openApproveModal = (req: AccessRequest) => {
    const match = preapprovals.find(
      (p) =>
        p.email.toLowerCase() === req.email.toLowerCase() ||
        p.staffId.toUpperCase() === req.requestedStaffId.toUpperCase()
    );
    setApproveTarget(req);
    setDisplayName(match?.displayName || req.displayName);
    setStaffId(match?.staffId || req.requestedStaffId);
    setLinkedStaffRecordId(match?.linkedStaffRecordId || '');
    setCanSubmitVehicle(match ? match.canSubmitVehicle : true);
    setCanCollectFees(match ? match.canCollectFees : false);
    setPin('');
  };

  const handleConfirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    const cleanId = staffId.trim().toUpperCase();
    if (!isValidStaffIdFormat(cleanId)) {
      showToast('Enter a valid Staff ID.');
      return;
    }
    const match = preapprovals.find(
      (p) => p.email.toLowerCase() === approveTarget.email.toLowerCase()
    );
    setSaving(true);
    try {
      const quickPinHash = pin.trim()
        ? await hashQuickPin(pin.trim(), cleanId)
        : match?.quickPinHash || '';
      await approveAccessRequest(approveTarget, {
        staffId: cleanId,
        displayName,
        linkedStaffRecordId,
        canSubmitVehicle,
        canCollectFees,
        quickPinHash,
        preapprovalIdToRemove: match?.id,
      });
      setApproveTarget(null);
      showToast(`${displayName} approved (${cleanId})`);
    } catch {
      showToast('Could not approve request.');
    } finally {
      setSaving(false);
    }
  };

  const copyInviteLink = async (sid: string) => {
    const msg = `Open Fleet & School Manager at ${window.location.origin}, tap "Continue with Google", and enter Staff ID: ${sid}`;
    try {
      await navigator.clipboard.writeText(msg);
      showToast('Invite instructions copied');
    } catch {
      showToast('Could not copy link');
    }
  };

  const handleSavePinReset = async () => {
    if (!editAccountTarget) return;
    setSaving(true);
    try {
      const hash = newPin.trim()
        ? await hashQuickPin(newPin.trim(), editAccountTarget.staffId)
        : '';
      await updateStaffAccount(editAccountTarget, { quickPinHash: hash });
      setEditAccountTarget(null);
      setNewPin('');
      showToast(hash ? 'Quick-lock PIN updated' : 'Quick-lock PIN cleared');
    } catch {
      showToast('Could not update PIN.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        title="Staff App Access"
        onClose={onClose}
        maxWidthClass="max-w-[640px]"
      >
        <Notice>
          <strong>Easiest setup:</strong> Staff sign in with Google once using their phone, then
          enter their <strong>Staff ID</strong>. You approve them here in one tap and control what
          they can submit. Payroll, cashbook, and reports stay completely hidden from them.
        </Notice>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <b className="text-[13px] font-extrabold text-ink">
            Incoming requests ({requests.length})
          </b>
          <button
            type="button"
            onClick={() => {
              setPreFormOpen(true);
              setEmail('');
              setDisplayName('');
              setStaffId('');
              setPin('');
              setCanSubmitVehicle(true);
              setCanCollectFees(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-[11px] bg-teal px-3 py-2 text-[11px] font-extrabold text-white hover:brightness-95"
          >
            <Plus className="h-3.5 w-3.5" /> Pre-add staff email
          </button>
        </div>

        {requests.length === 0 ? (
          <div className="mb-4 rounded-[12px] border border-dashed border-line bg-[#f9fbfd] p-4 text-center text-[11px] text-muted">
            No pending access requests right now.
          </div>
        ) : (
          <div className="mb-4 space-y-2">
            {requests.map((req) => {
              const match = preapprovals.find(
                (p) => p.email.toLowerCase() === req.email.toLowerCase()
              );
              return (
                <div key={req.uid} className="rounded-[12px] border border-gold/40 bg-gold-soft/50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <b className="text-[12px] font-extrabold text-ink">
                        {req.displayName} · <span className="text-navy">{req.requestedStaffId}</span>
                      </b>
                      <small className="block text-[10px] text-muted">{req.email}</small>
                      {match && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-green-soft px-2 py-0.5 text-[10px] font-extrabold text-green">
                          <ShieldCheck className="h-3 w-3" /> Matches pre-approved ({match.staffId})
                        </span>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => rejectAccessRequest(req.uid, 'Declined by owner').then(() => showToast('Request declined'))}
                        className="inline-flex items-center gap-1 rounded-[9px] bg-red-soft px-2.5 py-1.5 text-[10px] font-extrabold text-red"
                      >
                        <XCircle className="h-3 w-3" /> Decline
                      </button>
                      <button
                        type="button"
                        onClick={() => openApproveModal(req)}
                        className="inline-flex items-center gap-1 rounded-[9px] bg-green px-3 py-1.5 text-[10px] font-extrabold text-white"
                      >
                        <UserCheck className="h-3 w-3" /> Review &amp; approve
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <b className="mb-2 block text-[13px] font-extrabold text-ink">
          Active &amp; paused staff logins ({accounts.length})
        </b>
        {accounts.length === 0 ? (
          <EmptyState description="No staff members have logged in yet." />
        ) : (
          <div className="mb-4 space-y-2">
            {accounts.map((acc) => (
              <div key={acc.uid} className="rounded-[12px] border border-line bg-[#f9fbfd] p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <b className="text-[12px] font-extrabold text-ink">{acc.displayName}</b>
                      <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-extrabold text-navy border border-line">
                        {acc.staffId}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          acc.active ? 'bg-green-soft text-green' : 'bg-red-soft text-red'
                        }`}
                      >
                        {acc.active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <small className="mt-0.5 block text-[10px] text-muted">{acc.email}</small>
                    <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-bold">
                      <label className="flex items-center gap-1 text-ink">
                        <input
                          type="checkbox"
                          checked={acc.canSubmitVehicle}
                          onChange={(e) =>
                            updateStaffAccount(acc, { canSubmitVehicle: e.target.checked }).then(
                              () => showToast('Permission updated')
                            )
                          }
                        />
                        Vehicle entries
                      </label>
                      <label className="flex items-center gap-1 text-ink">
                        <input
                          type="checkbox"
                          checked={acc.canCollectFees}
                          onChange={(e) =>
                            updateStaffAccount(acc, { canCollectFees: e.target.checked }).then(
                              () => showToast('Permission updated')
                            )
                          }
                        />
                        Van fee collection
                      </label>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyInviteLink(acc.staffId)}
                      title="Copy invite instructions"
                      className="rounded-[9px] border border-line bg-white p-1.5 text-navy hover:bg-bg"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditAccountTarget(acc);
                        setNewPin('');
                      }}
                      title="Set or reset Quick-Lock PIN"
                      className="rounded-[9px] border border-line bg-white p-1.5 text-navy hover:bg-bg"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateStaffAccount(acc, { active: !acc.active }).then(() =>
                          showToast(acc.active ? 'Staff access paused' : 'Staff access restored')
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-[9px] px-2.5 py-1.5 text-[10px] font-extrabold ${
                        acc.active ? 'bg-red-soft text-red' : 'bg-green-soft text-green'
                      }`}
                    >
                      {acc.active ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                      {acc.active ? 'Pause' : 'Restore'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {preapprovals.length > 0 && (
          <div>
            <b className="mb-2 block text-[12px] font-extrabold text-muted">
              Pre-approved emails waiting to sign in ({preapprovals.length})
            </b>
            <div className="space-y-1.5">
              {preapprovals.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-[10px] border border-line bg-white px-3 py-2 text-[11px]"
                >
                  <div>
                    <b className="text-ink">{p.displayName}</b> ·{' '}
                    <span className="font-bold text-navy">{p.staffId}</span>
                    <small className="block text-[10px] text-muted">{p.email}</small>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyInviteLink(p.staffId)}
                      className="rounded-[8px] border border-line px-2 py-1 text-[10px] font-bold text-navy"
                    >
                      Copy invite
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        deleteStaffPreapproval(p.id).then(() => showToast('Pre-approval removed'))
                      }
                      aria-label="Remove pre-approval"
                      className="rounded-[8px] bg-red-soft p-1.5 text-red"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Pre-Add Staff Email Modal */}
      <Modal
        open={preFormOpen}
        title="Pre-add staff member"
        onClose={() => setPreFormOpen(false)}
        maxWidthClass="max-w-[440px]"
      >
        <form onSubmit={handleSavePreapproval} className="space-y-3">
          <Field label="Google email">
            <input
              type="email"
              required
              className={inputCls}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="driver@gmail.com"
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Name">
              <input
                required
                className={inputCls}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Bilal Ahmed"
              />
            </Field>
            <Field label="Staff ID">
              <input
                required
                className={`${inputCls} font-extrabold uppercase`}
                value={staffId}
                onChange={(e) => setStaffId(e.target.value.toUpperCase())}
                placeholder="DRV-01"
              />
            </Field>
          </div>
          <Field label="Link to staff profile (optional)" hint="Connects fee collections & reimbursements automatically.">
            <select
              className={inputCls}
              value={linkedStaffRecordId}
              onChange={(e) => setLinkedStaffRecordId(e.target.value)}
            >
              <option value="">Not linked</option>
              {staffMembers
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.role})
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Optional Quick-Lock PIN (4–6 digits)" hint="For locking the app on a shared phone.">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              className={inputCls}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Optional"
            />
          </Field>
          <div className="space-y-1.5 rounded-[12px] bg-[#f4f7fa] p-3 text-[12px] font-bold text-ink">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={canSubmitVehicle}
                onChange={(e) => setCanSubmitVehicle(e.target.checked)}
              />
              Allow vehicle fuel, service &amp; expenses
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={canCollectFees}
                onChange={(e) => setCanCollectFees(e.target.checked)}
              />
              Allow student van fee collection
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPreFormOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Saving…' : 'Save pre-approval'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Approve Access Request Modal */}
      <Modal
        open={Boolean(approveTarget)}
        title="Approve staff access"
        onClose={() => setApproveTarget(null)}
        maxWidthClass="max-w-[440px]"
      >
        <form onSubmit={handleConfirmApprove} className="space-y-3">
          <div className="rounded-[10px] bg-[#f4f7fa] px-3 py-2 text-[11px] text-muted">
            Google account: <strong className="text-ink">{approveTarget?.email}</strong>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Display name">
              <input
                required
                className={inputCls}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </Field>
            <Field label="Staff ID">
              <input
                required
                className={`${inputCls} font-extrabold uppercase`}
                value={staffId}
                onChange={(e) => setStaffId(e.target.value.toUpperCase())}
              />
            </Field>
          </div>
          <Field label="Link to staff profile (optional)">
            <select
              className={inputCls}
              value={linkedStaffRecordId}
              onChange={(e) => setLinkedStaffRecordId(e.target.value)}
            >
              <option value="">Not linked</option>
              {staffMembers
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.role})
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Optional Quick-Lock PIN (4–6 digits)">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              className={inputCls}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Leave blank for no PIN"
            />
          </Field>
          <div className="space-y-1.5 rounded-[12px] bg-[#f4f7fa] p-3 text-[12px] font-bold text-ink">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={canSubmitVehicle}
                onChange={(e) => setCanSubmitVehicle(e.target.checked)}
              />
              Allow vehicle fuel, service &amp; expenses
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={canCollectFees}
                onChange={(e) => setCanCollectFees(e.target.checked)}
              />
              Allow student van fee collection
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setApproveTarget(null)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              <Check className="h-3.5 w-3.5" /> {saving ? 'Approving…' : 'Approve access'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick-Lock PIN Reset Modal */}
      <Modal
        open={Boolean(editAccountTarget)}
        title={`Quick-Lock PIN · ${editAccountTarget?.staffId || ''}`}
        onClose={() => setEditAccountTarget(null)}
        maxWidthClass="max-w-[380px]"
      >
        <p className="m-0 text-[12px] text-muted">
          Set a 4–6 digit PIN to lock the app screen on shared phones. Leave blank to remove the PIN.
        </p>
        <div className="mt-3">
          <Field label="New PIN">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              className={inputCls}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
              placeholder="e.g. 4821"
            />
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setEditAccountTarget(null)} className={btnSecondary}>
            Cancel
          </button>
          <button type="button" disabled={saving} onClick={handleSavePinReset} className={btnPrimary}>
            Save PIN
          </button>
        </div>
      </Modal>
    </>
  );
}
