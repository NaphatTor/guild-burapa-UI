# Google registration with member-chosen credentials

Existing approved Google UID: sign in and enter the inventory. New Google UID: choose game name, username and password, confirm password, then wait for ADMIN approval. Existing username accounts still link Google from their signed-in account; no account is matched or merged by a typed game name.

The UI posts only `{gameName, username}` to `/api/v1/auth/registration`. The API transaction reserves the normalized username in `usernames` with state `REGISTRATION` and saves a `SETUP` request. The UI links an EmailAuthProvider credential directly to the current Firebase Google UID using the existing internal username email scheme, then repeats the POST. The API verifies the Firebase account has both Google and the matching password credential before moving the request to `PENDING`. Passwords never enter the API, Firestore, logs or browser storage.

`SETUP` is resumable with the reserved game name and username. A lost Firebase response does not replace an already linked password. Duplicate usernames and existing/disabled application profiles cannot register over an existing account. PENDING, REJECTED and APPROVED requests cannot be reopened by resubmission. Partial setup never appears in the admin approval queue and never creates an authorized profile.

ADMIN sees the chosen username as read-only, selects an existing active member, and approves. The backend enforces the chosen username, prevents a second account claiming an existing member, and updates the username reservation and MEMBER profile atomically. Legacy pending Google-only requests retain the existing admin-chosen username flow.

Release: deploy matching API and UI revisions together only after explicit deploy authorization. Google must be enabled in Firebase Authentication, and Email/Password must remain enabled. This work does not deploy or modify production provider settings.

Validation: UI auth and DOM suites, Angular production build, RegistrationServiceTest, Google-first password-linking SDK emulator test, and RegistrationOnboardingEmulatorTest against exact local Auth 9098 / Firestore 8083 endpoints with synthetic accounts only. The onboarding emulator test uses the existing RUN_TRANSACTION_EMULATOR_TEST opt-in and requires GOOGLE_APPLICATION_CREDENTIALS unset in its test process.
