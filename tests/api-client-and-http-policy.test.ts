import '@angular/compiler';
import { ApiAuthRejectionEvents } from '../src/app/core/api/api-auth-rejection-events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EnvironmentInjector, Injector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { BehaviorSubject, NEVER, Observable, Subject, TimeoutError, defer, firstValueFrom, of, switchMap, throwError, toArray } from 'rxjs';
import { TestScheduler } from 'rxjs/testing';
import { BACKEND_HTTP_POLICY, DEFAULT_BACKEND_HTTP_POLICY, backendHttpPolicy } from '../src/app/core/api/api-retry-and-timeout-policy';
import type { User } from 'firebase/auth';
import { FirebaseAuthClient } from '../src/app/core/auth/firebase-auth.client';
import { API_BASE_URL, AdminApiService, ApiClient, ApiError, ApiTokenService, AuthApiService,
  FlowerApiService, InventoryApiService, MemberApiService, apiRequestState, firebaseBearerInterceptor,
  isApiUrl, toApiError } from '../src/app/core/api';

const base = 'http://localhost:8081/api/v1';
const injector = (providers: Parameters<typeof createEnvironmentInjector>[0]) =>
  createEnvironmentInjector([ApiAuthRejectionEvents, { provide: BACKEND_HTTP_POLICY, useValue: { ...DEFAULT_BACKEND_HTTP_POLICY, retryDelayMs: 0 } }, ...providers], Injector.create({ providers: [] }) as EnvironmentInjector);
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

test('API services send exact backend methods, paths and DTO bodies only when subscribed', async () => {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  const response = { uid: 'uid', username: 'member1', role: 'MEMBER', memberId: 'member-1', active: true };
  const http = Object.fromEntries(['get', 'post', 'put', 'patch'].map((method) => [method,
    (url: string, body?: unknown) => { calls.push({ method, url, body }); return of(response); }
  ]));
  const di = injector([ApiClient, AuthApiService, MemberApiService, FlowerApiService, InventoryApiService, AdminApiService,
    { provide: API_BASE_URL, useValue: base }, { provide: HttpClient, useValue: http }]);
  try {
    const auth = di.get(AuthApiService), members = di.get(MemberApiService), flowers = di.get(FlowerApiService);
    const inventory = di.get(InventoryApiService), admin = di.get(AdminApiService);
    const createAccount = { username: 'member1', temporaryPassword: 'test123', role: 'MEMBER' as const, memberId: 'member-1' };
    const save = { expectedVersion: 3, flowerIds: ['flower-1'] };
    const requests: [Observable<unknown>, string, string, unknown?][] = [
      [auth.me(), 'get', '/auth/me'], [members.list(), 'get', '/members'],
      [members.getSeeds('member-1'), 'get', '/members/member-1/seeds'],
      [members.saveSeeds('member-1', save), 'put', '/members/member-1/seeds', save],
      [flowers.list(), 'get', '/flowers'], [flowers.list(true), 'get', '/flowers?includeInactive=true'], [flowers.create({ name: 'Flower' }), 'post', '/flowers', { name: 'Flower' }],
      [inventory.list(), 'get', '/inventory'], [admin.createAccount(createAccount), 'post', '/admin/accounts', createAccount],
      [admin.patchAccount('uid', { active: false }), 'patch', '/admin/accounts/uid', { active: false }],
      [admin.resetPassword('uid', { temporaryPassword: 'test123' }), 'post', '/admin/accounts/uid/reset-password', { temporaryPassword: 'test123' }],
      [admin.createMember({ gameName: 'Player' }), 'post', '/admin/members', { gameName: 'Player' }],
      [admin.patchMember('member-1', { nickname: null }), 'patch', '/admin/members/member-1', { nickname: null }]
    ];
    assert.equal(calls.length, 0);
    for (const [request, method, path, body] of requests) {
      await firstValueFrom(request);
      assert.deepEqual(calls.at(-1), { method, url: base + path, body });
    }
    assert.equal(calls.length, 13);
  } finally { di.destroy(); }
});

test('production URL placeholder fails before transport and document paths cannot traverse', async () => {
  let calls = 0;
  const di = injector([ApiClient, MemberApiService, { provide: API_BASE_URL, useValue: 'https://REPLACE_WITH_BACKEND_HOST/api/v1' },
    { provide: HttpClient, useValue: { get: () => { calls++; return of([]); } } }]);
  try {
    await assert.rejects(firstValueFrom(di.get(MemberApiService).list()), (error: ApiError) => error.code === 'BACKEND_NOT_CONFIGURED');
    assert.throws(() => di.get(MemberApiService).getSeeds('../other'), (error: ApiError) => error.code === 'INVALID_REQUEST');
    assert.equal(calls, 0);
  } finally { di.destroy(); }
});

