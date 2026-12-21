import { expect, test } from '@playwright/test';
import { MEMBER } from '../fixtures/env';
import { login } from '../fixtures/login';
import { createTempAccount, patchAccount } from '../fixtures/auth-account';

const SUBMIT = 'เข้าสู่สวนของเรา';
const ME = '**/api/v1/auth/me*';

test.describe('profile check failures (K40, K43)', () => {
  async function submit(page: import('@playwright/test').Page) {
    await page.goto('/auth/login');
    await page.locator('#username').fill(MEMBER.user);
    await page.locator('#password').fill(MEMBER.pass);
    await page.getByRole('button', { name: SUBMIT }).click();
  }

  test('K40 /auth/me answering 500 shows a server message, retry and sign-out, and retry recovers', async ({ page }) => {
    await page.route(ME, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await submit(page);
    await expect(page.getByRole('alert').filter({ hasText: 'เข้าสู่ Firebase แล้ว แต่ระบบกลางตอบกลับผิดพลาด' })).toBeVisible();
    await expect(page).toHaveTitle('เชื่อมต่อระบบไม่ได้ | วังบูรพา');
    await expect(page.getByRole('button', { name: 'ออกจากระบบ' })).toBeVisible();
    await page.unroute(ME);
    await page.getByRole('button', { name: 'ลองเชื่อมต่อใหม่' }).click();
    await expect(page).toHaveURL(/\/inventory\/member$/);
  });

  test('K40 a malformed /auth/me body is treated as a server fault, not a verdict on the account', async ({ page }) => {
    await page.route(ME, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"unexpected":true}' }));
    await submit(page);
    await expect(page.getByRole('alert').filter({ hasText: 'ระบบกลางตอบกลับผิดพลาด' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'ลองเชื่อมต่อใหม่' })).toBeVisible();
  });

  test('K43 while /auth/me is slow the user sees the waiting notice and can still sign out', async ({ page }) => {
    // Deliberate delay of the mocked answer: the slow-server state is what is under test.
    await page.route(ME, async (r) => {
      await new Promise((res) => setTimeout(res, 4000));
      await r.continue().catch((error) => {
        console.debug('E2E session request could not continue', error instanceof Error ? error.name : typeof error);
        return undefined;
      });
    });
    await submit(page);
    await expect(page.getByRole('status').filter({ hasText: 'กำลังเชื่อมต่อระบบกลาง' })).toBeVisible();
    await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await expect(page.locator('#username')).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/login/);
  });
});

test.describe('two tabs and role changes (K42, K45)', () => {
  test('K42 signing out in one tab sends the other tab to a clean login URL and keeps its destination', async ({ context }) => {
    const a = await context.newPage();
    await login(a, MEMBER.user, MEMBER.pass);
    const b = await context.newPage();
    await b.goto('/inventory/overview');
    await expect(b.locator('header .user')).toHaveText(MEMBER.user);
    await a.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await expect(a).toHaveURL(/\/auth\/login/);
    await expect(b).toHaveURL(/\/auth\/login$/);
    // Signing in again from the second tab returns to the page it was on.
    await b.locator('#username').fill(MEMBER.user);
    await b.locator('#password').fill(MEMBER.pass);
    await b.getByRole('button', { name: SUBMIT }).click();
    await expect(b).toHaveURL(/\/inventory\/overview$/);
  });

  test('K42 switching accounts in one browser shows the new identity, not the old one', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await expect(page.locator('header .user')).toHaveText(MEMBER.user);
    await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await expect(page).toHaveURL(/\/auth\/login/);
    const acc = await createTempAccount('MEMBER');
    await login(page, acc.user, acc.pass);
    await expect(page.locator('header .user')).toHaveText(acc.user);
    await expect(page.locator('header .role')).toHaveText('MEMBER');
  });

  test('K45 an admin demoted mid-session loses the admin menu and /admin after the profile is re-checked', async ({ page }) => {
    const acc = await createTempAccount('ADMIN');
    await login(page, acc.user, acc.pass);
    await expect(page.locator('header .role')).toHaveText('ADMIN');
    await patchAccount(acc.uid, { role: 'MEMBER' });
    // A fresh page load re-checks /auth/me; the admin guard must now refuse.
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/auth\/access-denied/);
    await page.goto('/inventory/member');
    await expect(page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link')).toHaveCount(2);
    await expect(page.locator('header .role')).toHaveText('MEMBER');
  });

  test('K45 an account disabled mid-session is sent to access-denied after the next protected request', async ({ page }) => {
    const acc = await createTempAccount('MEMBER');
    await login(page, acc.user, acc.pass);
    await patchAccount(acc.uid, { active: false });
    await page.reload();
    await expect(page).toHaveURL(/\/auth\/access-denied/);
    await expect(page.getByRole('alert').filter({ hasText: 'ปิดใช้งาน' })).toBeVisible();
    await expect(page).toHaveTitle('ไม่มีสิทธิ์เข้าใช้งาน | วังบูรพา');
    await expect(page.getByRole('button', { name: 'ออกจากระบบ' })).toBeVisible();
  });
});
