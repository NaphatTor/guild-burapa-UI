# Release checkpoint: 2026-10-28 (prepared; NOT deployed)

## Decision

Ready for the owner to authorize an **experimental release** of the current UI/API revisions. The required local transaction/recovery checks passed. This is not a claim that the new revision is running, that production smoke has passed, or that Render Free RAM/load/cold-start acceptance and disaster recovery are complete. No deployment, production data operation, billing change or scheduled task occurred in this preparation.

Tested code revisions: UI `e081795b2825780445e71ebe45da64c0d7245e7c` and API `bdf75600d8b2967145864b3718491ecdd06064c9`. Later documentation-only checkpoints do not change the tested runtime. Both include the earlier UI fd66f85 and API c71937d fixes. Main/remotes were verified and working trees were clean before starting; the original guild checkout/checkpoint was preserved.

## Evidence

- Node 24.22.1, Angular/CLI 22.2.3: `npm test` **86/86**; `npm run build` passed. Includes Auth 14, API 13, Member Seeds 17, Overview 7, Admin 13, AOT/TestBed DOM 17, migration 5.
- Java 25.0.5 LTS, Maven 3.9.12: `clean verify` with the real Auth/Firestore Emulator Suite and all three local opt-ins: **104 discovered / 103 passed / 1 live credential smoke skipped / 0 failed**. All seven transaction cases executed; migration and synthetic backup/restore executed too. Temporary per-command Central settings were outside Git and removed.
- Real DAO/SDK tests prove simultaneous seed 200+409 without overwrite, normalized flower 201+409 with one document, provisioning resume with the same UID at four interruption points, and a late commit after an unchanged read. No mocked transactions. [Runner and prerequisites](https://github.com/NaphatTor/guild-burapa-API/blob/main/docs/emulator-transactions.md).
- New FE regressions failed before implementation. Tests cover uncertain write/read dependency failures, no duplicate submission, late result, conflicts, draft/search/version retention, malformed/stale readback, authorization, logout/account switch and rendered controls/messages.
- Production static review: Angular's production replacement uses the existing HTTPS `/api/v1` URL with Emulator disabled; Hosting publishes only `dist/guild-seed-finder/browser` for burapa-ed6dd. API live uses Java 25, 0.0.0.0/PORT and required exact CORS; rejects Emulator variables; client Firestore rules deny access. Runtime secret configuration stays external.
- Reviewed diff and staged secret patterns; no export, private data, credential, Emulator data, dependency/cache/build output is committed. No DAO refactor, dependency upgrade or API contract change. Small recovery classification is extracted into seed-save-outcome.ts; no new architecture or unused abstraction was added.

## Behavior and limits

[Save recovery details](save-recovery.md): an ambiguous PUT is followed by authenticated GET, never another automatic PUT. A newer matching set is described as current matching data and requires explicit acceptance; a newer different set is conflict with confirmed reload; unchanged/unavailable data remains unconfirmed with draft retained and writes locked. An unchanged read cannot prove final failure, and no operation receipt identifies the original writer. Draft/recovery context is in-memory on the page, not durable across browser refresh/navigation/logout. Guards/permissions remain fail-closed.

Local test layers are distinct: Angular HttpClient/unit/DOM tests plus MockMvc/real-DAO Emulator integration. They are not a full real-browser lost-network end-to-end run. Current-revision Docker build/container health, RAM/load, production smoke, two-device/post-redeploy persistence, full-production restoration and actual release rollback remain pending. Historical deployed-container/MEMBER evidence belongs to older revisions in deployment.md and must not be relabeled as evidence for this one.

## Deploy order — execute ONLY after separate owner authorization

1. Recheck both main branches/remotes/clean status and exact intended commits. Preserve any new work. Recheck **Firebase Spark and the existing Render Free service**, no card/billing/Blaze/paid add-ons; stop if payment/card is required. Auto-deploy was documented Off; inspect it again before publishing. Record the actual current Hosting release ID/version, Render deploy ID/source, non-secret runtime settings and rollback artifact availability. These live details were not re-read during this no-production preparation.
2. Backend first: existing Render service `srv-dbgju0m7bikc73ad25cg`, linked to NaphatTor/guild-burapa-API main, Dockerfile at root. Dashboard → Manual Deploy → **Deploy a specific commit** → select the reviewed API checkpoint SHA. Do not create a new service. Keep Java 25, `SPRING_PROFILES_ACTIVE=live`, `FIREBASE_PROJECT_ID=burapa-ed6dd`, external secret-file ADC path `/etc/secrets/firebase-service-account.json`, exact CORS `https://burapa-ed6dd.web.app,https://burapa-ed6dd.firebaseapp.com`, bind 0.0.0.0 and provider PORT. Both Emulator variables must be absent. Never open/read full secret-file controls or log credentials. Inspect actual build/start results and image/runtime patch before declaring success. [Official specific-commit deploy instructions](https://render.com/docs/deploys).
3. After the Backend is ready, check the bounded probes below before changing Hosting. Build/test failures stop publication. There is no schema/import/bootstrap/rules change in this release.
4. In an authenticated owner terminal, from UI root, use Node 24.22.1 and the reviewed UI checkpoint (e081795 runtime plus later docs):

```powershell
Set-Location 'C:\Users\User01\Downloads\guild-burapa-UI'
git status --short --branch
git remote -v
git log -1 --oneline
npm.cmd test
npm.cmd run build
# STOP if either fails. The following line publishes and requires the owner's deploy authorization.
npx --yes firebase-tools deploy --only hosting --project burapa-ed6dd
```

Use only the owner's authenticated CLI session; if expired, owner logs in locally without sending codes/tokens to chat. No rules/indexes, importer or ADMIN bootstrap command belongs in this release. Hosting CLI scope follows the [official Firebase CLI guide](https://firebase.google.com/docs/cli).

## After deploy

Run only after deployment is separately authorized. Bounded, non-mutating probes (a cold Free instance may need a later manual readiness retry; stop and inspect actual logs rather than looping):

```powershell
curl.exe --fail --silent --show-error --max-time 120 https://guild-burapa-api.onrender.com/api/v1/health
curl.exe --fail --silent --show-error --max-time 30 https://guild-burapa-api.onrender.com/api/v1/health/ready
curl.exe --silent --show-error --max-time 30 -o NUL -w "%{http_code}" https://guild-burapa-api.onrender.com/api/v1/auth/me
```

Expect health/readiness 200 and missing-token profile 401. Review exact allowed CORS and denied unrelated origin, new Java/image/source and Hosting asset/release identity. Browser checks: login/logout, session reload, MEMBER/ADMIN guards, Overview/search and profile retry preserving draft while locking saves. Use safe browser network failure simulation and/or Emulator for timeout recovery. **Do not simulate a production write against a real member without separately approved exact targets and an immutable private backup/restore plan**. Any authorized write acceptance must restore the original set through version-checked API, read back and reload, with no leftovers. No automatic write retries may appear. See [backup/restore/rollback](https://github.com/NaphatTor/guild-burapa-API/blob/main/docs/backup-restore-rollback.md).

## Rollback

Capture the actual pre-release Hosting and Render release IDs first. The historical known Hosting source is 1078e81613d6771c6a70f140bf63287ce70c8f5b; the historical Backend deploy is dep-dbgju1e7bikc73ad2850/source 64b10e4. These are references, not an assertion that they remain the current/retained releases.

- Hosting: Firebase Console → burapa-ed6dd → Hosting → the recorded prior release → Rollback. It restores site files/config, not Backend/Auth/Firestore. [Official Hosting rollback](https://firebase.google.com/docs/cli#roll_back_a_deployment).
- API: existing Render service → Deploys → the recorded successful prior deploy → Rollback, after reviewing retained artifact and runtime settings. Do not revive revoked credentials. Environment settings may revert while environment-group values have separate behavior; inspect the confirmation without exposing secrets. Keep Free and auto-deploy Off. If no retained artifact exists, rebuild an explicitly reviewed older commit on the same service after approval; no force push. [Official Render rollback](https://render.com/docs/rollbacks).
- No data/rules rollback is needed for this code-only release. Never run starter import or restore collections as a code rollback. Recheck health/readiness, CORS, authentication and relevant readbacks after rollback. Actual production rollback/recovery has **not** been rehearsed in this task.

## Owner action

Review this checkpoint and give the separate deploy instruction. Owner login/MFA is needed only if Render/Firebase sessions have expired; no password/token should be sent in chat. The existing runtime credential is reused securely at deployment, not copied into these repos or this report. No username/member decision, data migration or first-ADMIN bootstrap is needed for this release preparation.


## 2026-10-29 UI redesign round (NOT deployed)

- Angular 22.2.3 (unchanged). Added only two OFL fonts, `@fontsource/bai-jamjuree` and `@fontsource/ibm-plex-sans-thai` (exact pins, bundled, no external font request). Motion is plain CSS and respects `prefers-reduced-motion`; no new Angular animation or view-transition API.
- UI tests **88/88** and `npm run build` pass. Login screen was checked in a real browser at 1280px and 390px (no horizontal overflow, 44px controls, reduced motion). Screens behind login were covered by DOM tests only because no real credentials were used.
- The design follows the plan's tokens and details. No canvas sample was available and none was viewed.
- Behavior kept: cold-start retry, draft preservation, save-timeout read-back. Changed: write timeout 10s to 25s (U4), return URL allows `/admin` (U2), specific login validation messages (U5), clearer name-exists message and undo for "clear list" (U3, U11), nav hidden until signed in (U7), labels bound to inputs (U8), honest overview eyebrow (U9).

Deploy (when separately authorized): API first on Render (Manual Deploy of the reviewed commit, then check `/api/v1/health` and `/api/v1/health/ready` and an authenticated read), then `firebase deploy --only hosting` from the UI repo. Smoke: login as ADMIN, open each of the three pages, save one seed change and reload it. Rollback: Render rollback to the recorded previous deployment, and Firebase Hosting rollback to the previous release (`Hosting > Release history`). Code rollback does not undo data written meanwhile.

## 2026-10-29 real-browser run against local Emulator (NOT deployed)

Stack: Angular dev server (4201) to Spring API local profile (8082, Java 25.0.5, built jar from API `6f075fd`) to Firebase Auth/Firestore Emulator (9098/8083). Checked before starting: no `GOOGLE_APPLICATION_CREDENTIALS`, no emulator variables left in the shell, API refuses to start unless both emulator hosts are loopback, UI `environment.ts` has `emulators.enabled: true`. During the run the API process had no non-loopback connection and the browser made no request to a non-loopback host. All data is fictional: 1 ADMIN (`e2eadmin`), 2 MEMBER accounts, 5 members, 24 flowers, passwords exist only in the throwaway Emulator and are not in Git. The seed went through the real API (only the first ADMIN is written straight into the Emulator, because no public bootstrap endpoint exists).

Browser: Playwright-controlled Chromium on the owner's Windows machine, viewports 1280x800 and 390x800, `prefers-reduced-motion` both ways. Screenshots in [evidence](evidence/) contain only fictional data and the Emulator banner, no tokens.

| Area | Result | Evidence |
| --- | --- | --- |
| Login, reload keeps session, logout, guarded redirect, return to `/admin`, wrong password shows one generic message | pass | 01, 05 |
| Seeds page: add, remove, save, reload shows saved set, "ล้างรายการ" then "เลิกทำ" restores with zero PUT calls | pass | 02, 03, 04 |
| MEMBER sees only own member, no Admin link, `/admin` goes to access-denied; API PUT to another member and `POST /admin/members` both 403, other member's seeds unchanged | pass | 15, 17 |
| ADMIN: overview stats, search, accordion by keyboard, create member through the form, demoting the last ADMIN through the form is refused and the account keeps its role | pass | 05, 06, 07 |
| Profile check returns 503 for the same UID: draft kept, save locked, banner shown, retry succeeds, save works, reload shows it | pass | 12 |
| Profile check returns 403: leaves the page, draft dropped, retry returns to the app | pass | 15 |
| Slow list: skeleton and loading text at once, cold-start hint appears after 4 s; list request refused: error message with retry that recovers | pass | 13, 14 |
| Save response lost (server saved, browser gets none): after 25 s the page locks editing and asks to verify, read-back matches, explicit "use verified data" accepted, set persisted once | pass | 16 |
| Keyboard: skip link moves focus to main, tab order follows reading order, the first 9 focus stops each show a visible ring | pass | n/a |
| Reduced motion: longest animation or transition 0.00001 s on the overview page (103 elements sampled) | pass | 18 |
| 390px: no horizontal overflow on login, seeds, overview, admin, access-denied; controls at least 40 px; admin tab strip fits without scrolling | pass | 08 to 11, 17, 18 |

Defects found and fixed in this run (UI only, API unchanged): the access-denied page gave no reason, so it now says the account has no permission for the requested page (DOM test added); at 390px the admin tab strip was clipped with a scrollbar, so icons are hidden below 480px and the admin tab uses the short label "จัดการ" (accessible name unchanged). UI tests 89/89 and production build pass after the fixes.

Post-deploy smoke test must back up its target first and leave no changed data. Follow [backup, restore and rollback](https://github.com/NaphatTor/guild-burapa-API/blob/main/docs/backup-restore-rollback.md): read and privately save the target member's seed set outside every Git checkout, make exactly one reversible change through the MEMBER's own login, then restore the original set through the normal API with the latest `expectedVersion`, read it back and compare the exact flower IDs, and stop on any 409. `seedVersion` only moves forward, which is recorded rather than rolled back. This procedure was rehearsed on the Emulator on 2026-10-29: backup (version 4, 5 flowers), one write (200), restore (200), read-back equal to the backup, version advanced and not rolled back.

Not covered, so do not read the result as production acceptance: the dev (not the production) Angular build was served; only Chromium was used (no Firefox, Safari or physical phone, 390px is an emulated viewport); Render Free cold start time and the lost-response case were simulated with request interception, not measured on the real host; no run against production Firebase or Render; Docker image health of the current revision is still unchecked.

Readiness: all local gates now pass (API 123 tests with the real Emulator and one live-smoke skip, UI 89 tests and build, real-browser flows above). The code is ready for the owner to authorize the experimental deploy described above; the deploy itself and the post-deploy smoke test have not been run.

## 2026-10-29 guild performance release (code only)

- New: performance strip on the seeds page, "ดอกไม้ | สมาชิก" switch on the overview with ADMIN tools (rounds, scores, cumulative donations, pass threshold). No new navigation item, no new dependency, no rules/index change. Seeds code changed by one template line and one read-only getter.
- Gates before deploy: `npm test` 97 passed / 0 failed (8 new), `npm run build` passed; production bundle contains the Render API URL and no localhost or Emulator URL. Real-browser check against the local Emulator at 390, 820 and 1280 px: no horizontal overflow, ADMIN flow (create round, scores incl. 0 and "no score", donation with lower-total confirmation), member strip, detail sheet, Escape to close.
- Pre-release Hosting live release: 2026-10-29 09:06:13 (+07). Rollback: Firebase Console > Hosting > release history > the release before this one.
- No production data is imported by this release. Sheet import waits for a confirmed mapping; see the API repo `docs/performance.md`.

### Deployed 2026-10-29 (+07)

- API: Manual Deploy on the existing Render Free service by the owner (intended commit a4137e0). After deploy: `/health` 200, `/health/ready` 503 once during cold start then 200, `/auth/me`, `/performance`, `/performance/rounds` 401 without a token, CORS preflight from `https://burapa-ed6dd.web.app` 200 with that origin and from an unrelated origin 403. An unauthenticated probe cannot tell the API revision apart, so the deployed commit is confirmed from the Render Events page, not from these probes.
- UI: `firebase deploy --only hosting` of 70c21ee at about 11:16 (+07), message "UI 70c21ee guild performance". Fresh browser context: `/inventory/member`, `/inventory/overview` and `/admin` redirect to login with the return URL, no console error, no Emulator banner, only `burapa-ed6dd.web.app` requested, served bundle contains the new performance calls. Previous Hosting release for rollback: 2026-10-29 09:06:13 (+07).
- Not done by tooling: signed-in smoke (ADMIN and MEMBER) because production passwords are entered only by the owner. No production data was written and no sheet data was imported.

## 2026-10-29 follow-up: full check, security headers, read-only production smoke

- Local Emulator, real browser, ADMIN and MEMBER (throwaway accounts): login, Member Inventory strip, Guild Overview flowers and members views, the four ADMIN tool tabs (scores, new round, donation, threshold, opened and read only), `/admin` denied for MEMBER, API `403` for MEMBER on `/admin/performance/*`, `401` without a token. Console errors 0, failed network requests 0 (apart from the deliberate 401/403 probes).
- Tests: UI `npm test` pass (now including `test:hosting`), `ng build` pass with no emulator host in the bundle, API `mvn test` 144 run, 0 failed, 13 skipped (Emulator opt-ins off). `npm audit --omit=dev`: 4 high, all `@grpc/grpc-js` through `firebase` Firestore; the UI imports no Firestore code and the suggested "fix" is a major downgrade (firebase 9.14.0), so it was not applied.
- Finding fixed: Hosting sent no `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` or `Permissions-Policy`. Added in `firebase.json` (`d67a52e`) with a test; deployed with `firebase deploy --only hosting`. No Content-Security-Policy yet (needs its own test against the Firebase Auth flow).
- Production, public: `/api/v1/health` and `/health/ready` return `UP`; protected routes return `401` without a token; CORS allows only the Hosting origin.
- Production, read only through an ADMIN session already open in the Playwright browser (no password was typed): Member Inventory, Guild Overview members view and the ADMIN tools button load; the browser called `/performance`, `/performance/rounds` and `/performance/members/{id}/scores|donations`, all `200`, which shows the Render service runs the performance API. Production has 12 active members and no rounds yet, as expected before any import. Nothing was saved. The MEMBER view on production was not tested (no MEMBER session).
- Rollback: Firebase Console, Hosting, previous release.