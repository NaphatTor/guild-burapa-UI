import { expect, Page, test } from '@playwright/test';
import { adminToken, api, unique } from '../fixtures/api';
import { ADMIN } from '../fixtures/env';
import { login } from '../fixtures/login';
import { createTempAccount, patchAccount } from '../fixtures/auth-account';
import {
  addPerformance, chips, find, getSeeds, makeGarden, openGarden, putSeeds, saveButton, search, setFlowerNameRaw, type TestFlower,
} from '../fixtures/seeds-garden';

const SEEDS_URL = '**/api/v1/members/*/seeds';
const FLOWERS_URL = /\/api\/v1\/flowers(\?|$)/;
const ME = '**/api/v1/auth/me*';
const INVENTORY_URL = /\/api\/v1\/inventory(\?|$)/;
const saveBar = (page: Page) => page.locator('.sticky-save');

function answerNext(page: Page, accept: boolean, seen: string[] = []) {
  page.once('dialog', (d) => { seen.push(d.message()); void (accept ? d.accept() : d.dismiss()); });
  return seen;
}

/** Calls AuthService.retryProfile() of the running app (dev build exposes ng.getComponent): the same call the retry button makes. */
async function recheckProfile(page: Page) {
  await page.evaluate(() => {
    const ng = (window as any).ng;
    ng.getComponent(document.querySelector('app-member-flower-inventory-page')).auth.retryProfile();
  });
}

async function newFlower(token: string): Promise<TestFlower> {
  const name = `e2eflw${unique('').toLowerCase()}x`;
  const f = await api<{ flowerId: string; name: string }>('POST', '/flowers', token, { name });
  return { flowerId: f.flowerId, name: f.name };
}

test.describe('J6 C14 C15: performance strip on the seeds page', () => {
  test('a MEMBER sees the strip open; head, all-rounds and donation history toggle with aria-expanded; scores load once', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await addPerformance(g.memberId, g.token);
    const scoreCalls: string[] = [];
    page.on('request', (r) => { if (r.method() === 'GET' && r.url().includes(`/performance/members/${g.memberId}/scores`)) scoreCalls.push(r.url()); });
    await openGarden(page, g);

    const head = page.locator('.perf-head');
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#perf-body')).toBeVisible();
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#perf-body')).toHaveCount(0);
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');

    const all = page.getByRole('button', { name: /^ดูคะแนนทุกรอบ \(\d+ รอบ\)$/ });
    await expect(all).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('ol.round-list')).toHaveCount(0);
    await all.click();
    const hide = page.getByRole('button', { name: 'ซ่อนคะแนนทุกรอบ' });
    await expect(hide).toHaveAttribute('aria-expanded', 'true');
    expect(await page.locator('ol.round-list li').count()).toBeGreaterThan(0);
    await expect(page.locator('ol.round-list li', { hasText: '240' })).toHaveCount(1);
    await hide.click();
    await expect(page.locator('ol.round-list')).toHaveCount(0);

    const donation = page.locator('.donation-head');
    await expect(donation).toHaveAttribute('aria-expanded', 'false');
    await donation.click();
    await expect(donation).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.donation-list li')).toHaveCount(2);
    await expect(page.locator('.donation-list li.current')).toContainText('900');
    await donation.click();
    await expect(page.locator('.donation-list')).toHaveCount(0);

    expect(scoreCalls).toHaveLength(1);
  });

  test('an ADMIN sees the strip folded, and every chosen member loads the strip exactly once', async ({ page }) => {
    const g1 = await makeGarden({ flowers: 1 });
    const g2 = await makeGarden({ flowers: 1 });
    await addPerformance(g1.memberId, g1.token);
    await addPerformance(g2.memberId, g1.token);
    const calls = new Map<string, number>();
    page.on('request', (r) => {
      const m = r.method() === 'GET' && r.url().match(/\/performance\/members\/([^/]+)\/scores/);
      if (m) calls.set(m[1], (calls.get(m[1]) ?? 0) + 1);
    });
    await login(page, ADMIN.user, ADMIN.pass);
    await page.locator('#member-select').selectOption({ label: g1.gameName });
    const head = page.locator('.perf-head');
    await expect(head).toBeVisible();
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#perf-body')).toHaveCount(0);
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('button', { name: /^ดูคะแนนทุกรอบ/ }).click();
    await page.locator('.donation-head').click();

    await page.locator('#member-select').selectOption({ label: g2.gameName });
    await expect(page.getByRole('heading', { level: 2, name: `สวนของ ${g2.gameName}` })).toBeVisible();
    // the next member starts folded again, with the inner toggles reset
    await expect(page.locator('.perf-head')).toHaveAttribute('aria-expanded', 'false');
    await page.locator('.perf-head').click();
    await expect(page.getByRole('button', { name: /^ดูคะแนนทุกรอบ/ })).toHaveAttribute('aria-expanded', 'false');
    expect(calls.get(g1.memberId)).toBe(1);
    expect(calls.get(g2.memberId)).toBe(1);
  });
});

