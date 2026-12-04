import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChangeDetectorRef } from '@angular/core';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { MemberFlowerInventoryPageComponent } from '../src/app/modules/flower-inventory/pages/member-flower-inventory/member-flower-inventory-page.component';
import { MemberApiService } from '../src/app/core/api/member-api.service';
import { FlowerApiService } from '../src/app/core/api/flower-api.service';
import { ApiError } from '../src/app/core/api/api-error';
import { AuthService } from '../src/app/core/auth/auth.service';
import type { AuthState } from '../src/app/core/auth/auth.models';
import { compareSeedReadback } from '../src/app/modules/flower-inventory/pages/member-flower-inventory/flower-inventory-save-verification';
import type { FlowerSummary, SaveMemberFlowerInventoryRequest, MemberFlowerInventory } from '../src/app/core/api/api.models';

// The page must neither read nor overwrite the legacy migration source.
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('Legacy storage was accessed'); } });
let confirmResult = true;
Object.defineProperty(globalThis, 'window', { configurable: true, value: { confirm: () => confirmResult } });
const flower: FlowerSummary = { flowerId: 'f1', name: 'Rose', normalizedName: 'rose', active: true };
const other: FlowerSummary = { flowerId: 'f2', name: 'Lily', normalizedName: 'lily', active: true };
const inventory = (id = 'm1', version = 7, ids = ['f1']): MemberFlowerInventory => ({ memberId: id, seedVersion: version, flowerIds: ids });
function setup(role: 'MEMBER' | 'ADMIN' = 'MEMBER', start = true) {
  confirmResult = true;
  const states = new BehaviorSubject<AuthState>({ status: 'authenticated', uid: 'u1', message: '',
    profile: { uid: 'u1', username: 'member1', active: true, role, memberId: 'm1' } });
  const saves: { id: string; request: SaveMemberFlowerInventoryRequest }[] = [];
  const reads: string[] = [];
  let load: (id: string) => Observable<MemberFlowerInventory> = (id) => of(inventory(id));
  let save: () => Observable<MemberFlowerInventory> = () => of(inventory('m1', 8, ['f1', 'f2']));
  let list: () => Observable<FlowerSummary[]> = () => of([flower, other]);
  let create: (name: string) => Observable<FlowerSummary> = (name) => of({ ...other, name });
  const members = {
    list: () => of(['m1', 'm2'].map((memberId) => ({ memberId, gameName: memberId, nickname: null, active: true, seedVersion: 0 }))),
    getSeeds: (id: string) => { reads.push(id); return load(id); },
    saveSeeds: (id: string, request: SaveMemberFlowerInventoryRequest) => { saves.push({ id, request }); return save(); }
  };
  const flowerRequests: boolean[] = [];
  const flowers = { list: (includeInactive = false) => { flowerRequests.push(includeInactive); return list(); }, create: ({ name }: { name: string }) => create(name) };
  const page = new MemberFlowerInventoryPageComponent(members as unknown as MemberApiService,
    flowers as FlowerApiService, { state$: states.asObservable() } as AuthService,
    { markForCheck: () => {} } as ChangeDetectorRef,
    { snapshot: { queryParamMap: convertToParamMap({}) } } as ActivatedRoute);
  if (start) page.ngOnInit();
  return { page, states, saves, reads, flowerRequests, setLoad: (fn: typeof load) => { load = fn; },
    setSave: (fn: typeof save) => { save = fn; }, setList: (fn: typeof list) => { list = fn; },
    setCreate: (fn: typeof create) => { create = fn; } };
}

test('loads API inventory/version, restricts MEMBER to self, and never accesses localStorage', () => {
  const { page, reads } = setup();
  try {
    assert.deepEqual(page.members.map((m) => m.memberId), ['m1']);
    assert.deepEqual(reads, ['m1']); assert.equal(page.seedVersion, 7);
    assert.equal(page.flowerName(page.selectedSeeds[0]), 'Rose');
    page.onMemberChange('m2'); assert.deepEqual(reads, ['m1']);
  } finally { page.ngOnDestroy(); }
});

test('save sends IDs and loaded expectedVersion; prevents duplicate writes while saving', () => {
  const f = setup(); const pending = new Subject<MemberFlowerInventory>(); f.setSave(() => pending);
  try {
    f.page.addSeed(other); f.page.save(); f.page.save(); f.page.clearSeeds();
    assert.equal(f.page.saving, true); assert.equal(f.saves.length, 1);
    assert.deepEqual(f.saves[0], { id: 'm1', request: { expectedVersion: 7, flowerIds: ['f1', 'f2'] } });
    pending.next(inventory('m1', 8, ['f1', 'f2'])); pending.complete();
    assert.equal(f.page.seedVersion, 8); assert.equal(f.page.dirty, false);
    assert.equal(f.page.savedMessage, 'บันทึกข้อมูลแล้ว ✓');
  } finally { f.page.ngOnDestroy(); }
});

