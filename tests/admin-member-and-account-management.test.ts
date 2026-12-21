import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChangeDetectorRef, EnvironmentInjector, Injector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { RedirectCommand, Router } from '@angular/router';
import { BehaviorSubject, Observable, Subject, firstValueFrom, of, throwError } from 'rxjs';
import { APP_ROUTES } from '../src/app/app-routing.module';
import { adminGuard } from '../src/app/core/auth/auth.guards';
import { AuthService } from '../src/app/core/auth/auth.service';
import type { AuthState } from '../src/app/core/auth/auth.models';
import { AdminApiService } from '../src/app/core/api/admin-api.service';
import { MemberApiService } from '../src/app/core/api/member-api.service';
import { ApiError } from '../src/app/core/api/api-error';
import { AdminPageComponent } from '../src/app/modules/admin/admin-page/admin-page.component';
import { AdminFormError, accountUid, memberId, createAccountPayload, patchAccountPayload,
  resetPasswordPayload, createMemberPayload, patchMemberPayload } from '../src/app/modules/admin/admin-page/admin-form-validation';

Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('Legacy storage accessed'); } });
const account = { uid: 'new-user', username: 'testuser', role: 'MEMBER' as const, memberId: 'm1', active: true };
const member = { memberId: 'm1', gameName: 'Player', nickname: null, active: true, seedVersion: 2 };
const adminState = (): AuthState => ({ status: 'authenticated', uid: 'admin1', message: '',
  profile: { uid: 'admin1', username: 'admin1', role: 'ADMIN', active: true, memberId: null } });
function setup(initial = adminState()) {
  const states = new BehaviorSubject(initial);
  const calls: { action: string; args: unknown[] }[] = [];
  let response: Observable<unknown> | null = null;
  let memberResponse: Observable<typeof member[]> = of([member]);
  let retried = 0;
  let renderRequests = 0;
  const api = Object.fromEntries(['createAccount', 'patchAccount', 'resetPassword', 'createMember', 'patchMember'].map((action) => [
    action, (...args: unknown[]) => {
      calls.push({ action, args });
      return response ?? of(action === 'resetPassword' ? undefined : action.endsWith('Member') ? member : account);
    }
  ]));
  const page = new AdminPageComponent(api as unknown as AdminApiService,
    { list: () => memberResponse } as MemberApiService,
    { state$: states.asObservable(), retryProfile: () => { retried++; } } as unknown as AuthService,
    { markForCheck: () => { renderRequests++; } } as ChangeDetectorRef, new FormBuilder());
  return { page, states, calls, setResponse: (value: Observable<unknown>) => { response = value; },
    setMembers: (value: typeof memberResponse) => { memberResponse = value; }, get retried() { return retried; },
    get renderRequests() { return renderRequests; } };
}

test('real /admin route uses adminGuard and waits for profile; denies MEMBER/inactive/signed-out', async () => {
  const route = APP_ROUTES.find((item) => item.path === 'admin');
  assert.deepEqual(route?.canActivate, [adminGuard]); assert.ok(route?.loadComponent);
  const states = new BehaviorSubject<AuthState>({ status: 'loadingProfile', uid: 'admin1', profile: null, message: '' });
  const di = createEnvironmentInjector([
    { provide: AuthService, useValue: { state$: states.asObservable() } },
    { provide: Router, useValue: { createUrlTree: (commands: string[], options: unknown) => ({ commands, options }) } }
  ], Injector.create({ providers: [] }) as EnvironmentInjector);
  const guard = () => firstValueFrom(runInInjectionContext(di, () => adminGuard({} as never, { url: '/admin' } as never)) as Observable<unknown>);
  try {
    let settled = false; const pending = guard().then((value) => { settled = true; return value; });
    await new Promise((resolve) => setImmediate(resolve)); assert.equal(settled, false);
    states.next(adminState()); assert.equal(await pending, true);
    for (const profile of [{ ...adminState().profile!, role: 'MEMBER' as const }, { ...adminState().profile!, active: false }]) {
      states.next({ ...adminState(), profile });
      assert.deepEqual((await guard() as { commands: string[] }).commands, ['/auth/access-denied']);
    }
    states.next({ status: 'signedOut', uid: null, profile: null, message: '' });
    const redirect = await guard();
    assert.ok(redirect instanceof RedirectCommand);
    assert.deepEqual(redirect.redirectTo, { commands: ['/auth/login'], options: undefined });
    assert.deepEqual(redirect.navigationBehaviorOptions?.state, { returnUrl: '/admin' });
  } finally { di.destroy(); }
});

