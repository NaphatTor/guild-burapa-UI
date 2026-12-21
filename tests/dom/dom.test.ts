import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Component, NgModule, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { SharedModule } from '../../src/app/shared/shared.module';
import { AuthService } from '../../src/app/core/auth/auth.service';
import { MemberApiService } from '../../src/app/core/api/member-api.service';
import { FlowerApiService } from '../../src/app/core/api/flower-api.service';
import { InventoryApiService } from '../../src/app/core/api/inventory-api.service';
import { AdminApiService } from '../../src/app/core/api/admin-api.service';
import type {
  CreateAccountRequest,
  PatchAccountRequest,
  PatchMemberRequest,
  ResetPasswordRequest,
} from '../../src/app/core/api/api.models';
import { PerformanceApiService } from '../../src/app/core/api/performance-api.service';
import { LotusIconComponent } from '../../src/app/modules/flower-inventory/components/lotus-icon/lotus-icon.component';
import { SearchIconComponent } from '../../src/app/modules/flower-inventory/components/search-icon/search-icon.component';
import { SaveIconComponent } from '../../src/app/modules/flower-inventory/components/save-icon/save-icon.component';
import { CheckIconComponent } from '../../src/app/modules/flower-inventory/components/check-icon/check-icon.component';
import { MemberScoreAndDonationSummaryComponent } from '../../src/app/modules/flower-inventory/components/member-score-and-donation-summary/member-score-and-donation-summary.component';
import { LeagueMemberStandingsComponent } from '../../src/app/modules/flower-inventory/components/league-member-standings/league-member-standings.component';
import { LeagueScoreManagementComponent } from '../../src/app/modules/flower-inventory/components/league-score-management/league-score-management.component';
import { LeagueScorePasteComponent } from '../../src/app/modules/flower-inventory/components/league-score-management/league-score-paste/league-score-paste.component';
import { LeagueScoreEditHistoryComponent } from '../../src/app/modules/flower-inventory/components/league-score-edit-history/league-score-edit-history.component';
import { ApiError } from '../../src/app/core/api/api-error';
import { stripDigitGrouping } from '../../src/app/shared/validation/integer-range.directive';
import { MemberFlowerInventoryPageComponent } from '../../src/app/modules/flower-inventory/pages/member-flower-inventory/member-flower-inventory-page.component';
import { GuildLeagueScoresPageComponent } from '../../src/app/modules/flower-inventory/pages/guild-league-scores/guild-league-scores-page.component';
import { GuildFlowerInventoryPageComponent } from '../../src/app/modules/flower-inventory/pages/guild-flower-inventory/guild-flower-inventory-page.component';
import { AdminPageComponent } from '../../src/app/modules/admin/admin-page/admin-page.component';
import { RegistrationApprovalComponent } from '../../src/app/modules/admin/registration-approval/registration-approval.component';
import { LoginPageComponent } from '../../src/app/core/auth/login-page/login-page.component';
import { showBootstrapError } from '../../src/app/core/app-startup-error';
import { TH } from '../../src/app/core/i18n/thai-messages';

/** ข้อความ "กำลังเชื่อมต่อระบบ" อ่านจาก bundle ภาษาไทยโดยตรง เทสต์จะได้ไม่ค้างข้อความเก่าเมื่อแก้คำ */
const CONNECTING_SERVER_MESSAGE = TH.common.connectingServer;
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { adminGuard, memberGuard } from '../../src/app/core/auth/auth.guards';
import { CoreModule } from '../../src/app/core/core.module';
import { AppShellComponent } from '../../src/app/core/components/app-shell/app-shell.component';
import { ThemeToggleComponent } from '../../src/app/shared/components/theme-toggle/theme-toggle.component';
import { THEME_STORAGE_KEY } from '../../src/app/core/theme/theme.service';
import type { AuthState } from '../../src/app/core/auth/auth.models';
import type { FlowerSummary, GuildFlowerInventoryRow, MemberSummary, PerformanceOverview, ScoreWrite, MemberFlowerInventory } from '../../src/app/core/api/api.models';

// Default performance API: no rounds and no results, so the existing seed tests see only an empty strip.
const emptyPerformance = {
  overview: () => of({ passThreshold: 230, rounds: [], scoreRounds: [], members: [] }),
  rounds: () => of({ passThreshold: 230, rounds: [] }),
  standings: () => throwError(() => new ApiError('NOT_FOUND', 404)),
  scoreHistory: () => of([]),
  memberScores: () => of([]),
  donations: () => of({ memberId: 'm1', latest: null, updates: [] })
};
@NgModule({
  declarations: [MemberFlowerInventoryPageComponent, GuildFlowerInventoryPageComponent, GuildLeagueScoresPageComponent, MemberScoreAndDonationSummaryComponent,
    LeagueMemberStandingsComponent, LeagueScoreManagementComponent, LeagueScorePasteComponent, LeagueScoreEditHistoryComponent],
  imports: [SharedModule, LotusIconComponent, SearchIconComponent, SaveIconComponent, CheckIconComponent],
  exports: [MemberFlowerInventoryPageComponent, GuildFlowerInventoryPageComponent],
  providers: [{ provide: PerformanceApiService, useValue: emptyPerformance }]
})
class InventoryDomTestModule {}

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
afterEach(() => TestBed.resetTestingModule());
const member: MemberSummary = { memberId: 'm1', gameName: 'DOM Player', nickname: null, active: true, seedVersion: 0 };
const flowers: FlowerSummary[] = [
  { flowerId: 'red', name: 'กุหลาบแดง', normalizedName: 'กุหลาบแดง', active: true },
  { flowerId: 'lily', name: 'Lily', normalizedName: 'lily', active: true }
];
const rows: GuildFlowerInventoryRow[] = flowers.map((flower) => ({ flowerId: flower.flowerId, name: flower.name,
  owners: flower.flowerId === 'red' ? [member] : [] }));
const auth = () => ({ state$: new BehaviorSubject<AuthState>({ status: 'authenticated', uid: 'admin', message: '',
  profile: { uid: 'admin', username: 'admin', role: 'ADMIN', memberId: null, active: true } }), retryProfile() {} });
/** Session of a MEMBER bound to member m1. The uid stays 'admin' only so existing session-switch assertions keep their ids. */
const memberAuth = () => ({ state$: new BehaviorSubject<AuthState>({ status: 'authenticated', uid: 'admin', message: '',
  profile: { uid: 'admin', username: 'member1', role: 'MEMBER', memberId: 'm1', active: true } }), retryProfile() {} });
const later = async (action: () => void) => { await new Promise<void>((resolve) => setTimeout(() => { action(); resolve(); }, 0)); };
function input(root: HTMLElement, selector: string, value: string): void {
  const element = root.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
  assert.ok(element, selector); element.value = value;
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}

async function memberFixture() {
  const seeds = new Subject<MemberFlowerInventory>(), save = new Subject<MemberFlowerInventory>();
  const session = memberAuth();
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), provideRouter([]), { provide: AuthService, useValue: session },
    { provide: MemberApiService, useValue: { list: () => of([member]), getSeeds: () => seeds, saveSeeds: () => save } },
    { provide: FlowerApiService, useValue: { list: () => of(flowers) } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(MemberFlowerInventoryPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement, seeds, save, session };
}

test('Member Seeds DOM exits loading after an async API response without another UI event', async () => {
  const { fixture, root, seeds } = await memberFixture();
  assert.match(root.textContent!, /กำลังโหลดข้อมูล/);
  await later(() => { seeds.next({ memberId: 'm1', seedVersion: 1, flowerIds: ['red'] }); seeds.complete(); });
  await fixture.whenStable(); // No detectChanges() after API responses: regression must detect missing render notification.
  assert.doesNotMatch(root.textContent!, /กำลังโหลดข้อมูล/);
  assert.match(root.querySelector('.chips')!.textContent!, /กุหลาบแดง/);
});

test('ADMIN opens the inventory page with no member chosen and no edit tools', async () => {
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), provideRouter([]), { provide: AuthService, useValue: auth() },
    { provide: MemberApiService, useValue: { list: () => of([member]), getSeeds: () => { throw new Error('no inventory read before a member is chosen'); }, saveSeeds: () => new Subject() } },
    { provide: FlowerApiService, useValue: { list: () => of(flowers) } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(MemberFlowerInventoryPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const select = root.querySelector<HTMLSelectElement>('#member-select')!;
  assert.ok(select, 'ADMIN picks a member');
  assert.equal(select.value, '', 'nobody is preselected');
  assert.match(root.textContent!, /เลือกสมาชิกเพื่อดูและจัดการดอกไม้/);
  assert.equal(root.querySelector('#seed-search'), null); assert.equal(root.querySelector('.flower-card'), null); assert.equal(root.querySelector('.save'), null);
  assert.doesNotMatch(root.textContent!, /บัญชี MEMBER แก้ไขได้เฉพาะ/);
});

test('MEMBER opens their own garden without a member select', async () => {
  const { fixture, root, seeds } = await memberFixture();
  seeds.next({ memberId: 'm1', seedVersion: 1, flowerIds: ['red'] }); seeds.complete(); await fixture.whenStable();
  assert.equal(root.querySelector('#member-select'), null);
  assert.match(root.querySelector('.garden-head h2')!.textContent!, /สวนของ DOM Player/);
  assert.ok(root.querySelector('.flower-card.on'));
});

test('Member Seeds DOM shows async save success and unlocks controls', async () => {
  const { fixture, root, seeds, save } = await memberFixture();
  await later(() => { seeds.next({ memberId: 'm1', seedVersion: 1, flowerIds: ['red'] }); seeds.complete(); });
  await fixture.whenStable();
  root.querySelector<HTMLButtonElement>('.section-bar button')!.click(); await fixture.whenStable();
  root.querySelector<HTMLButtonElement>('.save')!.click(); await fixture.whenStable();
  assert.match(root.textContent!, /กำลังบันทึก/);
  await later(() => { save.next({ memberId: 'm1', seedVersion: 2, flowerIds: [] }); save.complete(); });
  await fixture.whenStable();
  // The confirmation lives in the sticky save bar (and a screen-reader status), not a separate success box.
  assert.match(root.querySelector('.sticky-save')!.textContent!, /บันทึกข้อมูลแล้ว/);
  assert.equal(root.querySelector<HTMLInputElement>('input')!.disabled, false);
});

test('Member Seeds DOM shows async errors rather than staying in loading', async () => {
  const { fixture, root, seeds } = await memberFixture();
  await later(() => seeds.error(new ApiError('DATA_UNAVAILABLE', 503))); await fixture.whenStable();
  assert.doesNotMatch(root.textContent!, /กำลังโหลดข้อมูล/);
  assert.match(root.querySelector('.error')!.textContent!, /ระบบข้อมูลไม่พร้อม/);
});

test('Member Seeds DOM offers a substring name but hides exact normalized duplicate creation', async () => {
  const { fixture, root, seeds } = await memberFixture();
  await later(() => { seeds.next({ memberId: 'm1', seedVersion: 0, flowerIds: [] }); seeds.complete(); });
  await fixture.whenStable();
  input(root, 'input', 'กุหลาบ'); await fixture.whenStable();
  assert.ok(root.querySelector('.new-flower'), 'กุหลาบ must be creatable even while กุหลาบแดง is suggested');
  input(root, 'input', '  กุหลาบแดง  '); await fixture.whenStable(); assert.equal(root.querySelector('.new-flower'), null);
  input(root, 'input', '  LILY '); await fixture.whenStable(); assert.equal(root.querySelector('.new-flower'), null);
});

async function overviewFixture() {
  const response = new Subject<GuildFlowerInventoryRow[]>();
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), provideRouter([]), { provide: AuthService, useValue: auth() },
    { provide: InventoryApiService, useValue: { list: () => response } },
    { provide: MemberApiService, useValue: { list: () => of([member]) } },
    { provide: FlowerApiService, useValue: { list: () => of(flowers) } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(GuildFlowerInventoryPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement, response };
}

test('Overview DOM renders async inventory and debounce results without further interaction', async () => {
  const { fixture, root, response } = await overviewFixture(); assert.match(root.textContent!, /กำลังโหลดภาพรวม/);
  await later(() => { response.next(rows); response.complete(); }); await fixture.whenStable();
  assert.doesNotMatch(root.textContent!, /กำลังโหลดภาพรวม/); assert.equal(root.querySelectorAll('.flower').length, 2);
  input(root, 'input', 'does-not-exist'); await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 300)); await fixture.whenStable();
  assert.equal(root.querySelectorAll('.flower').length, 0); assert.match(root.querySelector('.empty')!.textContent!, /ไม่พบดอกไม้/);
  input(root, 'input', '  LILY  '); await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 300)); await fixture.whenStable();
  assert.equal(root.querySelectorAll('.flower').length, 1); assert.match(root.querySelector('.flower')!.textContent!, /ยังไม่พบคนที่มี/);
});

