import { expect, test } from '@playwright/test';
import { ADMIN, MEMBER } from '../fixtures/env';
import { login } from '../fixtures/login';
import { createTempAccount, patchAccount } from '../fixtures/auth-account';

const SUBMIT = 'เข้าสู่สวนของเรา';
const SIGNIN_URL = '**/accounts:signInWithPassword*';

test.describe('login form', () => {
  test('A2 empty submit shows per-field messages, marks invalid controls and focuses the username', async ({ page }) => {
    await page.goto('/auth/login');
    await page.getByRole('button', { name: SUBMIT }).click();
    await expect(page.locator('#username-error')).toHaveText('กรุณากรอกชื่อผู้ใช้');
    await expect(page.locator('#password-error')).toHaveText('กรุณากรอกรหัสผ่าน');
    await expect(page.locator('#username')).toHaveClass(/\bng-invalid\b/);
    await expect(page.locator('#username')).toHaveClass(/\bng-touched\b/);
    await expect(page.locator('#password')).toHaveClass(/\bng-invalid\b/);
    await expect(page.locator('#password')).toHaveClass(/\bng-touched\b/);
    await expect(page.locator('#username')).toBeFocused();
  });

  test('A3 wrong password shows the credential message, marks both fields and refocuses the password', async ({ page }) => {
    await page.goto('/auth/login');
    await page.locator('#username').fill(MEMBER.user);
    await page.locator('#password').fill('Wrong-Pass-9');
    await page.getByRole('button', { name: SUBMIT }).click();
    await expect(page.locator('#password-error')).toHaveText('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    await expect(page.locator('#username')).toHaveClass(/\bng-invalid\b/);
    await expect(page.locator('#username')).toHaveClass(/\bng-touched\b/);
    await expect(page.locator('#password')).toHaveClass(/\bng-invalid\b/);
    await expect(page.locator('#password')).toHaveClass(/\bng-touched\b/);
    await expect(page.locator('#password')).toBeFocused();
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('A4 the reveal button toggles label, aria-pressed and the input type', async ({ page }) => {
    await page.goto('/auth/login');
    const reveal = page.getByRole('button', { name: 'แสดงรหัสผ่าน' });
    await expect(reveal).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#password')).toHaveAttribute('type', 'password');
    await reveal.click();
    const hide = page.getByRole('button', { name: 'ซ่อนรหัสผ่าน' });
    await expect(hide).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#password')).toHaveAttribute('type', 'text');
    await hide.click();
    await expect(page.locator('#password')).toHaveAttribute('type', 'password');
  });

  test('A5 Enter submits and a second Enter while submitting sends only one sign-in request', async ({ page }) => {
    let calls = 0;
    page.on('request', (r) => { if (r.url().includes('accounts:signInWithPassword')) calls++; });
    await page.goto('/auth/login');
    await page.locator('#username').fill(MEMBER.user);
    await page.locator('#password').fill(MEMBER.pass);
    await page.locator('#password').press('Enter');
    // The form may already be disabled or gone after a fast sign-in; a short timeout keeps a
    // vanished field from eating the whole test timeout.
    await page.locator('#password').press('Enter', { timeout: 1000 }).catch((error) => {
      console.debug('E2E password Enter press failed', error instanceof Error ? error.name : typeof error);
      return undefined;
    });
    await expect(page).toHaveURL(/\/inventory\/member$/);
    expect(calls).toBe(1);
  });

  test('A6 an already signed-in user opening /auth/login is sent to the member page', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await page.goto('/auth/login');
    await expect(page).toHaveURL(/\/inventory\/member$/);
  });

  test('A7 + I1 a disabled account sees a clear message, and re-checking works once it is re-enabled', async ({ page }) => {
    const acc = await createTempAccount('MEMBER');
    await patchAccount(acc.uid, { active: false });
    await page.goto('/auth/login');
    await page.locator('#username').fill(acc.user);
    await page.locator('#password').fill(acc.pass);
    await page.getByRole('button', { name: SUBMIT }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'บัญชีนี้ถูกปิดใช้งานหรือยังไม่มีสิทธิ์ใช้งาน กรุณาติดต่อผู้ดูแล' })).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/login/);
    await page.getByRole('button', { name: 'ตรวจสอบสิทธิ์อีกครั้ง' }).click();
    // Still disabled: the message stays and we stay on the page.
    await expect(page.getByRole('alert').filter({ hasText: 'ปิดใช้งาน' })).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/login/);
    await patchAccount(acc.uid, { active: true });
    await page.getByRole('button', { name: 'ตรวจสอบสิทธิ์อีกครั้ง' }).click();
    await expect(page).toHaveURL(/\/inventory\/member$/);
  });

  test('A11 login page has no horizontal overflow at 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/auth/login');
    await expect(page.getByRole('button', { name: SUBMIT })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('mobile login keeps the guild emblem above the heading even on short screens', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 640 });
    await page.goto('/auth/login');
    const logo = page.locator('.login-logo');
    const heading = page.locator('#auth-title');
    await expect(heading).toBeVisible();
    const logoBox = await logo.boundingBox();
    const headingBox = await heading.boundingBox();
    expect(logoBox).not.toBeNull();
    expect(headingBox).not.toBeNull();
    expect(logoBox!.y + logoBox!.height).toBeLessThanOrEqual(headingBox!.y);
    await expect(page.getByRole('button', { name: SUBMIT })).toBeVisible();
  });

  test('K50 a password longer than 20 characters is flagged at once and never sent', async ({ page }) => {
    let calls = 0;
    page.on('request', (r) => { if (r.url().includes('accounts:signInWithPassword')) calls++; });
    await page.goto('/auth/login');
    await page.locator('#username').fill(MEMBER.user);
    await page.locator('#password').fill('x'.repeat(21));
    await expect(page.locator('#password-error')).toHaveText('รหัสผ่านต้องยาว 6–20 ตัวอักษร');
    await page.getByRole('button', { name: SUBMIT }).click();
    await expect(page.locator('#password-error')).toHaveText('รหัสผ่านต้องยาว 6–20 ตัวอักษร');
    expect(calls).toBe(0);
  });

  test('K37 uppercase usernames sign in (stored lowercase) and Thai usernames are rejected', async ({ page }) => {
    await page.goto('/auth/login');
    await page.locator('#username').fill('ก๊วนไทย');
    await page.locator('#password').fill('Whatever-1');
    await page.getByRole('button', { name: SUBMIT }).click();
    await expect(page.locator('#username-error')).toContainText('ชื่อผู้ใช้ต้องยาว 3–50 ตัว');
    await login(page, MEMBER.user.toUpperCase(), MEMBER.pass);
    await expect(page).toHaveURL(/\/inventory\/member$/);
  });
});

