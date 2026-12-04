# Experimental Hosting deployment

For the next, not-yet-deployed release, use [release-checkpoint.md](release-checkpoint.md). It separates current local evidence, required owner deploy authorization and pending post-deploy/rollback checks from historical live evidence below.

Authorized by the owner on 2026-10-28: Firebase Hosting **Spark only** and Spring Boot on **Render Free only**. No card, Cloud Billing, Blaze, Cloud Run or paid add-ons. Future deployments still require their own authorization; ordinary commit/push approval is not deploy approval.

- Firebase project/site: `burapa-ed6dd`.
- Hosting origins: https://burapa-ed6dd.web.app and https://burapa-ed6dd.firebaseapp.com.
- Backend: https://guild-burapa-api.onrender.com, API prefix `/api/v1`.
- Production environment disables Auth Emulator and uses only the HTTPS Backend URL. Local configuration/ports remain unchanged.
- Backend CORS permits exactly those two Hosting origins. Do not add `*` or send Firebase tokens to unrelated origins.
- API deployment/import evidence: [API deployment guide](https://github.com/NaphatTor/guild-burapa-API/blob/main/docs/deployment.md).

## Build and publish

From UI root, Node 24.22.1:

```powershell
npm test
npm run build
npx --yes firebase-tools deploy --only hosting --project burapa-ed6dd
```

Run the deploy command only in an authenticated CLI session after verifying the project remains Spark. It publishes `dist/guild-seed-finder/browser` with the existing SPA fallback. It does not deploy Firestore rules/indexes or Backend resources. Never print `firebase login:list --json`: that CLI version can include tokens. Do not put authorization codes into chat. Complete any necessary login locally and wait for the terminal's success message.

The Backend runtime service account deliberately does not have Hosting deployment privileges. Do not broaden it just to bypass an operator-login problem. Credentials are external and runtime-only, never browser assets or Git. Full accessibility snapshots of secret-file forms can expose values even after Save; inspect metadata only and verify with readiness.

## Production data and login

Firestore Standard `(default)` / `asia-southeast1` was created on Spark with deny-all direct-client rules. Enabled only Email/Password. Starter production dry-run/apply/rerun completed: 13 members / 65 flowers / 79 seed links; rerun created/updated zero. Exports/backups/reports are outside both repos; no browser localStorage was read or changed.

The owner chose the first username `admin`, entered its password directly into Firebase Console, and created the Auth account. Its exact UID was verified before an atomic create-only ADMIN profile/username reservation was written and read back. No password was read, logged or committed. Login uses username only; do not publish the internal email or password in UI/help text. MEMBER accounts require owner-approved usernames and mappings from the private migration report; no test MEMBER account is created in production automatically.

## Acceptance evidence

- Angular build and all 67 tests pass after setting the real Backend URL. Tests cover finite safe-read retry, no automatic write retry, network-vs-password errors, guards and DOM loading/manual retry.
- Backend image builds and starts on Render Free using Java 25 LTS/live profile; process health 200, warm Firestore readiness 200, unauthenticated profile 401, allowed Hosting CORS and denied unrelated CORS observed.
- Initial provider/container startup was about 91 seconds of process time. First readiness was 503 before warm readiness 200; idle wake and sustained memory/load remain separate acceptance items.
- Hosting publication was performed by the owner with Firebase CLI; the agent verified HTTPS and SPA routes externally. Actual browser checks are recorded below.
- Real MEMBER checks require a real MEMBER account. Two-device conflicts, restart/redeploy persistence, backup restoration and rollback remain pending.

## Browser verification completed 2026-10-28

- Owner-entered admin login succeeded. Session restored after refresh and after the paused session resumed; no password was read by the agent.
- Member Seeds: a real API save succeeded during the first smoke. That smoke temporarily removed one existing seed before the owner paused work. On resume, the exact missing seed was restored with an atomic create-only write plus a member update-time precondition; other seeds were preserved and a fresh backup was saved outside Git. The first smoke save advanced version 1 to 2; restoration advanced it from 2 to 3. The browser then loaded the original two-seed set from the API. No starter source/export/localStorage was changed.
- Overview loaded 65 flowers, 64 with active owners and 3 active members; search debounce reduced results to one matching flower and expanding it displayed its two active owners. The 13 imported members comprise 3 active and 10 inactive records, matching the source flags.
- ADMIN route loaded its active-member list and five forms; refresh retained access. No account/reset-password/member mutation form was submitted during this browser review.
- Logout succeeded. A direct signed-out visit to /admin redirected to /auth/login with returnUrl=/admin; no Admin content remained visible. Real MEMBER denial/ownership checks remain pending because no real MEMBER login account was provisioned.
- After prolonged inactivity, connection progress ended within the finite retry budget with a safe backend/network message, preserving Firebase identity. Manual retry fetched the authorized ADMIN profile without a password. Current limitation: on the access-denied route, successful manual retry leaves the existing 'return to inventory' link; the user must click it to enter inventory. This navigation improvement is follow-up work, not a claim of automatic return. A subsequent external health/readiness check returned 200/200.
- Rechecked Firebase Console Spark and Render Free. The deployed API image remains source 64b10e4; later migration/docs commits are operator tooling and do not change HTTP endpoint behavior. No redeploy was necessary for those changes.

The remaining pending items above (real MEMBER account checks, repeated provider wake/RAM/load measurement, two-device conflicts, restart/redeploy persistence, backup restore and rollback) are not promoted to complete by these smoke checks. Revoke the previously exposed Firebase CLI OAuth grant if that owner-side step has not yet been completed; a successful new login alone does not prove old grants were revoked. Secrets and auth cache contents are never part of either repository.

## Retry navigation release (published 2026-10-28)

Source now records an explicit retry on the access-denied page and navigates to the existing safe inventory return destination when that attempt authenticates successfully. Failed/denied/signed-out results clear the pending return; logout clears it too. Merely opening access-denied as an authenticated MEMBER does not navigate away or grant Admin access. Guards, safe-read retry limits and the no-write-retry policy are unchanged.

Four AOT/TestBed DOM regressions use the actual Angular Router, RouterTestingHarness and role guards. Before the fix, two success-navigation tests failed on the old implementation; after the fix all 14 DOM tests pass. The tests assert rendered destinations and real router URLs, not only component fields. The aggregate suite has 71 passing tests and production build passes.

After separate owner approval, the owner ran Hosting-only deploy and reported Deploy complete. Independent HTTPS verification returned 200 with `main-CPY4AXGN.js`; `chunk-DUafBY0M.js` matches the local tested build byte-for-byte. Source commit: `1078e81613d6771c6a70f140bf63287ce70c8f5b`. A fresh browser visit to /admin while signed out redirected to /auth/login?returnUrl=%2Fadmin. The pre-publish rerun passed all 71 tests and production build. Authenticated cold-start/manual-retry browser acceptance remains pending owner login; the earlier browser observations remain historical evidence. No Backend, production data, billing or service plan was changed by this Hosting-only follow-up.


## Live cold-start recovery observed (2026-10-28)

The owner reported that login stayed on the connecting message. In the actual browser, Firebase identity was retained; the pending profile request eventually showed the safe network/backend error and manual retry button. The operator clicked that read-only retry once. When the Backend became ready, the browser navigated automatically from `/auth/login?returnUrl=%2Finventory%2Fmember` to `/inventory/member` without another password or return-link click; the existing two-seed selection loaded. No production write was made.

An initial external health request timed out after 30.2 seconds; subsequent health/readiness checks returned 200/200. Render application logs for this wake showed Java 25/live, Spring startup 79.503 seconds and process running 92.037 seconds at startup completion. This supports provider/container cold start as the observed delay; it is not a measured end-to-end wake SLA or sustained resource test. Render remained Free. No code, runtime configuration, billing or service plan was changed.

This verifies recovery/navigation from the login route on the deployed build. The separate access-denied-route retry browser scenario, real MEMBER account checks and the other acceptance items listed above remain pending. The access-denied scenario already has RouterTestingHarness DOM coverage.


## Live MEMBER acceptance and cleanup (2026-10-28)

The owner explicitly approved a new synthetic member and temporary `member.test` account, unconnected to real members, and deletion of only the newly created resources after testing. Existing Admin APIs created them. A private SDK harness generated a strong random password and kept the immutable current backup, exact created IDs and reports outside both repositories under owner/SYSTEM-only access. No password/token, private key, backup or member mapping is committed.

Passed on the deployed HTTPS site: MEMBER password login; reload/session; logout and login again; own-member selector locked; own seed save through both direct API and UI; API readback and browser reload; original empty seed set restored after each exercise. Another member's valid seed PUT returned 403 ACCESS_DENIED with no set/version change. Each of the five Admin API routes returned 403 before validation; the browser /admin guard denied access and the Admin menu was absent. Overview/search was available as required by the plan, filtered to one flower and showed its two active owners.

Natural idle-wake evidence: 978 seconds without operator Backend requests, Render graceful shutdown and a new process observed. MEMBER reload displayed connection progress, retained Firebase identity, and reached the safe error/manual retry state on access-denied. One explicit retry returned automatically to inventory without another password or link click, with the original empty set loaded. Error and successful recovery were sampled at approximately 101 and 141 seconds after reload; these are observation times, not exact request-duration benchmarks or an SLA. The Free service remains slow on wake.

After final logout, exact-ID cleanup verified and removed only the new Auth user, user profile, username reservation and synthetic member; its seed subcollection was verified empty. The original Auth UID set was restored and all 160 pre-existing Firestore documents retained identical fields and update times. The current baseline was 13 members / 65 flowers / 80 seed links, which differs from the historical starter import's 79; no current data was reset to starter values. The local temporary password file was removed. Private audit/backup files remain outside Git.

Firebase Console still showed Spark and Render showed Free ($0 / 0.1 CPU / 512 MB). No runtime bug/code change or additional deploy was required. Broader sustained RAM/load, two-device conflict, post-redeploy persistence, full-production restore and actual release rollback remain pending. Synthetic Emulator snapshot restoration was tested separately in the API repo; scoped cleanup here is not a production disaster-recovery rehearsal. Earlier pending MEMBER/access-denied observations in this document are historical and are superseded by this section. See the [API recovery guide](https://github.com/NaphatTor/guild-burapa-API/blob/main/docs/backup-restore-rollback.md).

Post-acceptance checks reran successfully: Angular 71/71 and production build; API Java 25.0.5 clean verify with Emulator import/restore opt-ins, 69 passed / one live credential smoke skipped. No new runtime deployment was needed because only evidence/docs changed.

## Night-garden UI release (published 2026-10-29)

Hosting-only deploy of source commit `d737f3a` (branch `feat/night-garden-ui`, not yet merged to main) to `burapa-ed6dd`, run from an authenticated CLI session after the owner asked for it. No Backend, Firestore, Auth or billing change.

- Before: live main chunk `main-BUEGUR4S.js`. After: `main-HGUMGDWM.js`.
- Before publishing: `npm test` passed (all suites, including DOM); production build had the HTTPS API URL and no 8082, 9098 or 127.0.0.1 strings (`http://localhost` appears only as a constant inside the Firebase Auth SDK).
- After publishing, from outside, signed out: site returned 200; the main chunk SHA-256 matched the local build; both logo assets returned 200 with the local byte sizes; the deep link `/inventory/league` returned 200 through the SPA fallback; `X-Frame-Options: DENY` and `nosniff` were present.
- Not verified: ADMIN and MEMBER login on the live site, and any run against the real API. Earlier browser checks used the Auth Emulator with mocked API responses only. The Spark plan could not be read from the CLI; it was not changed.
- Rollback: Firebase Console, project `burapa-ed6dd`, Hosting, select the previous release (the one serving `main-BUEGUR4S.js`), Rollback. This restores site files only.

## Safari iOS 15.8 compatibility release (2026-11-10)

- Hosting only on Spark. Published an isolated build from UI base commit `4555361a78c4cd1e18810702081af9bd0bb9abe1` with `.browserslistrc` adding `ios_saf 15.8`. No API deployment.
- Previous Hosting release `1793718379602000` (version `20ba174e3090d3e9`). Published release `1794286424588000` (version `4c3a6c1db1a0ffe6`).
- Main bundle changed from `main-EPLDZU2X.js` to `main-YGICR4GN.js`. All 114 tests passed in the isolated build. All eight live JavaScript files matched the local SHA-256 checksums and contained zero class static initialization blocks.
- API readiness was 200 and unauthenticated profile returned 401 before release. Physical iOS 15.8 browser and sign-in validation are pending.

## Admin sidebar navigation release (2026-11-10)

- Firebase Hosting release `1794291447398000` (version `0da68415035fd1bd`), built from UI commit `bd226a41253629e2a6b404ed957367dc748ca7b7`. The release includes the admin and inventory UI and the Sonar accessibility fixes.
- Previous Hosting release `1794286424588000` (version `4c3a6c1db1a0ffe6`). Main bundle changed from `main-YGICR4GN.js` to `main-DAA6YGCI.js`.
- All 114 tests passed before release. Eight live JavaScript files matched the build checksums. Chrome with mocked auth and API data verified sidebar navigation, focus, and the prompt for unsaved changes.
- Before release, the API readiness endpoint returned 200 and the unauthenticated profile endpoint returned 401.

## Inventory sidebar return release (2026-11-10)

- Firebase Hosting release `1794292107355000` (version `7860e88e3c0f6f0e`) built from UI commit `afb37f2`. Previous release `1794291447398000` (version `0da68415035fd1bd`).
- Main bundle changed from `main-DAA6YGCI.js` to `main-A7GO54JJ.js`. The live main bundle matched the build. The 114 project tests and Chrome navigation checks with mocked auth and API passed, including unsaved draft protection.
- API readiness returned 200 and unauthenticated profile returned 401 before release.

## Flower search handoff release (2026-11-10)

- Firebase Hosting release `1794305765842000` (version `6efb537426c28e86`), built from UI commit `cea51a28508c99d2ab630c453a5cafeaea61bb48`. Previous release for rollback: `1794292107355000` (version `7860e88e3c0f6f0e`).
- An unmatched flower search links to the inventory and carries over the typed name. An ADMIN still chooses a garden; opening the form does not create a flower or change any selections.
- All 116 tests and the production build passed. The main bundle changed from `main-A7GO54JJ.js` to `main-XMBVSBRU.js`. All eight live JavaScript files matched the build checksums, and the overview, inventory and admin URLs returned the new app shell.
- API readiness returned 200 and the unauthenticated profile returned 401 before release. This was a Hosting-only deploy with no production data changes.

## Integer range validation and review fixes release (2026-11-12)

- Firebase Hosting release `1794467985219000` (version `7f0588e5fbd58394`), built from UI commit `9bbc89d`. Previous release for rollback: `1794467440220000` (version `c029a8d07029a20d`).
- Included the previously omitted review-branch commits: deactivated flower names/API-aligned name length and the `appIntegerRange` directive, live invalid borders, and malformed-score inline hints. Original source commits: `cd2162c` and `9f35967`; integrated on main as `a32a616` and `9bbc89d`. The original checkout's uncommitted whitespace edits were preserved.
- All UI test suites and the production build passed. Production bundles contain the Render API URL and validation, without the checked local API/emulator addresses. Angular warns that configured iOS Safari 15.6-15.8 is outside its supported browser range; this release does not establish physical iOS acceptance.
- Live main is `main-EDIEL6IW.js`; all eight live JavaScript files matched local SHA-256. `/inventory/member`, `/inventory/overview`, and `/admin` returned 200 with the new app shell. Signed-in visual validation was not performed in this release check.
- The owner confirmed the latest API had already been deployed on Render. Independently observed readiness 200 and unauthenticated profile 401 before publishing; these probes do not establish the API revision. This action deployed Hosting only and made no application-data, Auth, Firestore-rule, or billing changes.

## Flower pictures release (2026-11-15)

- Hosting release `1794734190310000`, version `aaa705a7a1dffb1d`, source UI `a3fec1c` (includes `0ca689f`). Previous release for rollback: `1794467985219000`, version `7f0588e5fbd58394`.
- Published real flower pictures (19 framed and 19 cutout assets), dolphin-name suffix matching, and the previously merged member-search UI.
- All UI test suites and production build passed. Live `main-KC6ZKQIT.js` was confirmed in the app shell; all eight JavaScript bundles and 38 flower images matched local SHA-256 checksums.
- API checkout `220330b` is clean and matches origin/main, with no new local API commit to publish. Production readiness returned 200 and unauthenticated profile 401. These probes do not establish the running API revision; no Render redeploy was performed. Render deploy credentials at the documented C:\tools\guild-burapa\deploy.env path remain unavailable.
- Hosting only: no application-data, Auth, rules, or billing changes. Signed-in visual acceptance was not performed. Angular continues to warn that configured iOS Safari 15.6-15.8 is outside its supported range.

## League layout, comma input and score search release (2026-11-15)

- Owner selected UI main commit `27ce953ba64ae3355133b12d78241bbb1234b082` for this release. Published Hosting release `1794746745547000`, version `33c886768fe98dbd`, at 19:45:45 (+07).
- All UI test suites passed. Production build passed with bundled Node 24.22.1; system Node 24.7.0 was below the Angular CLI minimum. Angular still warns that configured iOS Safari 15.6-15.8 is outside its supported browser range.
- Main bundle changed from `main-GXJTVSQK.js` to `main-RSLLIEOG.js`. All eight live JavaScript files matched local SHA-256. `/inventory/member`, `/inventory/overview`, `/inventory/league` and `/admin` returned 200 with the new app shell.
- Before publishing, API readiness returned 200 and unauthenticated profile returned 401. API checkout HEAD was `166c3139afd7afa3e8e83a2cb37320118599895b`. No Render deployment was performed: the documented `C:\tools\guild-burapa\deploy.env` and loader are absent. Health probes do not establish the running API revision.
- Rollback target: the previous Hosting release shown at 2026-11-15 18:50:38 (+07), serving `main-GXJTVSQK.js`; its release/version IDs were not captured. Select that release in Firebase Console Hosting history if rollback is needed.
- Hosting only; no application-data, Auth, Firestore-rule or billing change. Signed-in browser acceptance was not performed.
## Whitespace search and clear undo release (2026-11-15)

- Owner approved committing all current UI changes, including the bug-report PDF, pushing to NaphatTor/guild-burapa-UI main, and publishing Firebase Hosting.
- Source commit `ed05797`: flower/member search ignores whitespace, spaced duplicate flower names are not offered as new flowers, the empty clear button is disabled, and clearing moves focus to undo. Includes regression tests and the supplied bug-report PDF.
- All UI test suites and production build passed using Node 24.22.1. Angular continues to warn about configured iOS Safari 15.6-15.8; physical iOS acceptance was not performed.
- Published at 21:55:27 (+07): Hosting release `1794754527192000`, version `de5665ccccb8b32c`. Main changed from `main-RSLLIEOG.js` to `main-LUGAMUVS.js`. All eight live JavaScript files matched local SHA-256; `/inventory/member`, `/inventory/overview` and `/admin` returned 200 with the new app shell.
- Rollback target: previous Hosting release `1794746745547000`, version `33c886768fe98dbd`, serving `main-RSLLIEOG.js`.
- API readiness was 200 before publication. No API source changes or Render deployment occurred; the documented deploy.env is still absent. No application-data, Auth, Firestore-rule or billing change. Signed-in browser acceptance remains unverified.

## SVG assets release (2026-12-03)

- Published UI commit `586b414b2673fd61ac2afa6d866f7d2ed9278006` from `main` to Firebase Hosting project `burapa-ed6dd`. All UI test suites and the production build passed with Node 24.22.1.
- The main bundle changed from `main-ORGRFUTD.js` to `main-PIBTF4Q6.js`. SHA-256 matched the local build for the live main bundle, `assets/icons/moon.svg` and `assets/flowers/flower-bloom.svg`. Signed-out Chrome showed the login form after visiting `/admin`.
- The configured Hostless API returned 200 for health and readiness, and 401 for the unauthenticated profile with the Hosting origin allowed. This was a Hosting-only release. The API revision was not established by those probes.
- Rollback target: the previous live Hosting release shown at 2026-11-29 21:41:22 (+07), serving `main-ORGRFUTD.js`. Select that release in Firebase Console Hosting history if rollback is needed.