test('409 retains draft and old version, blocks overwrite, and reload requires explicit consent', () => {
  const f = setup(); f.setSave(() => throwError(() => new ApiError('CONFLICT', 409)));
  try {
    f.page.addSeed(other); f.page.save(); f.page.save();
    assert.equal(f.saves.length, 1); assert.equal(f.page.conflict, true);
    assert.deepEqual(f.page.selectedSeeds, ['f1', 'f2']); assert.equal(f.page.seedVersion, 7);
    f.setLoad(() => of(inventory('m1', 9, ['f2'])));
    confirmResult = false; f.page.reloadMember(); assert.deepEqual(f.page.selectedSeeds, ['f1', 'f2']);
    confirmResult = true; f.page.reloadMember();
    assert.equal(f.page.conflict, false); assert.equal(f.page.seedVersion, 9);
    assert.deepEqual(f.page.selectedSeeds, ['f2']);
  } finally { f.page.ngOnDestroy(); }
});

test('load failure is an error, not empty state; retry reads again and preserves unknown IDs', () => {
  const f = setup('MEMBER', false);
  f.setList(() => throwError(() => new ApiError('DATA_UNAVAILABLE', 503)));
  try {
    f.page.ngOnInit(); assert.equal(f.page.loaded, false); assert.ok(f.page.errorMessage);
    f.setList(() => of([flower])); f.setLoad(() => of(inventory('m1', 3, ['hidden-flower'])));
    f.page.loadPage(); assert.equal(f.page.loaded, true);
    assert.deepEqual(f.page.selectedSeeds, ['hidden-flower']);
    assert.match(f.page.flowerName('hidden-flower'), /hidden-flower/);
  } finally { f.page.ngOnDestroy(); }
});

test('lost save response retains draft without reporting success or enabling duplicate submission', () => {
  const f = setup(); f.setSave(() => throwError(() => new ApiError('NETWORK_ERROR')));
  try {
    f.page.clearSeeds(); f.page.save();
    assert.deepEqual(f.page.selectedSeeds, []); assert.equal(f.page.dirty, true);
    // The readback still shows version 7: the write did not commit, so an explicit resend is offered (never automatic).
    assert.equal(f.page.savedMessage, ''); assert.equal(f.page.saveOutcome, 'notCommitted'); assert.equal(f.page.canEdit, false); assert.equal(f.page.saving, false);
    assert.equal(f.saves.length, 1);
  } finally { f.page.ngOnDestroy(); }
});

test('ADMIN starts with no member selected and cannot edit; MEMBER opens the bound garden at once', () => {
  const admin = setup('ADMIN');
  try {
    assert.equal(admin.page.currentMemberId, ''); assert.equal(admin.page.canEdit, false);
    assert.equal(admin.reads.length, 0, 'no inventory is read before ADMIN chooses a member');
    admin.page.onMemberChange('m2'); assert.equal(admin.page.currentMemberId, 'm2'); assert.equal(admin.page.canEdit, true);
  } finally { admin.page.ngOnDestroy(); }
  const member = setup('MEMBER');
  try { assert.equal(member.page.currentMemberId, 'm1'); assert.equal(member.page.isAdmin, false); assert.equal(member.page.canEdit, true); }
  finally { member.page.ngOnDestroy(); }
});

test('ADMIN can switch members, confirms dirty draft and ignores canceled/stale loads', () => {
  const f = setup('ADMIN'); const pending = new Subject<MemberFlowerInventory>();
  try {
    f.page.onMemberChange('m1');
    f.page.addSeed(other); confirmResult = false; f.page.onMemberChange('m2');
    assert.equal(f.page.currentMemberId, 'm1');
    confirmResult = true; f.setLoad(() => pending); f.page.onMemberChange('m2');
    assert.equal(f.page.canEdit, false); assert.deepEqual(f.page.selectedSeeds, []);
    f.states.next({ status: 'signedOut', uid: null, profile: null, message: '' });
    pending.next(inventory('m2')); assert.deepEqual(f.page.selectedSeeds, []);
    assert.equal(f.page.currentMemberId, '');
  } finally { f.page.ngOnDestroy(); }
});

