import { expect, test } from '@playwright/test';
import { ADMIN, MEMBER } from '../fixtures/env';
import { login } from '../fixtures/login';

test('a member signs in and lands on the member seeds page', async ({ page }) => {
  await login(page, MEMBER.user, MEMBER.pass);
  await expect(page).toHaveURL(/\/inventory\/member$/);
});

test('an admin signs in and can open the admin page', async ({ page }) => {
  await login(page, ADMIN.user, ADMIN.pass);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin$/);
});
