import '@angular/compiler';
import { ApiAuthRejectionEvents } from '../src/app/core/api/api-auth-rejection-events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EnvironmentInjector, Injector, NgZone, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { RedirectCommand, Router } from '@angular/router';
import { BehaviorSubject, Observable, Subject, firstValueFrom } from 'rxjs';
import { User } from 'firebase/auth';
import { AuthService } from '../src/app/core/auth/auth.service';
import { FirebaseAuthClient } from '../src/app/core/auth/firebase-auth.client';
import { adminGuard, memberGuard } from '../src/app/core/auth/auth.guards';
import { AuthState } from '../src/app/core/auth/auth.models';
import { ApiError } from '../src/app/core/api/api-error';
import { authErrorMessage } from '../src/app/core/auth/firebase-auth-error-messages';

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
const profile = (uid: string, role = 'MEMBER', active = true) => ({ uid, username: 'muffin', role, memberId: 'm1', active });
const user = (uid: string) => ({ uid, getIdToken: async () => `token-${uid}` }) as User;

function setup() {
  const users = new BehaviorSubject<User | null>(null);
  const requests: { url: string; options: { headers: { Authorization: string } }; response: Subject<unknown> }[] = [];
  const signIns: string[][] = [];
  const posts: { url: string; body: unknown; response: Subject<unknown> }[] = [];
  const social = { signIns: 0, links: 0, passwords: [] as string[][] };
  const injector = createEnvironmentInjector([
    AuthService, ApiAuthRejectionEvents,
    { provide: NgZone, useValue: { run: (fn: () => unknown) => fn() } },
    { provide: FirebaseAuthClient, useValue: {
      user$: users.asObservable(),
      googleLinked$: new BehaviorSubject(false),
      signInGoogle: async () => { social.signIns++; },
      linkGoogle: async () => { social.links++; },
      setupPassword: async (...args: string[]) => { social.passwords.push(args); },
      signIn: async (email: string, password: string) => { signIns.push([email, password]); },
      signOut: async () => { users.next(null); }
    } },
    { provide: HttpClient, useValue: { post: (url: string, body: unknown) => {
      const response = new Subject<unknown>(); posts.push({ url, body, response }); return response.asObservable();
    }, get: (url: string, options: { headers: { Authorization: string } }) => {
      const response = new Subject<unknown>();
      requests.push({ url, options, response });
      return response.asObservable();
    } } },
    { provide: Router, useValue: { createUrlTree: (commands: string[], options: unknown) => ({ commands, options }) } }
  ], Injector.create({ providers: [] }) as EnvironmentInjector);
  const auth = injector.get(AuthService);
  let state!: AuthState;
  const sub = auth.state$.subscribe((value) => { state = value; });
  const guard = async (admin = false) => firstValueFrom(runInInjectionContext(injector, () =>
    (admin ? adminGuard : memberGuard)({} as never, { url: '/inventory/member' } as never)
  ) as Observable<unknown>);
  const respond = (body: unknown, index = requests.length - 1) => {
    requests[index].response.next(body);
    requests[index].response.complete();
  };
  return { users, auth, requests, posts, social, signIns, guard, respond, get state() { return state; }, close() { sub.unsubscribe(); injector.destroy(); } };
}

const googleUser = (uid: string) => ({ ...user(uid), providerData: [{ providerId: 'google.com' }] }) as User;

test('Google sign-in delegates to Firebase and linking requires an active application account', async () => {
  const t = setup();
  try {
    await t.auth.loginGoogle(); assert.equal(t.social.signIns, 1);
    await assert.rejects(t.auth.linkGoogle()); assert.equal(t.social.links, 0);
    t.users.next(user('u1')); await tick(); t.respond(profile('u1'));
    await t.auth.linkGoogle(); assert.equal(t.social.links, 1);
  } finally { t.close(); }
});