test('account validation enforces username/password/role/member mapping and preserves password bytes', () => {
  const valid = { username: '  TestUser ', password: ' secret ', role: 'MEMBER', memberId: 'm1' };
  assert.deepEqual(createAccountPayload(valid), { username: 'testuser', temporaryPassword: ' secret ', role: 'MEMBER', memberId: 'm1' });
  for (const change of [{ username: 'bad@name' }, { username: 'a' }, { password: 'short' }, { password: 'x'.repeat(21) },
    { role: 'OWNER' }, { memberId: '' }, { memberId: '../bad' }]) {
    assert.throws(() => createAccountPayload({ ...valid, ...change }), AdminFormError);
  }
  assert.equal(createAccountPayload({ ...valid, role: 'ADMIN', memberId: '' }).memberId, null);
  for (const id of ['', '/', '.', '..', 'bad\nuid']) assert.throws(() => accountUid(id), AdminFormError);
  for (const id of ['', '/', '.', '..']) assert.throws(() => memberId(id), AdminFormError);
});

test('PATCH emits selected fields only, supports false/null, and rejects empty patches', () => {
  const empty = { role: '', mapping: 'keep', memberId: '', active: '' as const };
  assert.throws(() => patchAccountPayload(empty), AdminFormError);
  assert.deepEqual(patchAccountPayload({ ...empty, active: 'false' }), { active: false });
  assert.deepEqual(patchAccountPayload({ ...empty, role: 'ADMIN', mapping: 'clear' }), { role: 'ADMIN', memberId: null });
  assert.throws(() => patchAccountPayload({ ...empty, role: 'MEMBER', mapping: 'clear' }), AdminFormError);
  assert.throws(() => patchAccountPayload({ ...empty, mapping: 'set' }), AdminFormError);
  assert.deepEqual(patchAccountPayload({ ...empty, role: 'MEMBER', mapping: 'set', memberId: 'm2' }), { role: 'MEMBER', memberId: 'm2' });
  const blankMember = { gameName: '', changeNickname: false, nickname: '', active: '' as const };
  assert.throws(() => patchMemberPayload(blankMember), AdminFormError);
  assert.deepEqual(patchMemberPayload({ ...blankMember, changeNickname: true }), { nickname: null });
  assert.deepEqual(patchMemberPayload({ ...blankMember, active: 'false' }), { active: false });
  // "เว้นว่างเพื่อคงเดิม": spaces only keep the old name instead of failing as an invalid new name.
  assert.deepEqual(patchMemberPayload({ ...blankMember, gameName: '   ', active: 'true' }), { active: true });
  assert.throws(() => patchMemberPayload({ ...blankMember, gameName: '   ' }), /อย่างน้อยหนึ่งรายการ/u);
});

test('member names and reset password confirmation validate before transport', () => {
  assert.deepEqual(createMemberPayload({ gameName: ' Player ', nickname: ' ', active: false }), { gameName: 'Player', nickname: null, active: false });
  for (const form of [{ gameName: ' ', nickname: '', active: true }, { gameName: 'x'.repeat(101), nickname: '', active: true },
    { gameName: 'Player', nickname: 'x'.repeat(101), active: true }]) assert.throws(() => createMemberPayload(form), AdminFormError);
  assert.throws(() => resetPasswordPayload({ password: 'valid123', confirmation: 'different' }), AdminFormError);
  assert.deepEqual(resetPasswordPayload({ password: 'valid123', confirmation: 'valid123' }), { temporaryPassword: 'valid123' });
  const f = setup();
  try {
    f.page.ngOnInit(); f.page.createAccount(); f.page.patchAccount(); f.page.resetPassword(); f.page.createMember(); f.page.patchMember();
    assert.equal(f.calls.length, 0); assert.ok(Object.values(f.page.states).every((state) => !!state.error));
  } finally { f.page.ngOnDestroy(); }
});

