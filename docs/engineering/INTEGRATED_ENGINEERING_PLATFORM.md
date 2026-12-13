# TDBK Integrated Engineering Platform

**Status:** Initial implementation baseline  
**Date:** 2026-12-13  
**Owner:** Thuram Digital Bridge Kenya  
**Scope:** GitHub, ChatGPT, Google AI Studio, Firebase, Google Cloud and Cloudflare

## 1. Purpose

Establish one controlled engineering and delivery system for TDBK products. The system must make development reproducible, protect live client work, preserve a single source of truth, and provide verifiable evidence for every release.

This is an operating standard, not a claim that all external accounts are already connected or configured.

## 2. Platform responsibilities

| Platform | Authoritative responsibility | Boundary |
|---|---|---|
| GitHub | Source code, issues, pull requests, decisions, CI evidence, release tags | Canonical engineering record; production secrets must not be committed |
| ChatGPT | Requirements analysis, architecture, code review, orchestration and operational assistance | Must work from repository evidence; never claim unverified actions |
| Google AI Studio / Gemini | Model experimentation, prompt evaluation, prototyping and Gemini API development | Generated code is proposed work; GitHub review remains mandatory |
| Firebase | Application identity, Firestore persistence, Storage, Hosting and Firebase-specific rules | No cross-tenant access; Admin SDK paths must enforce authorization server-side |
| Google Cloud | Cloud Run, Cloud Build, Secret Manager, service accounts, logs and compute where required | Least privilege, environment separation, budget controls and auditable deployment |
| Cloudflare | DNS, TLS, WAF/rate limiting, CDN and selected edge/API workloads | Do not duplicate primary persistence or bypass application authorization |
| GitHub Actions | Repeatable CI, security checks and gated deployment orchestration | Read-only CI by default; deploy credentials only in protected environments |

Firebase remains the default application persistence platform for current TDBK products. Do not introduce another database (including Cloudflare D1) without an explicit architecture decision and migration plan.

## 3. Target delivery architecture

```text
Human product owner
        |
        v
ChatGPT engineering command interface
        |                         |
        v                         v
GitHub repository <------> Google AI Studio / Gemini
        |
        v
Pull request + required CI
        |
        v
Protected release approval
        |
        +------> Firebase Hosting / Firestore / Storage
        |
        +------> Google Cloud Run / Secret Manager
        |
        +------> Cloudflare DNS / WAF / Workers (where justified)
        |
        v
Health checks, logs, alerts, release record and rollback
```

All code changes flow through GitHub. AI tools may propose or implement changes on isolated branches, but must not bypass review, tests or release controls.

## 4. Standard repository lifecycle

1. Create or update a GitHub issue with the user outcome, acceptance criteria, non-goals, risk and owner.
2. Inspect the current repository, active branches, open pull requests, workflows and relevant production constraints.
3. Create a task-specific branch from the current main branch.
4. Implement the smallest coherent change, including tests and documentation.
5. Run locked dependency installation, typecheck, lint, unit/security tests and production build as applicable.
6. Open a pull request. Record exact commit SHA, checks, limitations, test evidence and rollback notes.
7. Require review and passing checks before merge. Protect main from direct pushes.
8. Deploy to staging first. Verify real user journeys, security rules, API health and integrations.
9. Promote to production through a protected environment with explicit approval.
10. Verify the deployed revision and health. Retain rollback instructions and a release record.

A green CI run validates only the commit and checks that actually ran. It does not prove tenant isolation, payment settlement, production configuration or end-to-end client acceptance.

## 5. Required CI gates

### Frontend and TypeScript applications

