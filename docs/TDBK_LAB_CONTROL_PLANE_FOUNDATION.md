# TDBK Lab — Internal Control Plane Foundation

**Status:** Architecture contract for incremental implementation  
**Host platform:** TDBK V2 platform  
**Initial integration pilot:** TUMOS/Publisher-  
**Policy:** Preserve existing projects and data. No production deployment until its target, identity, backup and rollback path are verified.

## 1. Purpose

TDBK Lab is the internal engineering and operations control plane for the TDBK ecosystem. It is not another customer-facing business module and must not become a second, disconnected copy of the TDBK kernel.

It coordinates authorised work across:
- GitHub repositories, branches, pull requests, Actions and release metadata.
- Google AI Studio / Gemini API for approved AI-assisted development tasks.
- Firebase and Google Cloud projects, services, deployments and health checks.
- Cloudflare zones, DNS and deployment services where required.
- Optional browser automation for workflows that have no suitable API.

The Lab also operates as a commercial service desk. Customer revenue funds approved infrastructure and tools; tool expenditure is recorded against business income and delivery costs.

## 2. Existing platform assets to reuse

TDBK V2 already contains relevant foundations:
- Bridge registry and bridge definitions: `src/orchestration/bridge/registry.ts`.
- Durable connector configuration: `src/platform/connectors/connectorConfigurationService.ts`.
- Tenant-scoped connector persistence: `src/persistence/firestore/repositories/connectorConnectionRepository.ts`.
- Secret reference resolution: `src/orchestration/bridge/connectorSecretResolver.ts`.
- Workflow orchestration and durable workflow persistence.
- Platform identity, master authority, RBAC and audit facilities.

The Lab must extend these capabilities without weakening the existing tenant boundary. Customer connector records and internal platform connector records are different security domains.

## 3. Control-plane boundary

The Lab is an internal-only control plane. It must not be exposed as a tenant capability or become reachable by a tenant administrator.

Required authority:
- Dedicated internal operator role, e.g. `TDBK_LAB_OPERATOR`.
- Separate high-impact role, e.g. `TDBK_LAB_ADMIN`.
- Explicit project/environment scope on every operation.
- Master-authority checks for global registry changes.
- No tenant role can list, mutate or invoke Lab control-plane resources.

All internal control-plane records must use a distinct namespace, for example:
- `/labProjects/{projectId}`
- `/labEnvironments/{environmentId}`
- `/labConnections/{connectionId}`
- `/labWorkflows/{workflowId}`
- `/labAuditEvents/{eventId}`
- `/labCostEntries/{entryId}`

These paths are proposed contracts, not a claim that the collections already exist.

## 4. Core registry contracts

### Project
- Stable project ID and human-readable name.
- Owning GitHub repository and default branch.
- Project classification: internal, pilot, customer production or archived.
- Data owner and operational owner.
- Lifecycle state and approved automation policy.

### Environment
- Stable environment ID linked to exactly one project.
- Environment class: development, staging or production.
- Provider and provider-native project/account identifier.
- Region, hosting target and service identifiers where relevant.
- Deployment policy, health-check URL/contract, backup reference and rollback strategy.
- No secret values.

### Connection
- Provider, connector ID and connector version.
- Authorised scopes and allowed operations.
- Secret Manager reference(s), never raw credentials.
- Last health-check result, last successful operation and connection status.
- Environment/project scope and audit metadata.

### Workflow
- Requested action, project and environment scope.
- Immutable execution plan and connector operations.
- Idempotency key, state transitions and timestamps.
- Approval requirements, validation results and rollback outcome.
- Actor identity and correlation ID.

## 5. Connector architecture

Every connector must implement a common contract:
- `discover()`: identify supported resources using read-only access.
- `inspect()`: retrieve current configuration and status.
- `validate()`: verify prerequisites and permission scope.
- `execute()`: perform one explicitly authorised operation.
- `healthCheck()`: return a structured health result.
- `rollback()`: execute a provider-supported rollback where possible.

