import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ADMIN, MEMBER } from '../fixtures/env';
import { login } from '../fixtures/login';
import { createTempAccount } from '../fixtures/auth-account';
import { makeGarden, openGarden, find, chips, saveButton } from '../fixtures/seeds-garden';

const SUBMIT = 'เข้าสู่สวนของเรา';
const ME = '**/api/v1/auth/me*';
const mainNav = (page: Page) => page.getByRole('navigation', { name: 'เมนูหลัก' });

/** Reaches the running AuthService through the Angular dev-mode debug API (ng serve only). */
const AUTH_HANDLE = `(() => {
  const ng = window.ng;
  return ng.getComponent(document.querySelector('app-shell')).auth;
})()`;

test.describe('login page extras (A1, A10, J3, L1)', () => {
  test('A1 correct credentials land on /inventory/member', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await expect(page).toHaveURL(/\/inventory\/member$/);
    await expect(page).toHaveTitle('คลังดอกไม้ | วังบูรพา');
  });

  test('A10 + J3 motion remains enabled and failed sign-in shakes the form even with reduced motion on', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/auth/login');
    await expect(page.locator('.petals')).toBeVisible();
    const form = page.locator('form').filter({ has: page.locator('#password') });
    await form.evaluate((element) => {
      element.addEventListener('animationstart', (event) => {
        if (event instanceof AnimationEvent && event.target === element && event.animationName.includes('lg-shake')) {
          element.setAttribute('data-test-shake-started', 'true');
        }
      });
    });
    await page.locator('#username').fill(MEMBER.user);
    await page.locator('#password').fill('Wrong-Pass-9');
    await page.getByRole('button', { name: SUBMIT }).click();
    await expect(page.locator('#password-error')).toHaveText('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    await expect(form).toHaveAttribute('data-test-shake-started', 'true');
  });

  test('A10 control: without the reduced-motion preference the petals are shown', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/auth/login');
    await expect(page.locator('.petals')).toBeVisible();
  });

  test('L1 the wrong-password message and red frames clear as soon as the user types again', async ({ page }) => {
    await page.goto('/auth/login');
    await page.locator('#username').fill(MEMBER.user);
    await page.locator('#password').fill('Wrong-Pass-9');
    await page.getByRole('button', { name: SUBMIT }).click();
    await expect(page.locator('#password-error')).toHaveText('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    // The password field was emptied on submit; a valid-length value must clear the message (a 1-letter value
    // legitimately swaps it for the length rule, because validation follows typing after the first submit).
    await page.locator('#password').fill('Another-Pass-1');
    await expect(page.locator('#password-error')).toHaveCount(0);
    await expect(page.locator('#password')).toHaveClass(/\bng-valid\b/);
    await expect(page.locator('#username')).toHaveClass(/\bng-valid\b/);
  });
});