- Install dependencies from the committed lockfile (npm ci or the repository's locked package-manager equivalent).
- TypeScript check.
- ESLint and Firestore/Storage rules lint where applicable.
- Unit and integration tests.
- Firebase Emulator security-rule tests where applicable.
- Production build.
- Dependency and secret scanning.
- Build artifact and commit SHA recorded.

### Backend and integration services

- Unit and contract tests.
- Authentication and authorization tests.
- Tenant-boundary negative tests.
- Idempotency, retry, timeout and replay tests for asynchronous workflows.
- Provider sandbox tests for payment and messaging integrations.
- Health/readiness checks.
- No production credentials in CI logs or repository files.

### Deployment gates

- Staging and production must use separate Firebase/GCP resources and secrets.
- Production deploy jobs must be environment-protected and least-privileged.
- Database or rules changes require compatibility review and a rollback/forward-fix plan.
- Do not automatically retry non-idempotent payment or data mutation operations.
- Verify deployed revision, health endpoint and key smoke tests after deployment.

## 6. Security and client-safety controls

- Treat GitHub as the canonical source; no AI-generated or Studio-generated code is production-ready until reviewed and committed.
- Never expose service-account keys, Daraja credentials, Firebase Admin credentials, Cloudflare API tokens or private customer data to prompts, logs, issues or source control.
- Use GitHub Actions OIDC/workload identity federation for cloud deployment where supported; avoid long-lived service-account keys.
- Store server-side secrets in Google Secret Manager or an approved protected secret store. Use GitHub environment secrets only when a workflow genuinely needs them.
- Firebase client configuration values are public identifiers, not authorization controls. Enforce access with Security Rules and trusted backend authorization.
- Firebase Admin SDK bypasses Firestore Security Rules. Every privileged server route must verify identity, role, tenant/DBK scope and requested action itself.
- Enforce tenant isolation in rules, backend services, queries, jobs, exports, storage paths and logs.
- Apply least privilege to GitHub Apps, cloud service accounts and Cloudflare tokens.
- Keep audit logs for privileged operations and release/deployment events.
- Never experiment against a live client's data or production configuration without a separately approved change and recovery plan.

## 7. AI collaboration protocol

- ChatGPT is the command interface for requirements, architecture, review and task coordination.
- Gemini/AI Studio is a complementary model and prototyping environment.
- GitHub is the durable memory and source of truth. Decisions, tasks, code and evidence must be recorded there.
- Each task has one implementation owner and one reviewer. Do not allow two agents to edit the same branch concurrently.
- AI agents must inspect existing code before proposing replacements.
- Agents must report files changed, commit/PR references, tests actually run, failures, unverified assumptions and remaining blockers.
- No agent may claim deployment, payment, migration or integration success without direct evidence.

## 8. Current repository evidence (2026-12-13)

The following was observed through the connected GitHub accounts during the initial audit:

### TDBK V2 — thuram34/tdbk-v2-platform

- Existing .github/workflows/ci.yml runs npm ci, typecheck, lint, capability tests, flow tests, test suite and Docker build.
- Existing autonomous-ops.yml runs on a schedule and after CI completion; it retries failed CI jobs once and records unresolved failures as GitHub issues.
- The five latest visible autonomous-operations runs completed successfully.
- Firebase configuration and Firestore/Storage rules are present in the repository.
- The main branch was reported as not protected at audit time.
- Existing CI is a verification pipeline; no production deployment workflow was established by the inspected CI file.

### SuperPOS — thuram-dihigtal-bridge/Superpos

- Existing .github/workflows/ci.yml runs Bun frozen-lockfile install, TypeScript check, ESLint, tests and production build.
- The five latest visible SuperPOS CI runs completed successfully, including runs on main and engineering/release branches.
- Firebase configuration and Firestore rules are present.
- Production client operations must remain isolated from this engineering standard; no SuperPOS production configuration or data was changed during this audit.

### Other repositories

The two connected GitHub accounts exposed 29 repositories in the initial listing. This is an inventory starting point, not a completed per-repository security or deployment audit. Each repository must be classified by business criticality, owner, stack, CI coverage, hosting target, Firebase/GCP project, secrets posture and production status before bulk policy changes.

## 9. Implementation sequence

### Phase A — Governance baseline

- [x] Confirm access to both connected GitHub identities.
- [x] Inventory repositories visible to both identities.
- [x] Inspect TDBK V2 and SuperPOS CI workflows and recent run outcomes.
- [x] Identify the unprotected TDBK V2 main branch.
- [ ] Apply branch protection / repository rulesets requiring pull requests and passing checks.
- [ ] Define CODEOWNERS and pull-request acceptance checklist for critical repositories.

### Phase B — Repository standardisation

- [ ] Classify all repositories by criticality and production status.
- [ ] Publish stack-specific CI templates without forcing incompatible workflows onto unlike repositories.
- [ ] Add secret scanning, dependency review and security-rule testing where supported.
- [ ] Ensure every production application has a staging target and documented rollback.

### Phase C — Cloud and edge controls

- [ ] Inventory Firebase projects, Hosting sites, Firestore databases, Storage buckets and deployed rules.
- [ ] Map each application to its GCP project, Cloud Run services, service accounts and billing constraints.
- [ ] Inventory Cloudflare zones, DNS records, TLS settings, WAF/rate-limit policies and Workers.
- [ ] Map credentials by owner, scope, rotation date and storage location without copying secret values into GitHub.
- [ ] Verify backup/restore and incident recovery procedures.

### Phase D — AI-assisted engineering

- [ ] Define reusable task prompts and handoff records.
- [ ] Require branch-based changes, test evidence and PR review for all AI-generated code.
- [ ] Establish prompt/data handling rules and model/API cost limits.
- [ ] Evaluate Gemini and OpenAI models against real engineering tasks rather than assuming one model is universally superior.

### Phase E — Engineering Command dashboard

- [ ] Build a read-only repository and environment inventory first.
- [ ] Display CI, PR, deployment, health and risk status with source links.
- [ ] Add controlled actions only after read-only accuracy and authorization are proven.
- [ ] Require explicit approval for production deployments, data migrations, secret rotation and destructive actions.

## 10. Access and execution limitations

The initial implementation session had connected GitHub access, including read/write repository permissions for the listed accounts. It did not have a connected Firebase or Cloudflare account-management action available. Google AI Studio was not connected as a deployable account integration.

Therefore:
- GitHub repository inspection and branch/PR work can be performed through the connected GitHub integration.
- Firebase, GCP and Cloudflare resource inventories and configuration changes remain pending until an authorized management interface or user-provided audit export is available.
- No Firebase project, Cloudflare zone, DNS record, production secret, billing setting or live client deployment was changed by this document.

## 11. Definition of done

The integrated engineering platform is operational only when:

1. All repositories have an owner, criticality and deployment map.
2. Critical repositories block direct changes to main and require passing CI.
3. Production deployments are approval-gated and traceable to a reviewed commit.
4. Firebase/GCP/Cloudflare resources are inventoried and mapped to applications.
5. Secrets are scoped, protected and never stored in source.
6. Staging, backup, restore and rollback are tested.
7. AI-assisted changes follow the same review and release controls as human changes.
8. The Engineering Command dashboard reports verified live state rather than manually maintained claims.

**Current status:** Initial GitHub governance and workflow inspection completed. Cross-cloud inventory, branch protection, repository-wide standardisation, deployment gates and command dashboard remain outstanding.


## 12. Reusable CI implementation baseline

A reusable GitHub Actions workflow has been added on the implementation branch:

- `.github/workflows/reusable-app-ci.yml`
- `.github/workflows/reusable-app-ci-selftest.yml`

The reusable workflow:
- accepts an explicit package manager (`npm` or `bun`) and Node.js version;
- requires the matching committed lockfile and uses deterministic installation (`npm ci` or `bun install --frozen-lockfile`);
- conditionally runs configured typecheck, lint and test scripts;
- requires and runs the production build script;
- uses read-only repository permissions;
- does not deploy, mutate cloud resources, or access production secrets.

The self-test invokes the reusable workflow against TDBK V2 on pull requests so that the template is exercised against a real repository before adoption elsewhere.

### Adoption contract

A consuming repository should add a thin caller workflow that:
1. triggers on pull requests to its default branch and pushes to the default branch;
2. calls `thuram34/tdbk-v2-platform/.github/workflows/reusable-app-ci.yml@<reviewed-commit-or-release-tag>`;
3. sets `package_manager` to match the committed lockfile;
4. enables only checks that the repository actually implements;
5. never adds a production deploy job as part of this generic CI caller.

Use a reviewed immutable commit SHA or controlled release tag for the reusable workflow reference. Do not pin consumers to a moving branch as the long-term production policy.

**Status:** Template committed to the implementation branch and self-test running. It is not yet merged or adopted by the other repositories. No client repository workflow has been modified by this change.
