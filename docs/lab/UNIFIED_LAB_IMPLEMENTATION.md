# TDBK LAB — Unified implementation

## Canonical direction

TDBK LAB is the internal engineering and operations workbench for all TDBK products. It is not a separate identity, workflow, agent or tenant platform.

- Reuse TDBK Auth, Master Authority, RBAC, Agent Runtime, Flow Orchestrator and Firestore.
- Keep the project registry and browser worker from the original LAB workstream.
- Keep the mission contracts and validation foundation from Mission Control.
- Do not add a paid SaaS runtime requirement. Local and TDBK-controlled workers are preferred.
- Production changes, merge, deploy, financial operations and destructive actions require explicit approval.

## Consolidation record

The unified branch is based on the original LAB workbench and browser worker, then adds the Mission Control contract and Firestore persistence. It supersedes neither production main nor the supermarket release branch until reviewed and merged.

## Durable mission ledger

Mission records live under `/system/labMissions/{missionId}` using the existing Firestore client. Writes use Firestore transactions and optimistic revision checks. Task progress cannot skip dependencies. Consequential tasks cannot be marked passed by ordinary task updates; they need a separate approval record.

## Remaining engineering milestones

1. Add authenticated mission list/create/task-update API routes protected by TDBK MASTER authority.
2. Add mission list and evidence view to the LAB workbench.
3. Add durable engineering job queue and isolated build/test worker.
4. Persist job logs, artifacts, worker heartbeat and lease state.
5. Add read-only Google Cloud/Firebase inventory adapter using authorised service identity; never return secret material.
6. Add approval-gated release and rollback adapters.
7. Run acceptance against the supermarket mission and only then request merge/deployment approval.

## Truthful capability boundary

The existing LAB dashboard and browser worker are implemented. The original browser worker retains in-memory job/evidence state and must remain single-instance until durable worker persistence is delivered. Build/test orchestration, cloud inventory, release operations and rollback are not yet complete merely because they appear in the UI or architecture plan.
