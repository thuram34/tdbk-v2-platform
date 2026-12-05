# Mission 001 — API Route Authorization Inventory (Static Pass)

**Date:** 2026-12-05  
**Repository:** `thuram34/tdbk-v2-platform`  
**Audited ref:** `main` at the source snapshot fetched during Mission 001 (server.ts blob `9fca5dfbc5dc0d279da6865850b2ddcc155a36cf`)  
**Method:** Static scan of Express registrations in `server.ts`; no dynamic request execution or Admin SDK penetration test was performed.

## Executive summary

The server contains **82 explicit Express route/middleware registrations** in `server.ts`, plus the separately registered Pub/Sub consumer. The route-level security model is predominantly handler-by-handler: many handlers call `securityContextFactory.createSecurityContext()`; the shared guard helpers in `src/kernel/security/routeGuards.ts` exist, but the inspected `server.ts` does not import or apply them as a global router policy.

This is an inventory, not a declaration that any route is vulnerable. A route with no direct authority call may delegate authorization to a service/repository; those calls require call-chain inspection. Firebase Admin SDK operations are not protected by Firestore Security Rules, so the called service must enforce tenant/branch authority.

## Static route register

| Line | Method | Path | Handler context | Direct authority | Initial review classification |
|---:|---|---|---|---|---|
| 76 | USE | `/api/subscriptions` | No | No | Delegated router — separate router audit required |
| 79 | USE | `/api/global-income` | No | No | Delegated router — separate router audit required |
| 84 | GET | `/api/health` | No | No | Public/read-only candidate — verify intended exposure |
| 88 | GET | `/api/health/live` | No | No | Public/read-only candidate — verify intended exposure |
| 92 | GET | `/api/health/ready` | No | No | Public/read-only candidate — verify intended exposure |
| 100 | GET | `/api/kernel/context` | Yes | No | Context present; inspect service-level authority |
| 124 | POST | `/api/kernel/authorize` | Yes | Yes | Context + direct authority evidence |
| 160 | POST | `/api/agent/command` | Yes | No | Context present; inspect service-level authority |
| 207 | GET | `/api/agent/executions` | Yes | Yes | Context + direct authority evidence |
| 242 | POST | `/api/connectors/configure` | Yes | No | Context present; inspect service-level authority |
| 259 | GET | `/api/connectors/:tenantId` | Yes | No | Context present; inspect service-level authority |
| 277 | GET | `/api/connectors/:tenantId/:bridgeId` | Yes | No | Context present; inspect service-level authority |
| 299 | GET | `/api/master/verify` | Yes | Yes | Context + direct authority evidence |
| 314 | GET | `/api/tenant/verify/:tenantId` | Yes | Yes | Context + direct authority evidence |
| 331 | GET | `/api/audit/logs` | Yes | Yes | Context + direct authority evidence |
| 353 | POST | `/api/kernel/identity/provision` | Yes | No | Context present; inspect service-level authority |
| 374 | POST | `/api/kernel/identity/promote-owner` | Yes | No | Context present; inspect service-level authority |
| 393 | POST | `/api/kernel/identity/promote-operator` | Yes | No | Context present; inspect service-level authority |
| 414 | POST | `/api/kernel/identity/grant-master` | Yes | No | Context present; inspect service-level authority |
| 440 | POST | `/api/kernel/identity/initialize-owner` | Yes | No | Context present; inspect service-level authority |
| 479 | POST | `/api/kernel/identity/promote-business-owner` | Yes | No | Context present; inspect service-level authority |
| 517 | POST | `/api/kernel/identity/role` | Yes | No | Context present; inspect service-level authority |
| 538 | POST | `/api/kernel/identity/revoke` | Yes | No | Context present; inspect service-level authority |
| 558 | POST | `/api/kernel/identity/bootstrap-master` | Yes | No | Context present; inspect service-level authority |
| 579 | GET | `/api/kernel/identity/:uid` | Yes | No | Context present; inspect service-level authority |
| 601 | GET | `/api/kernel/identity` | Yes | No | Context present; inspect service-level authority |
| 625 | USE | `/api/test` | No | No | Central production test-route gate |
| 633 | POST | `/api/test/phase0` | No | No | Central production test-route gate |
| 641 | GET | `/api/blueprints` | No | No | Public/read-only candidate — verify intended exposure |
| 645 | GET | `/api/blueprints/:id` | No | No | Public/read-only candidate — verify intended exposure |
| 655 | PATCH | `/api/dna/:dbkId/business-context` | Yes | No | Context present; inspect service-level authority |
| 676 | GET | `/api/dna/:dbkId/recommendations` | Yes | No | Context present; inspect service-level authority |
| 693 | GET | `/api/dna/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 712 | POST | `/api/dna/bind` | Yes | No | Context present; inspect service-level authority |
| 742 | POST | `/api/blueprint/compile` | Yes | No | Context present; inspect service-level authority |
| 764 | POST | `/api/test/phase1` | No | No | Central production test-route gate |
| 772 | GET | `/api/capability/catalog` | No | No | Public/read-only candidate — verify intended exposure |
| 776 | GET | `/api/capability/discover/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 796 | POST | `/api/capability/enable` | Yes | No | Context present; inspect service-level authority |
| 840 | POST | `/api/capability/configure` | Yes | No | Context present; inspect service-level authority |
| 866 | POST | `/api/capability/disable` | Yes | No | Context present; inspect service-level authority |
| 892 | POST | `/api/capability/tier` | Yes | Yes | Context + direct authority evidence |
| 936 | POST | `/api/test/phase2` | No | No | Central production test-route gate |
| 944 | POST | `/api/test/phase3` | No | No | Central production test-route gate |
| 952 | POST | `/api/test/phase4` | No | No | Central production test-route gate |
| 957 | POST | `/api/test/dbk-provisioning` | No | No | Central production test-route gate |
| 962 | POST | `/api/test/multi-business` | No | No | Central production test-route gate |
| 967 | POST | `/api/platform/provision` | Yes | No | Context present; inspect service-level authority |
| 990 | POST | `/api/platform/dbks/:dbkId/suspend` | Yes | No | Context present; inspect service-level authority |
| 1018 | POST | `/api/platform/dbks/:dbkId/reactivate` | Yes | No | Context present; inspect service-level authority |
| 1046 | POST | `/api/platform/dbks/:dbkId/archive` | Yes | No | Context present; inspect service-level authority |
| 1074 | POST | `/api/platform/dbks/:dbkId/restore` | Yes | No | Context present; inspect service-level authority |
| 1102 | GET | `/api/platform/dbks` | Yes | No | Context present; inspect service-level authority |
| 1121 | GET | `/api/platform/dbks/:dbkId/status` | Yes | No | Context present; inspect service-level authority |
| 1147 | GET | `/api/platform/projection/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 1171 | POST | `/api/test/phase5` | No | No | Central production test-route gate |
| 1176 | GET | `/api/experience/customization/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 1194 | PUT | `/api/experience/customization/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 1216 | GET | `/api/experience/resolve/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 1240 | POST | `/api/experience/command` | Yes | No | Context present; inspect service-level authority |
| 1269 | GET | `/api/experience/entities/:dbkId/:capabilityId` | Yes | Yes | Context + direct authority evidence |
| 1302 | POST | `/api/test/coherence` | No | No | Central production test-route gate |
| 1307 | GET | `/api/coherence/resolve/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 1335 | GET | `/api/coherence/spaces/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 1357 | POST | `/api/coherence/contribute` | Yes | No | Context present; inspect service-level authority |
| 1389 | POST | `/api/coherence/requests` | Yes | No | Context present; inspect service-level authority |
| 1421 | POST | `/api/coherence/requests/:requestId/approve` | Yes | No | Context present; inspect service-level authority |
| 1440 | POST | `/api/coherence/requests/:requestId/reject` | Yes | No | Context present; inspect service-level authority |
| 1459 | GET | `/api/coherence/display/:spaceId/:surfaceType` | Yes | Yes | Context + direct authority evidence |
| 1510 | POST | `/api/test/phase6` | No | No | Central production test-route gate |
| 1515 | POST | `/api/documents/upload` | Yes | No | Context present; inspect service-level authority |
| 1547 | GET | `/api/documents/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 1571 | GET | `/api/documents/:dbkId/:documentId` | Yes | No | Context present; inspect service-level authority |
| 1596 | POST | `/api/documents/:dbkId/:documentId/process` | Yes | No | Context present; inspect service-level authority |
| 1657 | DELETE | `/api/documents/:dbkId/:documentId` | Yes | No | Context present; inspect service-level authority |
| 1680 | GET | `/api/ai/proposals/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 1704 | POST | `/api/ai/proposals/:dbkId/:proposalId/approve` | Yes | No | Context present; inspect service-level authority |
| 1727 | POST | `/api/ai/proposals/:dbkId/:proposalId/reject` | Yes | No | Context present; inspect service-level authority |
| 1750 | GET | `/api/ai/conversation/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 1774 | POST | `/api/ai/conversation/:dbkId` | Yes | No | Context present; inspect service-level authority |
| 1830 | GET | `/manifest.webmanifest` | No | No | Public/read-only candidate — verify intended exposure |
| 1860 | GET | `*` | No | No | Public/read-only candidate — verify intended exposure |

## Important observations

1. **No blanket API authentication middleware is visible in the Express route setup.** Each handler must either construct a validated security context, use an explicitly reviewed router middleware, or be intentionally public.
2. **Reusable guards exist.** `attachSecurityContext`, `requireTenantScope`, `requireOwnerOrMaster` and `requireMasterOnly` are implemented in `src/kernel/security/routeGuards.ts`. Their presence alone does not prove route coverage.
3. **Test endpoints are centrally gated.** `app.use('/api/test', ...)` returns 404 in production unless `ENABLE_TEST_API=true`. Confirm the deployed production environment does not set that flag.
4. **Delegated routers need their own inventory.** `/api/subscriptions` and `/api/global-income` are mounted as routers; inspect their route-level middleware and service checks separately.
5. **Pub/Sub is registered through `pubSubConsumer.register(app)`.** Its HTTP endpoint is not visible as an `app.get/post` declaration in this file and must be added to the complete endpoint register after inspecting the consumer.
6. **Public candidates require explicit intent.** Health/readiness, blueprint catalog, capability catalog and manifest endpoints have no handler-level user context in the observed registration. Confirm response data is non-sensitive and public access is intentional.
7. **Client-supplied tenant/branch IDs remain untrusted.** For every route, verify the service compares those IDs to verified claims and durable DBK/branch ownership, rather than accepting request parameters as authority.

## Required next pass

For each authenticated route, trace:
- HTTP method/path and input source for tenantId/branchId;
- Firebase ID-token verification and principal claim source;
- direct route guard or service-level authority assertion;
- branch ownership and active-state check;
- required role/permission and capability entitlement;
- repository/collection touched and whether it uses Firebase Admin SDK;
- negative tests for anonymous, cross-tenant, wrong-branch, wrong-role and suspended-tenant requests.

For delegated routers and Pub/Sub, repeat the same inventory using their own route files. Then add route-level integration tests before production certification.

## Audit boundary

This pass did not inspect every handler body, delegated router, Pub/Sub callback, repository call chain, live Firebase rules deployment, Cloud Run IAM or production secrets. It did not modify source code or production infrastructure. Treat classifications as triage signals, not final security verdicts.