test('all five form actions use existing API services, show success, and retain no passwords', () => {
  const f = setup();
  try {
    f.page.ngOnInit();
    f.page.createAccountForm.setValue({ username: 'TESTUSER', password: 'valid123', role: 'MEMBER', memberId: 'm1' });
    f.page.createAccount(); assert.ok(f.page.states.createAccount.success); assert.equal(f.page.createAccountForm.controls.password.value, '');
    f.page.useAccount(account); assert.equal(f.page.patchAccountForm.controls.uid.value, account.uid);
    f.page.patchAccountForm.controls.active.setValue('false'); f.page.patchAccount(); assert.ok(f.page.states.patchAccount.success);
    f.page.resetPasswordForm.setValue({ uid: account.uid, password: 'valid123', confirmation: 'valid123' });
    f.page.resetPassword(); assert.ok(f.page.states.resetPassword.success); assert.equal(f.page.resetPasswordForm.controls.password.value, '');
    f.page.createMemberForm.setValue({ gameName: 'Player', nickname: '', active: true }); f.page.createMember();
    assert.ok(f.page.states.createMember.success);
    f.page.useMember('m1');
    f.page.patchMemberForm.controls.active.setValue('false');
    f.page.patchMember(); assert.ok(f.page.states.patchMember.success);
    assert.equal(f.page.patchMemberForm.controls.memberId.value, 'm1');
    assert.equal(f.page.patchMemberForm.controls.active.value, '');
    assert.deepEqual(f.calls.map((item) => item.action), ['createAccount', 'patchAccount', 'resetPassword', 'createMember', 'patchMember']);
    assert.deepEqual(f.calls[1].args, [account.uid, { active: false }]);
    assert.deepEqual(f.calls[4].args, ['m1', { active: false }]);
    assert.ok(!JSON.stringify(f.page.accounts).includes('valid123'));
  } finally { f.page.ngOnDestroy(); }
});

test('loading prevents duplicate submits and success appears only after server response', () => {
  const f = setup(); const pending = new Subject<unknown>(); f.setResponse(pending);
  try {
    f.page.ngOnInit(); f.page.createMemberForm.controls.gameName.setValue('Player'); f.page.createMember(); f.page.createMember();
    assert.equal(f.page.busy, true); assert.equal(f.calls.length, 1); assert.equal(f.page.states.createMember.success, '');
    const rendersBeforeResponse = f.renderRequests;
    pending.next(member); pending.complete(); assert.equal(f.page.busy, false); assert.ok(f.page.states.createMember.success);
    assert.ok(f.renderRequests > rendersBeforeResponse);
  } finally { f.page.ngOnDestroy(); }
});

test('409/400/503 errors are safe, preserve non-secret form values, and never retry automatically', () => {
  for (const error of [new ApiError('CONFLICT', 409), new ApiError('INVALID_REQUEST', 400), new ApiError('DATA_UNAVAILABLE', 503)]) {
    const f = setup(); f.setResponse(throwError(() => error));
    try {
      f.page.ngOnInit(); f.page.createAccountForm.setValue({ username: 'testuser', password: 'valid123', role: 'MEMBER', memberId: 'm1' });
      f.page.createAccount();
      // 409 on create-account names the duplicate username; every create-account error asks for the cleared password again.
      const expected = (error.status === 409 ? 'ชื่อผู้ใช้นี้ถูกใช้แล้ว เลือกชื่ออื่น' : error.message) + ' กรุณากรอกรหัสผ่านอีกครั้ง';
      assert.equal(f.calls.length, 1); assert.equal(f.page.states.createAccount.error, expected);
      assert.equal(f.page.states.createAccount.success, ''); assert.equal(f.page.createAccountForm.controls.username.value, 'testuser');
      assert.equal(f.page.createAccountForm.controls.password.value, ''); assert.equal(f.page.busy, false);
    } finally { f.page.ngOnDestroy(); }
  }
});

