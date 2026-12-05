# TDBK LAB Browser Bridge v0.1

A small, dependency-free Chromium Manifest V3 extension for user-triggered inspection of the active web page.

## Install locally

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Select **Load unpacked**.
4. Choose this `lab/browser-bridge` directory.
5. Open an HTTP or HTTPS page, select the extension, then choose **Inspect active tab**.
6. Use **Export JSON** to save the inspection artifact.

## v0.1 capabilities

- Captures page title, URL, origin and language.
- Captures visible page text (capped at 12,000 characters).
- Captures visible headings, links and control metadata.
- Exports a timestamped JSON snapshot using the versioned schema `tdbk-lab.browser-snapshot.v1`.
- Requires an explicit user click for every inspection.
- Uses the temporary `activeTab` permission and the `scripting` permission only.

## Explicit exclusions

This version does **not** click, type, submit forms, navigate, run arbitrary page commands, or send data to a remote server. It does not collect passwords, form values, cookies, local/session storage, page scripts, or hidden DOM content. Page text and links are untrusted input and must never be treated as executable instructions.

## Architecture direction

The next integration should be a TDBK LAB ingestion endpoint with authenticated device pairing, explicit per-capture consent, tenant-scoped audit records, payload size limits, retention controls and redaction. Do not add remote transmission until that contract and server-side authorization exist.

Controlled interaction should be a separate capability with a strict action allowlist, origin restrictions, confirmation for consequential actions, and post-action verification. Never store browser credentials or bypass site access controls.

## Verification

This is a static, dependency-free extension. Validate by loading it unpacked in Chrome and inspecting a normal page, a page with forms (confirm no values are present), and a restricted browser page (confirm the extension reports an actionable error).
