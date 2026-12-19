# TDBK V2 — Canonical Client Journey Trace

Date: 2026-09-27
Status: ENGINEERING TRACE — repository verified
Source of truth: main repository inspected 2026-09-27

## 1. Canonical customer principle

> The client visits TDBK once for onboarding. TDBK provisions the client's digital business space. From then on, the client operates inside that space.

TDBK is the platform/factory. Workspace is the customer's operating destination. DBK is an internal/domain runtime identity and must not become a repeated customer-facing destination.

## 2. Actual current path

Unauthenticated:

DbkExperienceFlow -> LoginScreen -> authenticated session

Authenticated:

AuthContext -> listDbks() -> OwnerCommandCenter

New business:

OwnerCommandCenter -> BusinessDiscovery -> POST /api/platform/provision

Provisioning:

server.ts -> provisioningService.provisionDbk()

Provisioning workflow:

1. Validate identity
2. Validate blueprint
3. Initialize Business DNA
4. Assign entitlement
5. Initialize capabilities
6. Initialize branch topology
7. Create workspace state
8. Verify and activate

Runtime:

dbkId -> DbkApp -> DbkShell -> /api/experience/resolve/:dbkId -> ExperienceResolver

Transaction:

Experience command -> EXECUTE_SALE -> SaleTransactionService -> Firestore transaction + outbox event

## 3. What is already connected

- Authentication and owner identity initialization exist.
- Business discovery consumes registered blueprints.
- Provisioning has server authority, idempotency and a persistent workflow.
- Business DNA is initialized durably.
- Capabilities are initialized and entitlement-aware.
- Branch topology is created.
- Workspace state is compiled.
- DBK is activated only after the provisioning workflow completes.
- ExperienceResolver provides the authenticated workspace projection.
- SaleTransactionService enforces tenant, branch and RBAC boundaries.
- Sale + inventory mutation + outbox event are committed transactionally.

## 4. Historical finding: post-provisioning routing

The historical trace described a post-provisioning portfolio detour. The current `main` implementation has since been corrected: `BusinessDiscovery.onProvisioned()` sets the authoritative `dbkId` and `App.tsx` renders `DbkApp` directly. OwnerCommandCenter remains the multi-business management surface. This is therefore CLOSED on the current branch.

## 5. Critical finding: DBK terminology

Customer-facing onboarding currently exposes language such as:

- Existing Digital Business
- DBK will prepare a business space
- DBK-facing/internal concepts in surrounding experience documentation

Customer vocabulary should be:

- TDBK = the platform
- Account = identity
- Business = organization
- Workspace = operating home
- Action / Transaction = what the customer does

DBK, tenant, provisioning, runtime and kernel should remain engineering/platform vocabulary unless an administrative screen genuinely requires them.

## 6. Historical finding: app.tx

Repository search did not locate a literal `app.tx` file. This naming observation is not a runtime blocker: the authoritative transaction contract is already represented by `ExperienceCommandRequest` / `EXECUTE_SALE` and `SaleTransactionService`.

The actual operational sale path is:

Experience UI -> /api/experience/command -> ExperienceResolver -> EXECUTE_SALE -> SaleTransactionService

This means transaction execution exists, but the canonical app.tx customer transaction surface has not yet been established by name or contract.

The engineering team must define the canonical transaction lifecycle rather than allowing separate UI paths to invent their own transaction behavior.

## 7. Transaction completion contract

A customer operation is not complete merely because a button was clicked or an HTTP request returned.

Canonical lifecycle:

REQUESTED -> ACCEPTED -> PROCESSING -> PROVIDER RESULT (when applicable) -> CONFIRMED -> PERSISTED -> PROJECTED -> CUSTOMER SEES CONFIRMATION

For provider-backed operations, provider authority and reconciliation must be explicit.

## 8. Nine-layer trace

Client intent
  -> User Interface
  -> UI/Experience Engine
  -> Experience Services
  -> Runtime command
  -> Kernel authorization and tenant boundary
  -> Business state / persistence
  -> Event / workflow
  -> External bridge where required
  -> Provider result / callback
  -> Reconciliation
  -> Confirmed state
  -> Workspace projection

Every transition must have an actual repository file/function, input, output, state transition, security boundary and failure path.

## 9. Canonical acceptance test

Scenario: a new Mombasa hardware customer registers once, creates the business, receives a provisioned workspace, enters it directly, performs a sale, receives the authoritative result, and sees the confirmed transaction in the workspace.

The trace must cover:

UI -> Auth -> Kernel -> Provisioning -> Business DNA -> Capabilities -> Workspace -> Experience -> Runtime -> Transaction -> Persistence -> Event/Outbox -> Bridge -> Provider result -> Reconciliation -> Confirmation -> UI

No layer may be skipped.
No layer may claim completion without authoritative evidence.

## 10. Engineering rule

Do not add major features merely because individual modules work.

A feature is operational only when its complete client journey can be traced from customer intent through authoritative state change and, where applicable, external provider result and reconciliation, back to a confirmed customer-visible state.

## 11. Immediate engineering priorities

1. Maintain direct post-provisioning entry into the newly provisioned workspace (CLOSED for current main).
2. Remove DBK/platform-engine terminology from normal customer onboarding (IN PROGRESS on finalization branch).
3. Keep one canonical transaction contract over the existing ExperienceResolver transaction path; a literal `app.tx` filename is not required.
4. Trace M-Pesa, eTIMS and WhatsApp operations from transaction initiation through provider result, reconciliation and final confirmation.
5. Add an end-to-end client-journey test that fails if any authoritative transition is missing.
6. Use this journey as the acceptance gate for future TDBK capabilities.

