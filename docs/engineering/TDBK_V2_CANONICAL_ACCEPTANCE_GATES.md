# TDBK V2 — Canonical Client Journey: 10 Acceptance Gates

Status: Engineering acceptance plan  
Applies to: `main` and subsequent hardening branches  
Reference scenario: A new Mombasa hardware business registers, provisions its workspace, completes a sale, and sees the confirmed result.

## Acceptance rule

A gate is **PASS** only when the named test or production evidence is available. A source file, architecture document, test definition, mocked provider response, or successful build alone does not prove an end-to-end capability.

Do not mark a gate PASS based on a component existing. Record the commit, test command, test result, environment, and evidence artifact.

## The 10 gates

| # | Gate | Required proof | Current assessment |
|---|---|---|---|
| 1 | Owner identity | Authenticated owner identity is initialized idempotently; identity UID is the authenticated principal; no client can self-assign Master authority. | Implementation exists; production auth and claims flow needs integration proof. |
| 2 | Business identity and retry safety | Onboarding generates a stable DBK ID tied to the onboarding request; same retry reuses identity; invalid/missing IDs fail before persistence. | Hardening branch now supplies a stable DBK ID and service validation; tests still required. |
| 3 | Blueprint and Business DNA | Selected blueprint/version is validated; authoritative DNA matches business name, blueprint and owner; business narrative is persisted and read back. | Implementation exists; full onboarding integration test required. |
| 4 | Capability selection and entitlement | Optional selected capabilities are validated against the blueprint and persisted as requests; provisioning never grants paid entitlement or activates paid capability without subscription/configuration authority. | Hardening branch now persists validated optional capability requests in DBK metadata; tests added, not yet run. |
| 5 | Durable provisioning and recovery | Workflow, DNA, entitlement, capability records, branches and workspace state survive restart; failed provisioning can be retried safely without duplicate branches or partial false success. | Persistent workflow and idempotency code exist; restart/recovery acceptance proof required. |
| 6 | Tenant, owner and branch authority | Owner can access only owned businesses; staff permissions and branch scope are enforced server-side; Firestore rules deny cross-tenant reads/writes and privilege escalation. | Authority services exist; full adversarial rules and API tests required. |
| 7 | Direct workspace entry and projection | After provisioning, the owner enters the new workspace directly; returning owner, multiple businesses, branch switching and refresh restore the correct authoritative workspace. | Direct routing exists in code; browser-level journey tests required. |
| 8 | Transactional business operation | A valid sale atomically writes sale and stock mutation; insufficient stock, unauthorized branch, duplicate request and transaction failure do not leave partial business state. | Sale transaction and test definitions exist; tests need execution and runtime proof. |
| 9 | Outbox, delivery and customer confirmation | Sale event is durably committed with the sale; worker claims, delivers and retries safely; projection updates only from authoritative committed state; UI shows confirmed sale, not merely request acceptance. | Outbox/workflow components exist; complete delivery-to-projection proof required. |
| 10 | External provider lifecycle | M-Pesa, eTIMS and WhatsApp are tenant-configured; callbacks/signatures are verified; provider result is reconciled; duplicate callbacks and timeouts are safe; workspace shows final authoritative status. | Adapters exist; provider reconciliation gaps remain and live provider evidence is not established. |

## Hardening changes tracked by this branch

- Onboarding derives a stable DBK ID from its persisted session request ID and includes it in the provisioning payload.
- Onboarding sends selected optional blueprint capability IDs to the provisioning service.
- Provisioning validates that requested IDs are unique optional capabilities supported by the selected blueprint.
- Requested capabilities are stored as `REQUESTED` metadata, not enabled capability records.
- The requested capability list is included in the idempotency request fingerprint, preventing a retry key from silently representing a different selection.
- Missing or malformed DBK IDs and missing business identity fields are rejected before repository operations.
- The provisioning idempotency fingerprint includes business identity, blueprint, tier, branch configuration, requested capabilities and custom preferences.
- Security contexts now resolve tenant name, blueprint and lifecycle status from the durable DBK Registry; missing tenants no longer receive a fabricated active context.
- EventBus marks durable idempotency records COMPLETED only after all subscribers succeed, with a regression assertion for the persisted state.

## Non-negotiable security and commercial boundaries

1. The client may propose an ID; the server derives authority from the authenticated principal and durable ownership checks.
2. Blueprint selection is not an entitlement grant.
3. A requested capability is not an enabled capability.
4. A provider HTTP success is not a reconciled financial result.
5. An accepted command is not a completed transaction.
6. A UI success message must follow authoritative persisted state.
7. No production gate is PASS until the exact test/evidence is recorded.

## Required end-to-end acceptance scenario

1. Create a new authenticated owner.
2. Initialize the owner identity.
3. Select the Hardware & Building Supplies blueprint.
4. Enter a business name, Mombasa branch and business narrative.
5. Select optional capabilities, including eTIMS and supplier purchasing.
6. Submit provisioning and verify the DBK ID is stable across retry.
7. Verify durable DBK identity, DNA, capability request metadata, entitlement records, branch and compiled workspace.
8. Enter the workspace directly and refresh it.
9. Create a sale against seeded inventory.
10. Verify sale, stock decrement and outbox record; process the outbox; reload the workspace and verify the confirmed sale projection.

## Evidence log

For each gate, record:

- Commit SHA:
- Test command:
- Test result:
- Environment (memory test / Firestore emulator / staging / production):
- Evidence link or artifact:
- Remaining defect:

Until all ten gates pass, TDBK V2 must be described as having implemented foundations—not as having completed the canonical operating journey.
