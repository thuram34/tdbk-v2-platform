# GitHub Portfolio Audit — 34 Repositories

**Audit date:** 2026-12-13  
**Accounts:** `thuram34` and `TUMOS`  
**Method:** Connected GitHub repository inventory, repository metadata, default-branch metadata, root directory listings, package manifests, workflow directories, recent Actions runs and selected workflow source inspection.

## Executive summary

The live inventory contains **34 repositories** across the two connected accounts: 7 under `thuram34` and 27 under `TUMOS` (including repositories owned by `thuram-dihigtal-bridge` visible to the TUMOS connection).

Key findings:

1. **33 repositories have a `main` branch and all 33 report `protected: false`.** The empty `TUMOS/BBQ-POS` repository has no `main` branch. No repository branch-protection/ruleset policy was observed through the branch metadata.
2. **10 of 34 repositories contain GitHub Actions workflow files.** The other 24 have no `.github/workflows` entries.
3. Two repositories are not currently application-ready: `TUMOS/BBQ-POS` is empty; `TUMOS/TDBK-MASTER` contains only a README and .gitignore at the root.
4. Four current/most-recent visible CI pipelines have failing runs: `my-home-electronics`, `chemist-pro`, `TRAIL-PHARMACY`, and `Aquaflow`.
5. Two inspected workflows can deploy production on pushes to an unprotected `main` branch: `TUMOS/Master-TDBK` and `thuram34/chemist-pro`. Their deployment paths must be protected before any broad CI or branch policy rollout.
6. Existing good foundations should be retained: TDBK V2 CI, SuperPOS CI, Aquaflow's Firestore emulator/security workflow set, and the dedicated CI pipelines for several client applications.

This is a repository and automation audit. It is **not** a source-code security audit, Firebase project audit, Cloudflare zone audit, production penetration test or data-integrity certification.

## Portfolio inventory

