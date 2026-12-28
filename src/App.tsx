import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  BarChart3,
  Bus,
  Car,
  ClipboardCheck,
  CloudUpload,
  Download,
  GraduationCap,
  HelpCircle,
  Home,
  Loader2,
  LogOut,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AccessRequest,
  AuthRole,
  PageKey,
  PendingSubmission,
  StaffAccount,
  StaffPreapproval,
  StudentDirectoryItem,
  VehicleDirectoryItem,
  VehicleLogType,
} from './types';
import {
  downloadFile,
  getCurrentMonth,
  getToday,
  isValidBackup,
  normalizeData,
} from './lib/data';
import { auth, db, handleFirestoreError, OperationType, OWNER_EMAIL } from './lib/firebase';
import { useAppStore } from './lib/store';
import { AuthGate } from './components/AuthGate';
import { StaffPortalView } from './components/StaffPortalView';
import { PendingApprovalsModal } from './components/PendingApprovalsModal';
import { StaffAccessModal } from './components/StaffAccessModal';
import { DashboardView } from './components/DashboardView';
import { VehiclesView } from './components/VehiclesView';
import { StaffView } from './components/StaffView';
import { VanView } from './components/VanView';
import { CashbookView } from './components/CashbookView';
import { ReportsView } from './components/ReportsView';
import { ConfirmModal, Modal } from './components/Modal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { btnPrimary, btnSecondary, Notice } from './components/ui';

const NAV_ITEMS: { key: PageKey; label: string; icon: React.ReactNode }[] = [
  { key: 'dashboard', label: 'Overview', icon: <Home className="h-[17px] w-[17px]" /> },
  { key: 'vehicles', label: 'Vehicles', icon: <Car className="h-[17px] w-[17px]" /> },
  { key: 'staff', label: 'Staff', icon: <Users className="h-[17px] w-[17px]" /> },
  { key: 'van', label: 'Van fees', icon: <GraduationCap className="h-[17px] w-[17px]" /> },
  { key: 'cashbook', label: 'Cashbook', icon: <Wallet className="h-[17px] w-[17px]" /> },
  { key: 'reports', label: 'Reports', icon: <BarChart3 className="h-[17px] w-[17px]" /> },
];

