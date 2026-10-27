# Angular API integration

Contracts were checked against [ADMIN_API.md in API](https://github.com/NaphatTor/guild-burapa-API/blob/main/ADMIN_API.md), the backend controller mappings,
Java response records, `AdminRequests`, and the existing JSON error codes. No backend files were changed.

| Service | Method / backend path under `/api/v1` | Response |
| --- | --- | --- |
| `AuthApiService.me` | GET `/auth/me` | AuthProfile |
| `MemberApiService.list` | GET `/members` | MemberSummary[] |
| `MemberApiService.getSeeds` | GET `/members/{memberId}/seeds` | SeedInventory |
| `MemberApiService.saveSeeds` | PUT `/members/{memberId}/seeds` | SeedInventory |
| `FlowerApiService.list` | GET `/flowers` | FlowerSummary[] |
| `FlowerApiService.create` | POST `/flowers` | FlowerSummary (201) |
| `InventoryApiService.list` | GET `/inventory` | InventoryRow[] |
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

API requests have a 10-second timeout and return ApiError with a safe code, status and Thai message.
Raw payloads, passwords, tokens, SDK details and backend error bodies are not retained or logged by this layer.
There is no automatic retry of writes. A timeout does not establish whether a server-side write committed.

`apiRequestState(request$)` provides reusable loading, success/data and error states.
An empty array is successful data; request failures remain errors. Use it inside switchMap for member/search changes
so cancelled requests cannot publish stale state. Member Seeds, Guild Overview and Admin now call these API services;
the legacy localStorage inventory service remains untouched and unused by those screens.

## Verification and remaining acceptance

- Node 24.22.1; Angular/CLI 22.2.3.
- `npm run build`: passed (production bundle).
- `npm run test:auth`: 9 passed.
- `npm test`: all 51 tests passed (44 class/service tests and 7 Angular TestBed DOM regressions).
- `npm run test:api`: 8 passed, using in-process HTTP/Firebase test doubles.
- `npm run test:dom`: actual component templates render automatically after async success/error and debounce;
  it covers Member Seeds, Overview, and Admin without forcing another render after responses.

Prior Phase 3 checks passed against local Auth/Firestore emulators: 13 API groups and 8 real Angular HttpClient groups,
including authorization, nullable PATCH, reset 204, and concurrent seed save conflict. Member Seeds was also checked through
actual services/interceptor against the emulator. Current browser rechecks cover the three integrated pages. No production
Firebase requests or deployment are part of these validations. DTO declarations are compile-time types, not runtime schemas.
Production apiBaseUrl intentionally remains the placeholder and is a deployment blocker. Migration, two-device and redeploy
acceptance, backup/restore, rollback, and a committed repeatable full emulator harness remain pending.
