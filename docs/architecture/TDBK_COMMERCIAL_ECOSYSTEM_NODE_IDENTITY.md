# TDBK Commercial Ecosystem — Canonical Node Identity and Responsibility Map

Status: Architecture contract and implementation baseline. This map defines target responsibilities; it does not claim every node is already integrated.

## 1. Ecosystem map

TDBK platform and governance
- Identity and access
- Business registry, tenant kernel and provisioning
- Workspace and experience runtime
- Shared capability fabric
- Application registry and lifecycle
- Commercial operations and billing
- Security, audit, observability and support

Shared capability fabric
- Payments: M-Pesa Daraja, bank transfer and supported payment methods
- Tax/compliance: KRA eTIMS
- Communications: WhatsApp, SMS and email
- Commerce: catalogue, orders, fulfilment
- Platform: identity, permissions, storage, backups, reporting, automation and AI

Business applications
- Retail: SuperPOS / SokoPOS
- Drip District
- School OS
- Bookshop OS
- Pharmacy / Chemist Pro
- Logistics
- Future vertical applications

Market and distribution
- Sokoni: public business discovery, approved listings, customer enquiries and future marketplace commerce
- Websites and PWAs
- WhatsApp
- Facebook
- TikTok
- Partner/referral channels

Commercial operations
- Customer acquisition and CRM
- Plans, quotations and subscriptions
- Setup/implementation fees
- Invoicing, collections and reconciliation
- Managed IT/connectivity
- Marketplace/partner commissions where lawful and contracted

Customer path:
Person -> Account -> Business -> Tenant -> Workspace -> App installations + Capability entitlements -> Operations -> Sokoni listings -> Social distribution -> Customer enquiries/orders -> Revenue and retention.

## 2. Canonical identities

| Node | Canonical key | Meaning |
|---|---|---|
| Platform | platformId | TDBK platform boundary |
| Person | userId | Authenticated human |
| Customer account | accountId | Customer relationship and billing account |
| Business | businessId | Real-world legal/trading business |
| Tenant | tenantId | Security and data-isolation boundary |
| Workspace | workspaceId | Business operating home |
| Branch/location | branchId | Business operating location |
| Application | appId | Product definition |
| App installation | appInstallationId | App enabled for a business/workspace |
| Capability | capabilityId | Reusable platform function |
| Entitlement | entitlementId | Tenant grant for a capability/plan |
| Provider | providerId | External infrastructure provider |
| Connector | connectorId | Integration adapter/configuration |
| Sokoni participant | participantId | Marketplace participant |
| Product | productId | Authoritative business product |
| Public listing | listingId | Approved public projection of a product/service |
| Order | orderId | Commercial order |
| Payment | paymentId | Payment attempt/record |
| Subscription | subscriptionId | Recurring commercial agreement |
| Social channel | channelId | Distribution channel identity |
| Referral | referralId | Attributed acquisition source |
| Event | eventId | Workflow/integration event |

Identity invariants:
1. userId, accountId, businessId, tenantId and workspaceId are distinct; never reuse one as another.
2. One account may relate to multiple businesses; a business may have multiple authorised users.
3. One canonical business identity must be reused across TDBK apps and Sokoni. Do not mint duplicate business masters.
4. Tenant isolation is enforced server-side, never trusted from client-provided IDs.
5. Workspace belongs to a business/tenant; it is not proof of identity or entitlement.
6. App installation references an app definition and authorised business/workspace; it does not own business master data.
7. A product may have multiple barcodes and public listings but retains one authoritative productId per business catalogue.
8. Sokoni listing is a public projection, not a second product master.
9. Payment attempt, provider callback, confirmed payment and reconciled ledger entry are distinct states.
10. External social account IDs/tokens are channel credentials, never TDBK person/business IDs.

## 3. Node responsibility and trust boundaries

### TDBK platform/governance
Owns platform policy, identity federation, app/capability registries, tenant provisioning, entitlement evaluation, provider-level infrastructure, security, audit, platform billing and release governance. Master operators provision provider infrastructure; they do not impersonate business owners.

### Identity/account
Owns human authentication, account membership, roles, invitations, recovery and session lifecycle. Business ownership/membership is explicitly verified and auditable.

