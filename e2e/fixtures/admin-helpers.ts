import { expect, Page } from '@playwright/test';
import { ADMIN, AUTH, EMAIL_DOMAIN } from './env';
import { api, unique } from './api';

/** UID of the seeded admin (read-only lookup through the Auth emulator). */
export async function adminUid(): Promise<string> {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${ADMIN.user}@${EMAIL_DOMAIN}`, password: ADMIN.pass, returnSecureToken: true }),
  });
  return (await r.json()).localId as string;
}

/** Creates a member through the API and returns it. */
export async function apiMember(token: string, active = true) {
  const gameName = unique('e2e-adm-m');
  const m = await api<{ memberId: string; gameName: string }>('POST', '/admin/members', token, { gameName, nickname: null });
  if (!active) await api('PATCH', `/admin/members/${m.memberId}`, token, { active: false });
  return m;
}

/** Creates an account through the API and returns it. */
export async function apiAccount(token: string, role: 'MEMBER' | 'ADMIN', memberId: string | null, password = 'Pw-123456') {
  const username = unique('e2e-adm-u');
  const a = await api<{ uid: string; username: string }>('POST', '/admin/accounts', token,
    { username, temporaryPassword: password, role, memberId });
  return { ...a, username, password };
}

/** A card on the admin page, found by its h2 text. */
export const card = (page: Page, title: string) =>
  page.locator('section.card').filter({ has: page.getByRole('heading', { name: title, exact: true }) });

/** Waits until the admin page is ready for input. */
export async function openAdmin(page: Page) {
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'จัดการบัญชีและสมาชิก' })).toBeVisible();
  await expect(page.locator('#members-reload')).toBeEnabled({ timeout: 20_000 });
}
