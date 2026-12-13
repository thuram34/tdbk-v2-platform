# Runtime finding: Firebase client configuration

Date observed: 2026-12-05 (Africa/Nairobi)

## Evidence

- The connected browser inspection of https://tdbk-v2-platform.vercel.app/ displayed the login screen's **Configuration Required** warning: "Authentication is not configured in this environment."
- In `src/client/firebase.ts`, `isFirebaseConfigured` is true only when both `VITE_FIREBASE_API_KEY` and `VITE_FIREBASE_PROJECT_ID` are non-empty strings and are not the literal string `undefined`.
- Firebase initialization is skipped when that guard is false. `AuthContext` then exposes no Firebase Auth instance and sign-in/sign-up/reset-password return a configuration error.
- `.env.example` documents the expected Vite Firebase variables: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, and `VITE_FIREBASE_APP_ID`.

## Diagnosis

The deployed frontend build is not receiving a valid Firebase client configuration. The browser evidence and source guard establish this configuration failure. They do **not** establish which individual Vercel variable is absent, whether the affected deployment target is Production or Preview, or whether the values point to the intended Firebase project.

## Required verification

1. Inspect Vercel project environment-variable **names and target scopes only**; never expose or copy secret values into logs or mission evidence.
2. Confirm the six public Firebase client variables are present for the affected deployment target and correspond to the intended Firebase project.
3. Trigger a fresh deployment after any approved environment correction; Vite variables are embedded at build time.
4. Verify the deployed app initializes Firebase and that sign-in works with an authorized test account.
5. Confirm Firebase Authentication authorized domains include the deployed host.

## Status

BLOCKED pending authorized Vercel environment inspection/correction and an authenticated runtime test. No environment variables have been changed and no production deployment has been initiated.