test.describe('C16 and D6: very long member names at 390px', () => {
  test('a long member name stays inside the screen on the seeds page (admin) and as an owner chip on the overview', async ({ page }) => {
    const token = await adminToken();
    const tag = unique('').toLowerCase();
    const gameName = `LONG${tag}` + 'ABCDEFGHIJ'.repeat(8);
    const member = await api<{ memberId: string }>('POST', '/admin/members', token, { gameName, nickname: null });
    const flower = await newFlower(token);
    const g = { memberId: member.memberId, token } as any;
    await putSeeds(g, [flower.flowerId]);
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, ADMIN.user, ADMIN.pass);
    await page.locator('#member-select').selectOption({ label: gameName });
    const heading = page.getByRole('heading', { level: 2, name: `สวนของ ${gameName}` });
    await expect(heading).toBeVisible();
    await expect.poll(() => heading.evaluate((el) => ({ right: el.getBoundingClientRect().right, over: el.scrollWidth - el.clientWidth }))).toEqual(expect.objectContaining({ over: 0 }));
    expect((await heading.boundingBox())!.x + (await heading.boundingBox())!.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

    await page.goto('/inventory/overview');
    await page.locator('#overview-search').fill(flower.name);
    const row = page.locator('article.flower', { hasText: flower.name });
    await expect(row).toHaveCount(1);
    await row.getByRole('button').first().click();
    const owner = row.locator('.owner');
    await expect(owner).toHaveText(gameName);
    const m = await owner.evaluate((el) => ({ over: el.scrollWidth - el.clientWidth, right: el.getBoundingClientRect().right, vw: window.innerWidth }));
    expect(m.over).toBeLessThanOrEqual(0);
    expect(m.right).toBeLessThanOrEqual(m.vw);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe('I8 I12 I19 K6: loading and rejection states', () => {
  test('I8 a failed garden load shows the message and a button that recovers once the network is back', async ({ page }) => {
    const g = await makeGarden({ flowers: 2, selected: 2 });
    let down = true;
    await page.route(SEEDS_URL, (route) => (down && route.request().method() === 'GET' ? route.abort('failed') : route.fallback()));
    await login(page, g.user, g.pass);
    const alert = page.locator('.error[role="alert"]');
    await expect(alert).toBeVisible();
    await expect(chips(page)).toHaveCount(0);
    const retry = alert.getByRole('button', { name: 'โหลดข้อมูลล่าสุด' });
    await expect(retry).toBeEnabled();
    down = false;
    await retry.click();
    await expect(chips(page)).toHaveCount(2);
    await expect(alert).toHaveCount(0);
    await expect(page.locator('.count')).toContainText(/เลือกแล้ว\s*2\s*\//);
  });

  test('I12 a MEMBER account whose member was switched off sees the explanation and no garden', async ({ page }) => {
    const acc = await createTempAccount('MEMBER');
    await api('PATCH', `/admin/members/${acc.memberId}`, await adminToken(), { active: false });
    await login(page, acc.user, acc.pass);
    await expect(page.locator('.empty', { hasText: 'ไม่พบสมาชิกที่เปิดใช้งานและผูกกับบัญชีนี้' })).toBeVisible();
    await expect(page.locator('section.garden')).toHaveCount(0);
    await expect(page.locator('button.save')).toHaveCount(0);
  });

  test('I19 a slow server on first open shows the loading status, 3 skeletons and the wake-up hint, then the 50 rows', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await login(page, g.user, g.pass);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    // Deliberate delay of the real answer: the slow-server state is what is under test.
    await page.route(INVENTORY_URL, async (route) => { await gate; await route.fallback(); });
    await page.goto('/inventory/overview');
    await expect(page.locator('.loading-line[role="status"]')).toHaveText(/กำลังโหลดภาพรวมเมล็ดพันธุ์/);
    await expect(page.locator('.skeletons .skeleton')).toHaveCount(3);
    await expect(page.locator('.wake-hint')).toContainText('เซิร์ฟเวอร์แบบฟรีอาจใช้เวลาตื่นขึ้นมา');
    release();
    await expect(page.locator('article.flower')).toHaveCount(50);
    await expect(page.locator('.skeleton')).toHaveCount(0);
    await expect(page.locator('.wake-hint')).toHaveCount(0);
  });

  test('K6 one 403 on save locks the cards with a reason, and reloading the garden unlocks them without reloading the page', async ({ page }) => {
    const g = await makeGarden({ flowers: 2 });
    await openGarden(page, g);
    let puts = 0;
    await page.route(SEEDS_URL, (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      puts++;
      return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'ACCESS_DENIED', message: 'forbidden' }) });
    });
    const a = await find(page, g.flowers[0]);
    await a.click();
    await saveButton(page).click();
    const note = page.locator('.access-note');
    await expect(note).toContainText('ระบบปฏิเสธสิทธิ์ของคำขอล่าสุด จึงปิดการแก้ไขไว้ก่อน');
    expect(puts).toBe(1);
    await expect(a).toBeDisabled();
    await expect(saveButton(page)).toBeDisabled();
    await expect(chips(page)).toHaveCount(1);

    const asked = answerNext(page, true);
    await note.getByRole('button', { name: 'โหลดข้อมูลล่าสุด' }).click();
    await expect(note).toHaveCount(0);
    expect(asked).toHaveLength(1);
    const again = await find(page, g.flowers[1]);
    await expect(again).toBeEnabled();
    await again.click();
    await expect(chips(page)).toHaveCount(1);
    await expect(saveBar(page)).toContainText('● มีรายการที่ยังไม่ได้บันทึก');
    expect(await getSeeds(g).then((d) => d.seedVersion)).toBe(0);
  });

  test('K6b a 403 on the read-back after an uncertain save also locks the cards', async ({ page }) => {
    const g = await makeGarden({ flowers: 2 });
    await openGarden(page, g);
    let puts = 0;
    let reads = 0;
    await page.route(SEEDS_URL, (route) => {
      const method = route.request().method();
      if (method === 'PUT') {
        puts++;
        return route.abort('failed');
      }
      if (method === 'GET') {
        reads++;
        return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'ACCESS_DENIED', message: 'forbidden' }) });
      }
      return route.fallback();
    });
    const a = await find(page, g.flowers[0]);
    await a.click();
    await saveButton(page).click();
    const note = page.locator('.access-note');
    await expect(note).toContainText('ระบบปฏิเสธสิทธิ์ของคำขอล่าสุด จึงปิดการแก้ไขไว้ก่อน');
    await expect(saveBar(page)).toContainText('● ยังไม่ยืนยันผลการบันทึก');
    await expect(saveBar(page)).not.toContainText('ตรวจข้อมูลล่าสุดแล้ว');
    await expect(saveBar(page)).not.toContainText('บันทึกข้อมูลแล้ว');
    expect(puts).toBe(1);
    expect(reads).toBe(1);
    await expect(a).toBeDisabled();
    await expect(saveButton(page)).toBeDisabled();
    await expect(chips(page)).toHaveCount(1);
    await page.unroute(SEEDS_URL);
  });
});