test('Google registration reserves username, links password directly in Firebase, and stays denied pending approval', async () => {
  const t = setup();
  try {
    t.users.next(googleUser('new')); await tick();
    t.requests[0].response.error(new HttpErrorResponse({ status: 403 }));
    assert.match(t.requests[1].url, /\/auth\/registration$/);
    t.respond({ uid: 'new', gameName: '', email: 'new@example.test', status: 'NEW' });
    assert.equal(t.state.status, 'accessDenied');
    const pending = t.auth.registerGoogle(' Player ', ' NewMember ', 'local-secret');
    assert.deepEqual(t.posts[0].body, { gameName: 'Player', username: 'newmember' });
    t.posts[0].response.next({ uid: 'new', status: 'SETUP' }); t.posts[0].response.complete(); await tick();
    assert.deepEqual(t.social.passwords, [['new', 'newmember', 'local-secret']]);
    assert.deepEqual(t.posts[1].body, { gameName: 'Player', username: 'newmember' });
    t.posts[1].response.next({ uid: 'new', status: 'PENDING' }); t.posts[1].response.complete(); await pending; await tick();
    t.requests.at(-1)!.response.error(new HttpErrorResponse({ status: 403 }));
    t.respond({ uid: 'new', gameName: 'Player', email: 'new@example.test', status: 'PENDING' });
    assert.equal(t.state.status, 'accessDenied'); assert.equal(t.state.registration?.status, 'PENDING');
    assert.deepEqual((await t.guard() as { commands: string[] }).commands, ['/auth/access-denied']);
    await assert.rejects(t.auth.registerGoogle('Player', 'newmember', 'local-secret'));
    t.auth.retryProfile(); await tick(); t.respond(profile('new'));
    assert.equal(t.state.status, 'authenticated'); assert.equal(await t.guard(), true);
  } finally { t.close(); }
});

test('Google onboarding refuses invalid credentials, duplicate usernames, and changed sessions before linking', async () => {
  const t = setup();
  try {
    t.users.next(googleUser('new')); await tick();
    t.requests[0].response.error(new HttpErrorResponse({ status: 403 }));
    t.respond({ uid: 'new', gameName: '', email: 'new@example.test', status: 'NEW' });
    await assert.rejects(t.auth.registerGoogle('Player', 'bad@email', 'local-secret'));
    await assert.rejects(t.auth.registerGoogle('Player', 'newmember', 'short'));
    assert.equal(t.posts.length, 0);
    const duplicate = t.auth.registerGoogle('Player', 'newmember', 'local-secret');
    t.posts[0].response.error(new HttpErrorResponse({ status: 409 }));
    await assert.rejects(duplicate); assert.equal(t.social.passwords.length, 0);
    const changed = t.auth.registerGoogle('Player', 'newmember', 'local-secret');
    t.users.next(null);
    t.posts[1].response.next({ uid: 'new', status: 'SETUP' }); t.posts[1].response.complete();
    await assert.rejects(changed); assert.equal(t.social.passwords.length, 0);
  } finally { t.close(); }
});

test('registration lookup cannot outlive an account change or trust another UID', async () => {
  const t = setup();
  try {
    t.users.next(googleUser('first')); await tick();
    t.requests[0].response.error(new HttpErrorResponse({ status: 403 }));
    t.respond({ uid: 'other', status: 'NEW' }); assert.equal(t.state.status, 'error');
    t.auth.retryProfile(); await tick();
    t.requests.at(-1)!.response.error(new HttpErrorResponse({ status: 403 }));
    const old = t.requests.at(-1)!;
    t.users.next(user('second')); await tick();
    old.response.next({ uid: 'first', status: 'NEW' }); old.response.complete();
    t.respond(profile('second'));
    assert.equal(t.state.uid, 'second'); assert.equal(t.state.registration, undefined);
  } finally { t.close(); }
});

test('username login uses Firebase only and rejects invalid input without a request', async () => {
  const t = setup();
  try {
    await t.auth.login('  MuFFin  ', 'secret1');
    assert.deepEqual(t.signIns, [['muffin@burapa-ed6dd.firebaseapp.com', 'secret1']]);
    await assert.rejects(t.auth.login('bad@email', 'secret1'));
    await assert.rejects(t.auth.login('valid', 'short'));
    await assert.rejects(t.auth.login('valid', 'x'.repeat(21)));
    assert.equal(t.signIns.length, 1);
    assert.equal(t.requests.length, 0);
    await assert.rejects(t.auth.getIdToken(), /AUTHENTICATION_REQUIRED/);
  } finally { t.close(); }
});

test('guards wait for the server profile; active MEMBER cannot enter an ADMIN route', async () => {
  const t = setup();
  try {
    t.users.next(user('u1'));
    let settled = false;
    const pending = t.guard().then((value) => { settled = true; return value; });
    await tick();
    assert.equal(settled, false);
    assert.equal(t.state.status, 'loadingProfile');
    assert.equal(t.requests[0].url, 'http://localhost:8082/api/v1/auth/me');
    assert.equal(t.requests[0].options.headers.Authorization, 'Bearer token-u1');
    t.respond(profile('u1'));
    assert.equal(await pending, true);
    assert.equal(t.state.status, 'authenticated');
    assert.equal(await t.auth.getIdToken(), 'token-u1');
    assert.deepEqual((await t.guard(true) as { commands: string[] }).commands, ['/auth/access-denied']);
  } finally { t.close(); }
});