test('same-account token refresh preserves draft; logout cancels pending save', () => {
  const f = setup(); const pending = new Subject<MemberFlowerInventory>();
  try {
    const authenticated = f.states.value; f.page.addSeed(other);
    f.states.next({ status: 'loadingProfile', uid: 'u1', profile: null, message: '' });
    f.states.next(authenticated); assert.deepEqual(f.page.selectedSeeds, ['f1', 'f2']);
    f.setSave(() => pending); f.page.save();
    f.states.next({ status: 'signedOut', uid: null, profile: null, message: '' });
    pending.next(inventory('m1', 8)); assert.deepEqual(f.page.selectedSeeds, []);
    assert.equal(f.page.savedMessage, ''); assert.equal(f.page.canEdit, false);
  } finally { f.page.ngOnDestroy(); }
});

test('flower search and the new-flower check ignore spaces, so a spaced name is not offered as a duplicate', () => {
  const f = setup();
  try {
    f.page.searchTerm = 'Li ly';
    assert.deepEqual(f.page.filteredFlowers.map((item) => item.flowerId), ['f2']);
    assert.equal(f.page.nameMatchCount, 1);
    assert.equal(f.page.canCreateFlower, false, '"Li ly" is the existing "Lily", not a new flower');
    f.page.searchTerm = 'Tulip'; assert.equal(f.page.canCreateFlower, true);
  } finally { f.page.ngOnDestroy(); }
});

test('admin member search ignores repeated spaces like the flower search', () => {
  const f = setup('ADMIN');
  try {
    f.page.memberQuery = '  M 1 '; assert.equal(f.page.matchedMemberCount, 1);
    f.page.memberQuery = 'm2'; assert.equal(f.page.matchedMemberCount, 1);
  } finally { f.page.ngOnDestroy(); }
});

test('flower creation uses API ID, validates 100 characters and duplicate conflict keeps draft', () => {
  const f = setup(); const names: string[] = [];
  f.setCreate((name) => { names.push(name); return of({ ...other, name }); });
  try {
    f.page.searchTerm = 'x'.repeat(101); f.page.createFlower(); assert.equal(names.length, 0);
    f.page.searchTerm = '  New   Flower  '; f.page.createFlower();
    assert.deepEqual(names, ['New Flower']); assert.deepEqual(f.page.selectedSeeds, ['f1', 'f2']);
    f.setCreate(() => throwError(() => new ApiError('CONFLICT', 409)));
    f.page.searchTerm = 'Another'; f.page.createFlower();
    assert.match(f.page.flowerMessage, /มีอยู่ในระบบแล้ว/); assert.match(f.page.flowerMessage, /ผู้ดูแลปิดชื่อนี้ไว้/); assert.equal(f.page.conflict, false);
    assert.deepEqual(f.page.selectedSeeds, ['f1', 'f2']);
    f.page.refreshFlowers(); assert.deepEqual(f.page.selectedSeeds, ['f1', 'f2']);
  } finally { f.page.ngOnDestroy(); }
});

test('a held flower an administrator switched off keeps its name instead of showing its ID', () => {
  const f = setup('MEMBER', false);
  f.setList(() => of([flower, other, { flowerId: 'f9', name: 'Orchid', normalizedName: 'orchid', active: false }]));
  f.setLoad(() => of(inventory('m1', 7, ['f1', 'f9'])));
  try {
    f.page.ngOnInit();
    assert.deepEqual(f.flowerRequests, [true]);
    assert.equal(f.page.flowerName('f9'), 'Orchid (ปิดใช้งานแล้ว)');
    assert.equal(f.page.flowers.some((item) => item.flowerId === 'f9'), false);
    assert.equal(f.page.inactiveSelectedCount, 1);
  } finally { f.page.ngOnDestroy(); }
});

test('flower name length counts code points like the server, not the graphemes the user sees', () => {
  const f = setup(); const names: string[] = [];
  f.setCreate((name) => { names.push(name); return of({ ...other, name }); });
  try {
    f.page.searchTerm = 'กิ'.repeat(60); // 60 graphemes but 120 code points: the server would answer 400
    f.page.createFlower(); assert.equal(names.length, 0); assert.match(f.page.flowerMessage, /1–100/);
    f.page.searchTerm = 'กิ'.repeat(50); // exactly 100 code points
    f.page.createFlower(); assert.equal(names.length, 1);
  } finally { f.page.ngOnDestroy(); }
});