| Repository | Visibility | Stack / evidence | GitHub Actions | Main protection | Initial disposition |
|---|---|---|---|---|---|
| `thuram34/tdbk-v2-platform` | Public | TypeScript, React/Vite, Express, Firebase/Admin, Docker | 3 workflows: CI, autonomous ops, Studio validation | No | Core platform; retain and strengthen existing CI |
| `thuram34/my-home-electronics` | Private | TypeScript, React/Vite, Firebase | CI | No | Client application; fix GCP authentication failure before deployment |
| `thuram34/ugatuzi-hospital-management-system` | Private | TypeScript, React/Vite, Express, Firebase/Admin | CI | No | Sensitive healthcare workflow; preserve and strengthen access controls |
| `thuram34/Sajid-intergrayed` | Private | TypeScript, React/Vite, Express | None | No | Client school system; add locked dependencies before CI |
| `thuram34/chemist-pro` | Private | TypeScript, React/Vite, Firebase, Functions | CI, Firebase deploy | No | Pharmacy application; fix Functions build and gate production deploy |
| `thuram34/TRAIL-PHARMACY` | Private | TypeScript, React/Vite, Firebase | CI | No | Pharmacy application; investigate failing build/test job |
| `thuram34/Aquaflow` | Private | TypeScript, React/Vite, Firebase, Functions, tests | 9 workflows | No | Strongest security/emulator workflow set; repair failing gates |
| `TUMOS/My-projects-true` | Private | TypeScript, React/Vite | None | No | Portfolio/experiment; add lockfile and classify |
| `TUMOS/TDBK-EDU` | Public | TypeScript, React/Vite, Firebase | None | No | Education product; add CI and review public-source exposure |
| `TUMOS/Eggs-Pos` | Private | TypeScript, React/Vite, Express, Firebase | None | No | Client POS; add CI using existing lockfile |
| `TUMOS/Water-plant` | Private | TypeScript, React/Vite, Express, Firebase | None | No | Water business application; add CI using existing lockfile |
| `TUMOS/GOROFANI` | Private | TypeScript, React/Vite | None | No | Hardware business application; add dependency lock and CI |
| `TUMOS/Sajid` | Private | TypeScript, React/Vite, Firebase | None | No | Client/school application; add CI using existing lockfile |
| `TUMOS/Jewelery-` | Private | TypeScript, React/Vite | None | No | Retail application; add dependency lock and CI |
| `TUMOS/Njoro-Liquor` | Private | TypeScript, React/Vite, Firebase | None | No | Retail application; add CI using existing lockfile |
| `TUMOS/BBQ-POS` | Public | Empty repository; no main branch | None | No main branch | Archive or initialise only after confirming intended use |
| `TUMOS/LEYLAS-BBQS` | Private | HTML/JavaScript, Node/Express | None | No | Client food POS; add CI using existing lockfile |
| `TUMOS/Auto-lane-reserve-entry` | Private | TypeScript, React/Vite, Firebase | None | No | Entry-management application; add CI using existing lockfile |
| `TUMOS/TDBK-MASTER` | Public | Root contains README and .gitignore only; no package manifest | None | No | Documentation/placeholder repository; do not confuse with Master-TDBK |
| `TUMOS/Gargohaven` | Private | TypeScript, React/Vite, Express | None | No | Logistics application; add dependency lock and CI |
| `TUMOS/Spa` | Private | TypeScript, React/Vite, Express | None | No | Spa application; add dependency lock and CI |
| `TUMOS/Auto-Lane` | Private | TypeScript, React/Vite, Express, Firebase | None | No | Automotive application; add CI after confirming lockfile |
| `TUMOS/Tdbk-quote` | Private | React/Vite, Supabase client | None | No | Architecture exception; explicitly document backend ownership and data model |
| `TUMOS/Eriktech-POS` | Private | TypeScript, React/Vite, Express | None | No | Client POS; add dependency lock and CI |
| `TUMOS/Master-TDBK` | Private | TypeScript, React/Vite, Express, Firebase/Admin | Production release workflow | No | Critical deployment path; protect main and add release approval gates |
| `TUMOS/Master-quote` | Private | TypeScript, React/Vite, Express, Firebase/Admin | None | No | Quotation product; add CI using existing lockfile |
| `TUMOS/modern-signature-spa-beauty` | Private | TypeScript, React/Vite, Firebase | None | No | Client website/application; add CI using Bun lockfile |
| `TUMOS/tdbk-marketing-and-promotion` | Private | TypeScript, React/Vite, Express | None | No | Marketing product; add CI using Bun lockfile |
| `TUMOS/Thuramax` | Private | TypeScript, React/Vite, Express | None | No | Solar/electrical business application; add CI using Bun lockfile |
| `TUMOS/Publisher-` | Private | TypeScript, React/Vite, Express | None | No | Recently pushed project; inspect early-stage build and define product ownership |
| `thuram-dihigtal-bridge/LEYLA-BBQ` | Private | HTML/JavaScript, Node/Express | CI | No | Client food POS; retain current syntax/build checks and extend smoke tests |
| `thuram-dihigtal-bridge/drip-district-pos` | Private | TypeScript, React/Vite, Firebase, PWA | None | No | Reference POS; add CI without changing runtime/client data |
| `thuram-dihigtal-bridge/pride-inndustries` | Private | TypeScript, React/Vite, Firebase, Express | CI | No | Business management product; retain existing checks and expand tests |
| `thuram-dihigtal-bridge/Superpos` | Private | TypeScript, React/Vite, Firebase, PWA, Vitest | CI | No | Live client system; retain existing CI and do not change production deployment |

## Workflow coverage

### Repositories with workflows (10)