test('Overview DOM replaces loading with an async error, never an empty result', async () => {
  const { fixture, root, response } = await overviewFixture();
  await later(() => response.error(new ApiError('NETWORK_ERROR'))); await fixture.whenStable();
  assert.doesNotMatch(root.textContent!, /กำลังโหลดภาพรวม/); assert.ok(root.querySelector('.error'));
  assert.equal(root.querySelector('.empty'), null); assert.equal(root.querySelector('.stats'), null);
});

for (const role of ['MEMBER', 'ADMIN'] as const) {
  test(`${role} can carry an unmatched Thai flower name from the overview to the add form`, async () => {
    await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
      provideZonelessChangeDetection(), provideRouter([
        { path: 'inventory/overview', component: GuildFlowerInventoryPageComponent },
        { path: 'inventory/member', component: MemberFlowerInventoryPageComponent }
      ]),
      { provide: AuthService, useValue: role === 'MEMBER' ? memberAuth() : auth() },
      { provide: InventoryApiService, useValue: { list: () => of(rows) } },
      { provide: MemberApiService, useValue: { list: () => of([member]), getSeeds: () => of({ memberId: 'm1', seedVersion: 0, flowerIds: [] }) } },
      { provide: FlowerApiService, useValue: { list: () => of(flowers) } }
    ] }).compileComponents();
    const harness = await RouterTestingHarness.create('/inventory/overview');
    const name = 'ป๊อปปี้สีชมพูอ่อน';
    input(harness.routeNativeElement!, '#overview-search', ` ${name} `);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await harness.fixture.whenStable();
    const link = harness.routeNativeElement!.querySelector<HTMLAnchorElement>('a[routerLink="/inventory/member"]');
    assert.ok(link);
    link.click();
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement!;
    if (role === 'ADMIN') {
      assert.equal(root.querySelector('#seed-search'), null, 'an admin must choose a garden first');
      const select = root.querySelector<HTMLSelectElement>('#member-select')!;
      select.value = 'm1'; select.dispatchEvent(new Event('change', { bubbles: true }));
      await harness.fixture.whenStable();
    }
    assert.equal(root.querySelector<HTMLInputElement>('#seed-search')?.value, name);
    assert.ok(root.querySelector('.finder .new-flower'));
    assert.equal(root.querySelector<HTMLButtonElement>('.sticky-save button.save')?.disabled, true, 'opening the add form does not edit inventory');
  });
}