test('Bearer token is attached only to the exact backend origin and API path boundary', async () => {
  let tokenCalls = 0;
  const di = injector([{ provide: API_BASE_URL, useValue: base },
    { provide: ApiTokenService, useValue: { getToken: async () => { tokenCalls++; return 'fresh-token'; } } }]);
  try {
    for (const url of [base + '/auth/me', 'http://localhost:8081/api/v10/members',
      'http://localhost:8081/other', 'https://example.test/api/v1/members', 'http://localhost:8081.evil.test/api/v1/members']) {
      let received!: HttpRequest<unknown>;
      const response = runInInjectionContext(di, () => firebaseBearerInterceptor(new HttpRequest('GET', url), (request) => {
        received = request; return of(new HttpResponse({ body: [] }));
      }));
      await firstValueFrom(response);
      assert.equal(received.headers.get('Authorization'), url === base + '/auth/me' ? 'Bearer fresh-token' : null);
    }
    assert.equal(tokenCalls, 1);
    assert.equal(isApiUrl('http://localhost:8081/api/v1/../other', base), false);
  } finally { di.destroy(); }
});

test('bootstrap /auth/me can get a token without waiting for AuthService profile readiness', async () => {
  const users = new BehaviorSubject<User | null>({ uid: 'uid', getIdToken: async () => 'bootstrap-token' } as User);
  const di = injector([ApiTokenService, { provide: API_BASE_URL, useValue: base },
    { provide: FirebaseAuthClient, useValue: { user$: users.asObservable() } }]);
  try {
    let token = '';
    await firstValueFrom(runInInjectionContext(di, () => firebaseBearerInterceptor(new HttpRequest('GET', base + '/auth/me'), (request) => {
      token = request.headers.get('Authorization') ?? ''; return of(new HttpResponse({ body: {} }));
    })));
    assert.equal(token, 'Bearer bootstrap-token');
  } finally { di.destroy(); }
});

test('signed-out and changed-account token requests fail before transport', async () => {
  const users = new BehaviorSubject<User | null>(null);
  const di = injector([ApiTokenService, { provide: API_BASE_URL, useValue: base },
    { provide: FirebaseAuthClient, useValue: { user$: users.asObservable() } }]);
  let calls = 0;
  const send = () => firstValueFrom(runInInjectionContext(di, () => firebaseBearerInterceptor(new HttpRequest('GET', base + '/members'), () => {
    calls++; return of(new HttpResponse());
  })));
  try {
    await assert.rejects(send(), (error: ApiError) => error.code === 'AUTHENTICATION_REQUIRED');
    let resolve!: (value: string) => void;
    users.next({ uid: 'old', getIdToken: () => new Promise<string>((done) => { resolve = done; }) } as User);
    const pending = send();
    await tick();
    users.next({ uid: 'new' } as User);
    resolve('old-token');
    await assert.rejects(pending, (error: ApiError) => error.code === 'AUTHENTICATION_REQUIRED');
    assert.equal(calls, 0);
  } finally { di.destroy(); }
});

test('backend conflict stays a typed error and a write is never retried automatically', async () => {
  const di = injector([{ provide: API_BASE_URL, useValue: base },
    { provide: ApiTokenService, useValue: { getToken: async () => 'token' } }]);
  let calls = 0;
  try {
    const request = runInInjectionContext(di, () => firebaseBearerInterceptor(
      new HttpRequest('POST', base + '/admin/accounts', { temporaryPassword: 'DO_NOT_RETAIN' }), () => {
        calls++;
        return throwError(() => new HttpErrorResponse({ status: 409, error: { error: { code: 'CONFLICT', message: 'DO_NOT_RETAIN' } } }));
      }));
    await assert.rejects(firstValueFrom(request), (error: ApiError) => {
      assert.equal(error.code, 'CONFLICT'); assert.equal(error.status, 409);
      assert.equal(JSON.stringify(error).includes('DO_NOT_RETAIN'), false); return true;
    });
    assert.equal(calls, 1);
  } finally { di.destroy(); }
});

test('request state distinguishes loading, an empty success, conflict and network failure', async () => {
  const states = await firstValueFrom(apiRequestState(of([])).pipe(toArray()));
  assert.deepEqual(states, [{ status: 'loading' }, { status: 'success', data: [] }]);
  for (const error of [new ApiError('CONFLICT', 409), new HttpErrorResponse({ status: 0 })]) {
    const failed = await firstValueFrom(apiRequestState(throwError(() => error)).pipe(toArray()));
    assert.equal(failed[0].status, 'loading');
    assert.equal(failed[1].status, 'error');
    if (failed[1].status === 'error') assert.equal(failed[1].error.code, error instanceof ApiError ? 'CONFLICT' : 'NETWORK_ERROR');
  }
  assert.equal(toApiError(new TimeoutError()).code, 'TIMEOUT');
});

test('switchMap cancels the previous request state before another selection can complete', () => {
  const selected = new Subject<Subject<string>>();
  const oldRequest = new Subject<string>(), newRequest = new Subject<string>();
  const states: unknown[] = [];
  const subscription = selected.pipe(switchMap((request) => apiRequestState(request))).subscribe((state) => states.push(state));
  selected.next(oldRequest); selected.next(newRequest);
  oldRequest.next('stale'); newRequest.next('current');
  assert.deepEqual(states, [{ status: 'loading' }, { status: 'loading' }, { status: 'success', data: 'current' }]);
  subscription.unsubscribe();
});

