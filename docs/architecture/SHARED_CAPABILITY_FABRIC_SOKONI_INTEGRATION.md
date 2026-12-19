# TDBK Shared Capability Fabric + Sokoni Integration Plan

Status: ARCHITECTURE AUDIT / IMPLEMENTATION PLAN
Target: TDBK V2 main
Scope: documentation only; no production behavior changed.

## Executive direction

TDBK should make complex infrastructure feel simple to customers. A business owner sees a capability card with a clear state and an enable/disable action. TDBK Master owns provider infrastructure and secrets. The Engine remains authoritative for tenant entitlement, configuration, health, activation and execution. Business applications consume shared capabilities through stable contracts.

Sokoni is the public discovery and commerce surface. It should connect participating businesses and their approved catalogues to customers and social distribution channels, while TDBK business workspaces remain the operational source of truth wherever a business is enrolled.

## Verified existing foundations in TDBK V2 main

- `src/capability/registry.ts`: platform capability definitions and Master-authorized registration/update. The current registry is seeded in process memory; do not assume this alone is a durable, distributed capability catalogue.
- `src/capability/entitlement.ts`, `evaluator.ts`, `discovery.ts`, `dbkCapabilityManager.ts`: entitlement, evaluation, discovery and activation foundations.
- `src/platform/connectors/connectorConfigurationService.ts`: tenant-scoped connector configuration, declared parameter validation, Secret Manager references, entitlement checks and audit logging. Raw secret material is rejected.
- `src/platform/connectors/connectorReadinessService.ts`: readiness inspection and activation checks for entitlement, configurable front door, adapter implementation/registration, required configuration and health.
- `src/orchestration/bridge/registry.ts` and bridge adapters: provider bridge contracts and adapter inventory.
- `src/experience/navigation/navigationEngine.ts` and ExperienceResolver: capability-aware workspace presentation.
- `src/sokoni`: participant registration/persistence, public discovery, media references and basic product/service listings.
- `docs/master/SOKONI-STATUS.md`: Sokoni remains intentionally independent from TDBK enrollment; product/service listings currently do not claim price, stock, availability, delivery, orders or transaction truth.

## Critical gaps and boundaries

1. A platform capability registry is not the same thing as a durable provider infrastructure control plane. Provider credentials, adapter deployment, environment, webhook registration, secret rotation and platform health belong to TDBK Master/operations, not a tenant switch.
2. Connector configuration and readiness services exist, but a customer-facing switch must not call a raw enable endpoint blindly. It must consume authoritative readiness and entitlement state, request configuration where needed, run health verification, then activate. Disable must preserve records and safely handle in-flight work.
3. Capability activation must remain server-authoritative. A browser toggle is a request, never proof of entitlement, provider readiness or successful activation.
4. eTIMS and M-Pesa are not certified merely because adapter definitions or operations exist. Live provider credentials, approved environment, callback delivery, authoritative provider response, reconciliation and operational monitoring must be verified separately.
5. Sokoni currently owns public participant discovery and basic listings, not an operational commerce/order engine. No live stock, price, checkout, delivery or order integration with SuperPOS should be implied yet.
6. Sokoni's current TDBK relationship is deliberately `NOT_ENROLLED`. A future opt-in linking/adoption flow must explicitly verify ownership and consent, then bind a Sokoni participant to the authoritative TDBK business without duplicating business identity.
7. TikTok and Facebook accounts being opened does not itself create publishing or commerce integrations. Social publishing, catalog sync, messaging and paid advertising require separate provider permissions, APIs, review and consent. Start with shareable public listing URLs and measured referral attribution; do not claim automated publishing until verified.
8. TDBK capability, Sokoni publication, commercial payment and business subscription are separate state machines. Do not conflate them.

## Target shared capability contract

Every capability consumed by a business workspace should expose a consistent server-authoritative projection:

- capabilityId and version
- provider / service name
- lifecycle status (AVAILABLE, DEPRECATED, SUSPENDED)
- tenant entitlement (ENTITLED, UPGRADE_REQUIRED, NOT_ENTITLED)
- configuration state (NOT_CONFIGURED, CONFIGURATION_REQUIRED, CONFIGURED)
- infrastructure state (NOT_PROVISIONED, PROVISIONED, DEGRADED, UNAVAILABLE)
- adapter implementation state (MOCK, REGISTERED, PRODUCTION_VERIFIED)
- health state (UNKNOWN, HEALTHY, DEGRADED, ERROR)
- activation state (DISABLED, ENABLED, SUSPENDED)
- blockers[] with actionable, customer-safe messages
- lastCheckedAt, configurationVersion and audit correlation ID

The Engine computes the authoritative effective state. A capability is operational only when entitlement, configuration, infrastructure, adapter implementation and health all pass. The customer UI displays a single simple status and action appropriate to the state.

### Roles

- TDBK Master / platform operations: provision provider accounts, environments, callback endpoints, secrets, certificates, rate limits, monitoring and provider-level kill switches.
- Business owner / authorised administrator: request activation, supply business-specific non-secret details, complete provider onboarding/consent and choose whether to enable a ready capability.
- Business application: consume capability APIs/events; never store provider master credentials or independently decide entitlement.
- Sokoni: consume approved public business/catalogue projections and submit customer intents/orders only through an agreed authoritative commerce contract.

### Safe activation state machine

DISCOVERED -> ENTITLEMENT_CHECK -> CONFIGURATION_REQUIRED (if needed) -> CONFIGURED -> INFRASTRUCTURE_VERIFIED -> HEALTH_CHECK -> READY -> ENABLED

Failure states remain explicit: UPGRADE_REQUIRED, PROVIDER_UNAVAILABLE, CONFIGURATION_INVALID, HEALTH_FAILED, SUSPENDED. Disabling is an audited transition to DISABLED; it must not delete configuration, transaction history, tax records or reconciliation evidence. In-flight operations must be drained, reconciled or left in a visible recoverable state.

