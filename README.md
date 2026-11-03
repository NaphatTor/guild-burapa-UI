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

`npm test` runs 109 tests, including 32 Angular TestBed DOM tests for asynchronous rendering, debounce search, exact normalized flower creation and Admin responses. The DOM suite uses network-free test doubles; the separate emulator smoke is `node tests/auth-emulator.mjs` after the API-owned Auth Emulator is running.

End-to-end tests live in `e2e/` (Playwright, 184 tests against the local stack only). With the API, its emulators and `npm start` running, run `npm run e2e:install` once, then `npm run e2e` for the whole suite or `npm run e2e -- specs/20-` for one group. An empty emulator is seeded automatically; see `e2e/README.md`.

## Firebase ownership and deployment status

Firebase Hosting configuration belongs here. Firestore rules, indexes, and the only Auth/Firestore Emulator Suite configuration belong in the API repository. Both `.firebaserc` files select only `burapa-ed6dd`.

Production builds disable emulators. The production API URL is `https://guild-burapa-api.onrender.com/api/v1` (Render Free). See [deployment evidence and pending acceptance](firebase/deployment.md). No deployment is authorized by these setup commands. Starter-only Emulator migration and rerun are verified; the owner confirmed starter-only data and no browser export is needed. Two-device/redeploy persistence, backup/restore, and rollback remain pending in the main plan.

Do not commit credentials, real tokens/passwords, emulator exports, dependencies, build outputs, or cache. `docs/database-api-plan.md` is an obsolete plan and is excluded.

## Deploy runbook (for Claude Code)

Deploy only when the owner says "deploy" in chat for this specific release. Commit and push approval is not deploy approval. Stay on Firebase Spark and Render Free: stop if either asks for a card or a paid plan. History, evidence and rollback records: [firebase/deployment.md](firebase/deployment.md) and [firebase/release-checkpoint.md](firebase/release-checkpoint.md).

### Targets (not secret)

| Part | Where | Identifier |
| --- | --- | --- |
| UI | Firebase Hosting, project `burapa-ed6dd` | https://burapa-ed6dd.web.app, publishes `dist/guild-seed-finder/browser` |
| API | Render Free, Singapore, auto-deploy Off | service `srv-dbgju0m7bikc73ad25cg`, https://guild-burapa-api.onrender.com, repo `NaphatTor/guild-burapa-API` branch `main` |

The last UI deploy came from branch `feat/night-garden-ui`, not `main`. Before deploying, ask the owner which UI commit to ship.

### Secrets: the env file

Real values live in `C:\tools\guild-burapa\deploy.env`, outside every Git checkout. The names-only template is [firebase/deploy.env.example](firebase/deploy.env.example). The owner fills the secret lines.

| Variable | Secret | Use |
| --- | --- | --- |
| `FIREBASE_PROJECT`, `RENDER_SERVICE_ID`, `API_BASE_URL`, `HOSTING_URL` | no | identifiers used by the deploy script |
| `GOOGLE_APPLICATION_CREDENTIALS` | yes | path to the JSON key of a dedicated deployer service account with only the Firebase Hosting Admin role (not the Render runtime key) |
| `RENDER_API_KEY` | yes | starts the Render deploy through the Render API |

Rules for Claude Code:

1. Never read, print, copy or search the file `deploy.env`, and never print an environment variable that holds a secret (`$env:RENDER_API_KEY`, `Get-ChildItem Env:`, `printenv`). Never put a value on a command line, in chat, in a log, in a commit or in this README.
2. Load it only with `. C:\tools\guild-burapa\load-deploy-env.ps1`. It prints each name with SET or EMPTY, never the value.
3. If a name is EMPTY, stop and ask the owner to fill it. Do not look for the secret elsewhere, do not create accounts or keys, do not widen the Render runtime service account.
4. Production account passwords (`admin`, members) are never in the file. The owner types them in the browser; Claude Code does not sign in to production.
5. Load the deploy env only in a fresh process (`powershell -NoProfile`). A shell that holds `GOOGLE_APPLICATION_CREDENTIALS` must not be used to start the local API, emulators or E2E.

### One command

```powershell
# dry run: checks everything, changes nothing
powershell -NoProfile -File scripts\deploy.ps1 -ApiCommit <40-char API sha on origin/main>
# publish, after the owner says deploy
powershell -NoProfile -File scripts\deploy.ps1 -ApiCommit <40-char API sha on origin/main> -Execute
```

Use `-SkipApi` or `-SkipUi` to deploy one side only. The script stops with a plain `STOP:` message at the first failed gate:

1. env names present (EMPTY secrets stop it), no emulator variables, UI working tree clean, UI commit pushed to origin, API commit on `origin/main`;
2. `npm test` and `npm run build` pass, and the production bundle has `guild-burapa-api.onrender.com` and none of `127.0.0.1`, `:8082`, `:9098`;
3. with `-Execute`, backend first: Render API `POST /v1/services/{id}/deploys` with the `commitId`, then polls the deploy until `live` (up to 10 minutes) and until `/api/v1/health/ready` is 200 (a cold Free instance needs about 100 seconds; the first readiness answer can be 503) and unauthenticated `/api/v1/auth/me` is 401;
4. then `firebase deploy --only hosting --project burapa-ed6dd`, then compares the live `main-*.js` name and SHA-256 with the local build.

If a step fails, read the message once and report to the owner. Do not retry in a loop. Probes cannot show which API revision runs: confirm the commit on the Render Events page.

### After deploy

1. Add an entry to `firebase/deployment.md`: date, UI and API commits, main bundle before and after, the previous Hosting release (Firebase Console, Hosting, release history) and the previous Render deploy for rollback.
2. Public smoke only: `/api/v1/health` and `/health/ready` 200, protected routes 401 without a token, signed-out `/admin` redirects to login in a browser. No signed-in check and no production write by Claude Code; the owner signs in. A production write needs approved exact targets and a private backup first ([recovery guide](https://github.com/NaphatTor/guild-burapa-API/blob/main/docs/backup-restore-rollback.md)).
3. Rollback: Hosting in the Firebase Console (previous release, Rollback); API in the Render dashboard (Deploys, previous successful deploy, Rollback). Rollback does not undo data written meanwhile.

### Not yet verified

The `-Execute` path has not been run against the real Render and Firebase services. Only the dry run was run, with placeholder values. The Render deploy status names (`live` as success) and the deployer service account role are unconfirmed; the Render API reference does not list the status values. At the first real run, watch the output and correct this README and `scripts/deploy.ps1` if they differ.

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
# Google sign-in

Google sign-in, existing-account linking, and registration pending ADMIN approval are described in [docs/google-sign-in.md](docs/google-sign-in.md). Provider enablement and production deployment remain separate steps.
