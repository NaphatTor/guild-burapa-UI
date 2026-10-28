# Experimental Hosting deployment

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