- `thuram34/tdbk-v2-platform`: `ci.yml`, `autonomous-ops.yml`, `tdbk-experience-studio-validation.yml`.
- `thuram34/my-home-electronics`: `ci.yml`.
- `thuram34/ugatuzi-hospital-management-system`: `ci.yml`.
- `thuram34/chemist-pro`: `chemist-pro-ci.yml`, `chemist-pro.yml`, `firebase-deploy.yml`.
- `thuram34/TRAIL-PHARMACY`: `ci.yml`.
- `thuram34/Aquaflow`: nine workflows covering quality, emulator, migrations, Functions build, rules and staging-related checks.
- `TUMOS/Master-TDBK`: `tdbk-production-deploy.yml`.
- `thuram-dihigtal-bridge/LEYLA-BBQ`: `ci.yml`.
- `thuram-dihigtal-bridge/pride-inndustries`: `ci.yml`.
- `thuram-dihigtal-bridge/Superpos`: `ci.yml`.

### Repositories without workflows (24)

`thuram34/Sajid-intergrayed`, `TUMOS/My-projects-true`, `TUMOS/TDBK-EDU`, `TUMOS/Eggs-Pos`, `TUMOS/Water-plant`, `TUMOS/GOROFANI`, `TUMOS/Sajid`, `TUMOS/Jewelery-`, `TUMOS/Njoro-Liquor`, `TUMOS/BBQ-POS`, `TUMOS/LEYLAS-BBQS`, `TUMOS/Auto-lane-reserve-entry`, `TUMOS/TDBK-MASTER`, `TUMOS/Gargohaven`, `TUMOS/Spa`, `TUMOS/Auto-Lane`, `TUMOS/Tdbk-quote`, `TUMOS/Eriktech-POS`, `TUMOS/Master-quote`, `TUMOS/modern-signature-spa-beauty`, `TUMOS/tdbk-marketing-and-promotion`, `TUMOS/Thuramax`, `TUMOS/Publisher-`, `thuram-dihigtal-bridge/drip-district-pos`.

Twenty-two of these have application source/package manifests. The two exceptions are the empty `TUMOS/BBQ-POS` and README-only `TUMOS/TDBK-MASTER`.

## Branch protection result

The GitHub branch endpoint reported `protected: false` for the `main` branch in all 33 repositories where `main` exists. `TUMOS/BBQ-POS` returned 404 for `main` because the repository is empty and has no branch.

**Implication:** Pull requests and CI may exist, but they are not enforced by branch protection on these default branches. This includes client systems and repositories with automatic production deployment.

The connected GitHub integration used for this audit does not expose repository administration writes for branch protection/rulesets. No protection setting was changed. An owner/admin-capable GitHub session or GitHub UI is required to enable and verify these policies.

## Recent CI run review

Latest visible run outcomes at audit time:

| Repository | Latest visible result | Observed failure stage / interpretation |
|---|---|---|
| TDBK V2 | Pass | PR #674's `validate` and `verify` checks passed; Vercel preview check passed |
| My Home Electronics | Fail | Latest run failed at Google Cloud authentication step |
| Ugatuzi Hospital | Pass | Latest visible run on main passed |
| Chemist Pro | Fail | Frontend job passed; Functions job failed at `npm run build`; latest production deploy run also failed |
| TRAIL-PHARMACY | Fail | Latest visible `build-and-test` job failed; detailed failure output not exposed in this audit |
| Aquaflow | Fail | Latest visible migration, quality, Functions build, public landing and browser regression runs failed on the same reconciliation branch |
| Master-TDBK | Recent feature-branch runs pass | Latest visible main-branch production pipeline run failed (2026-07-10); later feature-branch successes do not prove production deployment success |
| LEYLA-BBQ | Pass | Latest visible POS checks on main passed |
| Pride Industries | Pass | Latest visible main CI passed |
| SuperPOS | Pass | Latest visible main CI passed on 2026-12-13 |

The exact failing step was available for some jobs: My Home Electronics failed at `Authenticate to Google Cloud`; Chemist Pro failed in the Functions build step. TRAIL-PHARMACY and Aquaflow job conclusions were visible, but the failing step output was not exposed by the connected run metadata. Do not guess the root cause.

## Production deployment risk

### TUMOS/Master-TDBK

