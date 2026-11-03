# Google sign-in and registration

This change adds Google through the existing Firebase Authentication project. LINE is not implemented.

## User flow

- Existing members: sign in with the existing username/password, then choose **ผูก Google กับบัญชีนี้** above the page content. Choose the Google account to use. Firebase links it to the same UID, so role, member mapping and inventory stay attached to the existing account.
- New members: choose **เข้าสู่ระบบ / สมัครด้วย Google**, enter a game name, and submit a registration request. They remain unable to read/write inventory until approval.
- Administrators: open **จัดการบัญชีและสมาชิก**, review **คำขอสมัครด้วย Google**, set an unused username, and select the active member's `memberId`. Create a member first if needed. Approval grants MEMBER only; roles remain managed through the existing account editor.
- A member already mapped to any account cannot be claimed by a new registration, even if that account is inactive. Existing members must link from their original account. No automatic merge by email/game name occurs. If Google was already used to create a separate Firebase account, linking reports that the credential is in use; an operator must investigate the two UIDs before any manual recovery.
- Pending users can choose **ตรวจสอบสิทธิ์อีกครั้ง** after approval. Rejected requests require contacting an administrator.

## Enable for production

Code is prepared locally; this document does not imply production was changed or deployed.

1. Firebase Console → Authentication → Sign-in method → Google: enable the provider and select the support email. No Identity Platform upgrade is needed for the built-in Google provider.
2. Authentication → Settings → Authorized domains: verify the actual Hosting/custom domains. Add localhost only when testing against real Firebase deliberately; local development uses the Auth Emulator instead.
3. Deploy the API version containing registration routes before deploying the UI. Existing username/password sign-in remains available.
4. On a test member, verify linking, sign-out, Google sign-in and original username/password sign-in. Test a new Google request, pending denial, approval and logout/login on mobile and desktop. Verify cancelled/blocked popups show a useful message. These real-provider checks require the provider to be enabled and are not covered by mocked UI tests.

The sign-in uses Firebase's popup flow. Allow popups for the app. Test from a normal browser; third-party embedded browsers may restrict OAuth windows.

## Data and access

`registrations/{firebaseUid}` stores `uid`, `gameName`, provider-derived `email`, `status`, and timestamps. Review adds `reviewedBy`. Pending registration never creates a `users` profile. Approval atomically creates `users/{uid}`, reserves `usernames/{username}`, and marks the request APPROVED. The backend rejects extra client fields such as role/active/memberId on submission.

GET/POST `/auth/registration` require a verified Firebase token but do not require an application profile; they receive an identity without MEMBER/ADMIN roles. They verify the linked Google provider on the server. All existing inventory/admin routes still require an active profile. The pending admin list reads at most 100 requests; reload after reviewing a batch.

## Local checks

Use Node 24.22.1 and Java 25. From UI: `npm run build`, `npm test`.

With the local Auth Emulator on 127.0.0.1:9098: `node tests/google-auth-emulator.mjs`. This uses synthetic accounts only and checks UID preservation and original password login after linking Google.

From API: `mvn verify`. RegistrationServiceTest covers pending-only submission, repeat submission, disabled/non-Google accounts, approval and member/username conflicts. SecurityFoundationTest verifies that onboarding access cannot authorize inventory/admin endpoints.

References: [Google provider](https://firebase.google.com/docs/auth/web/google-signin), [account linking](https://firebase.google.com/docs/auth/web/account-linking).

## Verification on 2026-11-03

- Production UI build passed. All existing UI suites passed; after adding Google cases, auth passed 17/17 and DOM passed 34/34.
- Auth Emulator passed Google linking, same UID on Google sign-in, and original synthetic-email/password sign-in after linking. The Emulator was stopped after the test.
- API targeted checks passed 28/28 (RegistrationServiceTest, SecurityFoundationTest, AdminApiTest).
- Full API `verify` ran 196 tests: 177 passed, 17 opt-in tests skipped, and two existing ProductionMigrationCliTest cases errored with `OUTPUT_MUST_BE_OUTSIDE_GIT`. The full API build is therefore not reported as passing. Those migration checks were not changed or bypassed.
- Real Google OAuth popup, production provider settings, mobile browser behavior and production deployment have not been exercised.

Pre-deploy follow-up: full API `verify` passed (196 run, 179 passed, 17 opt-in skipped) with Java's temporary directory set to `C:/Users/Public/Documents/burapa-tests`, outside the unrelated Git checkout at the Windows user-profile root. No test or migration guard was bypassed. The final UI suites passed 124/124 and the production build passed, including the uniform 16px Google sign-in spacing.

## Release progress — 2026-11-03 (+07)

UI source `004e1f687f6cac0e054e0fa85bacf7b9e57b67fd` and API source `a52676e370a293a41301ee87432f5903ed4ebf89` were committed and pushed under the owner's deployment authorization. The API is Live on Render deployment `dep-dbkvc2d9fdbs73cetc4g`; readiness 200 UP and missing-token profile/registration 401 were checked. Hosting publication remains pending: this machine's Firebase CLI still reports no authorized accounts, independently of the signed-in Firebase Console browser session. Console inspection showed only Email/Password enabled; Google still needs enabling before real Google sign-in can work.

The prepared production build has `main-EPLDZU2X.js`, contains no 127.0.0.1 / :8082 / :9098 matches, and passed all 124 UI checks. At inspection, Hosting still served the previous `main-T44XS7ZH.js`; no Hosting deployment success is claimed.

### Hosting published after CLI login

The owner completed Firebase CLI login and Hosting-only deployment of UI `00608ffa9e6a0498c7cd918d74409c03866f5b56` (runtime `004e1f6`) succeeded on 2026-11-03 (+07). Firebase reported version finalized / release complete for `burapa-ed6dd`, publishing 41 build files to https://burapa-ed6dd.web.app. Live HTML now references `main-EPLDZU2X.js`; its downloaded SHA-256 exactly matches the prepared local production build. API readiness returned 200 UP and registration without a token returned 401 after publication. Previous Hosting bundle for identifying the rollback release: `main-T44XS7ZH.js`.

This supersedes the earlier Hosting-authentication blocker. Google provider enablement remains pending from the last Console inspection; deployment alone does not enable it or prove real Google OAuth acceptance. No production account was created/linked and no member data was changed during deployment.
