# Security Spec (Phase 0 TDD) — Fleet & School Manager

## 1. Data Invariants
1. Only the verified Owner (`huzaifaas@gmail.com` with `email_verified == true`) can read or write private business collections (`vehicles`, `vehicleLogs`, `vehicleReminders`, `staffMembers`, `attendanceDays`, `payrollEntries`, `salaryAccruals`, `students`, `studentNotes`, `feeEntries`, `cashbookEntries`, `ownerMeta`, `staffPreapprovals`).
2. Staff access exists if and only if `/staffAccounts/{request.auth.uid}` exists AND has `active == true`, and `request.auth.token.email_verified == true`.
3. Active staff can only read minimal projections (`/vehicleDirectory`, `/studentDirectory`), their own `/staffAccounts/{uid}` doc, their own `/accessRequests/{uid}` doc, their own `/pendingSubmissions` (enforced by `resource.data.submittedByUid == request.auth.uid`), and their own submission `/attachments`.
4. Staff can create `/pendingSubmissions` only with `status == 'pending'`, `submittedByUid == request.auth.uid`, server timestamps `request.time`, and matching permission flag (`canSubmitVehicle` for `vehicle_log`, `canCollectFees` for `van_fee`).
5. Staff cannot update or delete `/pendingSubmissions`, cannot self-approve, cannot grant themselves roles, and cannot modify `/staffAccounts`.
6. Document IDs match `^[a-zA-Z0-9_\-]+$` (max 128 chars) and all strings/lists/attachments have strict upper size bounds.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read of cashbook**: Anonymous read on `/cashbookEntries/cb_1`.
2. **Staff reading payroll**: Active staff `get` or `list` on `/payrollEntries`.
3. **Staff reading private student phone/notes**: Active staff `get` on `/students/st_1` or `/studentNotes/sn_1`.
4. **Staff self-approving a submission**: Staff creates `/pendingSubmissions/sub_1` with `status: "approved"`.
5. **Staff spoofing submitter UID**: Staff creates `/pendingSubmissions/sub_1` with `submittedByUid: "other_uid"`.
6. **Staff creating vehicle log without permission**: Staff with `canSubmitVehicle: false` creates `kind: "vehicle_log"`.
7. **Staff creating fee entry without permission**: Staff with `canCollectFees: false` creates `kind: "van_fee"`.
8. **Staff listing all submissions**: Active staff queries `/pendingSubmissions` without `where('submittedByUid', '==', uid)`.
9. **Staff escalating privileges**: Staff updates `/staffAccounts/{uid}` setting `active: true` or `canCollectFees: true`.
10. **Email spoofing**: User with `email: "huzaifaas@gmail.com"` and `email_verified: false` tries to read `/cashbookEntries`.
11. **Shadow field injection**: Staff creates `/pendingSubmissions/sub_1` including extra field `isApprovedBySystem: true`.
12. **ID poisoning / oversized payload**: Staff creates `/pendingSubmissions/<200-char-invalid-id>` or attaches a 500 KB `dataUrl` exceeding the 280,000-char cap.