test('ADMIN can enter both role guards and signed-out users are sent to login', async () => {
  const t = setup();
  try {
    const redirect = await t.guard();
    assert.ok(redirect instanceof RedirectCommand);
    assert.deepEqual((redirect.redirectTo as unknown as { commands: string[] }).commands, ['/auth/login']);
    t.users.next(user('admin'));
    await tick();
    t.respond(profile('admin', 'ADMIN'));
    assert.equal(await t.guard(), true);
    assert.equal(await t.guard(true), true);
    await t.auth.logout();
    assert.equal(t.state.status, 'signedOut');
    assert.equal(t.state.profile, null);
  } finally { t.close(); }
});

test('inactive, wrong UID, unknown role and unlinked MEMBER profiles fail closed', async () => {
  for (const body of [profile('u1', 'MEMBER', false), profile('other'), profile('u1', 'OWNER'), { ...profile('u1'), memberId: null }]) {
    const t = setup();
    try {
      t.users.next(user('u1'));
      await tick();
      t.respond(body);
      assert.notEqual(t.state.status, 'authenticated');
      assert.deepEqual((await t.guard() as { commands: string[] }).commands, ['/auth/access-denied']);
    } finally { t.close(); }
  }
});

test('API failures do not grant access and retry sends a fresh profile request', async () => {
  const t = setup();
  try {
    t.users.next(user('u1'));
    await tick();
    t.requests[0].response.error(new HttpErrorResponse({ status: 403 }));
    assert.equal(t.state.status, 'accessDenied');
    assert.equal(t.state.authenticationRequired, undefined);
    t.auth.retryProfile();
    await tick();
    t.requests[1].response.error(new HttpErrorResponse({ status: 0 }));
    assert.equal(t.state.status, 'error');
    assert.equal(t.state.profile, null);
    assert.notEqual(await t.guard(true), true);
    t.auth.retryProfile();
    await tick();
    t.respond(profile('u1'));
    assert.equal(t.state.status, 'authenticated');
  } finally { t.close(); }
});

test('a profile 401 requires a new sign-in and grants no access', async () => {
  const t = setup();
  try {
    t.users.next(user('u1'));
    await tick();
    t.requests[0].response.error(new ApiError('AUTHENTICATION_REQUIRED', 401));
    assert.equal(t.state.status, 'accessDenied');
    assert.equal(t.state.authenticationRequired, true);
    assert.equal(t.state.profile, null);
    assert.notEqual(await t.guard(), true);
  } finally { t.close(); }
});

test('a response from an old account cannot restore access after switching or logout', async () => {
  const t = setup();
  try {
    t.users.next(user('old'));
    await tick();
    t.users.next(user('new'));
    await tick();
    t.respond(profile('old', 'ADMIN'), 0);
    assert.equal(t.state.uid, 'new');
    assert.equal(t.state.status, 'loadingProfile');
    await t.auth.logout();
    t.respond(profile('new'), 1);
    assert.equal(t.state.status, 'signedOut');
    assert.equal(t.state.profile, null);
  } finally { t.close(); }
});

test('token refresh rechecks the role instead of preserving old ADMIN privileges', async () => {
  const t = setup();
  try {
    t.users.next(user('u1'));
    await tick();
    t.respond(profile('u1', 'ADMIN'));
    assert.equal(await t.guard(true), true);
    t.users.next(user('u1'));
    await tick();
    assert.equal(t.state.profile, null);
    t.respond(profile('u1'));
    assert.notEqual(await t.guard(true), true);
  } finally { t.close(); }
});

test('an in-flight token cannot be returned after logout', async () => {
  const t = setup();
  try {
    const account = user('u1');
    t.users.next(account);
    await tick();
    t.respond(profile('u1'));
    let resolveToken!: (token: string) => void;
    account.getIdToken = () => new Promise((resolve) => { resolveToken = resolve; });
    const pending = t.auth.getIdToken();
    await tick();
    await t.auth.logout();
    resolveToken('old-token');
    await assert.rejects(pending, /AUTHENTICATION_REQUIRED/);
  } finally { t.close(); }
});

test('interceptor-normalized authorization errors keep the existing denied auth state', async () => {
  const t = setup();
  try {
    t.users.next(user('u1'));
    await tick();
    t.requests[0].response.error(new ApiError('ACCESS_DENIED', 403));
    assert.equal(t.state.status, 'accessDenied');
    assert.equal(t.state.profile, null);
  } finally { t.close(); }
});