## 12. Canonical commercial-to-workspace-to-PWA handover

The complete customer journey is:

TDBK public discovery -> industry selection -> account registration/sign-in -> industry-aware business discovery -> blueprint and capability review -> commercial proposal -> payment confirmation -> tenant/workspace provisioning -> operational readiness verification -> PWA installation offer -> future direct workspace access.

The PWA installation offer is the final handover action, not a substitute for payment, provisioning or operational verification.

### Payment and entitlement authority

- A payment attempt, client-side success screen or callback receipt is not sufficient evidence of payment.
- Paid activation must be based on a server-verified provider result and a durable, reconciled payment record.
- The selected commercial plan and its entitlements must be persisted and checked server-side.
- A customer may be allowed a limited/free workspace where the product policy permits it, but paid capabilities must not be activated before the required payment is confirmed.
- Provisioning must not accept a paid subscription tier merely because the browser submits that tier. The current provisioning service explicitly restricts business-owner creation to FREE unless verified checkout or TDBK Master authority supplies the paid tier; preserve and strengthen this boundary.

### Workspace readiness gate

Before presenting the final handover as complete, verify:

1. The authenticated owner can open the correct business workspace.
2. The business is in the expected lifecycle state.
3. The workspace projection and required capabilities load successfully.
4. The owner has the expected role and branch context.
5. A representative core operation can be completed and its result read back from durable persistence.
6. The workspace can be reopened after refresh or a new browser session.

If any gate fails, show a recoverable setup/support state rather than a false "ready" confirmation.

### PWA handover

Existing implementation found on `main`:

- `index.html` links to `/manifest.webmanifest`.
- `src/main.tsx` registers `/sw.js`.
- `server.ts` generates a workspace-aware manifest using the `dbk` query parameter and a workspace-specific `start_url`.
- `src/components/pwa/WorkspaceInstallPrompt.tsx` offers native installation when `beforeinstallprompt` is available and otherwise gives browser-menu instructions.
- `src/components/experience/DbkApp.tsx` renders the install prompt.
- `src/App.tsx` passes `autoOpenInstall={justProvisioned}` after provisioning.

Important current gap: the current automatic install prompt is triggered by the successful provisioning transition, not by an independently verified payment-and-readiness gate. The current PWA flow must therefore not be described as payment-gated or production-certified.

Required change:

- Replace the provisioning-only `justProvisioned` trigger with an explicit handover eligibility state derived from server-authoritative payment entitlement (where payment is required) and workspace readiness.
- Keep the install offer optional and dismissible. Installation failure or dismissal must never block workspace access.
- For Android/Chromium, use the deferred `beforeinstallprompt` event when available.
- For iOS/Safari and browsers without a native prompt, provide concise "Add to Home Screen" / browser-menu instructions.
- Detect standalone mode and do not repeatedly show the install modal to an already-installed customer.
- Preserve the correct business/workspace launch target on installation and subsequent launches.
- Keep the workspace ID and internal tenant terminology out of customer-facing copy; show the business display name.
- Do not store authentication tokens in the manifest, URL, service-worker cache or local storage.
- Ensure logout, account switching, multiple businesses and revoked access cannot reopen another owner's workspace from a stale remembered workspace ID.
- Verify manifest scope/start URL, service-worker cache strategy, app icons, offline fallback and update behavior on supported mobile and desktop browsers.

## 13. Required public-to-onboarding continuity

The public industry/category selection must survive authentication:

- The selected industry or blueprint identifier is carried through the login/register transition.
- After authentication, onboarding opens with that industry preselected.
- The customer can change the selection before confirming the blueprint.
- Refresh, back navigation and expired-session recovery must not silently discard the customer's in-progress choices.
- Do not provision a workspace until the customer has reviewed and explicitly confirmed the business profile and blueprint.

## 14. Required end-to-end acceptance scenarios

1. New free-tier customer: public discovery -> sign-up -> blueprint -> permitted free workspace -> readiness check -> optional PWA install -> reopen correct workspace.
2. New paid customer: public discovery -> sign-up -> blueprint -> quotation -> checkout -> verified provider payment -> durable entitlement -> workspace provisioning -> readiness check -> PWA install offer -> reopen correct workspace.
3. Payment pending/failed/cancelled: no paid entitlement; no paid activation; clear retry/support path.
4. Provisioning failure after payment: payment remains reconciled, provisioning is safely retryable/idempotent, and the customer sees a recovery state rather than being charged again.
5. Install dismissed/unavailable: customer continues using the browser; install offer remains available later from workspace settings.
6. Multiple businesses: each installed launch resolves only to an authorized business; switching businesses updates the correct workspace target.
7. Suspended/revoked access: stale PWA launch must not bypass server-side authorization.
8. iOS, Android and desktop: verify install guidance and launch behavior on each supported platform.

## 15. Implementation sequence

1. Preserve selected industry across public gateway and authentication.
2. Complete the blueprint-driven onboarding questions and business review.
3. Trace and complete quotation, checkout, provider verification and durable entitlement.
4. Add a server-authoritative workspace-readiness result.
5. Connect the PWA handover prompt to payment entitlement (when applicable) plus workspace readiness, not merely the provisioning callback.
6. Harden multi-business routing, session restoration, logout and stale workspace handling.
7. Add automated tests for payment state, provisioning recovery, PWA handover eligibility and cross-tenant access.
8. Run browser/device acceptance tests before declaring the journey production-ready.