test('Admin DOM renders async member list, submission success and error without extra clicks', async () => {
  const members = new Subject<MemberSummary[]>(), create = new Subject<MemberSummary>(), patch = new Subject<MemberSummary>();
  const submittedNames: string[] = [];
  let editRequest: { memberId: string; update: PatchMemberRequest } | undefined;
  await TestBed.configureTestingModule({ imports: [AdminPageComponent], providers: [
    provideZonelessChangeDetection(), { provide: AuthService, useValue: auth() },
    { provide: MemberApiService, useValue: { list: () => members } },
    { provide: AdminApiService, useValue: {
      registrations: () => of([]),
      createMember: ({ gameName }: { gameName: string }) => {
        // เก็บชื่อที่ API จำลองได้รับ เพื่อเช็กว่าฟอร์มส่งค่าล่าสุดแม้ช่องกรอกยังมีโฟกัส
        submittedNames.push(gameName);
        return create;
      },
      patchMember: (memberId: string, update: PatchMemberRequest) => {
        editRequest = { memberId, update };
        return patch;
      },
    } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(AdminPageComponent); fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement; assert.match(root.textContent!, /กำลังโหลดรายชื่อสมาชิก/);
  await later(() => { members.next([member]); members.complete(); }); await fixture.whenStable();
  assert.doesNotMatch(root.textContent!, /กำลังโหลดรายชื่อสมาชิก/); assert.match(root.querySelector('.summaries')!.textContent!, /DOM Player/);
  const gameName = root.querySelector<HTMLInputElement>('#create-game')!;
  gameName.focus();
  input(root, '#create-game', 'New DOM Player'); await fixture.whenStable();
  const control = fixture.componentInstance.createMemberForm.controls.gameName;
  gameName.blur();
  assert.equal(control.value, '', 'leaving the input keeps the value pending until submit');
  gameName.focus();
  gameName.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  assert.deepEqual(submittedNames, ['New DOM Player'], 'submitting while focused sends the latest value');
  await fixture.whenStable(); assert.match(root.textContent!, /กำลังส่งข้อมูล/);
  await later(() => { create.next({ ...member, gameName: 'New DOM Player' }); create.complete(); }); await fixture.whenStable();
  assert.match(root.querySelector('.success')!.textContent!, /สร้างสมาชิก New DOM Player สำเร็จ/);
  const editGameName = root.querySelector<HTMLInputElement>('#edit-game')!;
  const editNickname = root.querySelector<HTMLInputElement>('#edit-nick')!;
  const nicknameToggle = editGameName.form!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  assert.equal(editNickname.matches(':disabled'), true);
  nicknameToggle.click(); await fixture.whenStable();
  assert.equal(editNickname.matches(':disabled'), false);
  assert.equal(fixture.componentInstance.patchMemberForm.controls.changeNickname.value, false);
  input(root, '#edit-member-id', 'm1');
  editGameName.focus();
  input(root, '#edit-game', 'Edited'); await fixture.whenStable();
  editGameName.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  assert.deepEqual(editRequest, { memberId: 'm1', update: { gameName: 'Edited', nickname: null } });
  await fixture.whenStable(); await later(() => patch.error(new ApiError('ACCESS_DENIED', 403))); await fixture.whenStable();
  assert.match(root.textContent!, /403/); assert.equal(root.querySelector<HTMLFieldSetElement>('fieldset')!.disabled, true);
});

test('Login DOM shows backend connection, a safe network error and manual retry through async states', async () => {
  const state = new BehaviorSubject<AuthState>({ status: 'loadingProfile', uid: 'fixture', profile: null, message: '' });
  let retries = 0;
  await TestBed.configureTestingModule({ imports: [LoginPageComponent], providers: [provideZonelessChangeDetection(), provideRouter([]),
    { provide: ActivatedRoute, useValue: { snapshot: { routeConfig: { path: 'auth/access-denied' }, queryParamMap: new Map() } } },
    { provide: AuthService, useValue: { state$: state, retryProfile: () => { retries++; state.next({ status: 'loadingProfile', uid: 'fixture', profile: null, message: '' }); } } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(LoginPageComponent); fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  assert.ok(root.querySelector('.notice')!.textContent!.includes(CONNECTING_SERVER_MESSAGE));
  assert.equal(root.querySelector('form'), null);
  await later(() => state.next({ status: 'error', uid: 'fixture', profile: null, message: 'เชื่อมต่อระบบกลางไม่ได้ กรุณาลองเชื่อมต่อใหม่' }));
  await fixture.whenStable(); assert.equal(root.querySelector('.notice'), null);
  assert.doesNotMatch(root.textContent!, /ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง/);
  const retry = [...root.querySelectorAll('button')].find((button) => button.textContent?.includes('ลองเชื่อมต่อใหม่'))!;
  assert.ok(retry); retry.click(); await fixture.whenStable(); assert.equal(retries, 1);
  assert.ok(root.querySelector('.notice')!.textContent!.includes(CONNECTING_SERVER_MESSAGE));
});

test('Login DOM renders an asynchronous Firebase network failure, clears password and unlocks retry', async () => {
  const state = new BehaviorSubject<AuthState>({ status: 'signedOut', uid: null, profile: null, message: '' });
  let rejectLogin!: (reason: unknown) => void;
  await TestBed.configureTestingModule({ imports: [LoginPageComponent], providers: [provideZonelessChangeDetection(), provideRouter([]),
    { provide: ActivatedRoute, useValue: { snapshot: { routeConfig: { path: 'auth/login' }, queryParamMap: new Map() } } },
    { provide: AuthService, useValue: { state$: state, login: () => new Promise<void>((_resolve, reject) => { rejectLogin = reject; }) } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(LoginPageComponent); fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  input(root, '#username', 'fixture'); input(root, '#password', 'fixture-only'); await fixture.whenStable();
  root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await fixture.whenStable();
  assert.match(root.textContent!, /กำลังเข้าสู่ระบบ/);
  await later(() => rejectLogin({ code: 'auth/network-request-failed' })); await fixture.whenStable();
  assert.match(root.querySelector('.error')!.textContent!, /เชื่อมต่อ/);
  assert.doesNotMatch(root.textContent!, /ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง/);
  assert.equal(root.querySelector<HTMLInputElement>('#password')!.value, '');
  assert.equal(root.querySelector<HTMLInputElement>('#username')!.disabled, false);
});

test('Login Validators block invalid fields and clear rejected credential errors when the user types again', async () => {
  const state = new BehaviorSubject<AuthState>({ status: 'signedOut', uid: null, profile: null, message: '' });
  let calls = 0;
  await TestBed.configureTestingModule({ imports: [LoginPageComponent], providers: [provideZonelessChangeDetection(), provideRouter([]),
    { provide: ActivatedRoute, useValue: { snapshot: { routeConfig: { path: 'auth/login' }, queryParamMap: new Map() } } },
    { provide: AuthService, useValue: { state$: state, login: async () => { calls++; throw { code: 'auth/invalid-credential' }; } } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(LoginPageComponent); fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const submit = () => root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  submit(); await fixture.whenStable();
  assert.equal(calls, 0);
  assert.equal(root.querySelector('#username')!.classList.contains('ng-invalid'), true);
  assert.equal(root.querySelector('#username')!.classList.contains('ng-touched'), true);
  assert.equal(root.querySelector('#username-error')!.textContent, 'กรุณากรอกชื่อผู้ใช้');
  assert.equal(root.querySelector('#password-error')!.textContent, 'กรุณากรอกรหัสผ่าน');

  input(root, '#username', 'fixture'); input(root, '#password', 'wrong-password');
  submit(); await fixture.whenStable();
  assert.equal(calls, 1);
  assert.equal(root.querySelector('#username')!.classList.contains('ng-invalid'), true);
  assert.equal(root.querySelector('#username')!.classList.contains('ng-touched'), true);
  assert.equal(root.querySelector('#password')!.classList.contains('ng-invalid'), true);
  assert.equal(root.querySelector('#password')!.classList.contains('ng-touched'), true);
  assert.equal(root.querySelector('#password-error')!.textContent, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  assert.equal(root.querySelector<HTMLInputElement>('#password')!.value, '');

  input(root, '#password', 'another-password'); await fixture.whenStable();
  assert.equal(root.querySelector('#username')!.classList.contains('ng-valid'), true);
  assert.equal(root.querySelector('#password')!.classList.contains('ng-valid'), true);
  assert.equal(root.querySelector('#password-error'), null);
});

test('Google registration DOM validates credentials, submits chosen username and shows pending without access', async () => {
  const state = new BehaviorSubject<AuthState>({ status: 'signedOut', uid: null, profile: null, message: '' });
  let googleCalls = 0; const names: string[][] = [];
  await TestBed.configureTestingModule({ imports: [LoginPageComponent], providers: [provideZonelessChangeDetection(), provideRouter([]),
    { provide: ActivatedRoute, useValue: { snapshot: { routeConfig: { path: 'auth/login' }, queryParamMap: new Map() } } },
    { provide: AuthService, useValue: { state$: state, loginGoogle: async () => { googleCalls++; },
      registerGoogle: async (name: string, username: string, password: string) => { names.push([name, username, password]); state.next({ status: 'accessDenied', uid: 'new', profile: null,
        message: 'ส่งคำขอแล้ว กำลังรอแอดมินอนุมัติ', registration: { uid: 'new', gameName: name, email: 'new@example.test', status: 'PENDING' } }); } } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(LoginPageComponent); fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  root.querySelector<HTMLButtonElement>('.google-signin button')!.click(); await fixture.whenStable(); assert.equal(googleCalls, 1);
  state.next({ status: 'accessDenied', uid: 'new', profile: null, message: '',
    registration: { uid: 'new', gameName: '', email: 'new@example.test', status: 'NEW' } }); await fixture.whenStable();
  input(root, '#register-game', 'New Player'); await fixture.whenStable();
  input(root, '#register-username', 'newmember');
  input(root, '#register-password', 'local-secret');
  input(root, '#register-password-confirm', 'different'); await fixture.whenStable();
  root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await fixture.whenStable();
  assert.deepEqual(names, []); assert.match(root.textContent!, /รหัสผ่านทั้งสองช่องไม่ตรงกัน/);
  input(root, '#register-password-confirm', 'local-secret'); await fixture.whenStable();
  root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await fixture.whenStable();
  assert.deepEqual(names, [['New Player', 'newmember', 'local-secret']]); assert.equal(root.querySelector('#register-game'), null);
  assert.equal(fixture.componentInstance.registrationForm.controls.password.value, '');
  assert.equal(fixture.componentInstance.registrationForm.controls.confirmation.value, '');
  assert.match(root.textContent!, /รอแอดมินอนุมัติ/); assert.equal(root.querySelector('a.btn.primary'), null);
});

test('Registration admin DOM renders asynchronous requests, approves selected mapping and cancels on logout', async () => {
  const session = auth(); const list = new Subject<import('../../src/app/core/auth/auth.models').Registration[]>();
  const approved = new Subject<unknown>(); const writes: string[][] = [];
  await TestBed.configureTestingModule({ imports: [RegistrationApprovalComponent], providers: [provideZonelessChangeDetection(),
    { provide: AuthService, useValue: session },
    { provide: AdminApiService, useValue: { registrations: () => list, approveRegistration: (...args: string[]) => { writes.push(args); return approved; } } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(RegistrationApprovalComponent);
  fixture.componentRef.setInput('members', [{ ...member, memberId: 'm2' }]);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  await later(() => { list.next([{ uid: 'new', username: 'newmember', gameName: 'New Player', email: 'new@example.test', status: 'PENDING' }]); list.complete(); });
  await fixture.whenStable(); assert.match(root.textContent!, /New Player/);
  assert.equal(root.querySelector<HTMLInputElement>('#reg-name-new')!.readOnly, true);
  assert.equal(root.querySelector<HTMLInputElement>('#reg-name-new')!.value, 'newmember');
  input(root, '#reg-member-new', 'm2'); await fixture.whenStable();
  root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await fixture.whenStable();
  assert.deepEqual(writes, [['new', 'newmember', 'm2']]);
  assert.equal(root.querySelector<HTMLFieldSetElement>('form fieldset')!.disabled, true);
  session.state$.next({ status: 'signedOut', uid: null, profile: null, message: '' }); await fixture.whenStable();
  approved.next({}); approved.complete(); await fixture.whenStable();
  assert.equal(root.querySelector('form'), null); assert.doesNotMatch(root.textContent!, /อนุมัติแล้ว/);
});

test('Access-denied page tells a signed-in user why they landed there, the login page does not', async () => {
  for (const [path, status, expected] of [['auth/access-denied', 'authenticated', true], ['auth/login', 'signedOut', false]] as const) {
    TestBed.resetTestingModule();
    const state = new BehaviorSubject<AuthState>(status === 'authenticated'
      ? { status, uid: 'fixture', profile: { uid: 'fixture', username: 'fixture', role: 'MEMBER', memberId: 'm1', active: true }, message: '' } as AuthState
      : { status, uid: null, profile: null, message: '' });
    await TestBed.configureTestingModule({ imports: [LoginPageComponent], providers: [provideZonelessChangeDetection(), provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { routeConfig: { path }, queryParamMap: new Map() } } },
      { provide: AuthService, useValue: { state$: state } }
    ] }).compileComponents();
    const fixture = TestBed.createComponent(LoginPageComponent); fixture.autoDetectChanges(); await fixture.whenStable();
    const alert = (fixture.nativeElement as HTMLElement).querySelector('.error');
    assert.equal(!!alert && /ไม่มีสิทธิ์เข้าหน้า/.test(alert.textContent!), expected, path);
  }
});

test('Shell DOM shows connection progress during initial guarded navigation before a login route exists', async () => {
  const state = new BehaviorSubject<AuthState>({ status: 'loadingProfile', uid: 'fixture', profile: null, message: '' });
  await TestBed.configureTestingModule({ imports: [CoreModule], providers: [provideZonelessChangeDetection(), provideRouter([]),
    { provide: AuthService, useValue: { state$: state } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(AppShellComponent); fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  assert.ok(root.querySelector('.connecting')!.textContent!.includes(CONNECTING_SERVER_MESSAGE));
  await later(() => state.next({ status: 'authenticated', uid: 'fixture', message: '',
    profile: { uid: 'fixture', username: 'fixture', role: 'MEMBER', memberId: 'm1', active: true } }));
  await fixture.whenStable(); assert.equal(root.querySelector('.connecting'), null);
});

@Component({ standalone: true, template: '<h1>Fixture inventory destination</h1>' })
class RetryInventoryDestination {}

async function shellRouteFixture(start: string, initial: AuthState) {
  const state = new BehaviorSubject<AuthState>(initial);
  await TestBed.configureTestingModule({ imports: [CoreModule, RetryInventoryDestination], providers: [
    provideZonelessChangeDetection(),
    provideRouter([
      { path: 'auth/login', component: RetryInventoryDestination },
      { path: 'auth/access-denied', component: RetryInventoryDestination },
      { path: 'inventory/member', component: RetryInventoryDestination },
      { path: 'admin', component: RetryInventoryDestination }
    ]),
    { provide: AuthService, useValue: { state$: state, retryProfile() {}, logout: async () => {} } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(AppShellComponent); fixture.autoDetectChanges();
  const router = TestBed.inject(Router); await router.navigateByUrl(start); await fixture.whenStable();
  return { fixture, state, router };
}

const shellMember: AuthState = { status: 'authenticated', uid: 'fixture', message: '',
  profile: { uid: 'fixture', username: 'fixture', role: 'MEMBER', memberId: 'm1', active: true } };
const shellAdmin: AuthState = { status: 'authenticated', uid: 'fixture', message: '',
  profile: { uid: 'fixture', username: 'fixture', role: 'ADMIN', memberId: null, active: true } };
const shellOutage = (uid: string): AuthState => ({ status: 'error', uid, profile: null, message: 'unavailable', profileUnavailable: true });

test('Shell DOM keeps the same verified account on its page during a profile dependency outage (U1)', async () => {
  for (const [start, verified] of [['/inventory/member', shellMember], ['/admin', shellAdmin]] as const) {
    const t = await shellRouteFixture(start, verified);
    assert.equal(t.router.url, start);
    await later(() => t.state.next({ status: 'loadingProfile', uid: 'fixture', profile: null, message: '' }));
    await later(() => t.state.next(shellOutage('fixture'))); await t.fixture.whenStable();
    assert.equal(t.router.url, start, `${start} must stay mounted so the page can keep its draft`);
    await later(() => t.state.next(verified)); await t.fixture.whenStable();
    assert.equal(t.router.url, start);
    TestBed.resetTestingModule();
  }
});

test('Shell DOM still leaves protected pages for real denial, non-dependency errors, other accounts and sign-out (U1)', async () => {
  const cases: [AuthState, string][] = [
    // Auth-driven redirects carry returnUrl so signing in again returns to the page (K42).
    [{ status: 'accessDenied', uid: 'fixture', profile: null, message: '' }, '/auth/access-denied?returnUrl=%2Finventory%2Fmember'],
    [{ status: 'error', uid: 'fixture', profile: null, message: 'invalid profile' }, '/auth/access-denied?returnUrl=%2Finventory%2Fmember'],
    [shellOutage('someone-else'), '/auth/access-denied?returnUrl=%2Finventory%2Fmember'],
    [{ status: 'signedOut', uid: null, profile: null, message: '' }, '/auth/login']
  ];
  for (const [next, destination] of cases) {
    const t = await shellRouteFixture('/inventory/member', shellMember);
    await later(() => t.state.next(next)); await t.fixture.whenStable();
    assert.equal(t.router.url, destination, `${next.status}/${next.uid} must leave the protected page`);
    TestBed.resetTestingModule();
  }
  const fresh = await shellRouteFixture('/inventory/member', { status: 'loadingProfile', uid: 'fixture', profile: null, message: '' });
  await later(() => fresh.state.next(shellOutage('fixture'))); await fresh.fixture.whenStable();
  assert.equal(fresh.router.url, '/auth/access-denied?returnUrl=%2Finventory%2Fmember', 'an outage without a previously verified account must not keep the page');
});

const retryAuthorizedState: AuthState = { status: 'authenticated', uid: 'fixture', message: '',
  profile: { uid: 'fixture', username: 'fixture', role: 'MEMBER', memberId: 'm1', active: true } };
const retryNetworkError: AuthState = { status: 'error', uid: 'fixture', profile: null, message: 'เชื่อมต่อระบบกลางไม่ได้' };

async function retryNavigationFixture(returnUrl = '/inventory/overview', initial = retryNetworkError, startAtAdmin = false) {
  const state = new BehaviorSubject<AuthState>(initial);
  let retries = 0;
  await TestBed.configureTestingModule({ imports: [LoginPageComponent, RetryInventoryDestination], providers: [
    provideZonelessChangeDetection(),
    provideRouter([
      { path: 'auth/login', component: LoginPageComponent },
      { path: 'auth/access-denied', component: LoginPageComponent },
      { path: 'inventory/member', component: RetryInventoryDestination, canActivate: [memberGuard] },
      { path: 'inventory/overview', component: RetryInventoryDestination, canActivate: [memberGuard] },
      { path: 'admin', component: RetryInventoryDestination, canActivate: [adminGuard] }
    ]),
    { provide: AuthService, useValue: { state$: state, retryProfile: () => {
      retries++;
      state.next({ status: 'loadingProfile', uid: 'fixture', profile: null, message: '' });
    } } }
  ] }).compileComponents();
  const harness = await RouterTestingHarness.create(startAtAdmin ? '/admin'
    : `/auth/access-denied?returnUrl=${encodeURIComponent(returnUrl)}`);
  harness.fixture.autoDetectChanges(); await harness.fixture.whenStable();
  const retry = async () => {
    const button = [...harness.routeNativeElement!.querySelectorAll('button')]
      .find((item) => /ลองเชื่อมต่อใหม่|ตรวจสอบสิทธิ์อีกครั้ง/u.test(item.textContent ?? ''));
    assert.ok(button, 'rendered retry button must exist');
    button.click(); await harness.fixture.whenStable();
  };
  return { harness, state, retry, retries: () => retries, router: TestBed.inject(Router) };
}

test('Retry DOM navigates from access-denied to the requested inventory route after async profile success', async () => {
  const t = await retryNavigationFixture();
  await t.retry(); assert.equal(t.retries(), 1);
  assert.ok(t.harness.routeNativeElement!.textContent!.includes(CONNECTING_SERVER_MESSAGE));
  await later(() => t.state.next(retryAuthorizedState)); await t.harness.fixture.whenStable();
  assert.equal(t.router.url, '/inventory/overview');
  assert.match(t.harness.routeNativeElement!.textContent!, /Fixture inventory destination/);
});

test('the 401 page clears the rejected session and returns to guarded home after sign-in', async () => {
  const state = new BehaviorSubject<AuthState>({
    status: 'accessDenied', uid: 'fixture', profile: null, message: 'การเข้าสู่ระบบหมดอายุ', authenticationRequired: true
  });
  let signOuts = 0;
  await TestBed.configureTestingModule({ providers: [
    provideZonelessChangeDetection(),
    provideRouter([
      { path: 'auth/login', component: LoginPageComponent },
      { path: 'auth/access-denied', component: LoginPageComponent },
      { path: 'inventory/member', component: RetryInventoryDestination, canActivate: [memberGuard] }
    ]),
    { provide: AuthService, useValue: { state$: state, logout: async () => {
      signOuts++;
      state.next({ status: 'signedOut', uid: null, profile: null, message: '' });
    } } }
  ] }).compileComponents();
  const harness = await RouterTestingHarness.create('/inventory/member');
  harness.fixture.autoDetectChanges();
  await harness.fixture.whenStable();
  const router = TestBed.inject(Router);
  assert.match(router.url, /^\/auth\/access-denied\b/u);
  const errorPage = harness.routeNativeElement!.querySelector('app-auth-error')!;
  assert.match(errorPage.querySelector('h1')!.textContent!, /เข้าสู่ระบบอีกครั้ง/u);
  assert.equal(harness.routeNativeElement!.querySelectorAll('.error').length, 1);
  errorPage.querySelector('button')!.click();
  await harness.fixture.whenStable();
  assert.equal(signOuts, 1);
  assert.equal(router.url, '/auth/login');
  await later(() => state.next(retryAuthorizedState));
  await harness.fixture.whenStable();
  assert.equal(router.url, '/inventory/member');
});

test('Retry DOM preserves a real ADMIN guard rejection instead of redirecting an authenticated MEMBER automatically', async () => {
  const t = await retryNavigationFixture('/admin', retryAuthorizedState, true);
  assert.match(t.router.url, /^\/auth\/access-denied\?returnUrl=%2Fadmin$/u);
  assert.equal(t.retries(), 0);
  assert.doesNotMatch(t.harness.routeNativeElement!.textContent!, /Fixture inventory destination/);
});

test('Retry DOM stays on failure and does not carry a failed retry into a later token refresh', async () => {
  const t = await retryNavigationFixture(); await t.retry();
  await later(() => t.state.next(retryNetworkError)); await t.harness.fixture.whenStable();
  assert.match(t.harness.routeNativeElement!.querySelector('.error')!.textContent!, /เชื่อมต่อระบบกลางไม่ได้/);
  assert.match(t.router.url, /^\/auth\/access-denied/u);
  await later(() => t.state.next(retryAuthorizedState)); await t.harness.fixture.whenStable();
  assert.match(t.router.url, /^\/auth\/access-denied/u, 'a completed failed retry must not redirect on an unrelated later auth emission');
});

test('Retry DOM rejects an external return URL and enters guarded inventory without another link click', async () => {
  const t = await retryNavigationFixture('https://example.invalid/collect'); await t.retry();
  await later(() => t.state.next(retryAuthorizedState)); await t.harness.fixture.whenStable();
  assert.equal(t.router.url, '/inventory/member');
  assert.match(t.harness.routeNativeElement!.textContent!, /Fixture inventory destination/);
});


test('Member DOM keeps draft visible but disables save during profile outage and clears it on logout', async () => {
  const { fixture, root, seeds, session } = await memberFixture();
  seeds.next({ memberId: 'm1', seedVersion: 1, flowerIds: ['red'] }); seeds.complete();
  await fixture.whenStable();
  root.querySelector<HTMLButtonElement>('.section-bar button')!.click(); await fixture.whenStable();
  input(root, 'input', 'draft search'); await fixture.whenStable();
  const verified = session.state$.value;
  for (const state of [
    { status: 'loadingProfile', uid: 'admin', profile: null, message: '' },
    { status: 'error', uid: 'admin', profile: null, message: 'unavailable', profileUnavailable: true }
  ] as AuthState[]) {
    await later(() => session.state$.next(state)); await fixture.whenStable();
    assert.equal(root.querySelector<HTMLButtonElement>('.save')!.disabled, true);
    assert.equal(root.querySelector<HTMLInputElement>('input')!.value, 'draft search');
    assert.match(root.textContent!, /ยืนยันสิทธิ์/);
  }
  await later(() => session.state$.next(verified)); await fixture.whenStable();
  assert.equal(root.querySelector<HTMLButtonElement>('.save')!.disabled, false);
  await later(() => session.state$.next({ status: 'signedOut', uid: null, profile: null, message: '' }));
  await fixture.whenStable(); assert.equal(root.querySelector('.save'), null);
  assert.doesNotMatch(root.textContent!, /draft search/);
});


test('Admin DOM preserves non-secret draft and locks form throughout profile outage', async () => {
  const session = auth(); let writes = 0;
  const accountRequests: CreateAccountRequest[] = [];
  await TestBed.configureTestingModule({ imports: [AdminPageComponent], providers: [
    provideZonelessChangeDetection(), { provide: AuthService, useValue: session },
    { provide: MemberApiService, useValue: { list: () => of([member]) } },
    { provide: AdminApiService, useValue: {
      registrations: () => of([]),
      createMember: () => { writes++; return of(member); },
      createAccount: (request: CreateAccountRequest) => {
        accountRequests.push(request);
        return of({ uid: 'new-account', username: request.username, role: request.role, memberId: request.memberId, active: true });
      },
    } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(AdminPageComponent); fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement; const verified = session.state$.value;
  const passwordInput = root.querySelector<HTMLInputElement>('#create-password')!;
  input(root, '#create-game', 'Admin draft');
  input(root, '#create-username', 'newuser');
  input(root, '#create-mapping', 'm1');
  input(root, '#create-password', 'old-fixture');
  await fixture.whenStable();
  for (const state of [
    { status: 'loadingProfile', uid: 'admin', profile: null, message: '' },
    { status: 'error', uid: 'admin', profile: null, message: '', profileUnavailable: true }
  ] as AuthState[]) {
    await later(() => session.state$.next(state)); await fixture.whenStable();
    assert.equal(root.querySelector<HTMLInputElement>('#create-game')!.value, 'Admin draft');
    assert.equal(passwordInput.value, '', 'profile outage clears even a password that has not been submitted');
    assert.equal(root.querySelector<HTMLFieldSetElement>('fieldset')!.disabled, true);
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable(); assert.equal(writes, 0); assert.doesNotMatch(root.textContent!, /403/);
  }
  await later(() => session.state$.next(verified)); await fixture.whenStable();
  assert.equal(root.querySelector<HTMLFieldSetElement>('fieldset')!.disabled, false);
  const accountForm = passwordInput.form!;
  accountForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(accountRequests.length, 0, 'the cleared password is not submitted after recovery');
  passwordInput.focus();
  input(root, '#create-password', 'fresh-fixture');
  accountForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  assert.deepEqual(accountRequests, [
    { username: 'newuser', temporaryPassword: 'fresh-fixture', role: 'MEMBER', memberId: 'm1' },
  ]);
  assert.equal(passwordInput.value, '');
  await later(() => session.state$.next({ status: 'accessDenied', uid: 'admin', profile: null, message: '' }));
  await fixture.whenStable(); assert.equal(root.querySelector('#create-game'), null); assert.match(root.textContent!, /403/);
});


test('Admin account forms preserve a mapping draft and submit the latest password confirmation', async () => {
  const edits: { uid: string; update: PatchAccountRequest }[] = [];
  const resets: { uid: string; update: ResetPasswordRequest }[] = [];
  await TestBed.configureTestingModule({ imports: [AdminPageComponent], providers: [
    provideZonelessChangeDetection(), { provide: AuthService, useValue: auth() },
    { provide: MemberApiService, useValue: { list: () => of([member]) } },
    { provide: AdminApiService, useValue: {
      registrations: () => of([]),
      patchAccount: (uid: string, update: PatchAccountRequest) => {
        edits.push({ uid, update });
        return of({ uid, username: 'fixture', role: 'ADMIN', memberId: 'm1', active: true });
      },
      resetPassword: (uid: string, update: ResetPasswordRequest) => {
        resets.push({ uid, update });
        return of(undefined);
      },
    } },
  ] }).compileComponents();
  const fixture = TestBed.createComponent(AdminPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const mapping = root.querySelector<HTMLSelectElement>('#edit-mapping-mode')!;
  const mappingInput = root.querySelector<HTMLInputElement>('#edit-mapping')!;
  const mappingSection = mappingInput.parentElement!;
  assert.equal(mappingSection.hidden, true);
  mapping.value = 'set'; mapping.dispatchEvent(new Event('change', { bubbles: true }));
  await fixture.whenStable(); assert.equal(mappingSection.hidden, false);
  input(root, '#edit-mapping', 'm1');
  mapping.value = 'keep'; mapping.dispatchEvent(new Event('change', { bubbles: true }));
  await fixture.whenStable(); assert.equal(mappingSection.hidden, true);
  mapping.value = 'set'; mapping.dispatchEvent(new Event('change', { bubbles: true }));
  await fixture.whenStable(); assert.equal(mappingInput.value, 'm1');
  input(root, '#edit-uid', 'fixture-uid');
  mappingInput.focus();
  mapping.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  assert.deepEqual(edits, [{ uid: 'fixture-uid', update: { memberId: 'm1' } }]);
  await fixture.whenStable(); assert.equal(mappingSection.hidden, true);
  const confirmation = root.querySelector<HTMLInputElement>('#reset-confirmation')!;
  input(root, '#reset-uid', 'fixture-uid');
  input(root, '#reset-password', 'fixture-secret');
  confirmation.focus();
  input(root, '#reset-confirmation', 'fixture-secret');
  confirmation.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  assert.deepEqual(resets, [{ uid: 'fixture-uid', update: { temporaryPassword: 'fixture-secret' } }]);
  assert.equal(confirmation.value, '');
  assert.equal(root.querySelector<HTMLInputElement>('#reset-password')!.value, '');
});

test('Member DOM shows uncertain save, retains selected chips, checks late success and requires explicit acceptance', async () => {
  const { fixture, root, seeds, save } = await memberFixture();
  seeds.next({ memberId: 'm1', seedVersion: 1, flowerIds: ['red'] }); await fixture.whenStable();
  input(root, 'input', 'Lily'); await fixture.whenStable();
  root.querySelector<HTMLButtonElement>('.flower-card:not(.on)')!.click(); await fixture.whenStable();
  root.querySelector<HTMLButtonElement>('.save')!.click(); await fixture.whenStable();
  await later(() => save.error(new ApiError('TIMEOUT'))); await fixture.whenStable();
  assert.equal(root.querySelector<HTMLButtonElement>('.save')!.disabled, true);
  assert.match(root.querySelector('.chips')!.textContent!, /กุหลาบแดง/);
  assert.match(root.querySelector('.chips')!.textContent!, /Lily/);
  seeds.next({ memberId: 'm1', seedVersion: 1, flowerIds: ['red'] }); await fixture.whenStable();
  // Unchanged version after the lost response: the notice says the save did not happen and offers an explicit resend.
  assert.match(root.querySelector('.save-verification')!.textContent!, /ยังไม่เกิดขึ้น/);
  assert.ok(root.querySelector('.save-verification .resend-save'));
  root.querySelector<HTMLButtonElement>('.check-save')!.click(); await fixture.whenStable();
  seeds.next({ memberId: 'm1', seedVersion: 2, flowerIds: ['red', 'lily'] }); await fixture.whenStable();
  assert.match(root.querySelector('.save-verification')!.textContent!, /ข้อมูลล่าสุดตรง/);
  assert.equal(root.querySelector('.success'), null);
  root.querySelector<HTMLButtonElement>('.accept-verified')!.click(); await fixture.whenStable();
  assert.equal(root.querySelector('.save-verification'), null);
  assert.equal(root.querySelector<HTMLInputElement>('input')!.disabled, false);
  assert.equal(root.querySelector<HTMLButtonElement>('.save')!.disabled, true);
});

// ---------- Guild performance (read-only strip, members view, ADMIN tools) ----------
const perfRounds = [
  { roundNo: 5, date: '2026-10-18' }, { roundNo: 6, date: '2026-10-25' }, { roundNo: 7, date: '2026-11-01' }
];
function perfOverview(): PerformanceOverview {
  return {
    passThreshold: 230, rounds: perfRounds, scoreRounds: [5, 6, 7],
    members: [
      { memberId: 'm1', gameName: 'DOM Player', nickname: null, donation: { total: 6980, recordedOn: '2026-10-25' },
        scores: [{ roundNo: 5, kind: 'SCORE', score: 571 }, { roundNo: 6, kind: 'SCORE', score: 1021 }] },
      { memberId: 'm2', gameName: 'Low Player', nickname: null, donation: null,
        scores: [{ roundNo: 5, kind: 'SCORE', score: 245 }, { roundNo: 6, kind: 'SCORE', score: 0 }] },
      { memberId: 'm3', gameName: 'Board Missing', nickname: null, donation: null,
        scores: [{ roundNo: 6, kind: 'NO_SCORE', score: null }] }
    ]
  };
}

test('Member strip shows latest recorded round, pending round and cumulative donation without round labels', async () => {
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), provideRouter([]), { provide: AuthService, useValue: memberAuth() },
    { provide: MemberApiService, useValue: { list: () => of([member]), getSeeds: () => of({ memberId: 'm1', seedVersion: 1, flowerIds: ['red'] }), saveSeeds: () => new Subject() } },
    { provide: FlowerApiService, useValue: { list: () => of(flowers) } },
    { provide: PerformanceApiService, useValue: { ...emptyPerformance,
      rounds: () => of({ passThreshold: 230, rounds: perfRounds }),
      memberScores: () => of([{ roundNo: 5, kind: 'SCORE', score: 571 }, { roundNo: 6, kind: 'SCORE', score: 1021 }]),
      donations: () => of({ memberId: 'm1', latest: { total: 6980, recordedOn: '2026-10-25' },
        updates: [{ total: 6980, recordedOn: '2026-10-25' }, { total: 4710, recordedOn: '2026-10-11' }] }) } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(MemberFlowerInventoryPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const strip = root.querySelector('app-member-score-and-donation-summary')!;
  assert.ok(strip, 'strip renders above the seed card');
  assert.match(strip.textContent!, /คะแนนล่าสุด · รอบ 6 \(25 ต\.ค\. 69\)/);
  assert.match(strip.textContent!, /1,021/); assert.match(strip.textContent!, /ผ่านเกณฑ์ 230/);
  assert.match(strip.textContent!, /บริจาคสะสม 6,980/);
  const donationBlocks = [...strip.querySelectorAll('.perf-main small, .stat-box, .donation')].filter((el) => /บริจาค/.test(el.textContent!));
  assert.ok(donationBlocks.length >= 2, 'donation blocks render');
  for (const block of donationBlocks) assert.doesNotMatch(block.textContent!, /รอบ/u, 'donation is never labelled by round');
  // A MEMBER sees the latest score and the recent rounds at once, without tapping the strip.
  assert.match(strip.textContent!, /รอบ 7 \(1 พ\.ย\. 69\) ยังไม่ได้บันทึก/);
  assert.match(strip.textContent!, /\+450 จากรอบก่อน/);
  assert.match(strip.textContent!, /ดูคะแนนทุกรอบ \(3 รอบ\)/);
  assert.equal(strip.querySelectorAll('.recent-chips li').length, 3, 'recent rounds are listed with their scores');
  strip.querySelector<HTMLButtonElement>('.perf-head')!.click(); await fixture.whenStable();
  assert.equal(strip.querySelector('.perf-body'), null, 'the strip can still be collapsed');
  assert.match(root.querySelector('.chips')!.textContent!, /กุหลาบแดง/, 'seeds still load next to the strip');
});

test('Member strip failure stays inside the strip and never blocks seeds', async () => {
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), provideRouter([]), { provide: AuthService, useValue: memberAuth() },
    { provide: MemberApiService, useValue: { list: () => of([member]), getSeeds: () => of({ memberId: 'm1', seedVersion: 1, flowerIds: ['red'] }), saveSeeds: () => new Subject() } },
    { provide: FlowerApiService, useValue: { list: () => of(flowers) } },
    { provide: PerformanceApiService, useValue: { ...emptyPerformance, rounds: () => throwError(() => new ApiError('DATA_UNAVAILABLE', 503)) } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(MemberFlowerInventoryPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  assert.match(root.querySelector('app-member-score-and-donation-summary .error')!.textContent!, /ข้อมูลเมล็ดพันธุ์ยังใช้งานได้ตามปกติ/);
  assert.match(root.querySelector('.chips')!.textContent!, /กุหลาบแดง/);
  assert.equal(root.querySelector<HTMLInputElement>('#seed-search')!.disabled, false);
});

async function rosterFixture(role: 'ADMIN' | 'MEMBER', saves: { round: number; entries: ScoreWrite[] }[] = []) {
  const session = { state$: new BehaviorSubject<AuthState>({ status: 'authenticated', uid: 'u1', message: '',
    profile: { uid: 'u1', username: 'user1', role, memberId: role === 'MEMBER' ? 'm1' : null, active: true } }), retryProfile() {} };
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), { provide: AuthService, useValue: session },
    { provide: InventoryApiService, useValue: { list: () => of(rows) } },
    { provide: MemberApiService, useValue: { list: () => of([member]) } },
    { provide: FlowerApiService, useValue: { list: () => of(flowers) } },
    { provide: PerformanceApiService, useValue: { ...emptyPerformance, overview: () => of(perfOverview()),
      saveScores: (round: number, entries: ScoreWrite[]) => { saves.push({ round, entries }); return of(undefined); } } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(GuildLeagueScoresPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, root };
}

test('League overview tab shows the latest recorded round and filters failures', async () => {
  const { fixture, root } = await rosterFixture('MEMBER');
  assert.equal(root.querySelectorAll('.flower').length, 0, 'the league page has no flower list');
  assert.ok(root.querySelector('#league-tab-overview')!.classList.contains('on'));
  assert.equal(root.querySelector('#league-panel-record')!.hasAttribute('hidden'), true, 'score recording stays behind its own tab');
  assert.match(root.textContent!, /รอบ 7 \(1 พ\.ย\. 69\) สร้างแล้ว ยังไม่มีคะแนนที่บันทึก/);
  assert.match(root.querySelector('.meta')!.textContent!, /คะแนนล่าสุด = รอบ 6/);
  assert.equal(root.querySelectorAll('tbody tr').length, 3);
  [...root.querySelectorAll<HTMLButtonElement>('.filter')].find((b) => b.textContent!.includes('ไม่ผ่านเกณฑ์'))!.click();
  await fixture.whenStable();
  const filtered = [...root.querySelectorAll('tbody tr')];
  assert.equal(filtered.length, 1); assert.match(filtered[0].textContent!, /Low Player/);
  assert.match(filtered[0].querySelector('.latest-col')!.textContent!, /0\s*ไม่ผ่าน/, '0 is a score that fails, not "no score"');
  [...root.querySelectorAll<HTMLButtonElement>('.filter')].find((b) => b.textContent!.includes('ไม่มีคะแนน'))!.click();
  await fixture.whenStable();
  assert.match(root.querySelector('tbody tr')!.textContent!, /Board Missing/);
});

test('League name searches ignore spaces, and a grouped round number is read like the field check', async () => {
  const { fixture, root } = await rosterFixture('ADMIN');
  // Same rule as the flower searches: "domplayer" and "DOM  Pla yer" both find "DOM Player".
  input(root, '#roster-search', 'domplayer'); await fixture.whenStable();
  assert.equal(root.querySelectorAll('tbody tr').length, 1); assert.match(root.querySelector('tbody tr')!.textContent!, /DOM Player/);
  input(root, '#roster-search', 'DOM  Pla yer'); await fixture.whenStable();
  assert.equal(root.querySelectorAll('tbody tr').length, 1);
  root.querySelector<HTMLButtonElement>('#league-tab-record')!.click(); await fixture.whenStable();
  const admin = root.querySelector('app-league-score-management') as HTMLElement;
  input(admin, '#score-member-filter', 'lowplayer'); await fixture.whenStable();
  assert.equal(admin.querySelectorAll('.score-rows li').length, 1); assert.match(admin.querySelector('.score-rows li')!.textContent!, /Low Player/);
  assert.doesNotMatch(admin.querySelector('.row-filter')!.textContent!, /แถวที่ซ่อนอยู่/, 'no "hidden edits" note while nothing is edited');
  admin.querySelector<HTMLButtonElement>('#admin-tab-round')!.click(); await fixture.whenStable();
  input(admin, '#new-round-no', '1,000'); await fixture.whenStable();
  assert.match(admin.querySelector('#admin-panel-round form button.primary')!.textContent!, /สร้างรอบ 1000/, '"1,000" passes the field check, so it is round 1000, not an empty number');
});

test('ADMIN saves only changed score entries and clears back to not recorded', async () => {
  const saves: { round: number; entries: ScoreWrite[] }[] = [];
  const { fixture, root } = await rosterFixture('ADMIN', saves);
  root.querySelector<HTMLButtonElement>('#league-tab-record')!.click(); await fixture.whenStable();
  const admin = root.querySelector('app-league-score-management')!;
  assert.match(admin.querySelector('#admin-round')!.textContent!, /รอบ 7/);
  input(admin as HTMLElement, '#score-m1', 'abc'); await fixture.whenStable();
  [...admin.querySelectorAll<HTMLButtonElement>('button.primary')].find((b) => b.textContent!.includes('บันทึกคะแนนรอบ 7'))!.click();
  await fixture.whenStable();
  assert.deepEqual(saves, []);
  assert.equal(admin.querySelector('#score-m1')!.classList.contains('ng-invalid'), true);
  assert.equal(admin.querySelector('#score-m1')!.classList.contains('ng-touched'), true);
  input(admin as HTMLElement, '#score-m1', ''); await fixture.whenStable();
  assert.equal(admin.querySelector('#score-m1')!.classList.contains('ng-valid'), true, 'clearing a score leaves an optional empty row');
  // Round 7 has nothing stored. Enter 0 for DOM Player and mark Board Missing as absent.
  input(admin as HTMLElement, '#score-m1', '0'); await fixture.whenStable();
  const boardRow = [...admin.querySelectorAll('.score-rows li')].find((li) => li.textContent!.includes('Board Missing'))!;
  [...boardRow.querySelectorAll<HTMLButtonElement>('.kinds button')].find((b) => b.textContent!.includes('ไม่อยู่'))!.click();
  await fixture.whenStable();
  assert.match(admin.textContent!, /ได้ 0 คะแนน · ต่ำกว่าเกณฑ์/);
  [...admin.querySelectorAll<HTMLButtonElement>('button.primary')].find((b) => b.textContent!.includes('บันทึกคะแนนรอบ 7'))!.click();
  await fixture.whenStable();
  assert.deepEqual(saves, [{ round: 7, entries: [{ memberId: 'm3', kind: 'ABSENT' }, { memberId: 'm1', kind: 'SCORE', score: 0 }] }]);
  assert.match(admin.querySelector('.success')!.textContent!, /บันทึกคะแนนรอบ 7 แล้ว 2 คน/);
});

async function openPaste(fixture: { whenStable(): Promise<unknown> }, root: HTMLElement) {
  root.querySelector<HTMLButtonElement>('#league-tab-record')!.click(); await fixture.whenStable();
  const admin = root.querySelector('app-league-score-management') as HTMLElement;
  admin.querySelector<HTMLButtonElement>('#paste-open')!.click(); await fixture.whenStable();
  return admin;
}
const button = (root: HTMLElement, text: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.includes(text))!;
function textarea(root: HTMLElement, value: string): void {
  const element = root.querySelector<HTMLTextAreaElement>('#paste-text')!;
  element.value = value; element.dispatchEvent(new Event('input', { bubbles: true }));
}

test('League table shows a newly saved score after the overview reloads, never cached rows', async () => {
  let current = perfOverview();
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), { provide: AuthService, useValue: auth() },
    { provide: PerformanceApiService, useValue: { ...emptyPerformance, overview: () => of(current),
      saveScores: (round: number, entries: ScoreWrite[]) => {
        // The server now holds the saved score: the next overview is a new object, as from the real API.
        current = { ...current, members: current.members.map((m) => {
          const entry = entries.find((e) => e.memberId === m.memberId);
          return entry && entry.kind === 'SCORE' ? { ...m, scores: [...m.scores, { roundNo: round, kind: 'SCORE' as const, score: entry.score! }] } : m;
        }) };
        return of(undefined);
      } } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(GuildLeagueScoresPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  assert.match(root.querySelector('.meta')!.textContent!, /คะแนนล่าสุด = รอบ 6/);
  assert.doesNotMatch(root.querySelector('app-league-member-standings')!.textContent!, /4,321/);
  root.querySelector<HTMLButtonElement>('#league-tab-record')!.click(); await fixture.whenStable();
  const admin = root.querySelector('app-league-score-management') as HTMLElement;
  input(admin, '#score-m1', '4321'); await fixture.whenStable();
  [...admin.querySelectorAll<HTMLButtonElement>('button.primary')].find((b) => b.textContent!.includes('บันทึกคะแนนรอบ 7'))!.click();
  await fixture.whenStable();
  root.querySelector<HTMLButtonElement>('#league-tab-overview')!.click(); await fixture.whenStable();
  const table = root.querySelector('app-league-member-standings')!;
  assert.match(table.querySelector('.meta')!.textContent!, /คะแนนล่าสุด = รอบ 7/, 'the latest round moves to the saved round');
  const domPlayer = [...table.querySelectorAll('tbody tr')].find((tr) => tr.textContent!.includes('DOM Player'))!;
  assert.match(domPlayer.querySelector('.latest-col')!.textContent!, /4,321/, 'the new score is shown, not the cached row');
});

test('ADMIN pastes names and scores: preview shows old/new and problems, saves only chosen changed rows', async () => {
  const saves: { round: number; entries: ScoreWrite[] }[] = [];
  const { fixture, root } = await rosterFixture('ADMIN', saves);
  root.querySelector<HTMLButtonElement>('#league-tab-record')!.click(); await fixture.whenStable();
  const admin = root.querySelector('app-league-score-management') as HTMLElement;
  admin.querySelector<HTMLSelectElement>('#admin-round')!.value = admin.querySelector<HTMLSelectElement>('#admin-round')!.options[1].value;
  admin.querySelector<HTMLSelectElement>('#admin-round')!.dispatchEvent(new Event('change')); await fixture.whenStable();
  assert.match(admin.querySelector<HTMLSelectElement>('#admin-round')!.selectedOptions[0].textContent!, /รอบ 6/);
  admin.querySelector<HTMLButtonElement>('#paste-open')!.click(); await fixture.whenStable();
  assert.equal(admin.querySelector('#admin-round')!.hasAttribute('disabled'), true, 'the round is locked while pasting');
  assert.equal(admin.querySelector('.score-rows'), null, 'the one-by-one list steps aside while pasting');
  textarea(admin, ['| อันดับ | ชื่อ | คะแนน |', '|---|---|---|', '| 6 |  DOM Player  | 1,021 |', '| 7 | Low Player | 0 |',
    '| 8 | Nobody Here | 300 |', '| 9 | Board Missing |  |'].join('\n'));
  await fixture.whenStable();
  button(admin, 'ตรวจรายการ').click(); await fixture.whenStable();
  const rows = [...admin.querySelectorAll('.paste-table tbody tr')];
  assert.equal(rows.length, 4);
  assert.match(rows[0].textContent!, /DOM Player.*1,021.*1,021.*คะแนนเท่าเดิม/s, 'same score is not sent');
  assert.match(rows[1].textContent!, /Low Player/); assert.match(rows[1].textContent!, /ข้าม|คะแนนเท่าเดิม/, 'round 6 already holds 0 for Low Player');
  assert.match(rows[2].textContent!, /ไม่พบชื่อนี้ในสมาชิกที่ยังอยู่ในกิลด์/);
  assert.match(rows[3].textContent!, /ไม่มีคะแนน.*ไม่มีข้อมูลคะแนน/s, 'old NO_SCORE shown; empty cell reported as no data');
  assert.match(admin.querySelector('.paste-summary')!.textContent!, /จะบันทึก 0 คน/);
  assert.equal(button(admin, 'ยืนยันบันทึกคะแนนรอบ 6').disabled, true);
  // Fix the text: change Low Player to 50 and give Board Missing a score, then check again.
  textarea(admin, 'DOM Player\t1021\nLow Player,50\nBoard Missing\t0\nNobody Here,300'); await fixture.whenStable();
  assert.match(admin.textContent!, /ข้อความถูกแก้หลังตรวจ/);
  assert.equal(button(admin, 'ยืนยันบันทึกคะแนนรอบ 6').disabled, true, 'a stale preview cannot be saved');
  button(admin, 'ตรวจใหม่').click(); await fixture.whenStable();
  assert.match(admin.querySelector('.paste-summary')!.textContent!, /จะบันทึก 2 คน · คะแนนเท่าเดิม 1 · มีปัญหา 1/);
  button(admin, 'ยืนยันบันทึกคะแนนรอบ 6 (2 คน)').click(); await fixture.whenStable();
  assert.deepEqual(saves, [{ round: 6, entries: [{ memberId: 'm2', kind: 'SCORE', score: 50 }, { memberId: 'm3', kind: 'SCORE', score: 0 }] }],
    'only selected, changed rows; nobody else in round 6 is touched');
  assert.match(admin.querySelector('.success')!.textContent!, /วางคะแนนรอบ 6: บันทึกสำเร็จ 2 คน/);
  assert.equal(admin.querySelector('.paste'), null, 'the panel closes after a full save');
  assert.ok(admin.querySelector('.score-rows'), 'one-by-one entry is still there');
});

test('ADMIN picks the right member for duplicate in-game names and skips a row', async () => {
  const saves: { round: number; entries: ScoreWrite[] }[] = [];
  const overview = perfOverview();
  overview.members.push({ memberId: 'm4', gameName: 'Twin', nickname: 'หนึ่ง', donation: null, scores: [] },
    { memberId: 'm5', gameName: 'Twin', nickname: 'สอง', donation: null, scores: [] });
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), { provide: AuthService, useValue: auth() },
    { provide: InventoryApiService, useValue: { list: () => of(rows) } },
    { provide: MemberApiService, useValue: { list: () => of([member]) } },
    { provide: FlowerApiService, useValue: { list: () => of(flowers) } },
    { provide: PerformanceApiService, useValue: { ...emptyPerformance, overview: () => of(overview),
      saveScores: (round: number, entries: ScoreWrite[]) => { saves.push({ round, entries }); return of(undefined); } } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(GuildLeagueScoresPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const admin = await openPaste(fixture, fixture.nativeElement as HTMLElement);
  textarea(admin, 'Twin,400\nDOM Player,700\nDOM Player,710'); await fixture.whenStable();
  button(admin, 'ตรวจรายการ').click(); await fixture.whenStable();
  const rowsNow = [...admin.querySelectorAll('.paste-table tbody tr')];
  assert.match(rowsNow[0].textContent!, /ตรงกับสมาชิก 2 คน/);
  assert.match(rowsNow[1].textContent!, /ชื่อซ้ำกับบรรทัดที่ 3/); assert.match(rowsNow[2].textContent!, /ชื่อซ้ำกับบรรทัดที่ 2/);
  const choose = admin.querySelector<HTMLSelectElement>('#paste-member-1')!;
  assert.deepEqual([...choose.options].map((o) => o.textContent!.trim()).slice(1).sort(), ['Twin (สอง)', 'Twin (หนึ่ง)'].sort(), 'only the matching members are offered');
  choose.value = 'm5'; choose.dispatchEvent(new Event('change')); await fixture.whenStable();
  const keep = admin.querySelector<HTMLInputElement>('#paste-include-3')!;
  keep.click(); await fixture.whenStable();
  assert.equal(admin.querySelector<HTMLInputElement>('#paste-include-2')!.disabled, true, 'the other line for the same member cannot also be chosen');
  assert.match(admin.querySelector('.paste-summary')!.textContent!, /จะบันทึก 2 คน/);
  button(admin, 'ยืนยันบันทึกคะแนนรอบ 7').click(); await fixture.whenStable();
  assert.deepEqual(saves, [{ round: 7, entries: [{ memberId: 'm5', kind: 'SCORE', score: 400 }, { memberId: 'm1', kind: 'SCORE', score: 710 }] }]);
});

test('A failed paste save keeps the text and preview for another try', async () => {
  let fail = true; const saves: ScoreWrite[][] = [];
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), { provide: AuthService, useValue: auth() },
    { provide: InventoryApiService, useValue: { list: () => of(rows) } },
    { provide: MemberApiService, useValue: { list: () => of([member]) } },
    { provide: FlowerApiService, useValue: { list: () => of(flowers) } },
    { provide: PerformanceApiService, useValue: { ...emptyPerformance, overview: () => of(perfOverview()),
      saveScores: (_: number, entries: ScoreWrite[]) => { saves.push(entries); return fail ? throwError(() => new ApiError('DATA_UNAVAILABLE', 503)) : of(undefined); } } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(GuildLeagueScoresPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const admin = await openPaste(fixture, fixture.nativeElement as HTMLElement);
  textarea(admin, 'Low Player\t0'); await fixture.whenStable();
  button(admin, 'ตรวจรายการ').click(); await fixture.whenStable();
  button(admin, 'ยืนยันบันทึกคะแนนรอบ 7 (1 คน)').click(); await fixture.whenStable();
  assert.match(admin.querySelector('.error')!.textContent!, /บันทึกคะแนนที่วางไม่สำเร็จ.*ข้อความและตัวอย่างยังอยู่/s);
  assert.equal(admin.querySelector<HTMLTextAreaElement>('#paste-text')!.value, 'Low Player\t0');
  assert.equal(admin.querySelectorAll('.paste-table tbody tr').length, 1);
  fail = false;
  button(admin, 'ยืนยันบันทึกคะแนนรอบ 7 (1 คน)').click(); await fixture.whenStable();
  assert.deepEqual(saves, [[{ memberId: 'm2', kind: 'SCORE', score: 0 }], [{ memberId: 'm2', kind: 'SCORE', score: 0 }]]);
  assert.match(admin.querySelector('.success')!.textContent!, /บันทึกสำเร็จ 1 คน/);
});

test('Paste is blocked while one-by-one edits are unsaved', async () => {
  const { fixture, root } = await rosterFixture('ADMIN');
  root.querySelector<HTMLButtonElement>('#league-tab-record')!.click(); await fixture.whenStable();
  const admin = root.querySelector('app-league-score-management') as HTMLElement;
  input(admin, '#score-m1', '5'); await fixture.whenStable();
  assert.equal(admin.querySelector<HTMLButtonElement>('#paste-open')!.disabled, true);
  assert.match(admin.textContent!, /บันทึกหรือยกเลิกคะแนนที่กรอกทีละคนก่อน/);
});

test('Theme toggle switches dark and light on <html>, remembers the choice and names the next mode', async () => {
  // The switch waits for the next theme's images first, so give that promise a turn before checking.
  const themeSwitched = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const root = document.documentElement;
  root.removeAttribute('data-theme'); window.localStorage.removeItem(THEME_STORAGE_KEY);
  await TestBed.configureTestingModule({ imports: [ThemeToggleComponent], providers: [provideZonelessChangeDetection()] }).compileComponents();
  const fixture = TestBed.createComponent(ThemeToggleComponent); fixture.autoDetectChanges(); await fixture.whenStable();
  const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.theme-toggle')!;
  assert.equal(root.getAttribute('data-theme'), 'dark');
  assert.equal(button.getAttribute('title'), 'โหมดสว่าง');
  button.click(); await themeSwitched();
  assert.equal(root.getAttribute('data-theme'), 'light');
  assert.equal(window.localStorage.getItem(THEME_STORAGE_KEY), 'light');
  assert.equal(button.getAttribute('title'), 'โหมดมืด');
  assert.ok(button.classList.contains('is-light'));
  button.click(); await themeSwitched();
  assert.equal(root.getAttribute('data-theme'), 'dark');
  assert.equal(window.localStorage.getItem(THEME_STORAGE_KEY), 'dark');
  root.removeAttribute('data-theme'); window.localStorage.removeItem(THEME_STORAGE_KEY);
});

test('Member Seeds DOM always shows where to add a flower and counts unsaved changes on the floating save button', async () => {
  const { fixture, root, seeds } = await memberFixture();
  await later(() => { seeds.next({ memberId: 'm1', seedVersion: 1, flowerIds: ['red'] }); seeds.complete(); });
  await fixture.whenStable();
  const panel = root.querySelector('.finder')!;
  assert.ok(panel, 'the add-flower panel is visible before any search');
  assert.ok(!panel.classList.contains('ready')); assert.ok(panel.querySelector('.add-hint'));
  assert.equal(root.querySelector('.sticky-save .badge'), null, 'nothing to save yet');
  input(root, '#seed-search', 'ทิวลิปฟ้า'); await fixture.whenStable();
  assert.ok(root.querySelector('.finder.ready .new-flower'), 'a new name turns the add button into create');
  assert.match(root.querySelector('.finder')!.textContent!, /ไม่พบ “ทิวลิปฟ้า” ในรายการ/);
  input(root, '#seed-search', ''); await fixture.whenStable();
  root.querySelector<HTMLButtonElement>('.flower-card:not(.on)')!.click(); await fixture.whenStable();
  assert.equal(root.querySelector('.sticky-save .badge')!.textContent!.trim(), '1');
  assert.ok(root.querySelector('.sticky-save')!.classList.contains('dirty'));
});

test('Member Seeds finder tells partial matches, no match and exact match apart, and asks before leaving unsaved picks', async () => {
  const { fixture, root, seeds } = await memberFixture();
  await later(() => { seeds.next({ memberId: 'm1', seedVersion: 1, flowerIds: [] }); seeds.complete(); });
  await fixture.whenStable();
  input(root, '#seed-search', 'กุหลาบ'); await fixture.whenStable();
  assert.match(root.querySelector('.finder')!.textContent!, /พบ 1 ชื่อที่มีคำว่า “กุหลาบ”/);
  assert.ok(!root.querySelector('.finder')!.classList.contains('ready'), 'a partial match is not "not found"');
  assert.doesNotMatch(root.querySelector('.finder')!.textContent!, /ไม่พบ/);
  input(root, '#seed-search', 'lily'); await fixture.whenStable();
  assert.match(root.querySelector('.finder')!.textContent!, /มี “lily” ในรายการแล้ว/);
  const page = fixture.componentInstance as MemberFlowerInventoryPageComponent;
  assert.equal(page.confirmLeave(), true, 'nothing to lose, leave without asking');
  input(root, '#seed-search', ''); await fixture.whenStable();
  root.querySelector<HTMLButtonElement>('.flower-card')!.click(); await fixture.whenStable();
  const asked: string[] = []; const original = window.confirm;
  (window as unknown as { confirm: (m: string) => boolean }).confirm = (m: string) => { asked.push(m); return false; };
  try { assert.equal(page.confirmLeave(), false); assert.match(asked[0], /ยังไม่ได้บันทึก/); } finally { window.confirm = original; }
});

function clearBootstrapError(): void {
  document.querySelectorAll('#bootstrap-error').forEach((el) => el.remove());
}

test('Bootstrap error shows one alert with the Thai message and a reload button', () => {
  clearBootstrapError();
  try {
    showBootstrapError(document, new Error('x'));
    const boxes = document.querySelectorAll('#bootstrap-error');
    assert.equal(boxes.length, 1);
    const box = boxes[0] as HTMLElement;
    assert.match(box.textContent!, /เริ่มระบบไม่สำเร็จ/);
    const button = box.querySelector('button')!;
    assert.equal(button.type, 'button');
    assert.equal(button.textContent, 'โหลดหน้าใหม่');
  } finally {
    clearBootstrapError();
  }
});

test('Bootstrap error called twice still leaves exactly one #bootstrap-error', () => {
  clearBootstrapError();
  try {
    showBootstrapError(document, new Error('first'));
    showBootstrapError(document, new Error('second'));
    assert.equal(document.querySelectorAll('#bootstrap-error').length, 1);
  } finally {
    clearBootstrapError();
  }
});

test('Bootstrap error reload button calls location.reload on the document view', () => {
  clearBootstrapError();
  let reloads = 0;
  Object.defineProperty(document, 'defaultView', { configurable: true, value: { location: { reload: () => { reloads++; } } } });
  try {
    showBootstrapError(document, new Error('x'));
    document.querySelector<HTMLButtonElement>('#bootstrap-error button')!.click();
    assert.equal(reloads, 1);
  } finally {
    Reflect.deleteProperty(document, 'defaultView');
    clearBootstrapError();
  }
});

test('digit grouping: only well-formed thousands groups are stripped, a typo like "1,2,3" or "1,20" stays invalid', () => {
  assert.equal(stripDigitGrouping(' 1,208 '), '1208');
  assert.equal(stripDigitGrouping('12,345,678'), '12345678');
  assert.equal(stripDigitGrouping('1 000'), '1000');
  assert.equal(stripDigitGrouping('300'), '300');
  assert.equal(stripDigitGrouping(''), '');
  for (const typo of ['1,2,3', '1,20', '12,34', '1,,000', ',100', '1000,']) assert.doesNotMatch(stripDigitGrouping(typo), /^\d+$/u, typo);
});

// ---------- Bug hunt 2026-12-04 ----------

test('Member Seeds finder counts only the cards shown under "เลือกแล้ว" and points at the hidden unselected names', async () => {
  const withPink: FlowerSummary[] = [...flowers, { flowerId: 'pink', name: 'กุหลาบชมพู', normalizedName: 'กุหลาบชมพู', active: true }];
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), provideRouter([]), { provide: AuthService, useValue: memberAuth() },
    { provide: MemberApiService, useValue: { list: () => of([member]), getSeeds: () => of({ memberId: 'm1', seedVersion: 1, flowerIds: ['red'] }), saveSeeds: () => new Subject() } },
    { provide: FlowerApiService, useValue: { list: () => of(withPink) } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(MemberFlowerInventoryPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  input(root, '#seed-search', 'กุหลาบ'); await fixture.whenStable();
  assert.match(root.querySelector('.finder')!.textContent!, /พบ 2 ชื่อที่มีคำว่า “กุหลาบ”/);
  [...root.querySelectorAll<HTMLButtonElement>('.filters button')].find((b) => b.textContent!.includes('เลือกแล้ว'))!.click();
  await fixture.whenStable();
  assert.equal(root.querySelectorAll('.flower-card').length, 1);
  const finder = root.querySelector('.finder')!.textContent!;
  assert.match(finder, /พบ 1 ชื่อที่มีคำว่า “กุหลาบ”/, 'the count matches the one card shown');
  assert.match(finder, /มีอีก 1 ชื่อที่ตรงกันแต่ยังไม่ได้เลือก/, 'the hidden unselected name is mentioned before adding a new one');
  input(root, '#seed-search', 'ก'.repeat(101)); await fixture.whenStable();
  const tooLong = root.querySelector('.finder')!.textContent!;
  assert.match(tooLong, /ชื่อยาว 101 ตัวอักษร/);
  assert.doesNotMatch(tooLong, /เพื่อเพิ่มชื่อใหม่ แล้วระบบจะเลือกให้สวนนี้ทันที/, 'no "press add" instruction for a name that cannot be added');
});

test('Member strip names a no-score state once and shows only the rank movement under the rank number', async () => {
  const standings = { roundNo: 6, date: '2026-10-25', previousRoundNo: 5, previousDate: '2026-10-18', complete: false, previousComplete: true,
    passThreshold: 230, activeMembers: 3, recorded: 2, notRecorded: 1, passed: 1, noScore: 0, absent: 1,
    entries: [{ memberId: 'm1', gameName: 'DOM Player', nickname: null, kind: 'SCORE' as const, score: 900, rank: 8,
      previousKind: null, previousScore: null, previousRank: null, rankChange: null, scoreChange: null }] };
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), provideRouter([]), { provide: AuthService, useValue: memberAuth() },
    { provide: MemberApiService, useValue: { list: () => of([member]), getSeeds: () => of({ memberId: 'm1', seedVersion: 1, flowerIds: [] }), saveSeeds: () => new Subject() } },
    { provide: FlowerApiService, useValue: { list: () => of(flowers) } },
    { provide: PerformanceApiService, useValue: { ...emptyPerformance, standings: () => of(standings),
      rounds: () => of({ passThreshold: 230, rounds: perfRounds }),
      memberScores: () => of([{ roundNo: 5, kind: 'SCORE', score: 571 }, { roundNo: 6, kind: 'ABSENT', score: null }]) } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(MemberFlowerInventoryPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const strip = (fixture.nativeElement as HTMLElement).querySelector('app-member-score-and-donation-summary')!;
  const line = strip.querySelector('.perf-line')!.textContent!;
  assert.equal(line.match(/ไม่อยู่ในกิลด์/gu)?.length, 1, 'the label is not repeated in a tag');
  const rankBox = [...strip.querySelectorAll('.stat-box')].find((box) => /อันดับในกิลด์/u.test(box.textContent!))!;
  assert.match(rankBox.querySelector('strong')!.textContent!, /8/);
  assert.equal(rankBox.querySelector('.delta'), null, 'no "อันดับ 8" repeated under the number when there is no movement');
});

test('Donation picker sorts members and keeps unsaved values across admin tabs', async () => {
  const { fixture, root } = await rosterFixture('ADMIN');
  root.querySelector<HTMLButtonElement>('#league-tab-record')!.click(); await fixture.whenStable();
  const admin = root.querySelector('app-league-score-management') as HTMLElement;
  admin.querySelector<HTMLButtonElement>('#admin-tab-donation')!.click(); await fixture.whenStable();
  const select = admin.querySelector<HTMLSelectElement>('#don-member')!;
  assert.deepEqual([...select.options].map((option) => option.textContent!.trim()), ['Board Missing', 'DOM Player', 'Low Player']);
  assert.equal(select.selectedOptions[0].textContent!.trim(), 'Board Missing');
  input(admin, '#don-total', '125');
  admin.querySelector<HTMLButtonElement>('#admin-tab-threshold')!.click(); await fixture.whenStable();
  admin.querySelector<HTMLButtonElement>('#admin-tab-donation')!.click(); await fixture.whenStable();
  assert.equal(admin.querySelector<HTMLInputElement>('#don-total')!.value, '125');
});

test('Paste preview reports an unreadable line once, without a misleading "name not found" or member picker', async () => {
  const { fixture, root } = await rosterFixture('ADMIN');
  const admin = await openPaste(fixture, root);
  textarea(admin, 'Low Player 300'); await fixture.whenStable();
  button(admin, 'ตรวจรายการ').click(); await fixture.whenStable();
  const row = admin.querySelector('.paste-table tbody tr')!;
  assert.match(row.textContent!, /อ่านบรรทัดนี้ไม่ได้/);
  assert.doesNotMatch(row.textContent!, /ไม่พบชื่อนี้/);
  assert.equal(row.querySelector('select'), null);
});

test('League page asks for the latest round standings once when the summary shows that round', async () => {
  const calls: (number | undefined)[] = [];
  const standings = (roundNo?: number) => { calls.push(roundNo); return of({ roundNo: roundNo ?? 6, date: '2026-10-25', previousRoundNo: 5,
    previousDate: '2026-10-18', complete: true, previousComplete: true, passThreshold: 230, activeMembers: 3, recorded: 3, notRecorded: 0,
    passed: 1, noScore: 1, absent: 0, entries: [{ memberId: 'm1', gameName: 'DOM Player', nickname: null, kind: 'SCORE' as const, score: 1021,
      rank: 1, previousKind: 'SCORE' as const, previousScore: 571, previousRank: 1, rankChange: 0, scoreChange: 450 }] }); };
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), { provide: AuthService, useValue: auth() },
    { provide: PerformanceApiService, useValue: { ...emptyPerformance, overview: () => of(perfOverview()), standings } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(GuildLeagueScoresPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  assert.deepEqual(calls, [6], 'summary and rank column share one request');
  assert.match(root.querySelector('tbody tr .rank-line')!.textContent!, /อันดับ 1/, 'the rank column still fills from that answer');
});

test('Shell crumb names the requested page while the first guarded navigation is still waiting', async () => {
  const { provideLocationMocks } = await import('@angular/common/testing');
  const { Location } = await import('@angular/common');
  const state = new BehaviorSubject<AuthState>({ status: 'loadingProfile', uid: 'fixture', profile: null, message: '',
    lastVerifiedProfile: { uid: 'fixture', username: 'fixture', role: 'ADMIN', memberId: null, active: true } } as AuthState);
  await TestBed.configureTestingModule({ imports: [CoreModule], providers: [provideZonelessChangeDetection(), provideRouter([]),
    provideLocationMocks(), { provide: AuthService, useValue: { state$: state } }
  ] }).compileComponents();
  TestBed.inject(Location).go('/inventory/overview');
  const fixture = TestBed.createComponent(AppShellComponent); fixture.autoDetectChanges(); await fixture.whenStable();
  assert.equal(TestBed.inject(Router).navigated, false, 'the router has not finished a navigation yet');
  assert.equal((fixture.nativeElement as HTMLElement).querySelector('.crumb-page')!.textContent!.trim(), 'ดอกไม้ในกิลด์');
});

// ---------- Bug hunt 2026-12-04 (round 2) ----------

test('League roster switching between 6 and all rounds re-reads the overview but keeps the loaded standings', async () => {
  const calls: string[] = [];
  const standings = (roundNo?: number) => { calls.push(`standings:${roundNo}`); return of({ roundNo: roundNo ?? 6, date: '2026-10-25',
    previousRoundNo: 5, previousDate: '2026-10-18', complete: true, previousComplete: true, passThreshold: 230, activeMembers: 3,
    recorded: 3, notRecorded: 0, passed: 1, noScore: 1, absent: 0, entries: [{ memberId: 'm1', gameName: 'DOM Player', nickname: null,
      kind: 'SCORE' as const, score: 1021, rank: 1, previousKind: 'SCORE' as const, previousScore: 571, previousRank: 1, rankChange: 0, scoreChange: 450 }] }); };
  const overview = (recentRounds?: number) => { calls.push(`overview:${recentRounds ?? '-'}`); return of(perfOverview()); };
  await TestBed.configureTestingModule({ imports: [InventoryDomTestModule], providers: [
    provideZonelessChangeDetection(), { provide: AuthService, useValue: auth() },
    { provide: PerformanceApiService, useValue: { ...emptyPerformance, overview, standings } }
  ] }).compileComponents();
  const fixture = TestBed.createComponent(GuildLeagueScoresPageComponent);
  fixture.autoDetectChanges(); await fixture.whenStable();
  const { By } = await import('@angular/platform-browser');
  const roster = fixture.debugElement.query(By.directive(LeagueMemberStandingsComponent)).componentInstance as LeagueMemberStandingsComponent;
  calls.length = 0;
  roster.toggleAllRounds(); await fixture.whenStable();
  assert.deepEqual(calls, ['overview:3'], 'only the overview is asked for again');
  assert.match((fixture.nativeElement as HTMLElement).querySelector('tbody tr .rank-line')!.textContent!, /อันดับ 1/);
  calls.length = 0;
  roster.load(); await fixture.whenStable();
  assert.ok(calls.includes('standings:6'), 'a plain reload (after saving) still refreshes the standings');
});
