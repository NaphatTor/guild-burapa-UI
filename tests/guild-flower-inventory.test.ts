import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChangeDetectorRef } from '@angular/core';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { GuildFlowerInventoryPageComponent } from '../src/app/modules/flower-inventory/pages/guild-flower-inventory/guild-flower-inventory-page.component';
import { InventoryApiService } from '../src/app/core/api/inventory-api.service';
import { MemberApiService } from '../src/app/core/api/member-api.service';
import { FlowerApiService } from '../src/app/core/api/flower-api.service';
import { ApiError } from '../src/app/core/api/api-error';
import { AuthService } from '../src/app/core/auth/auth.service';
import type { GuildFlowerInventoryRow, MemberSummary, FlowerSummary } from '../src/app/core/api/api.models';
import type { AuthState } from '../src/app/core/auth/auth.models';

Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Legacy storage accessed'); } });
const members: MemberSummary[] = [
  { memberId: 'm1', gameName: 'Player A', nickname: 'Demo', active: true, seedVersion: 3 },
  { memberId: 'm2', gameName: 'Player B', nickname: null, active: true, seedVersion: 0 }
];
const flowers: FlowerSummary[] = [
  { flowerId: 'f1', name: 'Red Rose', normalizedName: 'red rose', active: true },
  { flowerId: 'f2', name: 'Lily', normalizedName: 'lily', active: true }
];
const inventory: GuildFlowerInventoryRow[] = [
  { flowerId: 'f1', name: 'Red Rose', owners: [members[0]] },
  { flowerId: 'f2', name: 'Lily', owners: [] }
];
function setup() {
  const state: AuthState = { status: 'authenticated', uid: 'u1', message: '',
    profile: { uid: 'u1', username: 'member1', active: true, role: 'MEMBER', memberId: 'm1' } };
  const states = new BehaviorSubject(state);
  const calls = { inventory: 0, members: 0, flowers: 0 };
  const sources = {
    inventory: () => of(inventory) as Observable<GuildFlowerInventoryRow[]>,
    members: () => of(members) as Observable<MemberSummary[]>,
    flowers: () => of(flowers) as Observable<FlowerSummary[]>
  };
  const page = new GuildFlowerInventoryPageComponent(
    { list: () => { calls.inventory++; return sources.inventory(); } } as InventoryApiService,
    { list: () => { calls.members++; return sources.members(); } } as MemberApiService,
    { list: () => { calls.flowers++; return sources.flowers(); } } as FlowerApiService,
    { state$: states.asObservable() } as AuthService,
    { markForCheck: () => {} } as ChangeDetectorRef
  );
  return { page, states, sources, calls, state };
}

test('loading waits for all three APIs before showing any rows or success state', () => {
  const f = setup(); const pending = new Subject<FlowerSummary[]>(); f.sources.flowers = () => pending;
  try {
    f.page.ngOnInit();
    assert.equal(f.page.loading, true); assert.equal(f.page.loaded, false);
    assert.deepEqual(f.page.rows, []); assert.equal(f.page.errorMessage, '');
    pending.next(flowers); assert.equal(f.page.loaded, false);
    pending.complete();
    assert.equal(f.page.loading, false); assert.equal(f.page.loaded, true);
    assert.equal(f.page.rows.length, 2);
  } finally { f.page.ngOnDestroy(); }
});

test('success includes unowned flowers and counts active members with no seeds, without localStorage', () => {
  const f = setup();
  try {
    f.page.ngOnInit();
    assert.equal(f.page.activeCount, 2); assert.equal(f.page.masterCount, 2); assert.equal(f.page.ownedCount, 1);
    // Sorted by name (Lily before Red Rose), whatever order the API sent.
    assert.deepEqual(f.page.rows, [inventory[1], inventory[0]]); assert.equal(f.page.rows[0].owners.length, 0);
    assert.equal(f.page.ownerName(0, f.page.rows[1]), 'Player A (Demo)');
    f.page.toggle('f1'); assert.equal(f.page.expandedFlower, 'f1');
    f.page.toggle('f1'); assert.equal(f.page.expandedFlower, '');
  } finally { f.page.ngOnDestroy(); }
});

test('search normalizes case and whitespace, waits for typing, and sends no search requests', async () => {
  const f = setup();
  try {
    f.page.ngOnInit();
    f.page.queryControl.setValue('not found'); f.page.queryControl.setValue('  RED   ROSE ');
    assert.equal(f.page.rows.length, 2);
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.deepEqual(f.page.rows.map((row) => row.flowerId), ['f1']);
    f.page.queryControl.setValue('LILY');
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.deepEqual(f.page.rows.map((row) => row.flowerId), ['f2']);
    assert.deepEqual(f.calls, { inventory: 1, members: 1, flowers: 1 });
  } finally { f.page.ngOnDestroy(); }
});

