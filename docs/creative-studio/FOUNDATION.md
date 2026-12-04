# TDBK Creative Studio — Engineering Foundation

## 1. Purpose

TDBK Creative Studio is an owned production workspace for research-led music, audio, video, documentary and media projects. Its first production is **KENYA IN ONE BEAT**, beginning with the **PWANI INASEMA** pilot.

This is distinct from the existing **TDBK Experience Studio**. Experience Studio configures tenant business workspaces (menus, questionnaires and workflows). Creative Studio manages media-production projects and must not replace or rename Experience Studio.

## 2. Engineering principles

- Build reusable production capabilities, not a one-off video page.
- Prefer open-source and locally executable tools; do not make paid AI subscriptions a runtime dependency.
- Integrate mature media engines instead of implementing codecs or a nonlinear editor from scratch.
- Keep the control plane lightweight; perform media-heavy processing on a workstation or explicitly provisioned worker.
- Preserve original assets, source references, licences, attribution and edit history.
- Never present generated or illustrative media as documentary evidence.
- Distinguish verified, ongoing, proposed and unverified project claims.
- No synthetic impersonation or fabricated speech by public figures.
- Test each capability and report actual limitations; never label a mockup as a working editor.

## 3. Placement in TDBK

Creative Studio is a modular capability in the existing `thuram34/tdbk-v2-platform` repository. It reuses the platform's existing identity, authorization, audit, persistence and storage boundaries where appropriate. It does not create a parallel identity system or a second tenant model.

Suggested module boundary (final paths must be reconciled with the existing code before implementation):

- `src/creativeStudio/domain` — project, scene, track, asset and deliverable contracts.
- `src/creativeStudio/services` — project lifecycle, asset registration, validation and job orchestration.
- `src/creativeStudio/adapters` — storage and renderer adapters.
- `src/creativeStudio/tests` — domain, authorization and workflow tests.
- `src/components/creativeStudio` — user interface.
- `docs/creative-studio/` — architecture, runbooks and production standards.

## 4. Hybrid execution architecture

### Control plane

The existing TDBK web application provides project navigation, metadata, user access, scene planning, asset cataloguing, job status and deliverable records. Existing platform authentication and authorization are reused.

### Local production worker

A workstation-side worker executes approved jobs and reports status. It should use a narrow, authenticated job contract and a local working directory. The first implementation can be a command-line worker; a desktop tray application is not an MVP requirement.

Initial integrations:
- FFmpeg / ffprobe: media inspection, transcoding, audio extraction, muxing and export.
- Blender: optional 3D and motion-graphics rendering.
- Kdenlive: human-operated timeline editing.
- Audacity or Ardour: audio recording and editing.

The application orchestrates these tools; it does not attempt to replace them.

### Storage

Start with explicit local project folders and metadata records. Add existing TDBK object storage only after confirming the platform's current storage adapter, access rules, quotas and cost. Large binary media must not be stored as Firestore document fields.

## 5. MVP scope

The first usable release is a **production organiser and render-preparation pipeline**, not a full nonlinear video editor and not a promise of local AI video generation.

MVP functions:
1. Create and edit a production project.
2. Add ordered scenes with title, narration/lyric cue, duration target, location, evidence status and notes.
3. Register media assets with file path or storage reference, media type, source URL, creator, rights/licence, attribution and documentary/illustrative classification.
4. Attach assets to scenes and record why each asset supports the scene.
5. Add audio tracks and cue points.
6. Validate missing assets, missing rights information, unsupported media and unresolved factual claims.
7. Generate a render manifest and FFmpeg command plan.
8. Run a local render job and capture exit code, logs, output metadata and checksum.
9. Export a review copy and a production report.

Out of scope for MVP:
- Rebuilding a professional nonlinear editor.
- Cloud GPU infrastructure or paid generative-video subscriptions.
- Automatic voice cloning or impersonation.
- Automatic publication to social platforms.
- Claims that a render or AI model works before local tests demonstrate it.

## 6. Initial domain model

- `CreativeProject`: id, owner/scope, title, format, status, language, aspect ratio, frame rate, createdAt, updatedAt.
- `Scene`: id, projectId, order, title, durationTargetMs, narrationOrLyric, location, factualClaimStatus, notes.
- `MediaAsset`: id, projectId, kind, locator, mimeType, durationMs, sourceUrl, creator, licence, attribution, evidenceClass, checksum, metadata.
- `SceneAssetLink`: sceneId, assetId, purpose, inPointMs, outPointMs, order.
- `AudioTrack`: id, projectId, assetId, trackType, gainDb, startMs, mute.
- `RenderJob`: id, projectId, manifestVersion, status, commandProfile, startedAt, completedAt, exitCode, logLocator, outputLocator, checksum.
- `Deliverable`: id, projectId, renderJobId, format, resolution, durationMs, checksum, reviewStatus.

All persisted records must follow the existing TDBK ownership and authorization conventions. The exact database path and tenant scope must be selected only after inspecting existing persistence services and security rules.

## 7. Documentary integrity and rights

Every factual scene should record its claim status and evidence source. Every media asset should record provenance and rights status. A render-preflight check must flag:
- missing source or creator information;
- unknown or incompatible usage rights;
- illustrative media used where documentary evidence is required;
- unresolved or outdated factual claims;
- scenes with no supporting asset.

AI-generated visuals may be used as clearly labelled illustrations, not as evidence of a real project or event.

## 8. Delivery sequence

### Phase 0 — Repository and integration audit
Inspect current routing, authentication, authorization, persistence, storage, test conventions, CI and deployment. Do not duplicate existing platform services.

### Phase 1 — Domain foundation
Implement typed contracts, validation and unit tests for projects, scenes, assets and evidence metadata.

### Phase 2 — Production workspace
Implement project list, project detail, scene board, asset register and audio cue list. Persist through existing platform adapters.

### Phase 3 — Render preparation
Generate deterministic render manifests and validate them with fixtures. Add an FFmpeg adapter with dry-run mode and tests.

### Phase 4 — Local worker
Implement a local worker protocol, job lifecycle, logs, cancellation and output verification. Test on the available workstation.

### Phase 5 — First production
Build the 30–45 second Mombasa proof-of-work, then expand into the full Pwani pilot.

## 9. Acceptance criteria

The MVP is not complete until:
- project and scene data persist across reloads;
- access checks are enforced server-side;
- assets retain provenance and rights metadata;
- scene-to-asset links are durable;
- preflight identifies missing evidence and rights;
- render manifest generation is deterministic;
- FFmpeg dry-run and a real local test render pass;
- output duration, codec, resolution and checksum are verified;
- automated tests, typecheck, lint and build pass in the actual repository environment.

## 10. Current status

This document establishes the engineering direction only. It does not claim that the Creative Studio UI, persistence, worker or renderer has been implemented. The existing TDBK Experience Studio remains a separate, existing business-workspace configuration feature.