function submissionSortTime(sub: PendingSubmission): number {
  const val = sub.submittedAt;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export default function App() {
  // ---- Auth & Role State ----
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [role, setRole] = useState<AuthRole>('loading');
  const [staffAccount, setStaffAccount] = useState<StaffAccount | null>(null);
  const [myAccessRequest, setMyAccessRequest] = useState<AccessRequest | null>(null);
  const [pinLocked, setPinLocked] = useState(false);

  // ---- Staff Directory & Own Submissions State ----
  const [dirVehicles, setDirVehicles] = useState<VehicleDirectoryItem[]>([]);
  const [dirStudents, setDirStudents] = useState<StudentDirectoryItem[]>([]);
  const [mySubmissions, setMySubmissions] = useState<PendingSubmission[]>([]);

  // ---- Owner Cloud Queues & Access Management State ----
  const [allSubmissions, setAllSubmissions] = useState<PendingSubmission[]>([]);
  const [staffAccounts, setStaffAccounts] = useState<StaffAccount[]>([]);
  const [staffPreapprovals, setStaffPreapprovals] = useState<StaffPreapproval[]>([]);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const [staffAccessOpen, setStaffAccessOpen] = useState(false);

  // Subscribe to Firebase Auth readiness
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      if (!user) {
        setRole('signed_out');
        setStaffAccount(null);
        setMyAccessRequest(null);
        setPinLocked(false);
        return;
      }
      if (user.emailVerified && user.email?.toLowerCase() === OWNER_EMAIL.toLowerCase()) {
        setRole('owner');
        setStaffAccount(null);
        setMyAccessRequest(null);
        return;
      }
      setRole('loading');
    });
    return unsub;
  }, []);

  // Non-owner role resolution via trusted staffAccounts/{uid} + accessRequests/{uid}
  useEffect(() => {
    if (!authUser) return;
    if (authUser.emailVerified && authUser.email?.toLowerCase() === OWNER_EMAIL.toLowerCase()) return;

    const accRef = doc(db, 'staffAccounts', authUser.uid);
    const unsubAcc = onSnapshot(
      accRef,
      (snap) => {
        if (snap.exists()) {
          const acc = snap.data() as StaffAccount;
          setStaffAccount(acc);
          setRole(acc.active ? 'staff' : 'revoked');
        } else {
          setStaffAccount(null);
          setRole('unassigned');
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `staffAccounts/${authUser.uid}`);
      }
    );

    const reqRef = doc(db, 'accessRequests', authUser.uid);
    const unsubReq = onSnapshot(
      reqRef,
      (snap) => {
        setMyAccessRequest(snap.exists() ? (snap.data() as AccessRequest) : null);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `accessRequests/${authUser.uid}`);
      }
    );

    return () => {
      unsubAcc();
      unsubReq();
    };
  }, [authUser]);

  // Active staff real-time listeners (strictly minimal projections + own submissions only)
  useEffect(() => {
    if (role !== 'staff' || !authUser) {
      setDirVehicles([]);
      setDirStudents([]);
      setMySubmissions([]);
      return;
    }

    const unsubVehicles = onSnapshot(
      query(collection(db, 'vehicleDirectory'), limit(200)),
      (snap) => {
        setDirVehicles(snap.docs.map((d) => ({ ...(d.data() as VehicleDirectoryItem), id: d.id })));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'vehicleDirectory')
    );

    const unsubStudents = onSnapshot(
      query(collection(db, 'studentDirectory'), limit(400)),
      (snap) => {
        setDirStudents(snap.docs.map((d) => ({ ...(d.data() as StudentDirectoryItem), id: d.id })));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'studentDirectory')
    );

    const unsubSubs = onSnapshot(
      query(
        collection(db, 'pendingSubmissions'),
        where('submittedByUid', '==', authUser.uid),
        limit(150)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as PendingSubmission);
        list.sort((a, b) => submissionSortTime(b) - submissionSortTime(a));
        setMySubmissions(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'pendingSubmissions')
    );

    return () => {
      unsubVehicles();
      unsubStudents();
      unsubSubs();
    };
  }, [role, authUser]);

  // Owner real-time listeners for approvals queue & staff access
  useEffect(() => {
    if (role !== 'owner' || !authUser) {
      setAllSubmissions([]);
      setStaffAccounts([]);
      setStaffPreapprovals([]);
      setAccessRequests([]);
      return;
    }

    const unsubSubs = onSnapshot(
      query(collection(db, 'pendingSubmissions'), limit(200)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as PendingSubmission);
        list.sort((a, b) => submissionSortTime(b) - submissionSortTime(a));
        setAllSubmissions(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'pendingSubmissions')
    );

    const unsubAccs = onSnapshot(
      query(collection(db, 'staffAccounts'), limit(200)),
      (snap) => setStaffAccounts(snap.docs.map((d) => d.data() as StaffAccount)),
      (error) => handleFirestoreError(error, OperationType.LIST, 'staffAccounts')
    );

    const unsubPres = onSnapshot(
      query(collection(db, 'staffPreapprovals'), limit(200)),
      (snap) => setStaffPreapprovals(snap.docs.map((d) => d.data() as StaffPreapproval)),
      (error) => handleFirestoreError(error, OperationType.LIST, 'staffPreapprovals')
    );

    const unsubReqs = onSnapshot(
      query(collection(db, 'accessRequests'), where('status', '==', 'pending'), limit(100)),
      (snap) => setAccessRequests(snap.docs.map((d) => d.data() as AccessRequest)),
      (error) => handleFirestoreError(error, OperationType.LIST, 'accessRequests')
    );

    return () => {
      unsubSubs();
      unsubAccs();
      unsubPres();
      unsubReqs();
    };
  }, [role, authUser]);

  // Owner store backed by Firestore diff-sync
  const ownerUid = role === 'owner' ? authUser?.uid || null : null;
  const {
    data,
    updateData,
    cloudLoading,
    cloudError,
    reloadCloud,
    hasCloudData,
    localCandidate,
    migrating,
    syncing,
    migrateLocalToCloud,
    initializeSampleCloudData,
    dismissLocalCandidate,
    toastMsg,
    toastCanUndo,
    undoLast,
    showToast,
  } = useAppStore(ownerUid);

  const [slowLoad, setSlowLoad] = useState(false);
  useEffect(() => {
    if (!cloudLoading) {
      setSlowLoad(false);
      return;
    }
    const id = window.setTimeout(() => setSlowLoad(true), 6000);
    return () => window.clearTimeout(id);
  }, [cloudLoading]);

  const [page, setPage] = useState<PageKey>('dashboard');
  const [vehicleSub, setVehicleSub] = useState<'list' | 'detail'>('list');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(data.vehicles[0]?.id || 'v_city');
  const [pendingLogType, setPendingLogType] = useState<VehicleLogType | null>(null);

  const [staffSub, setStaffSub] = useState<'overview' | 'people' | 'attendance' | 'payroll' | 'detail'>('overview');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');

  const [vanSub, setVanSub] = useState<'students' | 'fees' | 'families' | 'detail'>('students');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [feeMonth, setFeeMonth] = useState<string>(getCurrentMonth());
  const [reportMonth, setReportMonth] = useState<string>(getCurrentMonth());

  const [helpOpen, setHelpOpen] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<Parameters<typeof normalizeData>[0] | null>(null);

  useEffect(() => {
    if (data.vehicles.length > 0 && !data.vehicles.some((v) => v.id === selectedVehicleId)) {
      setSelectedVehicleId(data.vehicles[0].id);
    }
  }, [data.vehicles, selectedVehicleId]);

  const handleBackup = () => {
    const nowIso = new Date().toISOString();
    const snapshot = {
      ...data,
      settings: { ...data.settings, lastBackupAt: nowIso },
    };
    const filename = `fleet-school-backup-${getToday()}.json`;
    downloadFile(filename, 'application/json', JSON.stringify(snapshot, null, 2));
    updateData((prev) => ({
      ...prev,
      settings: { ...prev.settings, lastBackupAt: nowIso },
    }));
    showToast('Backup exported');
  };

  const handleRestoreFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!isValidBackup(parsed)) {
          showToast('This file is not a valid Fleet & School Manager backup.');
          return;
        }
        setPendingRestore(parsed);
      } catch {
        showToast('Could not read backup file.');
      }
    };
    reader.readAsText(file);
  };

  // ---- Role Gate Routing ----
  if (role !== 'owner' && role !== 'staff') {
    return (
      <>
        <OfflineIndicator />
        <AuthGate
          role={role}
          userEmail={authUser?.email || ''}
          userDisplayName={authUser?.displayName || ''}
          userUid={authUser?.uid || ''}
          accessRequest={myAccessRequest}
          staffAccount={staffAccount}
          onRequestSubmitted={() => showToast('Request sent to owner')}
        />
      </>
    );
  }

  if (role === 'staff' && staffAccount) {
    if (pinLocked && staffAccount.quickPinHash) {
      return (
        <AuthGate
          role="staff"
          userEmail={authUser?.email || ''}
          userDisplayName={staffAccount.displayName}
          userUid={staffAccount.uid}
          accessRequest={null}
          staffAccount={staffAccount}
          pinLocked={true}
          onQuickPinUnlocked={() => setPinLocked(false)}
          onRequestSubmitted={() => {}}
        />
      );
    }

    return (
      <>
        <OfflineIndicator />
        <StaffPortalView
          account={staffAccount}
          vehicles={dirVehicles}
          students={dirStudents}
          mySubmissions={mySubmissions}
          showToast={(m) => showToast(m)}
          onLockScreen={() => setPinLocked(true)}
        />
        {toastMsg && (
          <div className="no-print fixed bottom-[88px] left-1/2 z-[100] flex max-w-[92%] -translate-x-1/2 items-center gap-3 rounded-[12px] bg-navy px-4 py-2.5 text-[11px] font-bold text-white shadow-[0_7px_24px_rgba(16,42,67,0.25)]">
            <span>{toastMsg}</span>
          </div>
        )}
      </>
    );
  }

  // ---- Owner Experience ----
  if (cloudLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-bg px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="header-gradient grid h-14 w-14 place-items-center rounded-[16px] text-white shadow-lg">
            <Bus className="h-7 w-7" />
          </div>
          <div className="flex items-center gap-2 text-[13px] font-bold text-navy">
            <Loader2 className="h-4 w-4 animate-spin text-teal" />
            Loading your cloud records…
          </div>
          {slowLoad && (
            <div className="mt-2 flex flex-col items-center gap-2">
              <p className="m-0 text-[11px] text-muted">
                Taking longer than usual. Check your connection.
              </p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={reloadCloud} className={btnSecondary}>
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => signOut(auth).catch(() => {})}
                  className={btnSecondary}
                >
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (cloudError) {
    return (
      <div className="grid min-h-screen place-items-center bg-bg px-4">
        <div className="card-shadow w-full max-w-[380px] rounded-[20px] bg-white p-6 text-center">
          <div className="header-gradient mx-auto grid h-12 w-12 place-items-center rounded-[14px] text-white">
            <Bus className="h-6 w-6" />
          </div>
          <h2 className="m-0 mt-3 text-[17px] font-extrabold text-ink">Could not load records</h2>
          <p className="m-0 mt-2 text-[12px] leading-relaxed text-muted">{cloudError}</p>
          <div className="mt-5 flex justify-center gap-2">
            <button type="button" onClick={reloadCloud} className={btnPrimary}>
              Try again
            </button>
            <button
              type="button"
              onClick={() => signOut(auth).catch(() => {})}
              className={btnSecondary}
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const pendingApprovalsCount = allSubmissions.filter((s) => s.status === 'pending').length;
  const pendingAccessRequestsCount = accessRequests.length;

  return (
    <div className="min-h-screen bg-bg text-ink">
      <OfflineIndicator />
      {/* Sticky Header matching prototype */}
      <header className="header-gradient sticky top-0 z-20 px-[18px] pb-4 pt-[calc(14px+env(safe-area-inset-top))] text-white shadow-[0_5px_18px_rgba(16,42,67,0.17)]">
        <div className="mx-auto flex max-w-[1080px] items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPage('dashboard')}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <div className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[13px] bg-white/15">
              <Bus className="h-[22px] w-[22px] text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="m-0 truncate text-[15px] font-extrabold leading-tight tracking-[0.1px] sm:text-[16px]">
                Fleet &amp; School Manager
              </h1>
              <p className="m-0 mt-0.5 truncate text-[11px] text-[#c7dce7]">
                {syncing ? 'Saving to cloud…' : 'Owner · Cloud Sync Active'}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setApprovalsOpen(true)}
              title="Approvals queue"
              aria-label="Approvals queue"
              className="relative grid h-[38px] w-[38px] place-items-center rounded-[12px] border border-white/25 bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <ClipboardCheck className="h-4 w-4" />
              {pendingApprovalsCount > 0 && (
                <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-orange px-1 text-[10px] font-extrabold text-white shadow">
                  {pendingApprovalsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setStaffAccessOpen(true)}
              title="Staff app access"
              aria-label="Staff app access"
              className="relative grid h-[38px] w-[38px] place-items-center rounded-[12px] border border-white/25 bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <ShieldCheck className="h-4 w-4" />
              {pendingAccessRequestsCount > 0 && (
                <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-teal px-1 text-[10px] font-extrabold text-white shadow">
                  {pendingAccessRequestsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={handleBackup}
              title="Backup data"
              aria-label="Backup data"
              className="hidden h-[38px] w-[38px] place-items-center rounded-[12px] border border-white/25 bg-white/10 text-white transition-colors hover:bg-white/20 sm:grid"
            >
              <Download className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              title="Help"
              aria-label="Help"
              className="hidden h-[38px] w-[38px] place-items-center rounded-[12px] border border-white/25 bg-white/10 text-white transition-colors hover:bg-white/20 sm:grid"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => signOut(auth).catch(() => {})}
              title="Sign out"
              aria-label="Sign out"
              className="grid h-[38px] w-[38px] place-items-center rounded-[12px] border border-white/25 bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1080px] px-3.5 pb-6 pt-4 sm:px-4 sm:pt-6">
        {/* One-time migration banner when Owner has existing localStorage data */}
        {!hasCloudData && (
          <div className="mb-4 rounded-[16px] border border-teal/35 bg-teal-soft p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CloudUpload className="mt-0.5 h-5 w-5 shrink-0 text-teal" />
                <div>
                  <b className="block text-[13px] font-extrabold text-navy">
                    {localCandidate
                      ? 'Upload your existing browser records to cloud'
                      : 'Set up your cloud workspace'}
                  </b>
                  <span className="mt-0.5 block text-[11px] text-ink/80">
                    {localCandidate
                      ? `Found ${localCandidate.vehicles.length} vehicles, ${localCandidate.staff.length} staff, and ${localCandidate.students.length} students saved on this browser.`
                      : 'Start with starter fleet & school data synced to Firebase so staff can immediately pick vehicles and students.'}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {localCandidate ? (
                  <>
                    <button
                      type="button"
                      disabled={migrating}
                      onClick={migrateLocalToCloud}
                      className={`${btnPrimary} disabled:opacity-50`}
                    >
                      {migrating ? 'Uploading…' : 'Upload to cloud'}
                    </button>
                    <button
                      type="button"
                      disabled={migrating}
                      onClick={dismissLocalCandidate}
                      className={btnSecondary}
                    >
                      Skip
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={migrating}
                    onClick={initializeSampleCloudData}
                    className={`${btnPrimary} disabled:opacity-50`}
                  >
                    {migrating ? 'Initializing…' : 'Initialize workspace'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {page === 'dashboard' && (
          <DashboardView
            data={data}
            onNavigate={setPage}
            onBackup={handleBackup}
            pendingApprovalsCount={pendingApprovalsCount}
            pendingAccessRequestsCount={pendingAccessRequestsCount}
            onOpenApprovals={() => setApprovalsOpen(true)}
            onOpenStaffAccess={() => setStaffAccessOpen(true)}
            onQuickVehicleLog={(type) => {
              if (data.vehicles[0]) setSelectedVehicleId(data.vehicles[0].id);
              setVehicleSub('detail');
              setPendingLogType(type);
              setPage('vehicles');
            }}
            onQuickCollectFee={() => {
              setVanSub('fees');
              setPage('van');
            }}
            onOpenVehicle={(id) => {
              setSelectedVehicleId(id);
              setVehicleSub('detail');
              setPage('vehicles');
            }}
            onOpenStaffAttendance={() => {
              setStaffSub('attendance');
              setPage('staff');
            }}
            onOpenVehiclesList={() => {
              setVehicleSub('list');
              setPage('vehicles');
            }}
          />
        )}

        {page === 'vehicles' && (
          <VehiclesView
            data={data}
            updateData={updateData}
            showToast={showToast}
            selectedVehicleId={selectedVehicleId}
            setSelectedVehicleId={setSelectedVehicleId}
            subView={vehicleSub}
            setSubView={setVehicleSub}
            pendingLogType={pendingLogType}
            clearPendingLogType={() => setPendingLogType(null)}
          />
        )}

        {page === 'staff' && (
          <StaffView
            data={data}
            updateData={updateData}
            showToast={showToast}
            subView={staffSub}
            setSubView={setStaffSub}
            selectedStaffId={selectedStaffId}
            setSelectedStaffId={setSelectedStaffId}
          />
        )}

        {page === 'van' && (
          <VanView
            data={data}
            updateData={updateData}
            showToast={showToast}
            subView={vanSub}
            setSubView={setVanSub}
            selectedStudentId={selectedStudentId}
            setSelectedStudentId={setSelectedStudentId}
            feeMonth={feeMonth}
            setFeeMonth={setFeeMonth}
          />
        )}

        {page === 'cashbook' && (
          <CashbookView
            data={data}
            updateData={updateData}
            showToast={showToast}
            month={reportMonth}
            setMonth={setReportMonth}
          />
        )}

        {page === 'reports' && (
          <ReportsView
            data={data}
            month={reportMonth}
            setMonth={setReportMonth}
            onBackup={handleBackup}
            onRestoreFile={handleRestoreFile}
            showToast={showToast}
          />
        )}
      </main>

      {/* Bottom Navigation matching prototype */}
      <nav
        aria-label="Main navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-6 border-t border-line bg-white/95 px-2 pb-[calc(7px+env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md md:left-1/2 md:right-auto md:w-[min(600px,92vw)] md:-translate-x-1/2 md:rounded-t-[18px] md:border md:border-b-0 md:shadow-[0_-4px_24px_rgba(16,42,67,0.08)]"
      >
        {NAV_ITEMS.map((item) => {
          const active = page === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setPage(item.key)}
              className={`flex flex-col items-center gap-[3px] px-0.5 py-1 text-[8px] font-bold transition-colors sm:text-[9px] ${
                active ? 'text-teal' : 'text-[#8997a3] hover:text-navy'
              }`}
            >
              <span
                className={`grid h-[26px] w-[32px] place-items-center rounded-[9px] transition-colors ${
                  active ? 'bg-teal-soft' : ''
                }`}
              >
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Approvals Queue Modal */}
      <PendingApprovalsModal
        open={approvalsOpen}
        onClose={() => setApprovalsOpen(false)}
        submissions={allSubmissions}
        staffAccounts={staffAccounts}
        data={data}
        updateData={updateData}
        showToast={(m) => showToast(m)}
      />

      {/* Staff App Access Manager Modal */}
      <StaffAccessModal
        open={staffAccessOpen}
        onClose={() => setStaffAccessOpen(false)}
        staffMembers={data.staff}
        accounts={staffAccounts}
        preapprovals={staffPreapprovals}
        requests={accessRequests}
        showToast={(m) => showToast(m)}
      />

      {/* Help Modal */}
      <Modal open={helpOpen} title="About this app" onClose={() => setHelpOpen(false)}>
        <Notice>
          <strong>Firebase cloud sync active.</strong> Your records sync securely to your cloud
          database, and staff entries wait in the Approvals Queue before totals change.
        </Notice>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[12px] leading-relaxed text-ink/85">
          <li>
            <strong>Staff App Access (shield icon):</strong> Pre-add staff Google emails or approve
            incoming Staff ID requests, toggle Vehicle / Fee permissions, set optional Quick-Lock
            PINs, and pause access anytime.
          </li>
          <li>
            <strong>Approvals Queue (clipboard icon):</strong> Review, edit, approve, or reject
            staff fuel, service, expense, and van fee submissions with receipt photo previews.
          </li>
          <li>
            <strong>Privacy protection:</strong> Staff cannot view payroll, salaries, attendance,
            cashbook, profit/loss, or private student notes.
          </li>
          <li>
            <strong>All core features preserved:</strong> WhatsApp reminders/receipts, Family
            groups, photo attachments, Cashbook auto-links, P&amp;L reports, Undo delete, JSON
            backups, printable PDF sheets, and camera scanning.
          </li>
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={handleBackup} className={btnSecondary}>
            Export backup
          </button>
          <button type="button" onClick={() => setHelpOpen(false)} className={btnPrimary}>
            Close
          </button>
        </div>
      </Modal>

      {/* Restore Backup Confirmation Modal */}
      <ConfirmModal
        open={!!pendingRestore}
        title="Restore backup"
        message="Replace all current cloud records with this backup? Export your current data first if you may need it."
        confirmLabel="Restore backup"
        danger={false}
        onCancel={() => setPendingRestore(null)}
        onConfirm={() => {
          if (!pendingRestore) return;
          updateData(() => normalizeData(pendingRestore));
          setPendingRestore(null);
          showToast('Backup restored to cloud');
        }}
      />

      {/* Toast Notification with optional Undo button */}
      {toastMsg && (
        <div className="no-print fixed bottom-[88px] left-1/2 z-[100] flex max-w-[92%] -translate-x-1/2 items-center gap-3 rounded-[12px] bg-navy px-4 py-2.5 text-[11px] font-bold text-white shadow-[0_7px_24px_rgba(16,42,67,0.25)]">
          <span>{toastMsg}</span>
          {toastCanUndo && (
            <button
              type="button"
              onClick={undoLast}
              className="shrink-0 rounded-[8px] bg-teal px-2.5 py-1 text-[10px] font-extrabold text-white hover:brightness-110"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
