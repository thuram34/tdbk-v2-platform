# Mission 001 — Authority Consistency Reconciliation

**Date:** 2026-12-05  
**Canonical repository:** `thuram34/tdbk-v2-platform`  
**Baseline:** `main` at `e46456e139e440c639fc4908e3b2e73af8279e1e`  
**Working change:** `hardening/mission-001-master-authority-consistency`  
**Pull request:** #665 (draft)

## Purpose

Record the current-source reconciliation of earlier security audits and the narrow authorization hardening proposed by Mission 001. This note distinguishes findings from older snapshots from findings confirmed in the current source.

## Historical audit corrections

The Provider–Client Boundary Audit dated 2026-11-03 references an older audited ref (`61f54dcf9805475ba993a5dc675985caece771f1`). Its findings must not automatically be treated as current-main findings.

1. **Firestore role claim mismatch — superseded on current main.** Current `firestore.rules` defines `hasTenantAdminRole()` using the top-level `roles` array and `hasAny(['TENANT_ADMIN'])`, matching `FirebaseIdentityManager.setTdbkClaims()`. The earlier singular `role` claim mismatch is not present in the inspected current-main rules.
2. **Synthetic master provisioning identity — superseded on current main.** Current `provisioningService.ts` creates `TDBK_INTERNAL_PROVISIONING`, with `isMaster: false`, a tenant-bound identity, and five explicit workflow permissions. `MasterAuthority.isProvisioningServiceForTenant()` validates the exact identity, tenant, token source, role and permission set. This is materially different from the earlier synthetic `TDBK_MASTER_ADMIN` finding.
3. **Sokoni ownership — still unresolved by design.** The current Sokoni participant persistence flow can use anonymous Firebase Authentication. Firestore participant creation requires sign-in and publication/commercial constraints, but does not bind the record to a verified owner UID. Storage writes likewise lack participant-owner binding. Existing `docs/master/SOKONI-STATUS.md` explicitly leaves owner management/authentication for Master review. No ownership model or data migration is introduced by PR #665.
4. **Branch helper — hardening concern, not a demonstrated live exploit.** The older audit records that the synchronous branch helper is permissive for a principal with no branch claim, but does not identify a direct production service callsite. The persistent async branch authority path verifies tenant authority and durable active branch ownership. Do not overstate the synchronous helper finding as a proven production exploit.

## Current-main inconsistencies confirmed

The canonical master predicate in `MasterAuthority.isMasterAdmin()` requires both:
- `isMaster === true` (or the string form `'true'`), and
- the `TDBK_MASTER_ADMIN` role.

Several current-main callsites used the raw `isMaster` flag or alternative broad claims instead of this predicate. These included:
- `MasterAuthority.isOwnerPortfolio()`
- `RBACEngine.hasPermission()`
- Bridge Registry mutation
- Capability Registry mutation (including wildcard permissions treated as master)
- AI proposal command permission checks
- AI conversation memory ownership and branch checks
- Document read/list/delete branch and retention checks
- Document ingestion branch checks
- Workflow recovery and execution tenant/branch checks
- Blueprint tenant access classification

This creates inconsistent authorization semantics: a partial master claim could be treated as platform authority in one subsystem while rejected by the central kernel in another.

## Changes proposed in PR #665

The draft PR standardises those callsites on `MasterAuthority.isMasterAdmin()`, while retaining existing Business Owner and Owner Operator semantics where applicable.

It also:
- Moves AI proposal permission checks before the durable `PENDING_REVIEW → EXECUTING` reservation, preventing a failed authorization from leaving the proposal in an executing state.
- Aligns the development/test-only master-secret identity to include the canonical `TDBK_MASTER_ADMIN` role (retaining the legacy `MASTER` label).
- Aligns the Phase 2 capability test master fixture with the canonical role.
- Adds regression tests for flag-only, role-only and complete master claims; RBAC permission checks; and Bridge Registry authority.

## Verification state

At the time of this note:
- TypeScript validation passed on the updated PR head.
- Lint passed on the updated PR head.
- Capability engineering gate passed after the Phase 2 fixture was aligned to the canonical role.
- Flow orchestration gate passed.
- Full test suites and production build were still running.
- Vercel preview status was successful for the latest observed head; this is a build/deployment status only, not production certification.
- CircleCI verification remained pending.

No changes have been merged to `main`. No Firebase rules, production secrets, deployed services, tenant records or other repositories were modified.

## Next acceptance gates

1. Obtain green GitHub Actions and CircleCI results on the final PR head.
2. Review all 14 changed files and confirm no unintended compatibility changes.
3. Confirm legitimate master identities are issued with both canonical signals by the authoritative identity service.
4. Merge only after review and CI acceptance.
5. Treat Sokoni ownership, Firebase Emulator rules tests, route-by-route Admin SDK authorization inventory, and live GCP/Vercel configuration verification as separate follow-on workstreams.
