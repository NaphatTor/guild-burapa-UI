# Legacy data migration and recovery

The authoritative plan is [section 11 of the main plan](../database-api-plan.md). Export preparation lives in this UI repository; validation/import lives in the [API repository](https://github.com/NaphatTor/guild-burapa-API). The original importer remains Emulator-only. A separate explicit production starter CLI was subsequently reviewed and used; see the current deployment and recovery evidence below. No browser localStorage export has been provided or read during implementation.

## Confirmed source for the current migration

On 2026-10-27 the owner confirmed that nobody has entered real inventory data in the old application: the displayed data is the repository starter. **Use starter only for this migration. No browser URL/profile search or localStorage export is needed.** The browser-snapshot instructions below are retained only for a future, explicitly supplied source; do not merge snapshots or add starter fallback to actual data without review.

Prepare a new starter-only export with the command below, preserve a byte-identical backup in a sibling folder outside both repositories (for example `../guild-migration-backups/`), and compare SHA-256 hashes. Keep the working export and reports in ignored `migration-private/`. Never modify the starter TypeScript source to perform migration.

Confirmed-source recheck: 13 members, 65 flowers, 79 seed links; zero invalid records, warnings or duplicates. Offline validation passed. Read-only Emulator preview found the complete previously imported set; both subsequent apply runs created/updated zero records, with 13/65/79 unchanged. This reused the local suite at 8083; no production, account provisioning or deployment was performed. Exports/reports/backups remain outside Git.

## Sources and format

The preserved service is `src/app/modules/flower-inventory/services/legacy-browser-flower-inventory.service.ts`; starter members are in `src/app/modules/flower-inventory/data/starter-guild-members.ts`. The flower catalog is derived from the starter seeds. Check these paths against the repository if locating the retained service.

The old browser format uses two JSON-array values:

- `guild-seed-v4-members`: `{id, gameName, nickname, active, seeds: string[]}` records.
- `guild-seed-v4-extra-flowers`: additional flower-name strings.

The existing service overlays saved seeds onto starter members by ID/name, with a name fallback. Export preparation retains saved records, including unmatched names and reused legacy IDs, for explicit validation instead of silently discarding them. A saved member's seeds replace its starter seed list. Missing members fall back to starter records with a warning when browser snapshots were supplied. The starter flower catalog is retained alongside extra flowers.

Repository starter inspection on 2026-10-27 found **13 members, 65 unique flowers, 79 member/flower seed links** and no invalid/duplicate records. The earlier plan's larger catalog estimate is not present in this source; a complete catalog must be supplied if more flowers are expected. These counts describe repository data, not a user's current browser inventory.

## 1. Optional future browser export without changing the old browser

Open the old application's **exact original origin** in your own browser. `localhost`, `127.0.0.1`, and different ports have separate storage. Copy the contents of [export-browser.js](../scripts/migration/export-browser.js) into that page's DevTools console and run it manually.

The helper reads only the two keys above and downloads `legacy-export-<timestamp>.json`. It does not write/remove localStorage, read Firebase Auth storage, contact a server, or include passwords/tokens. Preserve the original download as a backup outside Git. Do not upload it to an issue or paste it into logs.

Place a working copy inside the UI repository's ignored `migration-private/` directory. Keep exports, mappings and generated reports inside that directory in either repo. Reports contain member names and IDs. The ignore rules are a safeguard; always inspect staged files before committing. Never put credentials into an export.

From the UI root with Node 24.22.1:

```powershell
# Starter only; this does NOT read a browser.
npm run migration:export -- --output migration-private/starter-export.json

# A supplied browser snapshot plus starter fallback.
npm run migration:export -- --browser migration-private/legacy-export-device-a.json --output migration-private/combined-export.json

# Multiple supplied devices; preserve their original files for review.
npm run migration:export -- --browser migration-private/legacy-export-device-a.json --browser migration-private/legacy-export-device-b.json --output migration-private/multi-device-export.json
```

Output files must be new and under `migration-private/`; existing files are never overwritten. Malformed JSON, unexpected snapshot keys and unexpected member fields are rejected. Field types, conflicting identities and normalized duplicates are checked by the API dry-run. Export preparation does not imply validation passed.

The canonical version-1 envelope is illustrated with fictional data only:

```json
{
  "schemaVersion": 1,
  "exportedAt": "2026-10-27T00:00:00Z",
  "members": [{"legacyId": "m1", "gameName": "Fixture Member", "nickname": null, "active": true}],
  "flowers": ["Fixture Rose"],
  "memberSeeds": [{"gameName": "Fixture Member", "flowerNames": ["Fixture Rose"]}]
}
```

Optional `sources` and `warnings` metadata are generated by the preparation tool. Original snapshot files are not accepted directly by the Java importer; prepare the canonical envelope first.

## 2. Validate offline, then preview the Emulator

Build the API with **Java 25 LTS** and Maven as described in its README. No credential is required. Set JAVA_HOME to your installed JDK 25 directory (the path below is an example). From the API root:

```powershell
$env:JAVA_HOME = 'C:\tools\temurin-25'
$env:GOOGLE_APPLICATION_CREDENTIALS = ''
$env:RUN_FIREBASE_LIVE_SMOKE = 'false'

# Default: offline validation only, no Firebase client/network or writes.
./scripts/migrate.ps1 -InputFiles ../guild-burapa-UI/migration-private/combined-export.json -Report migration-private/offline-review.json

# Reuse the existing local suite; do not start a second Emulator Suite.
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8083'
./scripts/migrate.ps1 -InputFiles ../guild-burapa-UI/migration-private/combined-export.json -CheckEmulator -Report migration-private/emulator-preview.json
```

Only `127.0.0.1:8083` or `localhost:8083` is accepted for Emulator operations, with fixed project `burapa-ed6dd`. A missing host, other port, URL or cloud hostname is rejected before creating the client. Auth remains at 9098, backend 8082, UI 4201 and Emulator UI 4001. Nothing starts/stops services on 8080 or 4200.

Stdout shows counts of members, flowers, seed links, invalid issues, warnings and duplicate records. The private report has issue codes/array locations and the proposed `memberMapping`. Emulator preview adds `created`, `updated`, `unchanged`, `skipped` counts. Invalid data blocks the whole apply rather than silently skipping it; skipped is currently zero. Offline mode cannot classify existing Firestore data and reports changes as `not-read-offline`. Exit codes: 0 valid/completed, 2 rejected arguments/data/preflight, 3 operational failure. Unparseable input fails before a report can be generated and never prints input contents.

### Identity and conflict review

- Member names use NFC plus trim, preserving case. New member IDs are `legacy-` plus a SHA-256/base64url hash of that exact name. A reused old `m1` with different names remains separate members and produces a warning.
- The same name with different old IDs needs an explicit reviewed mapping. Conflicting active/nickname values block import. Renamed members and existing Firestore members with other IDs also require review; the tool does not infer identity from a nickname.
- Flower normalization uses the existing backend's NFC/whitespace/lowercase rule and deterministic document ID. Normalized duplicates collapse, are counted and warned. Invalid names/types, unknown seed owners and more than 400 seed links per member block apply.
- Multiple exports union seed sets with warnings when they differ. This can retain a seed removed on another device: decide which snapshots are authoritative before applying. No deletion is inferred from absence.
- Existing member/flower metadata is preserved, including inactive members and nicknames. Imported links to an inactive flower require review. Existing and imported seed unions must stay within 400.

To bind a reviewed legacy identity to an existing member, create a **private** mapping file with fictional shape:

```json
{"members": {"Fixture Member": "existing-member-id"}}
```

Pass `-Mappings migration-private/member-mappings.json` to preview and apply. Keys must match the normalized exact game name; two identities cannot map to one member ID. Inspect the target first. A mapping approves identity reuse; it does not overwrite target metadata. Keep the same approved mapping on every rerun.

## 3. Explicit Emulator apply and rerun

Review warnings and the private mapping, pause local writers, then run from API root:

```powershell
./scripts/migrate.ps1 -InputFiles ../guild-burapa-UI/migration-private/combined-export.json -Apply -Report migration-private/first-apply.json
./scripts/migrate.ps1 -InputFiles ../guild-burapa-UI/migration-private/combined-export.json -Apply -Report migration-private/second-apply.json
```

Use `-Mappings` on both calls if approved mappings were needed. Each report path must be new. The order is members, flowers, seeds. Transactions create missing documents only; seed additions increment `seedVersion` once per changed member. The same input/mappings must yield zero created/updated records on the second run, with unchanged timestamps/version. Added flowers have `createdByUid: null` and `migrationSource: legacy-export-v1`; no historical creator UID is invented.

No accounts, Auth users or roles are imported; no collection is deleted and no existing seed is removed. A failed apply can leave additive partial progress: inspect the report/state and rerun after resolving the cause. There is no automatic destructive rollback. Source snapshots/localStorage are never cleared. Emulator data is temporary; this is not a production backup or persistence test.

## 4. Member accounts and the first ADMIN

Account ownership uses Firebase UID → `users/{uid}.memberId`, which must be a real Firestore member document ID. Do not reuse the old `m1` blindly. Take IDs from the private migration mapping. Usernames are separate from game names and must be chosen by the owner; the tool never invents login accounts/passwords.

Reuse an existing local ADMIN when available. If no ADMIN exists, the following is a **manual Emulator-only bootstrap**, not an application endpoint or authorization to change production:

1. Verify Emulator UI at `http://127.0.0.1:4001`, project `burapa-ed6dd`, Auth 9098 and Firestore 8083. Choose a lowercase username matching `[a-z0-9._-]{3,50}`; ensure neither its Auth identity nor username reservation already exists.
2. In the local Auth Emulator UI create an enabled email/password user with `<username>@burapa-ed6dd.firebaseapp.com`. Enter a private password of 6–20 characters locally; never put it in Git/export/report. Copy that local user's UID.
3. In the local Firestore Emulator UI create `users/{uid}` with matching `uid`, `username`, `internalEmail`, `role: "ADMIN"`, `memberId: null`, `active: true`, `provisioning: false`, and Timestamp fields `createdAt`/`updatedAt`.
4. Create `usernames/{username}` with matching `uid`, `username`, `role: "ADMIN"`, `memberId: null`, `state: "ACTIVE"` and Timestamp fields `createdAt`/`updatedAt`. Recheck both documents and the Auth UID before logging in. Do not overwrite an existing reservation/profile.
5. Log in through Angular 4201 and verify `/auth/me` returns ADMIN. Through `/admin`, create MEMBER accounts using the reviewed migration member IDs, or patch a verified existing account UID's `memberId`/role. The API has no account-list endpoint: obtain existing UIDs from the local Auth Emulator, never guess them. Inactive members must be reviewed before assigning MEMBER accounts.

Role changes remain protected by the backend. The importer does not perform this bootstrap. A real first ADMIN, real account/member mapping and production bootstrap require owner decisions and separate authorization; none was performed here.

## Evidence and pending decisions

Checked locally on 2026-10-27:

- UI export tests: 5 network-free tests, including browser-helper storage preservation against fictional jsdom storage.
- API: 8 migration validation tests and one opt-in Emulator integration test with 3 fictional members/5 flowers, dry-run no-write assertion, repeat import, additive union, metadata preservation and unchanged users count.
- Starter-only CLI offline dry-run: 13 members/65 flowers/79 links, 0 invalid, 0 warnings, 0 duplicates. Emulator first apply created those counts; second apply created/updated zero, with 13/65/79 unchanged.

Run the repeatable importer integration test against the existing local Firestore Emulator:

```powershell
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8083'
$env:RUN_MIGRATION_EMULATOR_TEST = 'true'
$env:RUN_FIREBASE_LIVE_SMOKE = 'false'
$env:GOOGLE_APPLICATION_CREDENTIALS = ''
mvn clean verify
```

It leaves uniquely named fictional fixtures in the Emulator and does not delete existing data. With Java 25 LTS the suite contains 62 tests: 61 pass with this opt-in enabled and the live credential smoke is skipped. Without the Emulator opt-in, 60 pass and both optional tests are skipped. This importer test does not replace a full API/browser integration harness.

For the confirmed starter-only source, no actual browser export or snapshot-selection decision is outstanding. If real browser data is supplied later, review its authoritative source and any identity/metadata conflicts before merging; the existing browser preparation command includes starter fallback and must not be applied automatically. Any catalog expansion beyond these 65 flowers is separate work. The preceding migration evidence is dated 2026-10-27. Subsequently, the approved production starter import and zero-change rerun completed, the first ADMIN was provisioned, and UI/API were deployed on Spark/Render Free with the real HTTPS API URL. MEMBER ownership still requires an owner-selected username and member mapping; imported historical creators remain null. Two-device/restart/redeploy persistence, full production restoration and release rollback rehearsal remain **pending**. This guide does not grant new production writes or deployment approval.


## Live MEMBER acceptance and recovery (2026-10-28)

Read-only production inspection found one ADMIN profile and no MEMBER profile. Ask the owner for username and the exact member before provisioning; never choose a member automatically. Password creation and login are performed by the owner directly in the HTTPS UI, with no password/token in chat, reports or Git. This describes the initial inspection. The owner subsequently approved an isolated synthetic member/account and secure random password, with exact-ID cleanup; the completed evidence is below.

Before any live seed save, follow the [API backup/restore/rollback guide](https://github.com/NaphatTor/guild-burapa-API/blob/main/docs/backup-restore-rollback.md): preserve complete target/other-member snapshots outside Git, pin the original seed set and version, perform bounded checks with a MEMBER token, and restore/read back the original set in a cleanup path. Normal compensating saves advance seedVersion; never rewind production version counters or replay the additive importer to undo a test. Do not claim completion until the browser reload matches the original set.

Synthetic tagged-snapshot restoration is rehearsed separately in API `BackupRestoreEmulatorTest` at loopback 8083; it never consumes production backups or credentials. It is not a production restore utility. Native Emulator exports and the tagged operator snapshot have different formats. Full-production recovery and actual Hosting/Render rollback remain pending. Current deployment evidence is in [firebase/deployment.md](../firebase/deployment.md).


Live acceptance completed after explicit approval for a separate synthetic member and temporary MEMBER account. Password login/session/logout, own seeds, direct cross-member/Admin denial, Overview/search and natural idle/manual-retry recovery passed on Hosting/Render. Both direct API and UI writes were compensated to the original empty synthetic seed set and reloaded before deletion. Exact-ID SDK cleanup removed all test resources, restored the original Auth UID set and verified all 160 pre-existing Firestore documents (fields and update times) unchanged. The temporary password file was removed; no private backup or IDs are in Git. See [current browser evidence](../firebase/deployment.md#live-member-acceptance-and-cleanup-2026-10-28). Full production restore and release rollback remain pending.