test.describe('shell extras (B10, H1, H4, K46)', () => {
  test('B10 the nav group heading and nav links have contrast of at least 4.5 in the dark theme', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await page.evaluate(() => localStorage.setItem('gb-theme', 'dark'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.nav-group')).toBeVisible();
    const ratios = await page.evaluate(() => {
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const rgba = (css: string): [number, number, number, number] => {
        ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = css; ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255];
      };
      const background = (el: Element): [number, number, number] => {
        const layers: [number, number, number, number][] = [];
        for (let n: Element | null = el; n; n = n.parentElement) {
          const c = rgba(getComputedStyle(n).backgroundColor);
          if (c[3] > 0) layers.push(c);
          if (c[3] >= 1) break;
        }
        let out: [number, number, number] = [255, 255, 255];
        for (const l of layers.reverse()) out = [0, 1, 2].map((i) => l[i] * l[3] + out[i] * (1 - l[3])) as [number, number, number];
        return out;
      };
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      return Array.from(document.querySelectorAll('.nav-group, .nav-link span')).map((el) => {
        const fg = rgba(getComputedStyle(el).color);
        const bg = background(el);
        const fgc = [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
        const a = lum(fgc), b = lum(bg);
        return { text: el.textContent?.trim(), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
      });
    });
    expect(ratios.length).toBeGreaterThanOrEqual(3);
    for (const r of ratios) expect(r.ratio, `${r.text}`).toBeGreaterThanOrEqual(4.5);
  });

  test('H1 no horizontal overflow at 320px on the four pages', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await login(page, ADMIN.user, ADMIN.pass);
    for (const path of ['/inventory/member', '/inventory/overview', '/inventory/league', '/admin']) {
      await page.goto(path);
      await expect(page.locator('#main')).toBeVisible();
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });

  test('H4 the four pages log no console errors or uncaught exceptions during normal use', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    await login(page, ADMIN.user, ADMIN.pass);
    for (const path of ['/inventory/member', '/inventory/overview', '/inventory/league', '/admin']) {
      await page.goto(path);
      await expect(page.locator('#main')).toBeVisible();
      await page.waitForLoadState('networkidle');
    }
    expect(problems).toEqual([]);
  });

  test('K46 forced-colors mode gives invalid fields a dashed frame and the current page link an outline', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/auth/login');
    await page.getByRole('button', { name: SUBMIT }).click();
    await expect(page.locator('#username')).toHaveClass(/\bng-invalid\b/);
    await expect(page.locator('#username')).toHaveClass(/\bng-touched\b/);
    await expect(page.locator('#username')).toHaveCSS('border-top-style', 'dashed');
    await expect(page.locator('#username')).toHaveCSS('border-top-width', '2px');
    await login(page, MEMBER.user, MEMBER.pass);
    const current = mainNav(page).locator('[aria-current="page"]');
    await expect(current).toHaveCSS('outline-style', 'solid');
    await expect(current).toHaveCSS('outline-width', '2px');
  });

  test('K46 control: without forced colors an invalid field is not dashed', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'none' });
    await page.goto('/auth/login');
    await page.getByRole('button', { name: SUBMIT }).click();
    await expect(page.locator('#username')).toHaveClass(/\bng-invalid\b/);
    await expect(page.locator('#username')).toHaveClass(/\bng-touched\b/);
    await expect(page.locator('#username')).not.toHaveCSS('border-top-style', 'dashed');
  });
});

