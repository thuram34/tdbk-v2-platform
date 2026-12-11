# TDBK Master Workspace Map

**Status:** Proposed operating baseline  
**Date:** 2026-12-11  
**Repository:** `thuram34/tdbk-v2-platform`  
**Source of truth:** GitHub repository, issues, pull requests, commits and CI evidence

## 1. Purpose

This document defines one coordinated engineering workspace for TDBK V2. ChatGPT sessions are planning, analysis and implementation assistants; GitHub remains the durable shared record. The goal is to let two separately signed-in ChatGPT accounts contribute to the same platform without creating two competing versions of the project.

This map does not replace the existing TDBK architecture, implementation ledger, security model or TDBK LAB proposal. It connects them into one operating model.

## 2. System of record and collaboration boundary

- **GitHub repository:** canonical source for code, architecture decisions, work items, reviews, test evidence and releases.
- **ChatGPT account A (U Obachi identity, as designated by the project owner):** may plan, inspect and implement work through its own authorized GitHub connection.
- **ChatGPT account B (TUMOS identity, as designated by the project owner):** may do the same through its own authorized GitHub connection.
- **Shared coordination:** both assistants must read the same issue/PR and branch state before acting. Decisions that must survive a chat session belong in GitHub.
- **No implied account federation:** two ChatGPT accounts do not become one account, share private chat history or share connector credentials automatically. Each account must be separately connected and granted repository access by its owner.
- **No parallel edits to one branch:** each implementation task gets one named owner and one working branch. The other contributor reviews or works on a separate branch.

The current connector confirms access to `thuram34/tdbk-v2-platform` for the active GitHub connection. Access through the second ChatGPT account must be confirmed from that account; it is not inferred here.

## 3. Workspace map

| Workspace | Responsibility | Primary evidence |
|---|---|---|
| 00 — Command & Governance | priorities, decisions, risk register, release authority | GitHub issues, PRs, decision records |
| 01 — Identity & Security | TDBK Master, owner, tenant roles, permissions, audit, session revocation | identity services, security tests, audit docs |
| 02 — Tenancy & DBK Registry | DBK lifecycle, portfolios, tenant isolation, branches | registry services, Firestore rules, tenant tests |
| 03 — Business DNA & Blueprints | sector models, capability contracts, validation, immutable versions | blueprint and DNA docs, validators, fixtures |
| 04 — Business Engines | POS, inventory, education, clinic, hospitality, logistics and other DBK workflows | domain services, API contracts, journey tests |
| 05 — Commerce & Finance | price books, subscriptions, ledger, M-Pesa, receipts and reconciliation | finance services, provider sandbox evidence |
| 06 — Events & Integrations | outbox, Pub/Sub, webhooks, WhatsApp and external bridges | event contracts, workers, retry/replay tests |
| 07 — Data & Documents | ingestion, storage, document AI, retention and evidence | ingestion services, storage policy, tenant tests |
| 08 — Experience & Client | owner command centre, DBK workspaces, public experience and accessibility | React components, API contracts, UI tests |
| 09 — Platform Operations | health, observability, deployment, backups, IAM and incident response | runbooks, health checks, deployment evidence |
| 10 — Engineering Lab | project registry, build/test workflows, browser lab and controlled engineering jobs | `lab/`, LAB CI and workbench |

These are workstreams, not permission tiers. Every operation remains subject to the existing TDBK Master, portfolio-owner and tenant authority boundaries.

## 4. Existing foundation to reuse

- **TDBK LAB — PR #661:** already proposes the protected engineering workbench, project registry, browser worker and LAB CI. Extend and validate this work rather than creating a duplicate LAB.
- **Mission 003 — PR #669:** contains identity, DBK lifecycle, M-Pesa initiation, document ingestion and outbox hardening. Its stated staging gates remain open until independently verified.
- **Master DNA / Blueprint — PR #655:** contains the Master DNA and blueprint baseline; preserve its identity and validation contracts.
- **Completion and implementation ledgers:** continue updating the existing ledgers as evidence changes. Do not create a second competing completion ledger.

PR references are pointers to active work, not statements that the work has merged or is production-certified.

## 5. Standard task lifecycle

1. **Intake:** create or update one GitHub issue with outcome, scope, non-goals, owner, dependencies and acceptance criteria.
2. **Assign:** identify one implementation owner (account A, account B or human owner). The other contributor is reviewer unless a separate task is explicitly created.
3. **Baseline:** read the target branch, relevant code, related PRs, tests and implementation ledger before editing.
4. **Branch:** create a task-specific branch from the current agreed base. Never make unreviewed changes directly to `main`.
5. **Implement:** keep the change narrow; include tests and update the relevant documentation/ledger.
6. **Verify:** report commands run, results, skipped checks and environmental limitations. A green CI check is evidence for that commit only.
7. **Review:** a second contributor reviews scope, security boundaries, tenant isolation, failure handling and test evidence.
8. **Release:** merge only after required checks, review and explicit release gates pass. Production activation is a separate, evidence-backed decision.

## 6. Shared handoff format

Every task handoff must record:

- Issue and PR URL
- Owner and reviewer
- Base branch and working branch
- Exact commit SHA reviewed
- Files or modules changed
- Tests/checks run and their outcomes
- Known gaps, risks and rollback plan
- Next action and who owns it

If a session ends, the next assistant resumes from the GitHub record rather than relying on private chat memory.

## 7. Non-negotiable engineering controls

- Preserve tenant isolation: a tenant or portfolio owner must never gain authority outside the defined scope.
- Never expose secrets, tokens, private worker endpoints or customer data in issues, logs or PR descriptions.
- Do not fabricate successful payment, receipt, message-delivery, job or deployment outcomes.
- Keep production payment settlement fail-closed until trusted provider verification and reconciliation are proven.
- Durable asynchronous work requires persistent state, idempotency, bounded retries and observable failure handling.
- Do not merge a PR solely because one workflow is green; inspect all required checks, branch conflicts and acceptance criteria.
- Do not deploy or change production configuration as an incidental part of a code task.

## 8. Immediate execution order

1. Reconcile and review the existing TDBK LAB PR #661; validate its full checks against the current base before merge.
2. Review Mission 003 PR #669 and close its explicitly listed staging gates with tests and staging evidence.
3. Prioritise the independently scheduled durable outbox worker, including persistent leases, retry/dead-letter handling, monitoring and replay safety.
4. Complete trusted M-Pesa transaction query/callback correlation and sandbox-to-staging reconciliation before enabling settlement.
5. Verify Firestore rules and cross-tenant API denial tests in an emulator/staging environment.
6. Keep the implementation ledger and this workspace map aligned with verified repository state.

## 9. Definition of a shared workspace

The workspace is operational when both separately connected contributors can independently read the same repository, issues and PRs; each can create a separate branch and submit a reviewable PR; both follow the same acceptance and release rules; and all durable decisions are recorded in GitHub.

A shared repository is the coordination layer. It is not a mechanism for merging ChatGPT accounts or sharing their private conversations.
