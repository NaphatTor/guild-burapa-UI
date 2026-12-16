# Seed save: lost response and reconciliation

Scope: Member Seeds, including an ADMIN editing seeds. Existing seed GET/PUT and JSON contracts remain unchanged. No new collection, operation ID, automatic write retry or timeout extension was added. Account/reset-password writes remain non-retrying; this is not a general mutation recovery framework.

Flow:

1. A normal PUT captures the member, expectedVersion and desired flower IDs. A success response is the only direct confirmation of that request's save.
2. Network loss, timeout, HTTP 408 or server/dependency failure may occur after commit. Preserve the draft, selected member, search, original version and baseline; disable seed edits, additional saves and member switching. Do not say the server failed to save.
3. Read the same member through the existing authenticated GET. Safe-read timeout/retry stays bounded by the existing interceptor. There is no repeated write or unbounded polling.
4. Higher version and the desired set: show that **current data matches the submitted draft**, not that the original request is proven successful. Explicit "use verified data" adopts that snapshot/version and unlocks editing. A subsequent external write still produces a normal optimistic 409 on the next save.
5. Higher version and a different set: conflict. Keep the draft, do not merge or overwrite. The user must explicitly confirm loading/discarding the draft before choosing again.
6. Same/lower version, inconsistent snapshot or failed read: **unconfirmed**. An unchanged read proves only that the write had not committed when that snapshot was read. The old transaction can still commit later. Keep the draft and lock writes; offer another safe verification read. Never silently interpret this as final failure or enable resubmission.
7. Definitive rejection such as 400/409 follows the existing validation/conflict flow. 401/403 lock write access. Verification cannot grant permissions. Same-UID profile outages preserve the draft but pause controls; logout, account change or actual denied profile clears the old account's in-memory data and cancels its callbacks.

## Limits and operator response

The existing API has no per-operation receipt/idempotency key. Matching data/version cannot identify the writer, and unchanged data cannot establish final non-commit. The UI intentionally retains "unconfirmed" rather than inventing success/failure. An indefinitely unresolved case requires an operator to check read-only service health and the latest member/version; no blind resubmit or restore. Do not add paid infrastructure or bypass authorization to resolve it.

Drafts/recovery context are **in memory on the current page**, not durable browser storage. Navigating away, browser refresh/closure or logout discards them; the server request may still finish. Stay on the page and use verification first. No legacy localStorage is read, changed or cleared. In-memory account cleanup is not cancellation/rollback of an already accepted server transaction.

The write deadline remains a client wait limit, not server cancellation. It was 10 seconds when this note was written and is 25 seconds since commit 06f0a79, so the client now waits longer than Backend SeedDao, which can await a transaction for 20 seconds and does not claim that a timeout cancels the underlying SDK transaction. A longer client wait still does not prove the outcome, so the uncertain-write read-back is unchanged.

## Evidence

Regression tests were added and failed on the old component before the recovery flow was implemented. Unit tests cover late commit observation, same-version uncertainty, newer conflicts, dependency/read failure, no duplicate PUT, explicit snapshot acceptance, rejected access and logout/account-switch cleanup. AOT/TestBed DOM tests assert visible draft/chips, disabled buttons, uncertainty/match messages and explicit acceptance rather than only checking class fields.

[API transaction tests](https://github.com/NaphatTor/guild-burapa-API/blob/main/scripts/emulator-transactions.md) run actual SDK/DAO transactions against the Auth/Firestore Emulator, including a real late commit following an unchanged read. Standalone MockMvc exercises real controller/service/DAO status/envelope responses. These and the frontend tests are separate layers; they are not a full real-browser network-loss test or production smoke. No production data was read or changed for this release preparation.