test('403 locks writes and clears passwords; MEMBER never loads or submits admin data', () => {
  const f = setup(); f.setResponse(throwError(() => new ApiError('ACCESS_DENIED', 403)));
  try {
    f.page.ngOnInit(); f.page.createMemberForm.controls.gameName.setValue('Player'); f.page.createMember();
    assert.equal(f.page.denied, true); assert.equal(f.page.canManage, false); assert.ok(f.page.states.createMember.error);
    f.page.createMember(); assert.equal(f.calls.length, 1);
  } finally { f.page.ngOnDestroy(); }
  const memberOnly = setup({ ...adminState(), profile: { ...adminState().profile!, role: 'MEMBER', memberId: 'm1' } });
  try {
    memberOnly.page.ngOnInit(); assert.equal(memberOnly.page.canManage, false); assert.deepEqual(memberOnly.page.members, []);
    memberOnly.page.createMemberForm.controls.gameName.setValue('Player'); memberOnly.page.createMember(); assert.equal(memberOnly.calls.length, 0);
  } finally { memberOnly.page.ngOnDestroy(); }
});

test('member read errors show retry state without disabling manual-ID forms', () => {
  const f = setup(); f.setMembers(throwError(() => new ApiError('DATA_UNAVAILABLE', 503)));
  try {
    f.page.ngOnInit(); assert.ok(f.page.membersError); assert.equal(f.page.membersLoading, false); assert.equal(f.page.canManage, true);
    f.setMembers(of([member])); f.page.loadMembers(); assert.equal(f.page.membersError, ''); assert.deepEqual(f.page.members, [member]);
  } finally { f.page.ngOnDestroy(); }
});

test('a member list read started before creation cannot erase the successful new member', () => {
  const f = setup(); const pending = new Subject<typeof member[]>(); f.setMembers(pending);
  try {
    f.page.ngOnInit(); assert.equal(f.page.membersLoading, true);
    f.page.createMemberForm.controls.gameName.setValue('Player'); f.page.createMember();
    pending.next([]); pending.complete();
    assert.deepEqual(f.page.members, [member]); assert.equal(f.page.membersLoading, false);
  } finally { f.page.ngOnDestroy(); }
});

test('logout cancels pending responses and clears forms/passwords/session summaries', () => {
  const f = setup(); const pending = new Subject<unknown>();
  try {
    f.page.ngOnInit(); f.setResponse(pending); f.page.createMemberForm.controls.gameName.setValue('Player'); f.page.createMember();
    f.page.createAccountForm.controls.password.setValue('valid123');
    f.states.next({ status: 'signedOut', uid: null, profile: null, message: '' });
    pending.next(member); pending.complete();
    assert.equal(f.page.canManage, false); assert.equal(f.page.busy, false); assert.equal(f.page.createAccountForm.controls.password.value, '');
    assert.equal(f.page.states.createMember.success, ''); assert.deepEqual(f.page.members, []);
  } finally { f.page.ngOnDestroy(); }
});

test('self-demotion immediately locks the page and refreshes authoritative auth profile', () => {
  const f = setup(); f.setResponse(of({ ...account, uid: 'admin1', role: 'MEMBER' }));
  try {
    f.page.ngOnInit(); f.page.patchAccountForm.setValue({ uid: 'admin1', role: 'MEMBER', mapping: 'set', memberId: 'm1', active: '' });
    f.page.patchAccount(); assert.equal(f.page.canManage, false); assert.equal(f.retried, 1);
  } finally { f.page.ngOnDestroy(); }
});


test('ADMIN draft survives same UID dependency failure while actions stay locked', () => {
  const f = setup();
  try {
    f.page.ngOnInit(); f.page.createMemberForm.controls.gameName.setValue('Draft');
    f.page.createAccountForm.controls.password.setValue('temporary-fixture');
    for (const state of [
      { status: 'loadingProfile', uid: 'admin1', profile: null, message: '' },
      { status: 'error', uid: 'admin1', profile: null, message: '', profileUnavailable: true }
    ] as AuthState[]) {
      f.states.next(state); f.page.createMember();
      assert.equal(f.page.canManage, false); assert.equal(f.calls.length, 0);
      assert.equal(f.page.createMemberForm.controls.gameName.value, 'Draft');
      assert.equal(f.page.createAccountForm.controls.password.value, '');
    }
    f.states.next(adminState()); assert.equal(f.page.canManage, true);
    f.page.createMember(); assert.equal(f.calls.length, 1);
    f.states.next({ status: 'accessDenied', uid: 'admin1', profile: null, message: '' });
    assert.equal(f.page.canManage, false); assert.equal(f.page.createMemberForm.controls.gameName.value, '');
  } finally { f.page.ngOnDestroy(); }
});
