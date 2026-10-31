import { expect, test } from '@playwright/test';
import { ADMIN, MEMBER } from '../fixtures/env';
import { login } from '../fixtures/login';

const mainNav = (page: import('@playwright/test').Page) => page.getByRole('navigation', { name: 'เมนูหลัก' });

test.describe('shell: navigation and header', () => {
  test('B7 a member sees 2 menu links, the header identity, and cannot open admin-only routes', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await expect(mainNav(page).getByRole('link')).toHaveText(['คลังดอกไม้', 'ดอกไม้ในกิลด์']);
    await expect(page.locator('header .role')).toHaveText('MEMBER');
    await expect(page.locator('header .user')).toHaveText(MEMBER.user);
    await expect(page.locator('.crumb-page')).toHaveText('คลังดอกไม้');
    for (const path of ['/admin', '/inventory/league']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/auth\/access-denied/);
    }
  });

  test('B7 an admin sees all 4 menu links and the ADMIN role', async ({ page }) => {
    await login(page, ADMIN.user, ADMIN.pass);
    await expect(mainNav(page).getByRole('link')).toHaveText(['คลังดอกไม้', 'ดอกไม้ในกิลด์', 'คะแนนลีกกิลด์', 'จัดการบัญชีและสมาชิก']);
    await expect(page.locator('header .role')).toHaveText('ADMIN');
  });

  test('B1 + B2 + B4 tab title, aria-current and focus follow navigation', async ({ page }) => {
    await login(page, ADMIN.user, ADMIN.pass);
    await expect(page).toHaveTitle('คลังดอกไม้ | วังบูรพา');
    await expect(mainNav(page).getByRole('link', { name: 'คลังดอกไม้' })).toHaveAttribute('aria-current', 'page');
    const targets: [string, RegExp, string][] = [
      ['ดอกไม้ในกิลด์', /\/inventory\/overview$/, 'ดอกไม้ในกิลด์ | วังบูรพา'],
      ['คะแนนลีกกิลด์', /\/inventory\/league$/, 'คะแนนลีกกิลด์ | วังบูรพา'],
      ['จัดการบัญชีและสมาชิก', /\/admin$/, 'จัดการบัญชีและสมาชิก | วังบูรพา'],
    ];
    for (const [name, url, title] of targets) {
      await mainNav(page).getByRole('link', { name }).click();
      await expect(page).toHaveURL(url);
      await expect(page).toHaveTitle(title);
      await expect(mainNav(page).getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
      await expect(mainNav(page).locator('[aria-current="page"]')).toHaveCount(1);
      await expect(page.locator('#main')).toBeFocused();
    }
  });

  test('H2 browser Back and Forward keep URL, title and aria-current in step', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await mainNav(page).getByRole('link', { name: 'ดอกไม้ในกิลด์' }).click();
    await expect(page).toHaveURL(/\/inventory\/overview$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/inventory\/member$/);
    await expect(page).toHaveTitle('คลังดอกไม้ | วังบูรพา');
    await expect(mainNav(page).getByRole('link', { name: 'คลังดอกไม้' })).toHaveAttribute('aria-current', 'page');
    await page.goForward();
    await expect(page).toHaveURL(/\/inventory\/overview$/);
    await expect(page).toHaveTitle('ดอกไม้ในกิลด์ | วังบูรพา');
    await expect(mainNav(page).getByRole('link', { name: 'ดอกไม้ในกิลด์' })).toHaveAttribute('aria-current', 'page');
  });

  test('B8 an unknown URL falls back to the member inventory page', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await page.goto('/no/such/page');
    await expect(page).toHaveURL(/\/inventory\/member$/);
  });

  test('B5 the first Tab reaches the skip link and Enter moves focus to main', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await page.goto('/inventory/overview');
    await expect(page.locator('#main')).toBeVisible();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'ข้ามไปยังเนื้อหาหลัก' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
    await expect(page).toHaveURL(/\/inventory\/overview$/);
  });
});

