# Local development, Firebase authentication and Angular UI

The root `database-api-plan.md` is the implementation plan. This is the UI repository; [API setup](https://github.com/NaphatTor/guild-burapa-API/blob/main/README.md) owns Firestore rules/indexes and the only Auth/Firestore Emulator Suite configuration.

## Projects and environments

- `.firebaserc` selects only the user-provided project **Burapa** (`burapa-ed6dd`). No additional cloud projects or aliases are created.
- Development uses local emulators with the same project ID; do not connect development code to the live database.
- Production deployment requires explicit user approval. Never deploy rules or hosting automatically.
- Both environment files use the real public config of the existing Web App **Guild Burapa**, app ID `1:866184208000:web:b2baf811bd09a1834a1065`, fetched with Firebase CLI.
- `src/environments/environment.ts` connects Auth to `127.0.0.1:9098` and uses the local API URL (`http://localhost:8082/api/v1`). Angular serves on `127.0.0.1:4201`.
- `src/environments/environment.prod.ts` uses live Firebase Authentication. Its backend host is `https://guild-burapa-api.onrender.com/api/v1` after the separately authorized experimental deployment. Merely building does not deploy or create users.
- The Angular production build replaces the development environment file. Production disables emulators.
- Firebase initialization and AuthService start at Angular bootstrap. Auth Emulator is connected synchronously before auth operations when `environment.emulators.enabled` is true.
- Angular does not initialize or access Firestore directly. The Spring API owns database access.
- Firebase web config is public configuration; service-account credentials must stay outside the repository.

## Local Emulator Suite

Use Node **24.22.1** and Java **25 LTS**. Set JAVA_HOME to your installed JDK 25 directory; the path below is an example:

```powershell
$env:JAVA_HOME = 'C:\tools\temurin-25'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
node --version
java -version
npm run build -- --configuration development
Set-Location ../guild-burapa-API # start emulators only from API root
npx --yes firebase-tools emulators:start --project burapa-ed6dd --only auth,firestore
```

Install/resolve Firebase CLI when running the last command; it is not a project dependency yet.
The existing Web App and its config were successfully read with CLI in Phase 1B. For another developer machine, authenticate and inspect the same project (no deploy):

```powershell
npx --yes firebase-tools login
npx --yes firebase-tools use burapa-ed6dd
npx --yes firebase-tools apps:list WEB --project burapa-ed6dd
```

Use `apps:sdkconfig WEB <APP_ID> --project burapa-ed6dd` to read an existing web app's config after login. Do not create a project, register another app, or deploy without a separate instruction.

| Service | Address |
| --- | --- |
| Angular | `127.0.0.1:4201` |
| Auth | `127.0.0.1:9098` |
| Firestore | `127.0.0.1:8083` |
| Emulator UI | `127.0.0.1:4001` |
| Spring API | `localhost:8082` |
| Emulator Hub / logging / Firestore websocket | `127.0.0.1:4401` / `4501` / `9151` |

Hosting Emulator is intentionally excluded from this integration run; neither 5001 nor 5002 is used.
The Phase 3 run started the cached CLI with an ignored loopback-only Node network guard, without cloud login or a credential file.

Start the backend from the API repository root in a separate PowerShell terminal with process-local variables (the `.env.example` is reference only):

```powershell
$env:JAVA_HOME = 'C:\tools\temurin-25'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
$env:GOOGLE_APPLICATION_CREDENTIALS = ''
$env:FIREBASE_PROJECT_ID = 'burapa-ed6dd'
$env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9098'
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8083'
$env:SERVER_PORT = '8082'
$env:CORS_ALLOWED_ORIGINS = 'http://localhost:4201,http://127.0.0.1:4201'
java -jar target/guild-seed-finder-api-0.1.0-SNAPSHOT.jar --spring.profiles.active=local
```

Use `npm start` from the UI root for Angular. The UI `firebase.json` contains Hosting only and cannot start a duplicate Auth/Firestore Emulator Suite. The local configuration binds 4201. Always check all requested ports before starting;
stop on a collision rather than allowing another port to be selected. Existing services on 8080/4200 are outside this workflow.

Phase 3 integration checks previously passed: 13 API/emulator groups, 8 groups through real Angular HttpClient,
browser login/session restore/logout/guard, and isolated Firestore-outage 503 handling. Those tests preceded screen integration.
Member Seeds and Guild Overview now use the API; `/admin` provides the five supported Admin operations.
Legacy localStorage data and its old service remain intact as migration sources; the current screens do not use that service.
Starter-only migration has now passed offline validation, local Emulator apply and a zero-change rerun; the owner confirmed the source is starter only, so no real browser localStorage export is required or has been read. See [the migration guide](../migration/README.md).

All emulator services bind to loopback. Use the same project namespace for Angular, Emulator Suite, and the local backend. Local exports belong in the API repository's ignored `firebase/emulator-data/`; none are imported automatically. Emulator data is temporary unless explicitly exported; restart persistence has not been accepted.

## Rules and indexes

[API `firestore.rules`](https://github.com/NaphatTor/guild-burapa-API/blob/main/firestore.rules) denies **all** direct client reads and writes, including authenticated clients. Spring enforces active user, role, and seed ownership checks because Admin SDK bypasses these rules.

[API `firestore.indexes.json`](https://github.com/NaphatTor/guild-burapa-API/blob/main/firestore.indexes.json) is empty: the current backend queries do not require a composite index. Add indexes only when required by actual queries.

Hosting serves `dist/guild-seed-finder/browser` with an SPA fallback to `index.html`. Build before running Hosting Emulator. Nothing is deployed by this setup.

## Authentication and authorization contract

- `/auth/login` is a minimal username/password screen; `/auth/access-denied` shows profile/permission failures and allows retry or logout.
- Username is trimmed and lowercased, validated against `[a-z0-9._-]{3,50}`, and mapped to `<username>@burapa-ed6dd.firebaseapp.com`. Backend provisioning uses the same mapping. Password length is 6–20; public registration is unavailable.
- Firebase owns session persistence and tokens. Login passwords go only to Firebase Auth. ADMIN account creation and reset intentionally send a temporary password to the protected Spring Admin API; the UI clears it after submission and never stores it in account summaries or localStorage. No application role is trusted from localStorage or client input.
- `onIdTokenChanged` restores authentication state and triggers a profile recheck after token changes. Logout/account changes cancel obsolete profile requests.
- AuthService calls `GET <apiBaseUrl>/auth/me` with the Firebase ID token in the Bearer header. Backend GET/HEAD allow at most three 30-second attempts with 1/2-second retry delays for network/timeout/502/503/504 errors. Firebase token retrieval has its own timeout; failed/invalid profiles never grant access. Writes retain a 25-second timeout and are never automatically retried.
- The expected JSON response is `{ "uid": "<Firebase UID>", "username": "muffin", "role": "MEMBER", "memberId": "m1", "active": true }`. Role is only `MEMBER` or `ADMIN`; MEMBER requires memberId. The server must read these values from `users/{uid}` and enforce authorization on every request.
- `memberGuard` / `authGuard` allow active MEMBER and ADMIN sessions into inventory routes; `adminGuard` allows active ADMIN only at `/admin`. The Admin menu is hidden for MEMBER. Server authorization remains authoritative.
- Authentication states distinguish initialization, signed out, profile loading, authorized, denied, and error. Guards wait for initialization/profile loading. Missing backend configuration, missing user mapping, inactive accounts, and API failures all block protected routes.
- `/inventory/member` reads members, flowers and seed inventory, and saves IDs with `expectedVersion`. MEMBER edits self; ADMIN can edit another member. A 409 retains the draft and requires an explicit reload. Flower creation checks exact normalized equality; a partial match remains creatable.
- `/inventory/overview` reads members, flowers and inventory together, includes unowned flowers, and searches normalized names after 250 ms. A failed API read remains an error, not an empty result.
- `/admin` creates/patches accounts and members and resets passwords through `AdminApiService`. PATCH omits unchanged fields. There is no account-list API: existing accounts use a verified UID; member listing returns only active members, while inactive members can be patched by their known ID.
- Angular 22 currently bootstraps with zoneless change detection. Async/debounce callbacks in Member Seeds, Overview and Admin notify the renderer with `ChangeDetectorRef.markForCheck()`; the application does not enable global zone-based change detection.

## Validation

```powershell
npm test
npm run test:dom
npm run build
node tests/auth-emulator.mjs # requires the local Auth Emulator at 9098
```

`npm test` runs all seven suites and stops on failure: Auth 12, API 13, Member Seeds 8, Overview 7, Admin 12, DOM 14, migration export 5 (71 total). `test:dom` compiles the actual components/templates with Angular's AOT compiler, then runs Angular TestBed with jsdom and zoneless automatic rendering. It asserts DOM loading/error/success, save controls, delayed search results, exact-match creation, Admin async responses, and actual Router/role-guard navigation after explicit retry. It does not call `detectChanges()` after API/debounce completion. Network and legacy storage access are blocked in these tests. jsdom is a dev dependency, not part of the production bundle.

The local Auth smoke creates only an ephemeral emulator account and exercises native Firebase login/token/logout. The prior API/HttpClient emulator integration and real-browser checks are separate from the mocked DOM suite; production access is not covered. The old unconfigured `ng test` script has been replaced by the aggregate Node/TestBed runner.

### Backend verification

Use Java 25 LTS and Maven 3.9+. Set JAVA_HOME to your installed JDK 25 directory; example paths above must be adapted. The latest `mvn clean verify` passed with Temurin 25.0.5 and Maven 3.9.12: 61 tests passed, 1 opt-in live credential smoke test skipped (including 8 migration validation tests, the opt-in Firestore Emulator migration test and 3 deployment-profile tests). Set `RUN_FIREBASE_LIVE_SMOKE=false` and do not load a credential for ordinary tests.
Stop only this project's running backend before `clean verify` on Windows: the running JAR can otherwise be locked. Identify its 8082 listener and verify the Java command references `target/guild-seed-finder-api-0.1.0-SNAPSHOT.jar` in the API root with the local profile. Do not stop all Java processes or services on 8080/4200.

The configured global Maven mirror is unreachable on this machine. A temporary per-command settings file with a `central-direct` mirror (`mirrorOf=*`, URL `https://repo.maven.apache.org/maven2/`) was passed using both `-gs` and `-s`, then removed in `finally`. Global settings and credential files were unchanged. After verification, start the local backend again with the command above.

## Deployment blockers and pending acceptance

- Production `apiBaseUrl` is `https://guild-burapa-api.onrender.com/api/v1`; the actual Backend is deployed on Render Free. Production emulators are disabled; live mode rejects emulator environment variables.
- Two-device acceptance, persistence across redeploy/restart, backup/restore, and rollback remain pending.
- Backend deployment, live credential verification and approved production starter migration passed on 2026-10-28. See [deployment.md](deployment.md) for Hosting/browser acceptance status. Future deployment still requires separate approval.
- Earlier emulator API/concurrency checks were run using temporary local harnesses. A repeatable full emulator integration suite in the repository remains follow-up work. DOM tests use test doubles and do not replace those checks.

Cold-start UI: login and the shell during initial guarded navigation show connection status. A transient backend failure preserves Firebase identity and provides manual retry after the finite retry budget. Firebase credential failures remain distinct from network/timeout failures. Tests cover no automatic mutation retries, cancellation after logout, delayed profile responses and DOM retry/error rendering. The source follow-up adds automatic inventory navigation after a successful explicit retry on access-denied; it preserves the existing return URL restriction and role guards. The owner published this follow-up from source commit `1078e81` on 2026-10-28. The live login bundle matches the tested build; signed-out Admin guard was rechecked in the browser. Live MEMBER cold-start/manual-retry from access-denied subsequently passed on the deployed build; the approved temporary account/member were removed and baseline data verified unchanged. See deployment.md for the complete evidence. This follow-up enables no paid service.