test('same UID unavailable profile preserves draft but locks every write until verified', () => {
  const f = setup(); const verified = f.states.value;
  try {
    f.page.addSeed(other); f.page.searchTerm = 'draft search';
    for (const state of [
      { status: 'loadingProfile', uid: 'u1', profile: null, message: '' },
      { status: 'error', uid: 'u1', profile: null, message: 'unavailable', profileUnavailable: true }
    ] as AuthState[]) {
      f.states.next(state); f.page.save(); f.page.clearSeeds(); f.page.reloadMember();
      assert.equal(f.page.canEdit, false); assert.equal(f.saves.length, 0);
      assert.deepEqual(f.page.selectedSeeds, ['f1', 'f2']);
      assert.equal(f.page.searchTerm, 'draft search'); assert.equal(f.page.seedVersion, 7);
      assert.equal(f.page.dirty, true); assert.deepEqual(f.reads, ['m1']);
    }
    f.states.next(verified); assert.equal(f.page.canEdit, true);
    assert.deepEqual(f.reads, ['m1']); f.page.save(); assert.equal(f.saves.length, 1);
  } finally { f.page.ngOnDestroy(); }
});

test('denial, unknown failure, logout and account switch discard the previous account draft', () => {
  for (const state of [
    { status: 'accessDenied', uid: 'u1', profile: null, message: '' },
    { status: 'error', uid: 'u1', profile: null, message: '' },
    { status: 'signedOut', uid: null, profile: null, message: '' },
    { status: 'loadingProfile', uid: 'u2', profile: null, message: '' }
  ] as AuthState[]) {
    const f = setup();
    try {
      f.page.addSeed(other); f.page.searchTerm = 'private draft'; f.states.next(state);
      f.page.save(); assert.equal(f.saves.length, 0); assert.equal(f.page.canEdit, false);
      assert.deepEqual(f.page.selectedSeeds, []); assert.equal(f.page.searchTerm, '');
    } finally { f.page.ngOnDestroy(); }
  }
});


test('a real write denial cannot be bypassed by profile refresh or another save', () => {
  const f = setup(); const verified = f.states.value;
  f.setSave(() => throwError(() => new ApiError('ACCESS_DENIED', 403)));
  try {
    f.page.addSeed(other); f.page.save(); assert.equal(f.page.canEdit, false);
    f.states.next({ status: 'loadingProfile', uid: 'u1', profile: null, message: '' });
    f.states.next({ status: 'error', uid: 'u1', profile: null, message: '', profileUnavailable: true });
    f.states.next(verified); f.page.save(); assert.equal(f.saves.length, 1);
  } finally { f.page.ngOnDestroy(); }
});


test('uncertain save locks writes and preserves draft while an unchanged read cannot exclude late success', () => {
  const f = setup('ADMIN'); const readback = new Subject<MemberFlowerInventory>();
  f.page.onMemberChange('m1');
  f.setSave(() => throwError(() => new ApiError('TIMEOUT'))); f.setLoad(() => readback);
  try {
    f.page.addSeed(other); f.page.save();
    assert.equal(f.page.saveOutcome, 'checking'); assert.equal(f.page.canEdit, false);
    f.page.save(); f.page.clearSeeds(); f.page.onMemberChange('m2'); f.page.reloadMember();
    assert.equal(f.saves.length, 1); assert.equal(f.page.currentMemberId, 'm1');
    assert.deepEqual(f.page.selectedSeeds, ['f1', 'f2']);
    readback.next(inventory()); readback.complete();
    // Unchanged version: not committed yet. Writes stay locked; only an explicit resend with the same expectedVersion is offered.
    assert.equal(f.page.saveOutcome, 'notCommitted'); assert.equal(f.page.canEdit, false);
    assert.equal(f.page.savedMessage, ''); assert.equal(f.page.seedVersion, 7);
    // The original transaction commits after the first read. Verification never resubmits PUT.
    f.setLoad(() => of(inventory('m1', 8, ['f2', 'f1']))); f.page.checkSaveResult();
    assert.equal(f.page.saveOutcome, 'matched'); assert.equal(f.page.dirty, true);
    assert.equal(f.saves.length, 1); assert.equal(f.page.savedMessage, '');
    f.page.useVerifiedInventory(); assert.equal(f.page.seedVersion, 8); assert.equal(f.page.dirty, false);
    assert.equal(f.page.canEdit, true);
  } finally { f.page.ngOnDestroy(); }
});