### Business/tenant kernel
Owns canonical business profile, tenant boundary, branches, legal/trading identifiers, lifecycle and provisioning. Apps request business context from the kernel; they do not mint tenant identity independently.

### Workspace/experience
Owns workspace resolution, navigation, app experience, PWA launch target and safe business switching. Customer-facing language uses business/workspace, not tenant/kernel jargon.

### Capability fabric
Owns shared capability contracts, entitlement evaluation, connector configuration references, readiness, activation, health and audited transitions. Provider secrets remain server-side. Business UI receives safe status and next steps only.

### Application portfolio
Each app owns domain workflows and experience but consumes shared identity, permissions, capabilities, event contracts and audit. Examples:
- SuperPOS: POS, inventory, purchasing, stocktake, receivables and sales.
- Drip District: brand/retail workflows.
- School OS: students, guardians, staff, fees, attendance and academics.
- Bookshop OS: books/ISBN, stock, suppliers and sales.
- Pharmacy: medicine catalogue, batch/expiry/FEFO and regulated workflows.
- Logistics: consignments, dispatch, tracking and delivery.
These are portfolio nodes, not a claim that all are already integrated.

### Sokoni market network
Owns public participant discovery, profiles, approved listings, search, enquiries and future marketplace order orchestration. It is not the source of truth for enrolled businesses' stock, accounting or payment confirmation.
- Independent participant: uses Sokoni without a TDBK workspace.
- TDBK-connected business: explicitly links a verified participant to a canonical business with owner consent.
Both modes remain supported.

### Distribution channels
Websites, PWAs, WhatsApp, Facebook, TikTok and referrals distribute approved content and capture customer intent. Each has independent consent, provider authorization, attribution and health. Use official supported APIs only; canonical share URLs are the baseline until API access is verified.

### Commercial operations
Owns CRM, quotations, plans, subscriptions, invoices, payment collection, reconciliation, implementation fees, managed services, partner agreements and marketplace commissions. Commercial records link to account/business IDs but do not replace provider transaction records or accounting ledgers.

## 4. Relationships

- Person <-> Account: many-to-many via membership/identity association.
- Account -> Business: one-to-many with explicit roles.
- Business -> Tenant: governed canonical mapping.
- Tenant -> Workspace: one-to-many where supported.
- Business -> Branch: one-to-many.
- Workspace -> App installation: one-to-many.
- Tenant -> Capability entitlement: one-to-many, versioned and audited.
- Tenant -> Connector configuration: scoped by provider/capability/environment.
- Provider -> Connector adapter: one-to-many.
- Business -> Sokoni participant: optional verified link; model multiple storefronts explicitly if needed.
- Product -> Public listing: one-to-many across channels/markets.
- Product -> Barcode: one-to-many.
- Business -> Subscription: one-to-many over time.
- Order -> Payment attempts: one-to-many; never assume one order equals one payment.

Every cross-node relationship carries canonical IDs, authorization scope, lifecycle state, timestamps and audit correlation. Do not place secrets or unnecessary personal data in projections/events.

## 5. Commercial value flow

1. Acquisition: Facebook, TikTok, websites, WhatsApp, partners and referrals.
2. Conversion: account creation, business verification, solution selection, quotation and acceptance.
3. Revenue: setup fee and subscription recorded against commercial account; payment verified and reconciled.
4. Provisioning: tenant, workspace, app installations and entitlements created from approved plan.
5. Activation: eligible provider connectors configured, health-checked and enabled by authorised owner.
6. Operations: business app records authoritative sales, stock, service and workflow state.
7. Distribution: approved catalogue projections published to Sokoni/share channels.
8. Commerce: enquiries/orders return to authorised business workflow; payment and fulfilment reconciled.
9. Retention/expansion: branches, apps, capabilities, users and managed services.

Potential revenue: onboarding/implementation, recurring app/workspace subscriptions, premium capabilities, managed IT/connectivity, contractually agreed transaction/marketplace commissions and custom integration services. Actual pricing and agreements must be explicit.

## 6. Customer experience

Discover -> Register -> Verify business -> Choose solution -> Configure business -> Review plan -> Pay -> Provision workspace -> Verify readiness -> Install PWA -> Operate -> Publish to Sokoni -> Share through social channels.