test.describe('I9 and L2: profile re-check on the seeds page', () => {
  test('I9 while the profile cannot be verified the notice appears, saving is off, the draft stays, and retry clears it', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await openGarden(page, g);
    await (await find(page, g.flowers[0])).click();
    await page.route(ME, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await recheckProfile(page);
    const notice = page.locator('.notice', { hasText: 'ยังยืนยันสิทธิ์ไม่ได้ รายการที่แก้ไว้ยังอยู่ แต่ยังบันทึกไม่ได้' });
    await expect(notice).toBeVisible();
    await expect(saveButton(page)).toBeDisabled();
    await expect(chips(page)).toHaveCount(1);
    await page.unroute(ME);
    await notice.getByRole('button', { name: 'ลองยืนยันสิทธิ์อีกครั้ง' }).click();
    await expect(notice).toHaveCount(0);
    await expect(saveButton(page)).toBeEnabled();
    await expect(chips(page)).toHaveCount(1);
  });

  test('L2 when the account role changes with a draft pending, the draft is dropped with a notice that can be dismissed', async ({ page }) => {
    const acc = await createTempAccount('ADMIN');
    const flower = await newFlower(await adminToken());
    await login(page, acc.user, acc.pass);
    await page.locator('#member-select').selectOption({ label: `${acc.user}-member` });
    await (await find(page, flower)).click();
    await expect(chips(page)).toHaveCount(1);
    await patchAccount(acc.uid, { role: 'MEMBER' });
    await recheckProfile(page);
    const notice = page.locator('.notice', { hasText: 'สิทธิ์ของบัญชีนี้เปลี่ยนไป จึงทิ้งรายการที่ยังไม่ได้บันทึกแล้วโหลดข้อมูลใหม่' });
    await expect(notice).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'คลังดอกไม้ของฉัน' })).toBeVisible();
    await expect(chips(page)).toHaveCount(0);
    await notice.getByRole('button', { name: 'รับทราบ' }).click();
    await expect(notice).toHaveCount(0);
  });
});