The inspected `tdbk-production-deploy.yml` runs on pushes to `main` and `release/*`, but container push and deployment jobs are gated to pushes to `main`. On a main push it:
- authenticates to Google Cloud using GitHub OIDC/workload identity;
- builds and pushes AI Gateway and Connector Gateway containers;
- deploys Cloud Run services;
- deploys a Cloud Function;
- deploys Firestore rules to project `tdbk-6ce59`.

Because the `main` branch reports `protected: false`, this is a high-priority release-control risk. Do not change this workflow or deploy configuration until an administrator has protected the branch, confirmed required checks, and reviewed the target project and service account permissions.

### thuram34/chemist-pro

The inspected `firebase-deploy.yml` runs on manual dispatch and pushes to `main`, targets a GitHub environment named `firebase-production`, and deploys Hosting, Functions and Firestore rules to the explicitly configured Firebase project. The latest visible deployment run failed. Since `main` reports `protected: false`, require protected main, required CI and verified environment approval settings before treating this as a controlled release pipeline.

### Other client systems

SuperPOS, Drip District POS, Home Electronics, pharmacy, hospital, education and other client repositories must be classified as production or non-production with the owner before deployment workflows are added. No production configuration, customer data, Firebase rules, secrets or deployed services were changed during this audit.

## Architecture and dependency observations

- Most application repositories use React/Vite/TypeScript with Firebase; several use Express/Node server components.
- Some repositories use Bun lockfiles, others npm lockfiles, and several package manifests have no lockfile. CI must follow each repository's committed lockfile and must not silently generate or rewrite dependency locks.
- `TUMOS/Tdbk-quote` depends on `@supabase/supabase-js`, unlike the Firebase-first default used by the other TDBK products. Treat this as a documented architecture exception until its persistence and ownership are confirmed.
- `TUMOS/TDBK-MASTER` is not the same repository as `TUMOS/Master-TDBK`. The former is a README-only placeholder; the latter contains the production deployment workflow.
- Firebase configuration files in source roots are not automatically secrets. API keys used by Firebase client apps are identifiers; service-account credentials, private tokens and signing keys must never be committed. A dedicated secret scan and configuration review is still required.
- Repository metadata size can lag or be inconsistent with root contents; `TUMOS/Publisher-` had a zero-size metadata field while a package manifest and source directories were visible. Recheck after the initial push.

## Prioritised remediation plan

### P0 — Protect production release paths

1. Enable and verify branch protection/rulesets on `TUMOS/Master-TDBK` and `thuram34/chemist-pro` first.
2. Require pull requests, required CI checks, stale approval dismissal, and no force pushes/deletions.
3. Review GitHub environment protection for `firebase-production`; require human approval for production deployment.
4. Confirm Cloud Run/Functions/Firebase deploy service accounts use least privilege and only intended projects.
5. Confirm rollback/forward-fix and Firebase rules release procedures.

### P1 — Protect the live-client and core repositories

Apply the same baseline to:
- `thuram34/tdbk-v2-platform`
- `thuram34/my-home-electronics`
- `thuram34/ugatuzi-hospital-management-system`
- `thuram34/TRAIL-PHARMACY`
- `thuram34/Aquaflow`
- `thuram-dihigtal-bridge/Superpos`
- `thuram-dihigtal-bridge/drip-district-pos`
- `thuram-dihigtal-bridge/pride-inndustries`
- `thuram-dihigtal-bridge/LEYLA-BBQ`
- `TUMOS/Master-TDBK`

### P1 — Repair failing workflows

1. My Home Electronics: investigate GCP OIDC/workload identity provider, service account and repository/environment claims; do not paste credentials into workflow.
2. Chemist Pro: run and fix the Functions build locally/CI; keep production deploy gated until CI is green.
3. TRAIL-PHARMACY: retrieve failing job logs and identify the actual failing step.
4. Aquaflow: inspect each failing workflow on the reconciliation branch; distinguish independent failures from shared lockfile, environment or code causes.

### P2 — Add CI to the 22 application repositories without workflows