Initial connector sequence:
1. GitHub — repository inventory, branch/PR status, Actions and release metadata.
2. Google Cloud — project/service inventory, IAM verification, Cloud Build/Run and logging status.
3. Firebase — project, Hosting, Firestore and Auth metadata, scoped to a verified project.
4. Gemini — server-side model/API access for approved Lab workflows.
5. Cloudflare — zones, DNS and deployment metadata.
6. Browser automation — optional fallback only where no suitable API exists.

Use provider APIs and existing connected integrations before browser automation. A paid browser agent must never be a hard dependency for core Lab operations.

## 6. Security and reliability requirements

- Store credentials only in Google Secret Manager or another explicitly approved secret vault.
- Persist references and metadata, never raw API keys, OAuth refresh tokens or service-account JSON.
- Prefer Workload Identity Federation/OIDC for GitHub Actions to Google Cloud.
- Use least-privilege scopes per connector and environment.
- Require project/environment allow-lists before every write operation.
- Record append-only audit events for reads of sensitive configuration and all writes.
- Redact secrets and personal data from logs.
- Use idempotency keys and durable workflow state for retries.
- Separate customer production from TDBK internal infrastructure.
- Do not reuse Mabsout or Drip District client Firebase projects as Lab infrastructure.
- No billing enablement, paid-plan upgrade, resource creation or destructive operation without explicit approval.

## 7. Deployment policy

The operator may request automated deployment, but automation is conditional on environment readiness.

Required gates:
1. Repository and target environment identity verified.
2. Change isolated to a branch or reviewed pull request.
3. Dependency installation uses a committed lockfile.
4. Lint, typecheck, tests and production build pass.
5. Security checks pass; no client-bundled secrets.
6. Backup or recoverability requirement satisfied for stateful targets.
7. Deployment identity has least privilege.
8. Health check succeeds after deployment.
9. Rollback path is recorded and usable.

Production automation is enabled per environment only after all gates are verified. Until then, automation may prepare and validate releases but must not deploy.

## 8. First pilot: Publisher

Repository: `TUMOS/Publisher-`  
Existing draft PR: `https://github.com/TUMOS/Publisher-/pull/1`

Pilot stages:
1. Register Publisher and its repository identity.
2. Verify CI workflow execution and dependency-lock assumptions.
3. Audit and remove any client-side exposure of Gemini credentials.
4. Identify the actual Firebase/Google Cloud/Cloudflare targets from verified configuration.
5. Register development/staging/production environments only when their provider IDs are confirmed.
6. Add read-only provider health checks.
7. Enable deployment automation only after identity, build, health and rollback gates pass.

The existing PR remains separate and must not be merged or deployed merely because this architecture document exists.

## 9. Commercial operating ledger

TDBK Lab records:
- Customer/job and service package.
- Quoted, invoiced and collected amounts.
- Direct delivery costs.
- Tool and infrastructure expenses.
- Gross contribution and reserve allocation.
- Which paid tool expense was required for which customer delivery or measurable internal outcome.

Operating rule: revenue funds tool spend. No recurring paid agent is adopted without a documented use case, cost ceiling and measurable return.

## 10. Delivery sequence

**Phase A — Inventory and governance**
- Complete repository and environment inventory.
- Assign owner, classification and risk level.
- Verify the Publisher pilot baseline.
- Establish internal roles and audit contracts.

**Phase B — GitHub connector**
- Read-only repository/branch/PR/workflow inventory.
- Controlled branch and pull-request workflow.
- CI status and release evidence.

**Phase C — Google connector family**
- Verify Google identity and project ownership.
- Implement read-only project/service checks.
- Add Secret Manager references and OIDC/WIF deployment identity.

**Phase D — Cloudflare connector**
- Read-only zone and deployment inventory.
- Scoped DNS/deployment operations with explicit safeguards.

**Phase E — Orchestration and operator console**
- Durable multi-connector workflows.
- Approval gates, run history, audit and cost ledger.
- Internal-only dashboard.

## 11. Acceptance criteria

The foundation is accepted only when:
- A project can be registered without changing its provider resources.
- Each environment is linked to exactly one project and provider target.
- A connector cannot operate outside its assigned scope.
- Secrets never appear in Firestore records, client bundles or logs.
- A read-only inventory workflow is durable, auditable and repeatable.
- A deployment workflow refuses to run when any required gate is missing.
- Publisher can be inspected and validated without touching Mabsout or Drip District.
