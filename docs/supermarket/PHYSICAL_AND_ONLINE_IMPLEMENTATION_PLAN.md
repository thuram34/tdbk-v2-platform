# Supermarket Implementation Plan — Physical + Online, One Branch First

## Product decision

Build a TDBK retail DBK that operates a physical supermarket and its online ordering channel from one shared retail runtime. Start with one real branch. Keep branch identity explicit in every stock, sale, order, fulfilment and reporting operation so additional branches can be enabled without redesign.

This is a customer-facing business experience powered by TDBK, not a duplicated standalone application or a separate inventory database.

## Operating model

### Staff workspace
- Store overview and daily trading position.
- Barcode/SKU POS, cash and verified electronic payments.
- Product catalogue, pricing and branch stock.
- Supplier directory and stock receiving.
- Customer lookup, receipts, returns and refunds (only after their controls are implemented).
- Role-scoped access for owner, manager, cashier, stock clerk, procurement, picker and delivery operator.

### Customer storefront
Online ordering is included in the initial one-branch pilot alongside physical checkout. Customers browse the published branch catalogue, submit guest orders and choose pickup or delivery. Staff process those orders in the same branch workspace and shared stock ledger. Initial online payment is cash at collection or delivery; live M-Pesa remains a separately gated integration.

### Shared transaction and inventory rules
1. Firestore/server-side services are authoritative; the browser never decides stock availability or payment success.
2. POS sales and online orders use the same product, branch, price and stock records.
3. An online checkout creates an order with an idempotency key and reserves available quantity atomically with validation against the branch's sellable balance.
4. POS checkout must account for active reservations; online checkout must account for completed POS sales. No overselling through competing channels.
5. Reservation expiry/release is explicit and auditable. Failed, cancelled or expired orders release reservations exactly once.
6. Payment state is separate from order state. M-Pesa is paid only after a verified Daraja callback; browser redirects and customer-entered references are not proof.
7. Every stock change has an immutable movement record and source reference (sale, reservation release, receiving, adjustment, return or transfer).
8. Every record is tenant- and branch-scoped; customer-facing endpoints expose only safe catalogue and order fields.
9. All mutation endpoints enforce authentication/authorization, validation, idempotency and audit metadata.

## Initial one-branch release boundary

### Must work for pilot
- One provisioned retail_v1 DBK and one active branch.
- Staff access and role permissions.
- Product setup, barcode POS, cash checkout, receipt and stock receiving.
- Cashier shift opening/closing, cash expense capture and cash drawer variance reconciliation.
- Basic daily reporting for physical sales, payment classifications, expenses, cashier shifts and cash reconciliation.

### Not a release claim until verified
- Live Daraja STK Push and signed/verified callback handling.
- KRA eTIMS production integration/certification and tax receipt compliance.
- Offline POS queue with conflict-safe reconciliation.
- Automated rider tracking, route optimization or proof-of-delivery integrations.
- Full procurement purchase-order, GRN and supplier-payables lifecycle.
- Batch/expiry enforcement, customer credit, split tender, refunds and advanced returns.
- Multi-branch transfers and consolidated cross-branch reporting.
- Production release without explicit operator approval and post-deployment acceptance.

## Suggested domain records

Use the existing TDBK tenant/branch and repository conventions; these are logical concepts, not instructions to create parallel top-level databases.

- retailProducts: tenant + branch catalogue references, SKU/barcode, category, unit, selling price, active status.
- inventoryBalances: tenant + branch + product; sellable, reserved and on-hand quantities (or equivalent derived balance with transactionally consistent ledger).
- stockMovements: immutable movement type, quantity, before/after balances, source type/id, actor and timestamp.
- retailOrders: tenant + branch, customer, channel (ONLINE), lines with price snapshots, totals, payment state, fulfilment state, idempotency key and timestamps.
- stockReservations: order, branch, product, quantity, status, expiry and release/consume references.
- retailCustomers: tenant-scoped customer profile and contact preferences, with minimal required personal data.
- deliveryJobs: order, service address, delivery instructions, assignment, status and proof-of-delivery metadata.
- paymentAttempts: provider, amount, checkout/request references, verified callback reference, status and reconciliation metadata.