test.describe('shell: theme toggle (B9, K49)', () => {
  test('toggle flips data-theme and label, and the choice survives a reload', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    const html = page.locator('html');
    await page.evaluate(() => localStorage.removeItem('gb-theme'));
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดสว่าง' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดมืด' })).toBeVisible();
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(page.getByRole('button', { name: 'เปลี่ยนเป็นโหมดมืด' })).toBeVisible();
  });

  test('I22 the saved theme is applied before the app boots (no flash)', async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem('gb-theme', 'light'); } catch { /* ignore */ } });
    await page.goto('/auth/login');
    const atDomReady = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(atDomReady).toBe('light');
  });

  test('K49 a theme change in one tab is followed by another tab of the same browser', async ({ context }) => {
    const a = await context.newPage();
    const b = await context.newPage();
    await a.goto('/auth/login');
    await b.goto('/auth/login');
    await a.evaluate(() => localStorage.removeItem('gb-theme'));
    await expect(a.locator('html')).toHaveAttribute('data-theme', /dark|light/);
    const before = await b.locator('html').getAttribute('data-theme');
    const flipTo = before === 'light' ? 'dark' : 'light';
    // Click the toggle in tab A until its theme matches flipTo.
    if ((await a.locator('html').getAttribute('data-theme')) !== flipTo) await a.locator('.login-theme .theme-toggle').click();
    await expect(a.locator('html')).toHaveAttribute('data-theme', flipTo);
    await expect(b.locator('html')).toHaveAttribute('data-theme', flipTo);
  });

  test('I22 the theme still switches when localStorage is blocked', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/auth/login');
    const before = await page.locator('html').getAttribute('data-theme');
    await page.locator('.login-theme .theme-toggle').click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', before ?? 'dark');
    expect(errors).toEqual([]);
  });
});

test.describe('shell: phone drawer (B3, B6, K47)', () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test('menu opens with focus inside, Esc closes and returns focus to the button', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    const button = page.getByRole('button', { name: 'เมนู' });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(mainNav(page).getByRole('link', { name: 'คลังดอกไม้' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
  });

  test('tapping the dark backdrop closes the drawer', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    const button = page.getByRole('button', { name: 'เมนู' });
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await page.mouse.click(385, 400);
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#app-menu')).toBeHidden();
  });

  // APP BUG: styles.scss:462 `:root body .side { z-index: 2 }` beats the drawer's z-index 40 (app-shell.component.scss),
  // so the backdrop (z 39) covers the open drawer and a tap on a menu link hits the backdrop instead.
  test.fail('choosing a link closes the drawer and navigates', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    const button = page.getByRole('button', { name: 'เมนู' });
    await button.click();
    await mainNav(page).getByRole('link', { name: 'ดอกไม้ในกิลด์' }).click({ timeout: 5000 });
    await expect(page).toHaveURL(/\/inventory\/overview$/);
    await expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  test('K47 widening past 600px closes an open drawer and it stays closed after shrinking back', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    const button = page.getByRole('button', { name: 'เมนู' });
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await page.setViewportSize({ width: 900, height: 800 });
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#app-menu')).toBeHidden();
  });

  test('H5 no horizontal overflow at the widths around the drawer breakpoint', async ({ page }) => {
    await login(page, ADMIN.user, ADMIN.pass);
    for (const width of [320, 390, 601, 640, 699, 1000]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `width ${width}`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe('shell: sign out (A9, I2)', () => {
  test('signing out returns to a clean login form and Back does not reveal the old page', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await expect(page.locator('#main')).toBeVisible();
    await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await expect(page).toHaveURL(/\/auth\/login/);
    await expect(page.getByRole('button', { name: 'เข้าสู่สวนของเรา' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page).toHaveTitle('เข้าสู่ระบบ | วังบูรพา');
    await page.goBack();
    await expect(page.getByRole('button', { name: 'เข้าสู่สวนของเรา' })).toBeVisible();
    await expect(mainNav(page)).toHaveCount(0);
    await expect(page.locator('header .user')).toHaveCount(0);
  });
});