Customer vocabulary:
- TDBK = platform
- Account = login/customer relationship
- Business = organisation/shop/school
- Workspace = business home
- Apps = business tools
- Integrations = connected services
- Sokoni = where customers discover the business
- Subscription = plan/payment relationship

Keep tenant kernel, connector adapter, capability registry, outbox and provider secret references internal.

## 7. Existing foundations vs unverified target state

Previously inspected in TDBK V2 main:
- Capability registry, entitlement evaluation and capability manager.
- Tenant-scoped connector configuration and readiness inspection.
- Business discovery and workspace provisioning.
- Sokoni participant discovery and basic public product/service listings.
- Workspace-aware PWA manifest, service worker and install prompt.

Not certified as a connected commercial ecosystem:
- Durable distributed provider control-plane persistence and operational controls.
- One complete capability lifecycle from entitlement through health to real provider operation.
- Production-verified M-Pesa/eTIMS integrations and reconciliation.
- Verified Sokoni participant-to-TDBK business linking.
- Live authoritative catalogue sync with SuperPOS.
- Marketplace order, fulfilment, cancellation/refund and reconciliation.
- Official TikTok/Meta publishing/catalogue API integration.
- Unified CRM, quotation, subscription, invoicing and revenue reconciliation across the portfolio.
- End-to-end acceptance across identity, payment, provisioning, PWA, capabilities, Sokoni and referrals.

A UI, registry entry or adapter interface is not proof of integration.

## 8. Completion gates

### Gate 1 — Identity integrity
Audit current schemas/migrations for user/account/business/tenant/workspace duplication. Define canonical mapping and backfill plan before live data changes. Test multi-business ownership, invitations, switching, recovery and cross-tenant denial.

### Gate 2 — Platform control plane
Verify registry/configuration persistence across restarts and multiple instances. Separate provider-level configuration from tenant configuration. Implement audited, idempotent capability lifecycle with entitlement, readiness, health and safe disable.

### Gate 3 — Commercial lifecycle
Establish plan/quotation/subscription/invoice/payment/reconciliation records. Require server-verified payment before paid entitlement. Make provisioning idempotent and retryable after payment.

### Gate 4 — Application portfolio
Register each supported app with appId, owner, lifecycle, supported capabilities, provisioning contract and tenant-data boundary. Integrate one reference app (SuperPOS) end-to-end before scaling.

### Gate 5 — Sokoni/distribution
Verify participant ownership and consent. Project approved catalogue data without duplicating product masters. Implement enquiry/referral first; add checkout only with order/payment/fulfilment/reconciliation contracts. Use official social APIs only after permissions/eligibility checks.

### Gate 6 — Operational certification
Test full journeys, failure recovery, tenant isolation, provider outage, reconciliation and audit. Measure acquisition, paid conversion, active businesses, capability adoption, Sokoni referrals, orders and retention. Publish honest readiness per node.

## 9. Non-negotiable engineering rules

- One canonical business identity; no duplicate business masters per app.
- One shared provider capability implementation where practical.
- Apps own domain logic; TDBK owns platform identity, entitlements and shared infrastructure.
- Sokoni owns discovery/marketplace experience; business workspaces own operational truth.
- Social channels own distribution; TDBK owns consented content and attribution.
- Provider responses and reconciliation, not browser state, establish payment/compliance truth.
- Every tenant-bound command is authorized server-side.
- Disable/suspension never destroys financial, tax or audit history.
- Every node has an owner, lifecycle, health, API/event contract and failure path.
- No production completion claim without reproducible end-to-end acceptance.

## 10. First reference implementation

Use SuperPOS as the reference business:
1. Verify canonical account/business/tenant/workspace mapping.
2. Register SuperPOS as an application installation.
3. Expose M-Pesa/eTIMS via shared capability state, not duplicated app credentials.
4. Project approved product catalogue data to Sokoni.
5. Make Sokoni listing shareable on Facebook/TikTok.
6. Route customer enquiries to the correct business workspace.
7. Record acquisition source and commercial conversion.

Only after this path is verified should the same contracts be applied to School OS, Bookshop OS, Drip District, Pharmacy and Logistics.
