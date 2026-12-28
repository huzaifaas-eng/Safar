import React, { useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { Bus, CheckCircle2, Clock, Loader2, Lock, LogOut, ShieldAlert, ShieldCheck } from 'lucide-react';
import { AccessRequest, AuthRole, StaffAccount } from '../types';
import { auth, googleProvider, hashQuickPin, isValidStaffIdFormat } from '../lib/firebase';
import { submitAccessRequest } from '../lib/cloudSync';
import { PWAInstallButton } from './PWAInstallButton';
import { btnPrimary, btnSecondary, Field, inputCls, Notice } from './ui';

interface AuthGateProps {
  role: AuthRole;
  userEmail: string;
  userDisplayName: string;
  userUid: string;
  accessRequest: AccessRequest | null;
  staffAccount: StaffAccount | null;
  onRequestSubmitted: () => void;
  onQuickPinUnlocked?: () => void;
  pinLocked?: boolean;
}

export function AuthGate({
  role,
  userEmail,
  userDisplayName,
  userUid,
  accessRequest,
  staffAccount,
  onRequestSubmitted,
  onQuickPinUnlocked,
  pinLocked,
}: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [requestedStaffId, setRequestedStaffId] = useState(
    accessRequest?.requestedStaffId || ''
  );
  const [note, setNote] = useState(accessRequest?.note || '');
  const [submittingReq, setSubmittingReq] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [checkingPin, setCheckingPin] = useState(false);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-blocked') {
        setAuthError('Pop-up was blocked by your browser. Please allow pop-ups and try again.');
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in cancelled.');
      } else {
        setAuthError('Could not sign in with Google. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth).catch(() => {});
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = requestedStaffId.trim().toUpperCase();
    if (!isValidStaffIdFormat(cleanId)) {
      setAuthError('Enter a valid Staff ID using letters, numbers, dashes, or underscores (e.g. DRV-01).');
      return;
    }
    setAuthError('');
    setSubmittingReq(true);
    try {
      await submitAccessRequest({
        userUid,
        email: userEmail,
        displayName: userDisplayName || userEmail.split('@')[0] || 'Staff',
        requestedStaffId: cleanId,
        note,
      });
      onRequestSubmitted();
    } catch {
      setAuthError('Could not send your request. Please check your connection and try again.');
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleUnlockPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffAccount?.quickPinHash) {
      onQuickPinUnlocked?.();
      return;
    }
    setCheckingPin(true);
    setPinError('');
    try {
      const candidate = await hashQuickPin(pinInput, staffAccount.staffId);
      if (candidate === staffAccount.quickPinHash) {
        setPinInput('');
        onQuickPinUnlocked?.();
      } else {
        setPinError('Incorrect PIN. Please try again or ask the owner to reset it.');
      }
    } finally {
      setCheckingPin(false);
    }
  };

  if (role === 'loading') {
    return (
      <div className="grid min-h-screen place-items-center bg-bg px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="header-gradient grid h-14 w-14 place-items-center rounded-[16px] text-white shadow-lg">
            <Bus className="h-7 w-7" />
          </div>
          <div className="flex items-center gap-2 text-[13px] font-bold text-navy">
            <Loader2 className="h-4 w-4 animate-spin text-teal" />
            Connecting to cloud sync…
          </div>
        </div>
      </div>
    );
  }

  if (role === 'staff' && pinLocked && staffAccount?.quickPinHash) {
    return (
      <div className="grid min-h-screen place-items-center bg-bg px-4 py-8">
        <div className="card-shadow w-full max-w-[380px] rounded-[22px] bg-white p-6 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-[14px] bg-teal-soft text-teal">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="m-0 text-[18px] font-extrabold text-ink">Enter Staff PIN</h2>
          <p className="m-0 mt-1 text-[12px] text-muted">
            {staffAccount.displayName} · <strong className="text-navy">{staffAccount.staffId}</strong>
          </p>
          <form onSubmit={handleUnlockPin} className="mt-4 space-y-3 text-left">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="4–6 digit PIN"
              autoFocus
              className={`${inputCls} text-center text-[20px] font-extrabold tracking-[0.35em] tabular-nums`}
            />
            {pinError && (
              <p className="m-0 rounded-[10px] bg-red-soft px-3 py-2 text-[11px] font-bold text-red">
                {pinError}
              </p>
            )}
            <button
              type="submit"
              disabled={!pinInput || checkingPin}
              className={`${btnPrimary} w-full disabled:opacity-50`}
            >
              {checkingPin ? 'Checking…' : 'Unlock'}
            </button>
          </form>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-bold text-muted hover:text-ink"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg">
      <header className="header-gradient px-5 pb-12 pt-[calc(28px+env(safe-area-inset-top))] text-white">
        <div className="mx-auto flex max-w-[440px] flex-col items-center text-center">
          <div className="grid h-14 w-14 place-items-center rounded-[16px] bg-white/15">
            <Bus className="h-7 w-7 text-white" />
          </div>
          <h1 className="m-0 mt-3 text-[22px] font-extrabold tracking-tight">
            Fleet &amp; School Manager
          </h1>
          <p className="m-0 mt-1 text-[12px] text-[#c7dce7]">
            Vehicles · Staff · School van · Cloud Sync
          </p>
        </div>
      </header>

      <main className="mx-auto -mt-7 max-w-[440px] px-4 pb-10">
        {role === 'signed_out' && (
          <div className="card-shadow rounded-[22px] bg-white p-6">
            <h2 className="m-0 text-[17px] font-extrabold text-ink">Sign in to continue</h2>
            <p className="m-0 mt-1.5 text-[12px] leading-relaxed text-muted">
              Sign in with your Google account. The owner gets full control, and staff members get
              a simple screen to submit fuel, service, expenses, or van fee collections for approval.
            </p>

            {authError && (
              <div className="mt-3 rounded-[12px] border border-red/20 bg-red-soft px-3 py-2 text-[11px] font-bold text-red">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="btn-shadow mt-5 flex w-full items-center justify-center gap-2.5 rounded-[14px] bg-navy px-4 py-3.5 text-[13px] font-extrabold text-white transition hover:bg-navy2 disabled:opacity-60"
            >
              {signingIn ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Signing in…
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4 text-[#5fe0df]" /> Continue with Google
                </>
              )}
            </button>

            <div className="mt-5 grid grid-cols-2 gap-2.5 text-[11px]">
              <div className="rounded-[12px] bg-[#f4f7fa] p-3">
                <b className="block font-extrabold text-navy">Owner</b>
                <span className="mt-0.5 block text-[10px] text-muted">
                  Full dashboard, approvals, payroll, cashbook &amp; reports.
                </span>
              </div>
              <div className="rounded-[12px] bg-[#f4f7fa] p-3">
                <b className="block font-extrabold text-teal">Staff</b>
                <span className="mt-0.5 block text-[10px] text-muted">
                  Submit entries &amp; track approval status only.
                </span>
              </div>
            </div>

            <div className="mt-4">
              <PWAInstallButton variant="card" />
            </div>
          </div>
        )}

        {role === 'revoked' && (
          <div className="card-shadow rounded-[22px] bg-white p-6 text-center">
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-[14px] bg-red-soft text-red">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h2 className="m-0 text-[17px] font-extrabold text-ink">Access paused</h2>
            <p className="m-0 mt-2 text-[12px] leading-relaxed text-muted">
              Your staff account (<strong className="text-ink">{staffAccount?.staffId}</strong>) is
              currently paused by the owner. Please contact the owner if you need access restored.
            </p>
            <button type="button" onClick={handleSignOut} className={`${btnSecondary} mt-5 w-full`}>
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        )}

        {role === 'unassigned' && (
          <div className="card-shadow rounded-[22px] bg-white p-6">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-teal">
                Staff Access
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-muted hover:text-ink"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </div>

            {accessRequest?.status === 'pending' ? (
              <div className="text-center">
                <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-[14px] bg-gold-soft text-gold">
                  <Clock className="h-6 w-6" />
                </div>
                <h2 className="m-0 text-[17px] font-extrabold text-ink">Waiting for owner approval</h2>
                <p className="m-0 mt-2 text-[12px] leading-relaxed text-muted">
                  Your request for Staff ID{' '}
                  <strong className="text-navy">{accessRequest.requestedStaffId}</strong> has been
                  sent. This screen updates automatically as soon as the owner approves you.
                </p>
                <div className="mt-4 rounded-[12px] bg-[#f4f7fa] p-3 text-left text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-muted">Signed in as</span>
                    <b className="text-ink">{userEmail}</b>
                  </div>
                  <div className="mt-1 flex justify-between">
                    <span className="text-muted">Requested ID</span>
                    <b className="text-navy">{accessRequest.requestedStaffId}</b>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <h2 className="m-0 text-[17px] font-extrabold text-ink">Request staff access</h2>
                <p className="m-0 mt-1.5 text-[12px] leading-relaxed text-muted">
                  Signed in as <strong className="text-ink">{userEmail}</strong>. Enter the Staff ID
                  given by the owner so they can approve your phone.
                </p>

                {accessRequest?.status === 'rejected' && (
                  <Notice>
                    <strong>Previous request declined:</strong>{' '}
                    {accessRequest.reviewNote || 'Contact the owner and submit again.'}
                  </Notice>
                )}

                {authError && (
                  <div className="mt-3 rounded-[12px] border border-red/20 bg-red-soft px-3 py-2 text-[11px] font-bold text-red">
                    {authError}
                  </div>
                )}

                <form onSubmit={handleSubmitRequest} className="mt-4 space-y-3">
                  <Field
                    label="Staff ID"
                    hint="Use letters, numbers, or dashes (example: DRV-01)."
                  >
                    <input
                      className={`${inputCls} font-extrabold uppercase`}
                      value={requestedStaffId}
                      onChange={(e) => setRequestedStaffId(e.target.value.toUpperCase())}
                      placeholder="DRV-01"
                      maxLength={32}
                      required
                    />
                  </Field>
                  <Field label="Short note (optional)">
                    <input
                      className={inputCls}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="e.g. Driver for Hiace Van"
                      maxLength={200}
                    />
                  </Field>
                  <button
                    type="submit"
                    disabled={submittingReq}
                    className={`${btnPrimary} w-full disabled:opacity-60`}
                  >
                    {submittingReq ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Sending request…
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" /> Send request to owner
                      </>
                    )}
                  </button>
                </form>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