test('search ignores spaces inside the name: "redrose" and "Red  Rose" both find Red Rose', async () => {
  const f = setup();
  try {
    f.page.ngOnInit();
    f.page.queryControl.setValue('redrose');
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.deepEqual(f.page.rows.map((row) => row.flowerId), ['f1']);
    f.page.queryControl.setValue('RED  ROSE');
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.deepEqual(f.page.rows.map((row) => row.flowerId), ['f1']);
  } finally { f.page.ngOnDestroy(); }
});

test('failure of any API stays an error instead of a successful empty/unowned overview; retry recovers', () => {
  for (const key of ['inventory', 'members', 'flowers'] as const) {
    const f = setup(); const original = f.sources[key];
    f.sources[key] = () => throwError(() => new ApiError('DATA_UNAVAILABLE', 503));
    try {
      f.page.ngOnInit();
      assert.equal(f.page.loading, false); assert.equal(f.page.loaded, false);
      assert.ok(f.page.errorMessage); assert.deepEqual(f.page.inventory, []);
      assert.deepEqual(f.page.rows, []);
      // Restore the endpoint with its original response type.
      Object.assign(f.sources, { [key]: original }); f.page.refresh();
      assert.equal(f.page.errorMessage, ''); assert.equal(f.page.loaded, true);
      assert.equal(f.page.rows.length, 2);
    } finally { f.page.ngOnDestroy(); }
  }
});

test('empty success is distinct from network error and failed refresh hides stale success', () => {
  const f = setup();
  try {
    f.sources.inventory = () => of([]); f.sources.flowers = () => of([]);
    f.page.ngOnInit(); assert.equal(f.page.loaded, true); assert.deepEqual(f.page.rows, []);
    assert.equal(f.page.errorMessage, ''); assert.equal(f.page.activeCount, 2);
    f.sources.inventory = () => throwError(() => new ApiError('NETWORK_ERROR'));
    f.page.refresh(); assert.equal(f.page.loaded, false); assert.ok(f.page.errorMessage);
    assert.equal(f.page.activeCount, 0); assert.equal(f.page.masterCount, 0);
  } finally { f.page.ngOnDestroy(); }
});

test('new refresh cancels stale responses and component destruction cancels pending loads', () => {
  const f = setup(); const first = new Subject<GuildFlowerInventoryRow[]>(); const last = new Subject<GuildFlowerInventoryRow[]>();
  f.sources.inventory = () => first;
  try {
    f.page.ngOnInit(); f.sources.inventory = () => of([]); f.page.refresh();
    first.next(inventory); first.complete(); assert.deepEqual(f.page.inventory, []);
    assert.equal(f.page.loaded, true);
    f.sources.inventory = () => last; f.page.refresh(); f.page.ngOnDestroy();
    last.next(inventory); last.complete(); assert.equal(f.page.loaded, false);
    assert.deepEqual(f.page.inventory, []);
  } finally { f.page.ngOnDestroy(); }
});

test('token refresh keeps data but logout/account change cancels and clears previous account data', () => {
  const f = setup(); const pending = new Subject<GuildFlowerInventoryRow[]>();
  try {
    f.page.ngOnInit();
    f.states.next({ status: 'loadingProfile', uid: 'u1', profile: null, message: '' });
    f.states.next(f.state); assert.equal(f.calls.inventory, 1); assert.equal(f.page.loaded, true);
    f.sources.inventory = () => pending; f.page.refresh();
    f.states.next({ status: 'signedOut', uid: null, profile: null, message: '' });
    pending.next(inventory); pending.complete();
    assert.equal(f.page.loaded, false); assert.equal(f.page.loading, false); assert.deepEqual(f.page.inventory, []);
    f.sources.inventory = () => of([]);
    f.states.next({ ...f.state, uid: 'u2', profile: { ...f.state.profile!, uid: 'u2' } });
    assert.equal(f.page.loaded, true); assert.deepEqual(f.page.inventory, []);
  } finally { f.page.ngOnDestroy(); }
});

test('rows follow Thai dictionary order, not the API code-point order (names starting with เ แ โ ใ ไ are not pushed last)', () => {
  const f = setup();
  const names = ['ไฮเดรนม่วง', 'ดอกยาสูบสีเขียวอ่อน', 'เทียนหอม', 'กุหลาบชมพู', 'ดอกยาสูบสีชมพูอ่อน'];
  const rows: GuildFlowerInventoryRow[] = names.map((name, index) => ({ flowerId: 't' + index, name, owners: [] }));
  f.sources.inventory = () => of(rows);
  f.sources.flowers = () => of(rows.map((row) => ({ flowerId: row.flowerId, name: row.name, normalizedName: row.name, active: true })));
  try {
    f.page.ngOnInit();
    assert.deepEqual(f.page.rows.map((row) => row.name),
      ['กุหลาบชมพู', 'ดอกยาสูบสีเขียวอ่อน', 'ดอกยาสูบสีชมพูอ่อน', 'เทียนหอม', 'ไฮเดรนม่วง']);
  } finally { f.page.ngOnDestroy(); }
});