test('cold-start network/timeout failures preserve the signed-in UID and allow profile retry without another login', async () => {
  for (const error of [new ApiError('NETWORK_ERROR'), new ApiError('TIMEOUT'), new HttpErrorResponse({ status: 504 })]) {
    const t = setup();
    try {
      t.users.next(user('u1')); await tick(); t.requests[0].response.error(error);
      assert.equal(t.state.status, 'error'); assert.equal(t.state.uid, 'u1'); assert.equal(t.state.profile, null);
      assert.doesNotMatch(t.state.message, /ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง/);
      assert.match(t.state.message, /AUTH-API/);
      t.auth.retryProfile(); await tick(); assert.equal(t.state.status, 'loadingProfile');
      t.respond(profile('u1')); assert.equal(t.state.status, 'authenticated'); assert.equal(t.signIns.length, 0);
    } finally { t.close(); }
  }
});

test('restoring a mobile network retries only an unavailable signed-in profile', async () => {
  const browser = new EventTarget();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser });
  const t = setup();
  try {
    browser.dispatchEvent(new Event('online'));
    assert.equal(t.requests.length, 0);
    t.users.next(user('mobile')); await tick();
    t.requests[0].response.error(new ApiError('NETWORK_ERROR'));
    browser.dispatchEvent(new Event('online')); await tick();
    assert.equal(t.requests.length, 2);
    browser.dispatchEvent(new Event('online')); await tick();
    assert.equal(t.requests.length, 2);
    t.respond(profile('mobile'));
    assert.equal(t.state.status, 'authenticated');
    browser.dispatchEvent(new Event('online')); await tick();
    assert.equal(t.requests.length, 2);
    assert.equal(t.signIns.length, 0);
    t.users.next(user('denied')); await tick();
    t.requests[2].response.error(new ApiError('ACCESS_DENIED', 403));
    browser.dispatchEvent(new Event('online')); await tick();
    assert.equal(t.requests.length, 3);
    assert.equal(t.state.status, 'accessDenied');
  } finally {
    t.close();
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('Firebase network/timeout login errors are distinct from invalid credentials', () => {
  for (const code of ['auth/network-request-failed', 'auth/timeout']) {
    assert.match(authErrorMessage({ code }), /เชื่อมต่อ/);
    assert.doesNotMatch(authErrorMessage({ code }), /ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง/);
  }
  assert.match(authErrorMessage({ code: 'auth/invalid-credential' }), /ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง/);
});

test('a slow backend profile remains connecting beyond the former ten-second deadline', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const t = setup();
  try {
    t.users.next(user('slow')); await tick();
    context.mock.timers.tick(11_000); await tick();
    assert.equal(t.state.status, 'loadingProfile'); assert.equal(t.state.uid, 'slow');
    t.respond(profile('slow')); assert.equal(t.state.status, 'authenticated');
  } finally { t.close(); context.mock.timers.reset(); }
});


test('profile errors identify dependency failures separately from denial and malformed profiles', async () => {
  for (const error of [new ApiError('NETWORK_ERROR'), new ApiError('TIMEOUT'), new ApiError('DATA_UNAVAILABLE', 503),
    new HttpErrorResponse({ status: 502 }), new HttpErrorResponse({ status: 504 }),
    new HttpErrorResponse({ status: 401 }), new HttpErrorResponse({ status: 403 }), new ApiError('UNKNOWN_ERROR'), new Error('invalid profile')]) {
    const t = setup();
    try {
      t.users.next(user('u1')); await tick(); t.requests[0].response.error(error);
      const denied = error instanceof HttpErrorResponse && [401, 403].includes(error.status);
      assert.equal(t.state.status, denied ? 'accessDenied' : 'error');
      assert.equal(t.state.profileUnavailable === true, !denied && !(error instanceof Error && error.constructor === Error) && !(error instanceof ApiError && error.code === 'UNKNOWN_ERROR'));
    } finally { t.close(); }
  }
});


test('Firebase token network failures preserve draft eligibility but rejected tokens do not', async () => {
  for (const code of ['auth/network-request-failed', 'auth/timeout', 'auth/user-token-expired']) {
    const t = setup();
    try {
      t.users.next({ uid: 'u1', getIdToken: async () => { throw { code }; } } as unknown as User);
      await tick(); assert.equal(t.state.profileUnavailable === true, code !== 'auth/user-token-expired');
      assert.equal(t.requests.length, 0);
      if (code !== 'auth/user-token-expired') assert.match(t.state.message, /AUTH-TOKEN/);
    } finally { t.close(); }
  }
});