Before adding any collection, inspect the current entity engine, Firestore repository and transaction services. Reuse existing persistent record patterns where they satisfy atomicity and query requirements; introduce a dedicated repository only where a documented limitation makes it necessary.

## Delivery sequence

1. Baseline and runtime unblock: reconcile current PR/CI, Firebase Auth deployment configuration, real retail DBK provisioning and branch assignment. Do not use demo tenant IDs for a customer.
2. Harden physical store: verify POS, stock ledger, receiving, roles, receipt and the cashier shift / cash reconciliation workflow; fix gaps found by tests.
3. Verify the online channel: publish the one-branch storefront, test guest checkout, reservation/idempotency, pickup and delivery fulfilment, staff queue visibility, cash receipt and shared stock ledger.
4. Verify payment classification and reconciliation. Cash is the initial accepted tender; M-Pesa is paid only after verified Daraja callback. Card and bank transfer remain pending until reconciled.
5. Pilot acceptance: test physical checkout and online pickup/delivery with real branch stock, barcode scanner, receipt printer and cashier workflow. Verify audit trail and operational recovery.
6. Controlled production release: explicit approval, backup/rollback plan, smoke tests and monitoring.
7. Branch expansion: add branches through TDBK provisioning and branch permissions; do not fork the supermarket code or data model.

## Acceptance scenarios

- Two cashiers cannot sell the same final unit concurrently.
- An unverified M-Pesa attempt remains pending and does not mark the order paid.
- A verified callback is idempotent and reconciles the correct order and amount.
- A cashier cannot see supplier costs, margins or another branch's stock.
- A customer cannot read another customer's order.
- Staff transitions cannot skip invalid fulfilment states.
- Every sale, receiving, adjustment, reservation, release and dispatch event is traceable.
- Online and in-store reporting reconcile to the same branch ledger.

## Current baseline and blockers

The existing supermarket PR already contains the dedicated staff entry, retail DBK reuse, branch-aware POS/inventory/supplier/sales views, stock movement ledger, server-side sale stock deductions and payment-pending safeguards. The current implementation now includes branch-scoped cashier shift opening/closing, atomic cash-sale accumulation, branch expense capture, cash-expense deductions and drawer variance reconciliation. Live Daraja, eTIMS, offline sync, full procurement, refunds and physical hardware acceptance remain separate work items.

The application is built as a single Node service: Cloud Run serves the React application and authenticated API, while Google Cloud Firestore remains the authoritative persistence layer. `cloudbuild.yaml` targets the existing `tdbk-v2` production service and must not be used for a preview. `cloudbuild.supermarket-preview.yaml` is the isolated preview path: it uses the separate `tdbk-supermarket-preview` Cloud Run service and `tdbk-supermarket-preview` Artifact Registry image. Both paths build in `africa-south1` and require the six `VITE_FIREBASE_*` Secret Manager entries; the runtime service account `tdbk-runtime` requires Firestore access. The Cloud Build project ID must match `VITE_FIREBASE_PROJECT_ID`, as enforced by the Docker build. These cloud resources and values still require live-project verification. Firebase Authentication must have the email/password sign-in provider enabled and the preview domain added to authorized domains. No production deployment or merge is authorized by this plan.

## Definition of done for the first branch

A real branch can open and trade physically, receive stock, process sales, issue receipts, record expenses, close cashier shifts, reconcile cash and trace every stock movement. The owner can see a reliable daily position across physical sales and online orders. Customers can place pickup and delivery orders, staff can process them through the branch queue, cash can be recorded at collection/delivery, and stock reservations reconcile with the shared ledger. All critical acceptance scenarios pass, and production deployment is separately approved.