test.describe('login error variants (K44) with mocked Firebase answers', () => {
  async function submitWith(page: import('@playwright/test').Page) {
    await page.goto('/auth/login');
    await page.locator('#username').fill(MEMBER.user);
    await page.locator('#password').fill(MEMBER.pass);
    await page.getByRole('button', { name: SUBMIT }).click();
  }
  const firebaseError = (message: string) => ({
    status: 400, contentType: 'application/json',
    body: JSON.stringify({ error: { code: 400, message, errors: [{ message, domain: 'global', reason: 'invalid' }] } }),
  });

  test('too many attempts', async ({ page }) => {
    await page.route(SIGNIN_URL, (r) => r.fulfill(firebaseError('TOO_MANY_ATTEMPTS_TRY_LATER')));
    await submitWith(page);
    await expect(page.getByRole('alert').filter({ hasText: 'ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่' })).toBeVisible();
  });

  test('Firebase suspended account', async ({ page }) => {
    await page.route(SIGNIN_URL, (r) => r.fulfill(firebaseError('USER_DISABLED')));
    await submitWith(page);
    await expect(page.getByRole('alert').filter({ hasText: 'บัญชีนี้ถูกระงับ' })).toBeVisible();
  });

  test('network down', async ({ page }) => {
    await page.route(SIGNIN_URL, (r) => r.abort('connectionrefused'));
    await submitWith(page);
    await expect(page.getByRole('alert').filter({ hasText: 'เชื่อมต่อระบบเข้าสู่ระบบไม่ได้ กรุณาตรวจสอบเครือข่ายแล้วลองใหม่' })).toBeVisible();
    // The form is usable again after the failure.
    await expect(page.getByRole('button', { name: SUBMIT })).toBeEnabled();
  });
});

test.describe('return URL handling (I3)', () => {
  test('opening /admin signed out shows a clean login URL and returns to /admin after refresh and sign-in', async ({ page }) => {
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/auth\/login$/);
    await page.reload();
    await page.locator('#username').fill(ADMIN.user);
    await page.locator('#password').fill(ADMIN.pass);
    await page.getByRole('button', { name: SUBMIT }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });

  test('an external returnUrl is ignored', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass, '/auth/login?returnUrl=https%3A%2F%2Fexample.com');
    await expect(page).toHaveURL(/127\.0\.0\.1:4201\/inventory\/member$/);
  });

  test('J5 + #53 /auth/access-denied signed out shows the login form and signing in lands on the member page', async ({ page }) => {
    await page.goto('/auth/access-denied');
    await expect(page.getByRole('button', { name: SUBMIT })).toBeVisible();
    await expect(page).toHaveTitle('เข้าสู่ระบบ | วังบูรพา');
    await login(page, ADMIN.user, ADMIN.pass, '/auth/access-denied');
    await expect(page).toHaveURL(/\/inventory\/member$/);
  });
});
