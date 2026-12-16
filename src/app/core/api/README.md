# Angular API integration

Contracts were checked against [ADMIN_API.md in API](https://github.com/NaphatTor/guild-burapa-API/blob/main/ADMIN_API.md), the backend controller mappings,
Java response records, `AdminRequests`, and the existing JSON error codes. No backend files were changed.

| Service | Method / backend path under `/api/v1` | Response |
| --- | --- | --- |
| `AuthApiService.me` | GET `/auth/me` | AuthProfile |
| `MemberApiService.list` | GET `/members` | MemberSummary[] |
| `MemberApiService.getSeeds` | GET `/members/{memberId}/seeds` | MemberFlowerInventory |
| `MemberApiService.saveSeeds` | PUT `/members/{memberId}/seeds` | MemberFlowerInventory |
| `FlowerApiService.list` | GET `/flowers` | FlowerSummary[] |
| `FlowerApiService.create` | POST `/flowers` | FlowerSummary (201) |
| `InventoryApiService.list` | GET `/inventory` | GuildFlowerInventoryRow[] |
| `AdminApiService.createAccount` | POST `/admin/accounts` | AccountSummary (201) |
| `AdminApiService.patchAccount` | PATCH `/admin/accounts/{uid}` | AccountSummary |
| `AdminApiService.resetPassword` | POST `/admin/accounts/{uid}/reset-password` | void (204, no body) |
| `AdminApiService.createMember` | POST `/admin/members` | MemberSummary (201) |
| `AdminApiService.patchMember` | PATCH `/admin/members/{memberId}` | MemberSummary |

Requests and responses are defined in `api.models.ts`; list responses are bare arrays.
`AccountSummary` and `/auth/me` share the existing AuthProfile type. MEMBER account creation requires memberId;
ADMIN may omit it or use null. PATCH preserves omitted fields, and explicit null clears nullable fields.
The backend remains responsible for validation and authorization, including preventing username changes.

## Token and errors

AppModule registers `firebaseBearerInterceptor`. It attaches a fresh Firebase token only to the configured API origin
and path boundary, including `/auth/me`. ApiTokenService reads FirebaseAuthClient directly, so bootstrapping the server
profile does not wait on AuthService's own profile-loading state. Signed-out users and account changes during token
retrieval fail before transport. External requests do not receive a token from this interceptor.

Reads have a 30-second per-attempt deadline and at most two bounded retries for transient failures; writes have a 25-second deadline and no automatic retry. Requests return ApiError with a safe code, status and Thai message.
Raw payloads, passwords, tokens, SDK details and backend error bodies are not retained or logged by this layer.
There is no automatic retry of writes. A timeout does not establish whether a server-side write committed.

`apiRequestState(request$)` provides reusable loading, success/data and error states.
An empty array is successful data; request failures remain errors. Use it inside switchMap for member/search changes
so cancelled requests cannot publish stale state. Member Seeds, Guild Overview and Admin now call these API services;
the legacy localStorage inventory service remains untouched and unused by those screens.

## Verification and remaining acceptance

The latest local release-preparation checkpoint is [save-recovery.md](../../../../firebase/save-recovery.md). Angular tests cover actual HttpClient/interceptor behavior and AOT/TestBed DOM rendering; the API repository owns the repeatable [real DAO/SDK Emulator suite](https://github.com/NaphatTor/guild-burapa-API/blob/main/scripts/emulator-transactions.md). These are separate layers, not a claim of a real-browser lost-response end-to-end test.

Production apiBaseUrl is https://guild-burapa-api.onrender.com/api/v1 with Emulator disabled. No production requests or deployment are part of this release preparation. DTO declarations remain compile-time types. Two-device/post-redeploy persistence, production restore, actual release rollback and RAM/load acceptance remain pending; see the deployment guides for historical evidence separately.

Seed PUT timeout/network/server failures are ambiguous: Member Seeds preserves the draft and reads back version/data without replaying the write. Same-version or unavailable reads stay unconfirmed and locked. Matching newer data requires explicit acceptance; conflicting newer data requires a confirmed reload. No operation receipt exists, so readback does not prove which request wrote matching data.
