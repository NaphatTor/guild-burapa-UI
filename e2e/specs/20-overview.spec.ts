import { expect, Page, test } from '@playwright/test';
import { api } from '../fixtures/api';
import { Garden, makeGarden, openGarden, putSeeds } from '../fixtures/seeds-garden';
import { login } from '../fixtures/login';

const INVENTORY_URL = /\/api\/v1\/inventory(\?|$)/;

const searchBox = (page: Page) => page.locator('#overview-search');
const rows = (page: Page) => page.locator('article.flower');
const rowOf = (page: Page, name: string) => rows(page).filter({ hasText: name });
const summary = (page: Page) => page.locator('p.sr-only[role="status"]');

async function openOverview(page: Page, g: Garden) {
  await login(page, g.user, g.pass);
  await page.goto('/inventory/overview');
  await expect(page.getByRole('heading', { level: 1, name: 'ดอกไม้ในกิลด์' })).toBeVisible();
  await expect(searchBox(page)).toBeVisible();
}

test.describe('D: guild overview page', () => {
  test('D2 search filters rows, announces the result, and shows the empty message when nothing matches', async ({ page }) => {
    const g = await makeGarden({ flowers: 3, selected: 2 });
    await openOverview(page, g);
    const prefix = `e2eflw${g.tag}x`;

    await searchBox(page).fill(prefix);
    await expect(rows(page)).toHaveCount(3);
    await expect(page.getByRole('heading', { level: 2, name: /^ผลการค้นหา \(3 ชนิด\)$/ })).toBeVisible();
    await expect(summary(page)).toHaveText(`พบดอกไม้ที่ตรงกับ “${prefix}” 3 ชนิด`);

    // case-insensitive, one match
    await searchBox(page).fill(g.flowers[0].name.toUpperCase());
    await expect(rows(page)).toHaveCount(1);
    await expect(rowOf(page, g.flowers[0].name)).toHaveCount(1);

    await searchBox(page).fill(`${prefix}nomatch`);
    await expect(rows(page)).toHaveCount(0);
    await expect(page.locator('.empty')).toHaveText('ไม่พบดอกไม้ที่ตรงกับคำค้นหา');
    await expect(summary(page)).toHaveText(`ไม่พบดอกไม้ที่ตรงกับคำค้นหา “${prefix}nomatch”`);

    await searchBox(page).fill('');
    await expect(page.getByRole('heading', { level: 2, name: /^ดอกไม้ทั้งหมดในกิลด์/ })).toBeVisible();
  });

  test('D3 a row opens and closes with aria-expanded and lists the owner; closed owner lists are inert', async ({ page }) => {
    const g = await makeGarden({ flowers: 2, selected: 1 });
    await openOverview(page, g);
    await searchBox(page).fill(`e2eflw${g.tag}x`);
    const owned = rowOf(page, g.flowers[0].name);
    const free = rowOf(page, g.flowers[1].name);
    await expect(owned).toContainText('มีสมาชิก 1 คน');
    await expect(free).toContainText('ยังไม่พบคนที่มี');

    const head = owned.getByRole('button').first();
    const wrap = owned.locator('.owners-wrap');
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(wrap).toHaveAttribute('inert', '');
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    await expect(wrap).not.toHaveAttribute('inert', /.*/);
    await expect(owned.locator('.owner')).toHaveText(g.gameName);

    // only one row is open at a time
    const freeHead = free.getByRole('button').first();
    await freeHead.click();
    await expect(freeHead).toHaveAttribute('aria-expanded', 'true');
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(free.locator('.muted')).toHaveText('ไม่มีสมาชิก Active ที่แจ้งว่ามีเมล็ดนี้');

    await freeHead.click();
    await expect(freeHead).toHaveAttribute('aria-expanded', 'false');
  });

  test('D5 the refresh button reloads from the server, shows new owners, and returns focus to itself', async ({ page }) => {
    const g = await makeGarden({ flowers: 2, selected: 1 });
    await openOverview(page, g);
    await searchBox(page).fill(`e2eflw${g.tag}x`);
    await expect(rowOf(page, g.flowers[1].name)).toContainText('ยังไม่พบคนที่มี');

    // saved from outside: the page does not know yet
    await putSeeds(g, g.flowers.map((f) => f.flowerId));
    await expect(rowOf(page, g.flowers[1].name)).toContainText('ยังไม่พบคนที่มี');

    await page.locator('#overview-refresh').click();
    await expect(rowOf(page, g.flowers[1].name)).toContainText('มีสมาชิก 1 คน');
    await expect(page.locator('#overview-refresh')).toBeFocused();
  });

  test('K59 refreshing shows a loading state and sends exactly one inventory request; the button is gone while loading', async ({ page }) => {
    const g = await makeGarden({ flowers: 1, selected: 1 });
    await openOverview(page, g);
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route(INVENTORY_URL, async (route) => {
      calls++;
      await gate;
      await route.fallback();
    });
    await page.locator('#overview-refresh').click();
    await expect(page.getByText('กำลังโหลดภาพรวมเมล็ดพันธุ์…')).toBeVisible();
    await expect(page.locator('#overview-refresh')).toHaveCount(0);
    release();
    await expect(page.locator('#overview-refresh')).toBeVisible();
    expect(calls).toBe(1);
  });

  test('D1 and D2 the list shows 50 rows at a time, show-more moves focus, a new search starts again from 50', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await openOverview(page, g);
    await expect(rows(page)).toHaveCount(50);
    const more = page.getByRole('button', { name: /^แสดงเพิ่ม \(เหลืออีก \d+ ชนิด\)$/ });
    await expect(more).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 }).filter({ hasText: 'แสดง 50' })).toBeVisible();
    await more.click();
    await expect(rows(page)).toHaveCount(100);
    const focus = await page.evaluate(() => {
      const heads = [...document.querySelectorAll('article.flower .flower-head')];
      return heads.indexOf(document.activeElement as Element);
    });
    expect(focus).toBe(50);

    await searchBox(page).fill(g.flowers[0].name);
    await expect(rows(page)).toHaveCount(1);
    await searchBox(page).fill('');
    await expect(rows(page)).toHaveCount(50);
  });

  test('K56 a member who is switched off no longer appears as an owner', async ({ page }) => {
    const g = await makeGarden({ flowers: 1, selected: 1 });
    await openOverview(page, g);
    await searchBox(page).fill(g.flowers[0].name);
    await expect(rowOf(page, g.flowers[0].name)).toContainText('มีสมาชิก 1 คน');

    await api('PATCH', `/admin/members/${g.memberId}`, g.token, { active: false });
    await page.locator('#overview-refresh').click();
    await expect(rowOf(page, g.flowers[0].name)).toContainText('ยังไม่พบคนที่มี');
    await api('PATCH', `/admin/members/${g.memberId}`, g.token, { active: true });
  });

  test('D1 stats block shows the three labelled counters', async ({ page }) => {
    const g = await makeGarden({ flowers: 1, selected: 1 });
    await openGarden(page, g);
    await page.getByRole('link', { name: 'ดอกไม้ในกิลด์', exact: true }).click();
    await expect(page).toHaveURL(/\/inventory\/overview$/);
    for (const label of ['สมาชิก Active', 'ดอกไม้ที่มีคนถือ', 'ดอกไม้ในรายการทั้งหมด']) {
      const stat = page.locator('.stat').filter({ hasText: label });
      await expect(stat).toBeVisible();
      await expect(stat.locator('strong')).toHaveText(/^\d+$/);
    }
  });
});