## Initial capability groups

- Payments: M-Pesa Daraja, bank transfer, cash/card where supported.
- Tax and compliance: KRA eTIMS.
- Commerce and distribution: Sokoni catalogue publication, share links, later social channel connectors.
- Communication: WhatsApp, SMS and email.
- Platform services: identity, role/permission, file/media storage, backup, audit, reporting and automation.

## Sokoni connection target

Sokoni must support two participation paths:

1. Public Sokoni participant: discovers/registers and publishes an approved public profile/listing without being forced to create a TDBK workspace.
2. TDBK-connected business: explicitly links its Sokoni participant to a verified TDBK business. The TDBK workspace remains the source of truth for products, prices, stock, order fulfilment and transaction state where those capabilities are enabled.

For a TDBK-connected retail business:

TDBK business/product master -> approved public catalogue projection -> Sokoni discovery -> customer product/order intent -> authoritative commerce/order API -> business workspace fulfilment -> payment provider confirmation/reconciliation (if selected) -> stock/order projection back to Sokoni.

Do not let Sokoni directly mutate TDBK inventory or declare payment successful. Use idempotent commands, event/outbox delivery, versioned catalogue projections and reconciliation. A listing must clearly indicate when stock, price or availability is not live.

### Minimum commerce contract before claiming checkout

- verified participant-to-business link and owner consent
- public product identifier mapped to authoritative business product ID
- approved public title, description, media, price and currency
- stock/availability freshness and last-sync timestamp, or explicit "contact seller" mode
- order quote/reservation contract with expiry
- order creation idempotency and tenant authorization
- payment initiation separated from provider-confirmed payment
- order fulfilment, cancellation, refund and reconciliation states
- delivery/pickup terms and service area
- customer contact/privacy and consent controls

Until these exist, Sokoni should remain discovery + listing + enquiry/referral, not claim full marketplace checkout.

## TikTok and Facebook entry strategy

Phase 1: make every eligible Sokoni listing/business page easy to share with canonical public URLs, Open Graph metadata, clear contact/action links and referral attribution. Track outbound clicks without exposing private customer data.

Phase 2: investigate official Meta catalog/Commerce and messaging APIs and TikTok business/catalog capabilities, account eligibility, app review, scopes and Kenyan availability. Implement only approved official APIs. Keep each channel connector optional and independently enabled.

Phase 3: unify catalogue publishing and inbound enquiry/order events through the shared capability fabric, with per-channel health and consent.

No scraping, credential sharing, browser automation against platform accounts, or unsupported API assumptions.

## Delivery sequence / acceptance gates

### Gate 0 — Preserve current truth
- Keep capability registry, entitlement engine, connector services and Sokoni participant authority; no parallel replacement framework.
- Establish current test/build/CI baseline before code changes.
- Keep Engine and DBK boundaries intact.

### Gate 1 — Capability control-plane audit
- Trace capability definition -> entitlement -> connector configuration -> readiness -> activation command -> workspace projection -> actual provider operation.
- Verify whether capability definitions and provider-level configuration persist and survive process restart / multiple instances.
- Verify Master provider setup vs tenant connector config and Secret Manager reference resolution.
- Verify every customer-facing state maps to server-authoritative evidence.
- Produce bridge-by-bridge M-Pesa/eTIMS/WhatsApp readiness matrix; distinguish MOCK, sandbox-tested, production-configured and live-verified.

### Gate 2 — Simple business controls
- Build one reusable capability card/switch using the existing Experience contract.
- Show only one clear action: Configure, Request access, Enable, Disable or Resolve issue.
- Disable is unavailable while unsafe in-flight operations exist, or offers a safe drain/reconciliation path.
- Every state change is audited and idempotent.
- Never expose secrets to the browser.

### Gate 3 — Sokoni linking and catalogue projection
- Define explicit participant-to-business link and owner-consent contract.
- Define read-only product/catalogue projection from TDBK to Sokoni.
- Add versioning, sync health, last-updated time, publication approval and removal/unlink behavior.
- Do not implement checkout until the minimum commerce contract is designed and tested.

### Gate 4 — Social distribution
- Ship canonical share URLs and metadata first.
- Verify TikTok/Meta API eligibility and permissions before building connectors.
- Add referral analytics and consent-based publishing only after official integration is available.

### Gate 5 — End-to-end acceptance
1. Retail tenant with no M-Pesa setup sees "Set up", not an enabled switch.
2. M-Pesa cannot activate without entitlement, valid secret references, configured callback, registered non-mock adapter and successful health/readiness checks.
3. A provider timeout or unknown result never appears as a confirmed payment; reconciliation remains visible.
4. eTIMS cannot be labelled operational until a real test invoice is accepted by the relevant KRA environment and the response is durably recorded.
5. Disabling a connector preserves prior receipts, invoices, payments and audit history.
6. TDBK-connected retailer publishes approved catalogue data to Sokoni without duplicate product maintenance.
7. Sokoni customer enquiry/order intent reaches only the linked, authorised business; no direct client-side stock mutation.
8. Public Sokoni-only participant remains usable without TDBK enrollment.
9. Social share links work without pretending official TikTok/Meta publishing APIs are connected.
10. Tenant A cannot read or mutate Tenant B connector configuration, catalogue or orders.

## Immediate recommendation

Do not start with a broad refactor or a visually polished switch. First complete Gate 1: a read-only, evidence-based trace of the existing capability and Sokoni boundaries. Then implement the smallest reusable capability control surface and a read-only Sokoni catalogue projection. This delivers visible customer simplicity while protecting payment, compliance and inventory truth.