test.describe('backend outage and token behaviour (H3, I4, I20, I21, K7, K41, A8)', () => {
  test('H3 the central system unreachable at sign-in shows the outage title, a retry button, and recovers', async ({ page }) => {
    await page.route(ME, (r) => r.abort('connectionrefused'));
    await page.goto('/auth/login');
    await page.locator('#username').fill(MEMBER.user);
    await page.locator('#password').fill(MEMBER.pass);
    await page.getByRole('button', { name: SUBMIT }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'ยังเชื่อมต่อระบบกลางไม่ได้' })).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveTitle('เชื่อมต่อระบบไม่ได้ | วังบูรพา');
    await page.unroute(ME);
    await page.getByRole('button', { name: 'ลองเชื่อมต่อใหม่' }).click();
    await expect(page).toHaveURL(/\/inventory\/member$/);
    await expect(page).toHaveTitle('คลังดอกไม้ | วังบูรพา');
  });

  test('I4 a failed sign-out shows an alert message in the shell', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await expect(page.locator('header .user')).toHaveText(MEMBER.user);
    await page.evaluate(`(() => { const auth = ${AUTH_HANDLE}; auth.logout = () => Promise.reject(new Error('forced sign-out failure')); })()`);
    await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await expect(page.locator('.shell-error[role="alert"]')).toBeVisible();
    await expect(page.locator('.shell-error')).not.toHaveText('');
  });

  test('I20 a 401 on a data request mid-session re-checks the profile once and ends on a page with a sign-out button', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    let meCalls = 0;
    await page.route(ME, (r) => { meCalls++; return r.fulfill({ status: 401, contentType: 'application/json', body: '{}' }); });
    await page.route('**/api/v1/inventory', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{}' }));
    await mainNav(page).getByRole('link', { name: 'ดอกไม้ในกิลด์' }).click();
    await expect(page).toHaveURL(/\/auth\/access-denied/);
    await expect(page.getByRole('button', { name: 'ออกจากระบบ' }).first()).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'การเข้าสู่ระบบหมดอายุหรือใช้ไม่ได้' })).toBeVisible();
    expect(meCalls).toBe(1);
  });

  test('I21 a GET answered 503 twice is retried and succeeds with no error', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    let gets = 0;
    await page.route('**/api/v1/inventory', (r) => {
      gets++;
      if (gets <= 2) return r.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
      return r.continue();
    });
    await mainNav(page).getByRole('link', { name: 'ดอกไม้ในกิลด์' }).click();
    await expect.poll(() => gets, { timeout: 15_000 }).toBe(3);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('I21 a PUT answered 503 is sent once, shows an error, and the draft stays', async ({ page: second }) => {
    const g = await makeGarden({ flowers: 2 });
    await openGarden(second, g);
    let puts = 0;
    await second.route(`**/api/v1/members/${g.memberId}/seeds`, (r) => {
      if (r.request().method() !== 'PUT') return r.continue();
      puts++;
      return r.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    });
    await (await find(second, g.flowers[0])).click();
    await expect(chips(second)).toHaveCount(1);
    await saveButton(second).click();
    // A 5xx on a write is ambiguous, so the page reports either the save error or its "could not confirm" notice.
    await expect(second.locator('.save-error, .save-verification').first()).toBeVisible();
    // A retry would arrive after the first 1 s delay; wait past it before asserting that none came.
    await second.waitForTimeout(2500);
    expect(puts).toBe(1);
    await expect(chips(second)).toHaveCount(1);
  });

  test('K7 a Firebase token refresh keeps the header identity and shows no connecting notice', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await expect(page.locator('header .user')).toHaveText(MEMBER.user);
    let meCalls = 0;
    await page.route(ME, async (r) => {
      meCalls++;
      await new Promise((res) => setTimeout(res, 2500));
      await r.continue().catch((error) => {
        console.debug('E2E delayed request could not continue', error instanceof Error ? error.name : typeof error);
        return undefined;
      });
    });
    // Firebase issues tokens with one-second resolution; a refresh inside the same second returns the same token and fires nothing.
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      const w = window as any;
      w.__bad = 0;
      const check = () => {
        if (!document.querySelector('header .user') || document.querySelector('.connecting')) w.__bad++;
      };
      new MutationObserver(check).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await page.evaluate(`(async () => {
      const auth = ${AUTH_HANDLE};
      const user = await new Promise((resolve) => { let s; s = auth.client.user$.subscribe((u) => { resolve(u); queueMicrotask(() => s && s.unsubscribe()); }); });
      await user.getIdToken(true);
    })()`);
    await expect.poll(() => meCalls, { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
    await page.waitForTimeout(3500);
    expect(await page.evaluate(() => (window as any).__bad)).toBe(0);
    await expect(page.locator('header .user')).toHaveText(MEMBER.user);
    await expect(page.locator('header .role')).toHaveText('MEMBER');
  });

  test('K41 signing out with unsaved flowers asks first; cancel keeps the session and the draft, accept signs out', async ({ page }) => {
    const g = await makeGarden({ flowers: 2 });
    await openGarden(page, g);
    await (await find(page, g.flowers[0])).click();
    await expect(chips(page)).toHaveCount(1);
    const messages: string[] = [];
    let accept = false;
    page.on('dialog', async (d) => { messages.push(d.message()); if (accept) await d.accept(); else await d.dismiss(); });
    await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await expect.poll(() => messages.length).toBe(1);
    await expect(page).toHaveURL(/\/inventory\/member$/);
    await expect(chips(page)).toHaveCount(1);
    await expect(page.locator('header .user')).toHaveText(g.user);
    accept = true;
    await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await expect(page).toHaveURL(/\/auth\/login/);
    await expect(page.locator('#username')).toBeVisible();
  });

  test('A8 a session whose token can no longer be refreshed ends up signed out on the login page', async ({ page }) => {
    const acc = await createTempAccount('MEMBER');
    await login(page, acc.user, acc.pass);
    await expect(page.locator('header .user')).toHaveText(acc.user);
    await page.route('**/securetoken.googleapis.com/v1/token*', (r) => r.fulfill({
      status: 400, contentType: 'application/json',
      body: JSON.stringify({ error: { code: 400, message: 'USER_NOT_FOUND', errors: [{ message: 'USER_NOT_FOUND', domain: 'global', reason: 'invalid' }] } }),
    }));
    await page.evaluate(`(async () => {
      const auth = ${AUTH_HANDLE};
      const user = await new Promise((resolve) => { let s; s = auth.client.user$.subscribe((u) => { resolve(u); queueMicrotask(() => s && s.unsubscribe()); }); });
      try {
        await user.reload();
      } catch (e) {
        console.debug('Deleted E2E account could not be reloaded', e instanceof Error ? e.name : typeof e);
        /* the SDK signs the user out when the account is gone */
      }
      try {
        await user.getIdToken(true);
      } catch (e) {
        console.debug('Deleted E2E account token could not be refreshed', e instanceof Error ? e.name : typeof e);
      }
    })()`);
    await expect(page).toHaveURL(/\/auth\/login/);
    await expect(page.locator('#username')).toBeVisible();
  });
});