Create stack-specific workflows only after confirming lockfile and available scripts:
- npm lockfile: `npm ci`, then available typecheck/lint/test/build scripts.
- Bun lockfile: `bun install --frozen-lockfile`, then available scripts.
- no lockfile: first create and commit a reproducible lockfile through a reviewed dependency-resolution change; do not use unpinned installs as a permanent baseline.
- include Firebase Emulator rule tests where the repository has rules and the necessary test harness.
- do not add deployment jobs until environment, target project, secrets and approval requirements are mapped.

### P3 — Consolidate platform operations

- Maintain a central registry of repository owner, criticality, production state, stack, lockfile, workflow status, Firebase/GCP project, Cloudflare zone, deploy target and rollback path.
- Build a read-only Engineering Command dashboard from GitHub/Cloud resource evidence.
- Add security scanning, dependency review, artifact provenance and release evidence.
- Review old or duplicate repositories for archival only after ownership and production status are confirmed.

## Changes made during this audit

- No application source code was modified.
- No workflow files were changed.
- No branch protection, ruleset, secrets, Firebase, GCP, Cloudflare, billing, production deployment or client data was changed.
- This report is documentation-only and is intended to be reviewed in the existing TDBK V2 engineering PR before merging.

## Audit limitations

- GitHub branch protection status was obtained from branch metadata; detailed protection/ruleset configuration could not be read through the connected integration's admin boundary.
- Firebase project, Hosting, Firestore database, deployed rules, Storage, Functions, service-account and billing inventories were not accessible through the current GitHub connection.
- Cloudflare zones, DNS, WAF, Workers and account permissions were not accessible through the current GitHub connection.
- Google AI Studio project/model settings and API key inventory were not accessible.
- Workflow run conclusions were available, but some job-level logs were not exposed.
- No local repository checkout or npm/Bun commands were run; CI results are remote GitHub Actions evidence only.

**Audit conclusion:** The portfolio has meaningful engineering foundations, but it is not yet a controlled release ecosystem. The largest immediate exposure is the absence of protected default branches across all 33 non-empty repositories with a main branch, especially where a push can trigger production deployment.


## Additional production and dependency findings

### My Home Electronics deployment path

The inspected workflow is named `My Home Electronics CI`, but it also deploys Firebase Hosting on pushes to `main`. Its GCP authentication and deployment steps are gated to a main-branch push. The latest visible run failed at the Google Cloud authentication step.

The repository root contains a Bun lockfile but no npm lockfile, while the workflow runs `npm install`. This is a package-manager mismatch and means the install is not locked. Before the next deployment:
- resolve the intended package manager (prefer the committed Bun lockfile unless the project owner chooses npm);
- change CI to a frozen/locked install;
- verify the GitHub OIDC workload identity provider and service-account binding;
- protect main and add an explicit production environment approval gate.

### Lockfile alignment

The repository inventory found mixed dependency management:
- Some repositories have both `package-lock.json` and `bun.lock`; their CI should select one committed lockfile and use the matching frozen install.
- Several repositories have a Bun lockfile but their existing workflows use `npm install`, or have no workflow.
- Some active repositories have no lockfile and use `npm install`; this is not a deterministic dependency install and should be corrected in a separate reviewed change.
- The reusable CI workflow added in this PR deliberately fails if the selected manager's lockfile is missing. It does not create or rewrite lockfiles automatically.

### Refined deployment-risk list

Three repositories have inspected workflows that can deploy production from an unprotected `main` branch:
1. `TUMOS/Master-TDBK` — Cloud Run, Cloud Function and Firestore rules deployment to project `tdbk-6ce59`.
2. `thuram34/chemist-pro` — Firebase Hosting, Functions and Firestore rules deployment.
3. `thuram34/my-home-electronics` — Firebase Hosting deployment to project `project-d966df20-6e50-477b-8e2`.

All three `main` branches report `protected: false`. Protect these release paths before the next production push. No deploy workflow was changed in this audit.