test('uncertain write followed by newer different data is conflict and never overwrites or merges', () => {
  const f = setup(); f.setSave(() => throwError(() => new ApiError('DATA_UNAVAILABLE', 503)));
  f.setLoad(() => of(inventory('m1', 9, [])));
  try {
    f.page.addSeed(other); f.page.save(); assert.equal(f.page.saveOutcome, 'conflict');
    assert.equal(f.page.conflict, true); assert.deepEqual(f.page.selectedSeeds, ['f1', 'f2']);
    f.page.save(); assert.equal(f.saves.length, 1); assert.equal(f.page.seedVersion, 7);
    confirmResult = false; f.page.reloadMember(); assert.equal(f.page.saveOutcome, 'conflict');
    confirmResult = true; f.page.reloadMember(); assert.equal(f.page.seedVersion, 9);
    assert.deepEqual(f.page.selectedSeeds, []); assert.equal(f.page.saveOutcome, 'none');
  } finally { f.page.ngOnDestroy(); }
});

test('dependency failure during verification preserves draft, respects authorization and cancels old account callbacks', () => {
  const f = setup(); const verified = f.states.value;
  f.setSave(() => throwError(() => new ApiError('NETWORK_ERROR')));
  f.setLoad(() => throwError(() => new ApiError('DATA_UNAVAILABLE', 503)));
  try {
    f.page.addSeed(other); f.page.searchTerm = 'keep search'; f.page.save();
    assert.equal(f.page.saveOutcome, 'unconfirmed'); assert.equal(f.page.canEdit, false);
    assert.deepEqual(f.page.selectedSeeds, ['f1', 'f2']); assert.equal(f.page.searchTerm, 'keep search');
    const reads = f.reads.length;
    f.states.next({ status: 'error', uid: 'u1', profile: null, message: '', profileUnavailable: true });
    f.page.checkSaveResult(); assert.equal(f.reads.length, reads);
    f.states.next(verified); assert.equal(f.page.canEdit, false);
    const pending = new Subject<MemberFlowerInventory>(); f.setLoad(() => pending); f.page.checkSaveResult();
    f.states.next({ status: 'loadingProfile', uid: 'different-user', profile: null, message: '' });
    pending.next(inventory('m1', 8, ['f1', 'f2']));
    assert.deepEqual(f.page.selectedSeeds, []); assert.equal(f.page.saveOutcome, 'none'); assert.equal(f.page.savedMessage, '');
  } finally { f.page.ngOnDestroy(); }
});

test('definitive rejection does not enter uncertain verification; verification denial never enables save', () => {
  const f = setup(); f.setSave(() => throwError(() => new ApiError('INVALID_REQUEST', 400)));
  try {
    f.page.addSeed(other); f.page.save(); assert.equal(f.page.saveOutcome, 'none');
    assert.deepEqual(f.reads, ['m1']); assert.equal(f.page.dirty, true);
    f.setSave(() => throwError(() => new ApiError('TIMEOUT')));
    f.setLoad(() => throwError(() => new ApiError('ACCESS_DENIED', 403))); f.page.save();
    assert.equal(f.page.canEdit, false); assert.equal(f.page.savedMessage, '');
    f.page.checkSaveResult(); assert.equal(f.reads.length, 2);
  } finally { f.page.ngOnDestroy(); }
});


test('readback never guesses success from unchanged, stale, wrong-member or malformed snapshots', () => {
  const attempt = { memberId: 'm1', expectedVersion: 7, flowerIds: ['f1', 'f2'] };
  // Same version as the attempt: the write has not committed (a resend with this expectedVersion cannot double-write).
  assert.equal(compareSeedReadback(attempt, inventory('m1', 7, ['f1', 'f2'])), 'notCommitted');
  for (const latest of [inventory('m1', 6), inventory('m2', 8, ['f1', 'f2']),
    inventory('m1', 8, ['f1', 'f1']), { memberId: 'm1', seedVersion: 8, flowerIds: null } as unknown as MemberFlowerInventory]) {
    assert.equal(compareSeedReadback(attempt, latest), 'unconfirmed');
  }
});

test('logout cancels uncertain verification and a late read cannot restore the draft', () => {
  const f = setup(); const pending = new Subject<MemberFlowerInventory>();
  f.setSave(() => throwError(() => new ApiError('TIMEOUT'))); f.setLoad(() => pending);
  try {
    f.page.addSeed(other); f.page.save(); assert.equal(f.page.saveOutcome, 'checking');
    f.states.next({ status: 'signedOut', uid: null, profile: null, message: '' });
    pending.next(inventory('m1', 8, ['f1', 'f2']));
    assert.equal(f.page.saveOutcome, 'none'); assert.deepEqual(f.page.selectedSeeds, []);
    assert.equal(f.page.canEdit, false); assert.equal(f.page.savedMessage, '');
  } finally { f.page.ngOnDestroy(); }
});