test('GET transient failures retry at most twice and obtain a token for every attempt', async () => {
  let calls = 0, tokens = 0;
  const di = injector([{ provide: API_BASE_URL, useValue: base },
    { provide: ApiTokenService, useValue: { getToken: async () => `token-${++tokens}` } }]);
  try {
    const response = runInInjectionContext(di, () => firebaseBearerInterceptor(new HttpRequest('GET', base + '/inventory'), (request) => {
      calls++; assert.equal(request.headers.get('Authorization'), `Bearer token-${calls}`);
      return throwError(() => new HttpErrorResponse({ status: 503 }));
    }));
    await assert.rejects(firstValueFrom(response), (error: ApiError) => error.status === 503);
    assert.equal(calls, 3); assert.equal(tokens, 3);
  } finally { di.destroy(); }
});

test('GET can recover from a network failure but authorization/validation/conflict errors never retry', async () => {
  for (const status of [0, 400, 401, 403, 404, 409, 429]) {
    let calls = 0;
    const di = injector([{ provide: API_BASE_URL, useValue: base }, { provide: ApiTokenService, useValue: { getToken: async () => 'token' } }]);
    try {
      const request = runInInjectionContext(di, () => firebaseBearerInterceptor(new HttpRequest('GET', base + '/members'), () => {
        calls++; return calls === 1 ? throwError(() => new HttpErrorResponse({ status })) : of(new HttpResponse({ body: [] }));
      }));
      if (status === 0) { await firstValueFrom(request); assert.equal(calls, 2); }
      else { await assert.rejects(firstValueFrom(request)); assert.equal(calls, 1); }
    } finally { di.destroy(); }
  }
});

test('all mutating API operations make exactly one attempt on network/timeout/503 errors', async () => {
  for (const [method, path] of [['POST', '/admin/accounts'], ['POST', '/admin/accounts/uid/reset-password'],
    ['PUT', '/members/m1/seeds'], ['PATCH', '/admin/accounts/uid'], ['POST', '/flowers'], ['DELETE', '/unused']]) {
    for (const error of [new HttpErrorResponse({ status: 0 }), new HttpErrorResponse({ status: 503 }), new TimeoutError()]) {
      let calls = 0;
      const di = injector([{ provide: API_BASE_URL, useValue: base }, { provide: ApiTokenService, useValue: { getToken: async () => 'token' } }]);
      try {
        const request = runInInjectionContext(di, () => firebaseBearerInterceptor(new HttpRequest(method, base + path, {}), () => {
          calls++; return throwError(() => error);
        }));
        await assert.rejects(firstValueFrom(request)); assert.equal(calls, 1, `${method} ${path}`);
      } finally { di.destroy(); }
    }
  }
});

test('virtual-time cold-start timeout has a finite budget; unsubscribe cancels delayed retries', () => {
  const scheduler = new TestScheduler(assert.deepEqual);
  scheduler.run(({ flush }) => {
    const policy = { ...DEFAULT_BACKEND_HTTP_POLICY, readTimeoutMs: 10, retryDelayMs: 5 };
    let attempts = 0, failedAt = -1;
    defer(() => { attempts++; return NEVER; }).pipe(backendHttpPolicy('GET', policy)).subscribe({ error: (error) => {
      assert.ok(error instanceof TimeoutError); failedAt = scheduler.frame;
    } });
    let cancelledAttempts = 0;
    const subscription = defer(() => { cancelledAttempts++; return throwError(() => new HttpErrorResponse({ status: 502 })); })
      .pipe(backendHttpPolicy('GET', policy)).subscribe({ error: () => assert.fail('cancelled request must not fail later') });
    scheduler.schedule(() => subscription.unsubscribe(), 1);
    flush(); assert.equal(attempts, 3); assert.equal(failedAt, 45); assert.equal(cancelledAttempts, 1);
  });
});

test('token network failures remain network errors and logout before a retry prevents sending', async () => {
  const users = new BehaviorSubject<User | null>({ uid: 'uid', getIdToken: async () => { throw { code: 'auth/network-request-failed' }; } } as unknown as User);
  const di = injector([ApiTokenService, { provide: API_BASE_URL, useValue: base }, { provide: FirebaseAuthClient, useValue: { user$: users } }]);
  try {
    await assert.rejects(di.get(ApiTokenService).getToken(), (error: ApiError) => error.code === 'NETWORK_ERROR' && error.status !== 401);
    users.next({ uid: 'uid', getIdToken: async () => 'token' } as User);
    let calls = 0;
    const request = runInInjectionContext(di, () => firebaseBearerInterceptor(new HttpRequest('GET', base + '/members'), () => {
      calls++; users.next(null); return throwError(() => new HttpErrorResponse({ status: 503 }));
    }));
    await assert.rejects(firstValueFrom(request), (error: ApiError) => error.code === 'AUTHENTICATION_REQUIRED');
    assert.equal(calls, 1);
  } finally { di.destroy(); }
});
