import { expect, Page } from '@playwright/test';
import { adminToken, api, unique } from './api';
import { FIRESTORE, PROJECT } from './env';
import { login } from './login';

export const PASSWORD = 'Seed-Test-1';

export interface TestFlower { flowerId: string; name: string }
export interface Garden {
  memberId: string; gameName: string; user: string; pass: string;
  tag: string; flowers: TestFlower[]; token: string;
}
export interface SeedDoc { memberId: string; seedVersion: number; flowerIds: string[] }

/** Creates its own member, MEMBER account and flowers; `selected` of the flowers are saved into the member's seeds. */
export async function makeGarden(opts: { flowers?: number; selected?: number } = {}): Promise<Garden> {
  const { flowers: count = 3, selected = 0 } = opts;
  const token = await adminToken();
  const tag = unique('').toLowerCase();
  const gameName = `e2e-seed-${tag}`;
  const member = await api<{ memberId: string }>('POST', '/admin/members', token, { gameName, nickname: null });
  const user = `e2e-seed-${tag}`;
  await api('POST', '/admin/accounts', token, { username: user, temporaryPassword: PASSWORD, role: 'MEMBER', memberId: member.memberId });
  const flowers: TestFlower[] = [];
  for (let i = 0; i < count; i++) {
    const name = `e2eflw${tag}x${String.fromCharCode(97 + i)}`;
    const f = await api<{ flowerId: string; name: string }>('POST', '/flowers', token, { name });
    flowers.push({ flowerId: f.flowerId, name: f.name });
  }
  const garden: Garden = { memberId: member.memberId, gameName, user, pass: PASSWORD, tag, flowers, token };
  if (selected > 0) await putSeeds(garden, flowers.slice(0, selected).map((f) => f.flowerId));
  return garden;
}

export const getSeeds = (g: Garden) => api<SeedDoc>('GET', `/members/${g.memberId}/seeds`, g.token);

/** Saves a list as admin using the current version (an outside writer). Returns the new document. */
export async function putSeeds(g: Garden, flowerIds: string[]): Promise<SeedDoc> {
  const current = await getSeeds(g);
  return api<SeedDoc>('PUT', `/members/${g.memberId}/seeds`, g.token, { expectedVersion: current.seedVersion, flowerIds });
}

/** Marks a flower inactive straight in the Firestore emulator, then creates a flower so the API drops its flower cache. */
export async function deactivateFlower(g: Garden, flowerId: string): Promise<void> {
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/flowers/${flowerId}?updateMask.fieldPaths=active`, {
    method: 'PATCH', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: { active: { booleanValue: false } } }),
  });
  if (!r.ok) throw new Error(`deactivate flower: ${r.status} ${await r.text()}`);
  await api('POST', '/flowers', g.token, { name: `e2eflw${unique('').toLowerCase()}cache` });
}

/** Sets (or, with null, nulls) the name field of a flower straight in the Firestore emulator and makes the API drop its flower cache. */
export async function setFlowerNameRaw(g: Garden, flowerId: string, name: string | null): Promise<void> {
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/flowers/${flowerId}?updateMask.fieldPaths=name`, {
    method: 'PATCH', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: { name: name === null ? { nullValue: null } : { stringValue: name } } }),
  });
  if (!r.ok) throw new Error(`set flower name: ${r.status} ${await r.text()}`);
  await api('POST', '/flowers', g.token, { name: `e2eflw${unique('').toLowerCase()}cache` });
}

/** Gives a member one score (in the first existing round) and two donation totals, so the performance strip has data. */
export async function addPerformance(memberId: string, token: string): Promise<void> {
  const info = await api<{ rounds: { roundNo: number }[] }>('GET', '/performance/rounds', token);
  const roundNo = info.rounds[0].roundNo;
  await api('PUT', `/admin/performance/rounds/${roundNo}/scores`, token, { entries: [{ memberId, kind: 'SCORE', score: 240 }] });
  await api('POST', `/admin/performance/members/${memberId}/donations`, token, { total: 500, recordedOn: '2026-10-11' });
  await api('POST', `/admin/performance/members/${memberId}/donations`, token, { total: 900, recordedOn: '2026-10-25' });
}

/** Signs in as the garden's member and waits until the garden is loaded. */
export async function openGarden(page: Page, g: Garden): Promise<void> {
  await login(page, g.user, g.pass);
  await expect(page).toHaveURL(/\/inventory\/member$/);
  await expect(page.getByRole('heading', { level: 2, name: `สวนของ ${g.gameName}` })).toBeVisible();
  await expect(page.locator('button.save')).toBeVisible();
}

export const search = (page: Page) => page.locator('#seed-search');
export const card = (page: Page, f: TestFlower) => page.locator(`#seed-card-${f.flowerId}`);
export const saveButton = (page: Page) => page.locator('button.save');
export const chips = (page: Page) => page.locator('#selected-chips .chip');

/** Types a flower's name into the search box so its card is rendered (the list shows only 24 cards at a time). */
export async function find(page: Page, f: TestFlower) {
  await search(page).fill(f.name);
  const c = card(page, f);
  await expect(c).toBeVisible();
  // Cards enter with the "rise" animation; a click during it can make Playwright re-scroll the card
  // to the bottom edge, under the sticky save bar. Wait for every finite animation to finish
  // (infinite ones such as petals and blooms never do, so they are skipped).
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
    .map((a) => a.finished.catch((error) => {
      console.debug('E2E garden animation was interrupted', error instanceof Error ? error.name : typeof error);
      return undefined;
    }))));
  // the sticky save bar can cover a card near the bottom edge, so centre it before any click
  await c.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  return c;
}