test.describe('K54 K55 K58: odd data from the server', () => {
  test('K54 duplicated flower ids in the member list count once, do not look like a change, and are saved once', async ({ page }) => {
    // The API stores one document per flower, so a duplicate cannot be produced for real: answer the GET with doubled ids.
    const g = await makeGarden({ flowers: 3, selected: 2 });
    await page.route(SEEDS_URL, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const res = await route.fetch();
      const body = await res.json();
      body.flowerIds = [...body.flowerIds, ...body.flowerIds];
      return route.fulfill({ response: res, json: body });
    });
    await openGarden(page, g);
    await expect(chips(page)).toHaveCount(2);
    await expect(page.locator('.count')).toContainText(/เลือกแล้ว\s*2\s*\//);
    await expect(saveBar(page)).toContainText('✓ ไม่มีรายการค้างบันทึก');
    await chips(page).first().getByRole('button').click();
    await expect(chips(page)).toHaveCount(1);
    await expect(page.locator('button.save .badge')).toHaveText('1');
    await saveButton(page).click();
    await expect(saveBar(page)).toContainText('บันทึกข้อมูลแล้ว ✓');
    expect((await getSeeds(g)).flowerIds).toHaveLength(1);
  });

  test('K55 a flower list that repeats a flowerId shows one card per flower', async ({ page }) => {
    const g = await makeGarden({ flowers: 2 });
    await page.route(FLOWERS_URL, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const res = await route.fetch();
      const body = await res.json();
      return route.fulfill({ response: res, json: [...body, ...body] });
    });
    await openGarden(page, g);
    await search(page).fill(`e2eflw${g.tag}x`);
    await expect(page.locator('.flower-card')).toHaveCount(2);
    await expect(page.locator(`#seed-card-${g.flowers[0].flowerId}`)).toHaveCount(1);
    await expect(page.locator('p.finder-status', { hasText: 'พบ 2 ชื่อ' })).toBeVisible();
  });

  test('K58 a null flower name makes the real API answer 5xx; the page shows the message and a retry that recovers', async ({ page }) => {
    // Written straight into the emulator database (the API itself refuses null names). Restored before the retry.
    const g = await makeGarden({ flowers: 2, selected: 1 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await setFlowerNameRaw(g, g.flowers[0].flowerId, null);
    let restored = false;
    try {
      await login(page, g.user, g.pass);
      const alert = page.locator('.error[role="alert"]');
      await expect(alert).toBeVisible();
      await expect(alert).toContainText('ระบบข้อมูลไม่พร้อมใช้งาน');
      await expect(page.locator('section.garden')).toHaveCount(0);
      await setFlowerNameRaw(g, g.flowers[0].flowerId, g.flowers[0].name);
      restored = true;
      await alert.getByRole('button', { name: 'โหลดข้อมูลล่าสุด' }).click();
      await expect(page.getByRole('heading', { level: 2, name: `สวนของ ${g.gameName}` })).toBeVisible();
      await expect(chips(page)).toHaveCount(1);
      expect(errors).toEqual([]);
    } finally {
      if (!restored) await setFlowerNameRaw(g, g.flowers[0].flowerId, g.flowers[0].name);
    }
  });

  test('K58 a null name inside an answer is tolerated by the seeds page and the overview (answer rewritten, cannot be produced for real)', async ({ page }) => {
    const g = await makeGarden({ flowers: 2, selected: 1 });
    const nullId = g.flowers[0].flowerId;
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const nullName = async (route: import('@playwright/test').Route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const res = await route.fetch();
      const body = await res.json();
      return route.fulfill({ response: res, json: body.map((x: any) => (x.flowerId === nullId ? { ...x, name: null } : x)) });
    };
    await page.route(FLOWERS_URL, nullName);
    await page.route(INVENTORY_URL, nullName);
    await openGarden(page, g);
    await expect(chips(page)).toHaveCount(1);
    await search(page).fill(g.flowers[1].name);
    await expect(page.locator(`#seed-card-${g.flowers[1].flowerId}`)).toBeVisible();
    await search(page).fill('');
    await expect(page.locator('.flower-card').first()).toBeVisible();
    await page.getByRole('link', { name: 'ดอกไม้ในกิลด์', exact: true }).click();
    await page.locator('#overview-search').fill(g.flowers[1].name);
    await expect(page.locator('article.flower', { hasText: g.flowers[1].name })).toHaveCount(1);
    await page.locator('#overview-search').fill('');
    await expect(page.locator('article.flower').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
});
