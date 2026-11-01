# Guild Burapa UI

Latest release preparation (2026-10-28, not deployed): [tested revisions, 86 UI tests / real Emulator results, deploy order and rollback](firebase/release-checkpoint.md).

Angular frontend for Guild Burapa. This repository contains the application, frontend tests, public Firebase Web configuration and Firebase Hosting configuration.

- UI: https://github.com/NaphatTor/guild-burapa-UI
- API: https://github.com/NaphatTor/guild-burapa-API
- Authoritative implementation plan: [database-api-plan.md](database-api-plan.md)
- API contract: [ADMIN_API.md](https://github.com/NaphatTor/guild-burapa-API/blob/main/ADMIN_API.md)
- Detailed local setup and validation: [firebase/README.md](firebase/README.md)

## Run and verify

Use Node 24.22.1 and npm 11.19.1. Run from this repository root:

```powershell
npm ci
npm test
npm run build
npm start
```

Angular serves http://127.0.0.1:4201 and calls http://localhost:8082/api/v1. Start the backend and Auth/Firestore emulators from the API repository as described in its README. This UI repo has no Auth/Firestore emulator configuration; do not start a second Emulator Suite here. Hosting Emulator is not used in this workflow.

Member Seeds, Guild Overview and Admin use Spring APIs with Firebase Bearer tokens. The legacy localStorage service/data are preserved for reviewed export/import and are not used as the current screens' database. ADMIN-only account/member management is at `/admin`.

`npm test` runs 71 tests, including 14 Angular TestBed DOM regressions for asynchronous rendering, debounce search, exact normalized flower creation and Admin responses. The DOM suite uses network-free test doubles; the separate emulator smoke is `node tests/auth-emulator.mjs` after the API-owned Auth Emulator is running.

End-to-end tests live in `e2e/` (Playwright, 116 tests against the local stack only). With the API, its emulators and `npm start` running, run `npm run e2e:install` once, then `npm run e2e` for the whole suite or `npm run e2e -- specs/20-` for one group. An empty emulator is seeded automatically; see `e2e/README.md`.

## Firebase ownership and deployment status

Firebase Hosting configuration belongs here. Firestore rules, indexes, and the only Auth/Firestore Emulator Suite configuration belong in the API repository. Both `.firebaserc` files select only `burapa-ed6dd`.

Production builds disable emulators. The production API URL is `https://guild-burapa-api.onrender.com/api/v1` (Render Free). See [deployment evidence and pending acceptance](firebase/deployment.md). No deployment is authorized by these setup commands. Starter-only Emulator migration and rerun are verified; the owner confirmed starter-only data and no browser export is needed. Two-device/redeploy persistence, backup/restore, and rollback remain pending in the main plan.

Do not commit credentials, real tokens/passwords, emulator exports, dependencies, build outputs, or cache. `docs/database-api-plan.md` is an obsolete plan and is excluded.

## Legacy migration

See [migration/README.md](migration/README.md) for the browser export helper, offline validation, Emulator-only apply/rerun, member mapping and first-ADMIN procedure. The owner confirmed the existing data is starter only; no real browser export is needed or has been read. Keep exports/mappings/reports in ignored migration-private/. Run npm run test:migration for the five export tests. Starter-only verification found 13 members, 65 flowers and 79 seed links; the second Emulator import created/updated zero records.

## Backend cold start

Login and initial guarded navigation show connection progress. Network/timeout failures preserve the signed-in UID and offer manual retry; they do not become incorrect-password messages. Only backend GET/HEAD retry automatically for network/timeout/502/503/504 failures: at most two retries, 30 seconds per attempt and delays of 1 then 2 seconds. All writes, including account creation, reset password and seed saves, retain a 25-second timeout (longer than the API's 20-second seed-save transaction wait, changed from 10 seconds in commit 06f0a79) and are never automatically retried. Backend now targets Java 25 LTS; container build/start passed on Render Free; sustained RAM/load acceptance remains pending in the API repo. Firebase Hosting remains Spark; the production API URL now points to the deployed Render Free Backend.

## Experimental release verified (2026-10-28)

Open https://burapa-ed6dd.web.app. Backend: https://guild-burapa-api.onrender.com. Firebase remains Spark and Render remains Free; this work added no card or billing upgrade. Production starter import and a zero-change rerun passed (13 members, including 3 active / 10 inactive; 65 flowers; 79 seed links). The first ADMIN is provisioned. Browser login/session/logout, Member Seeds save/read-back, Overview/search, Admin read access and signed-out guard passed. The paused test's temporary seed change was restored. See [deployment evidence and pending acceptance](firebase/deployment.md).

## Retry navigation follow-up (published 2026-10-28)

An explicit profile retry from access-denied now returns automatically to a safe inventory destination after success. An authenticated MEMBER denied the Admin route is not redirected automatically on page creation; failed attempts clear the pending return. Four RouterTestingHarness DOM regressions cover success, real guard rejection, failed retry followed by token refresh, and external return URL rejection. The owner published source commit `1078e81` to Hosting after separate approval. HTTPS serves `main-CPY4AXGN.js`; the live login chunk `chunk-DUafBY0M.js` matches the tested build byte-for-byte. A signed-out /admin browser visit redirects to login. Live MEMBER cold-start/manual-retry acceptance subsequently passed from access-denied; see the current acceptance evidence below.

## Live MEMBER acceptance and recovery

After the initial read-only inspection, the owner explicitly approved a separate synthetic member and temporary MEMBER account. Live login/reload/logout, self save/readback, cross-member/Admin denial, Overview/search and natural cold-start retry all passed. The synthetic account/member/seed data were deleted and all 160 pre-existing Firestore documents plus the original Auth UID set were verified unchanged. The [migration/recovery guide](migration/README.md#live-member-acceptance-and-recovery-2026-10-28) links the API's scoped backup, cleanup, Emulator restore rehearsal and independent code rollback procedures. Full production restoration and release rollback remain pending.

## Guild performance (2026-10-29; not deployed)

- Seeds page: a read-only strip for the selected member (latest recorded round, pass/fail against the threshold, six newest rounds, every round on demand, latest cumulative donation with dated history). It loads separately, so its failure never blocks seeds.
- Overview page: a "ดอกไม้ | สมาชิก" switch. The members view lists active members only, with search, filters, sorting, all rounds on demand and a detail panel (bottom sheet below 1100 px). ADMIN tools: create rounds, record scores, update cumulative donations, change the pass threshold.
- No new navigation item and no new dependency. API contract and import: see the API repo `docs/performance.md`.
