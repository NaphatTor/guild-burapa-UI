import { expect, Page } from '@playwright/test';

/** Signs in through the real login form and waits until the app leaves /auth/login. */
export async function login(page: Page, user: string, pass: string, path = '/auth/login'): Promise<void> {
  await page.goto(path);
  await page.locator('#username').fill(user);
  await page.locator('#password').fill(pass);
  await page.getByRole('button', { name: 'เข้าสู่สวนของเรา' }).click();
  await expect(page).not.toHaveURL(/\/auth\/login/, { timeout: 20_000 });
}
