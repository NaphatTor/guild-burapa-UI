import { expect, test, Page } from '@playwright/test';
import { ADMIN, MEMBER } from '../fixtures/env';
import { adminToken, idToken, unique } from '../fixtures/api';
import { login } from '../fixtures/login';
import { adminUid, apiAccount, apiMember, card, openAdmin } from '../fixtures/admin-helpers';

const row = (page: Page, text: string) => page.locator('ul.summaries li').filter({ hasText: text });

async function uiCreateMember(page: Page, gameName: string, nickname = '', active = true) {
  const c = card(page, 'สร้างสมาชิก');
  await c.locator('#create-game').fill(gameName);
  await c.locator('#create-nick').fill(nickname);
  if (!active) await c.getByLabel('เปิดใช้งานสมาชิก').uncheck();
  await c.getByRole('button', { name: 'สร้างสมาชิก', exact: true }).click();
}

async function uiCreateAccount(page: Page, username: string, password: string, role: string, memberId: string) {
  const c = card(page, 'สร้างบัญชี');
  await c.locator('#create-username').fill(username);
  await c.locator('#create-password').fill(password);
  await c.locator('#create-role').selectOption(role);
  await c.locator('#create-mapping').fill(memberId);
  await c.getByRole('button', { name: 'สร้างบัญชี', exact: true }).click();
}

/** Memberid out of the success text "(memberId: xxx)". */
const memberIdFrom = async (page: Page) => {
  const t = (await card(page, 'สร้างสมาชิก').locator('.success').innerText());
  return /memberId: (\S+)\)/.exec(t)![1];
};

test.describe('admin page', () => {
  let token: string;
  test.beforeAll(async () => { token = await adminToken(); });
  test.beforeEach(async ({ page }) => {
    await login(page, ADMIN.user, ADMIN.pass);
    await openAdmin(page);
  });

  test('B7: a MEMBER is sent to access-denied when opening /admin', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await login(page, MEMBER.user, MEMBER.pass);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/auth\/access-denied/);
    await expect(page.getByRole('heading', { name: 'จัดการบัญชีและสมาชิก' })).toHaveCount(0);
    await ctx.close();
  });

  test('G6: creating a member shows it in the list and clears the form', async ({ page }) => {
    const name = unique('e2e-adm-m');
    await uiCreateMember(page, name, 'ชื่อเล่นทดสอบ');
    await expect(card(page, 'สร้างสมาชิก').locator('.success')).toContainText(`สร้างสมาชิก ${name} สำเร็จ`);
    await expect(row(page, name)).toHaveCount(1);
    await expect(row(page, name)).toContainText('(ชื่อเล่นทดสอบ)');
    await expect(row(page, name)).toContainText('Active');
    await expect(page.locator('#create-game')).toHaveValue('');
  });

  test('G3: an empty member name is rejected with an alert', async ({ page }) => {
    await card(page, 'สร้างสมาชิก').getByRole('button', { name: 'สร้างสมาชิก', exact: true }).click();
    await expect(card(page, 'สร้างสมาชิก').getByRole('alert')).toHaveText('ชื่อในเกมต้องยาว 1–100 ตัวอักษร');
  });

  test('K33: an inactive member stays in the list after reload and can be reactivated', async ({ page }) => {
    const name = unique('e2e-adm-m');
    await uiCreateMember(page, name, '', false);
    await expect(row(page, name)).toContainText('ปิดใช้งาน');
    await page.locator('#members-reload').click();
    await expect(page.locator('#members-reload')).toBeEnabled();
    await expect(row(page, name)).toContainText('ปิดใช้งาน');
    // reactivate through the edit form
    await page.getByRole('button', { name: `ใช้ memberId นี้แก้ไข ของ ${name}` }).click();
    const c = card(page, 'แก้ไขสมาชิก');
    await expect(c.locator('#edit-member-id')).not.toHaveValue('');
    await c.locator('#edit-member-active').selectOption('true');
    await c.getByRole('button', { name: 'บันทึกสมาชิก' }).click();
    await expect(c.locator('.success')).toContainText(`แก้ไขสมาชิก ${name} สำเร็จ`);
    await expect(row(page, name)).toContainText('Active');
    await expect(row(page, name)).not.toContainText('ปิดใช้งาน');
  });

  test('K32 + G4: nickname is kept unless ticked, cleared when ticked and empty, order stays', async ({ page }) => {
    const a = unique('e2e-adm-m'), b = unique('e2e-adm-m');
    await uiCreateMember(page, a, 'เล่นเอ');
    await expect(row(page, a)).toHaveCount(1);
    await uiCreateMember(page, b, 'เล่นบี');
    await expect(row(page, b)).toHaveCount(1);
    const orderBefore = await page.locator('ul.summaries li strong').allInnerTexts();
    await page.getByRole('button', { name: `ใช้ memberId นี้แก้ไข ของ ${a}` }).click();
    const c = card(page, 'แก้ไขสมาชิก');
    // rename only: nickname untouched
    await c.locator('#edit-game').fill(a + '-r');
    await c.getByRole('button', { name: 'บันทึกสมาชิก' }).click();
    await expect(c.locator('.success')).toContainText(`แก้ไขสมาชิก ${a}-r สำเร็จ`);
    await expect(row(page, a + '-r')).toContainText('(เล่นเอ)');
    // tick change nickname with empty value: cleared
    await c.getByLabel('เปลี่ยนชื่อเล่น').check();
    await c.locator('#edit-nick').fill('');
    await c.getByRole('button', { name: 'บันทึกสมาชิก' }).click();
    await expect(row(page, a + '-r')).not.toContainText('(เล่นเอ)');
    await expect(row(page, a + '-r')).not.toContainText('(');
    const orderAfter = await page.locator('ul.summaries li strong').allInnerTexts();
    expect(orderAfter).toEqual(orderBefore.map((n) => (n === a ? a + '-r' : n)));
  });

  test('member edit with nothing selected is rejected', async ({ page }) => {
    const m = await apiMember(token);
    const c = card(page, 'แก้ไขสมาชิก');
    await c.locator('#edit-member-id').fill(m.memberId);
    await c.getByRole('button', { name: 'บันทึกสมาชิก' }).click();
    await expect(c.getByRole('alert')).toHaveText('กรุณาเลือกข้อมูลสมาชิกที่ต้องการแก้ไขอย่างน้อยหนึ่งรายการ');
  });

  test('K34: editing a missing memberId or UID gives a not-found message', async ({ page }) => {
    const mc = card(page, 'แก้ไขสมาชิก');
    await mc.locator('#edit-member-id').fill('e2e-adm-nope-' + Date.now());
    await mc.locator('#edit-game').fill('x');
    await mc.getByRole('button', { name: 'บันทึกสมาชิก' }).click();
    await expect(mc.getByRole('alert')).toHaveText('ไม่พบสมาชิกที่มี memberId นี้ ตรวจ memberId อีกครั้ง');
    const ac = card(page, 'แก้ไขบัญชี');
    await ac.locator('#edit-uid').fill('e2e-adm-nouid-' + Date.now());
    await ac.locator('#edit-role').selectOption('ADMIN');
    await ac.getByRole('button', { name: 'บันทึกบัญชี' }).click();
    await expect(ac.getByRole('alert')).toHaveText('ไม่พบบัญชีที่มี UID นี้ ตรวจ UID อีกครั้ง');
  });

  test('K38: memberId and UID with special characters are rejected before any request', async ({ page }) => {
    const sent: string[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH') sent.push(r.url()); });
    const mc = card(page, 'แก้ไขสมาชิก');
    await mc.locator('#edit-member-id').fill('a/b');
    await mc.locator('#edit-game').fill('x');
    await mc.getByRole('button', { name: 'บันทึกสมาชิก' }).click();
    await expect(mc.getByRole('alert')).toHaveText('memberId ไม่ถูกต้อง');
    const ac = card(page, 'แก้ไขบัญชี');
    await ac.locator('#edit-uid').fill('a/b');
    await ac.locator('#edit-role').selectOption('ADMIN');
    await ac.getByRole('button', { name: 'บันทึกบัญชี' }).click();
    await expect(ac.getByRole('alert')).toHaveText('กรุณาระบุ UID บัญชีให้ถูกต้อง');
    expect(sent).toEqual([]);
  });

  test('G2: creating an account lists it, clears the form and the account can sign in', async ({ page }) => {
    const m = await apiMember(token);
    const username = unique('e2e-adm-u');
    await uiCreateAccount(page, username, 'Pw-123456', 'MEMBER', m.memberId);
    const c = card(page, 'สร้างบัญชี');
    await expect(c.locator('.success')).toContainText(`สร้างบัญชี ${username} สำเร็จ (UID: `);
    await expect(c.locator('.success')).not.toContainText('—');
    await expect(row(page, username)).toContainText('MEMBER / Active');
    await expect(row(page, username)).toContainText(`memberId: ${m.memberId}`);
    await expect(c.locator('#create-username')).toHaveValue('');
    await expect(c.locator('#create-password')).toHaveValue('');
    expect(await idToken(username, 'Pw-123456')).toBeTruthy();
  });

  test('G7 + K35: duplicate username shows the friendly 409 text and asks for the password again', async ({ page }) => {
    const m = await apiMember(token);
    const acc = await apiAccount(token, 'MEMBER', m.memberId);
    const m2 = await apiMember(token);
    await uiCreateAccount(page, acc.username, 'Pw-123456', 'MEMBER', m2.memberId);
    const c = card(page, 'สร้างบัญชี');
    await expect(c.getByRole('alert')).toHaveText('ชื่อผู้ใช้นี้ถูกใช้แล้ว เลือกชื่ออื่น กรุณากรอกรหัสผ่านอีกครั้ง');
    await expect(c.locator('#create-password')).toHaveValue('');
    await expect(c.locator('#create-username')).toHaveValue(acc.username);
  });

  test('K37: uppercase username is stored lowercase, Thai username is rejected', async ({ page }) => {
    const m = await apiMember(token);
    const lower = unique('e2e-adm-u');
    await uiCreateAccount(page, lower.toUpperCase(), 'Pw-123456', 'MEMBER', m.memberId);
    const c = card(page, 'สร้างบัญชี');
    await expect(c.locator('.success')).toContainText(`สร้างบัญชี ${lower} สำเร็จ`);
    await uiCreateAccount(page, 'ชื่อไทย', 'Pw-123456', 'MEMBER', m.memberId);
    await expect(c.getByRole('alert')).toContainText('ชื่อผู้ใช้ต้องยาว 3–50 ตัว ใช้เฉพาะ A–Z, 0–9, จุด, ขีดกลาง หรือขีดล่าง');
  });

  test('account form validation: MEMBER needs memberId, short password rejected, password cleared', async ({ page }) => {
    const c = card(page, 'สร้างบัญชี');
    await uiCreateAccount(page, unique('e2e-adm-u'), 'Pw-123456', 'MEMBER', '');
    await expect(c.getByRole('alert')).toHaveText('บัญชี MEMBER ต้องระบุ memberId กรุณากรอกรหัสผ่านอีกครั้ง');
    await expect(c.locator('#create-password')).toHaveValue('');
    await uiCreateAccount(page, unique('e2e-adm-u'), 'abc', 'ADMIN', '');
    await expect(c.getByRole('alert')).toHaveText('รหัสผ่านต้องยาว 6–20 ตัวอักษร กรุณากรอกรหัสผ่านอีกครั้ง');
    await expect(c.locator('#create-password')).toHaveValue('');
  });

  test('G8: role change MEMBER to ADMIN keeps the mapping and updates the list', async ({ page }) => {
    const m = await apiMember(token);
    const acc = await apiAccount(token, 'MEMBER', m.memberId);
    const c = card(page, 'แก้ไขบัญชี');
    await c.locator('#edit-uid').fill(acc.uid);
    await c.locator('#edit-role').selectOption('ADMIN');
    await c.getByRole('button', { name: 'บันทึกบัญชี' }).click();
    await expect(c.locator('.success')).toHaveText(`แก้ไขบัญชี ${acc.username} สำเร็จ`);
    await expect(row(page, acc.username)).toContainText('ADMIN / Active');
    await expect(row(page, acc.username)).toContainText(`memberId: ${m.memberId}`);
  });

  test('G8: deactivating an account shows it as closed; K9: position in the list is kept', async ({ page }) => {
    const m1 = await apiMember(token), m2 = await apiMember(token);
    const a1 = await apiAccount(token, 'MEMBER', m1.memberId), a2 = await apiAccount(token, 'MEMBER', m2.memberId);
    const c = card(page, 'แก้ไขบัญชี');
    for (const a of [a1, a2]) {
      await c.locator('#edit-uid').fill(a.uid);
      await c.locator('#edit-role').selectOption('MEMBER');
      await c.getByRole('button', { name: 'บันทึกบัญชี' }).click();
      await expect(c.locator('.success')).toHaveText(`แก้ไขบัญชี ${a.username} สำเร็จ`);
    }
    const order = () => page.locator('section.card').filter({ hasText: 'บัญชีที่ทำรายการในหน้านี้' }).locator('li strong').allInnerTexts();
    expect(await order()).toEqual([a1.username, a2.username]);
    await c.locator('#edit-uid').fill(a1.uid);
    await c.locator('#edit-account-active').selectOption('false');
    await c.getByRole('button', { name: 'บันทึกบัญชี' }).click();
    await expect(row(page, a1.username)).toContainText('MEMBER / ปิดใช้งาน');
    expect(await order()).toEqual([a1.username, a2.username]);
  });

  test('G8: MEMBER role without a mapping on an ADMIN account gets the specific message', async ({ page }) => {
    const acc = await apiAccount(token, 'ADMIN', null);
    const c = card(page, 'แก้ไขบัญชี');
    await c.locator('#edit-uid').fill(acc.uid);
    await c.locator('#edit-role').selectOption('MEMBER');
    await c.getByRole('button', { name: 'บันทึกบัญชี' }).click();
    await expect(c.getByRole('alert')).toHaveText('บัญชี MEMBER ต้องผูก memberId เลือก "เปลี่ยน memberId" แล้วระบุ');
  });

  test('K36: clearing memberId of a MEMBER account while keeping the role is explained', async ({ page }) => {
    const m = await apiMember(token);
    const acc = await apiAccount(token, 'MEMBER', m.memberId);
    const c = card(page, 'แก้ไขบัญชี');
    await c.locator('#edit-uid').fill(acc.uid);
    await c.locator('#edit-mapping-mode').selectOption('clear');
    await c.getByRole('button', { name: 'บันทึกบัญชี' }).click();
    await expect(c.getByRole('alert')).toContainText('ล้าง memberId ได้เฉพาะบัญชี ADMIN');
    // MEMBER + clear in one go is caught on the client
    await c.locator('#edit-role').selectOption('MEMBER');
    await c.getByRole('button', { name: 'บันทึกบัญชี' }).click();
    await expect(c.getByRole('alert')).toHaveText('บัญชี MEMBER ต้องมี memberId');
  });

  test('G9 + I17: reset password mismatch is rejected; a valid reset changes the login password', async ({ page }) => {
    const m = await apiMember(token);
    const acc = await apiAccount(token, 'MEMBER', m.memberId, 'Old-Pass-1');
    const c = card(page, 'Reset password');
    await c.locator('#reset-uid').fill(acc.uid);
    await c.locator('#reset-password').fill('New-Pass-22');
    await c.locator('#reset-confirmation').fill('Other-Pass-3');
    await c.getByRole('button', { name: 'ตั้งรหัสผ่านใหม่' }).click();
    await expect(c.getByRole('alert')).toHaveText('รหัสผ่านยืนยันไม่ตรงกัน กรุณากรอกรหัสผ่านอีกครั้ง');
    await c.locator('#reset-password').fill('New-Pass-22');
    await c.locator('#reset-confirmation').fill('New-Pass-22');
    await c.getByRole('button', { name: 'ตั้งรหัสผ่านใหม่' }).click();
    await expect(c.locator('.success')).toHaveText('ตั้งรหัสผ่านใหม่สำเร็จ กรุณาแจ้งผู้ใช้ผ่านช่องทางที่ปลอดภัย');
    await expect(c.locator('#reset-password')).toHaveValue('');
    expect(await idToken(acc.username, 'New-Pass-22')).toBeTruthy();
    await expect(idToken(acc.username, 'Old-Pass-1')).rejects.toThrow();
  });

  test('K28: editing own account to MEMBER asks for confirmation; cancel sends nothing', async ({ page }) => {
    const uid = await adminUid();
    const patches: string[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH' && r.url().includes('/admin/accounts/')) patches.push(r.url()); });
    let message = '';
    page.once('dialog', (d) => { message = d.message(); void d.dismiss(); });
    const c = card(page, 'แก้ไขบัญชี');
    await c.locator('#edit-uid').fill(uid);
    await c.locator('#edit-role').selectOption('MEMBER');
    await c.locator('#edit-mapping-mode').selectOption('set');
    await c.locator('#edit-mapping').fill('x');
    await c.getByRole('button', { name: 'บันทึกบัญชี' }).click();
    await expect.poll(() => message).toContain('UID นี้คือบัญชีที่คุณใช้อยู่');
    expect(message).toContain('คุณจะเสียสิทธิ์ ADMIN ทันที');
    expect(patches).toEqual([]);
    await expect(c.locator('.success')).toHaveCount(0);
    await expect(page.locator('#members-reload')).toBeEnabled();
  });

  test('K28: deactivating own account also asks for confirmation', async ({ page }) => {
    const uid = await adminUid();
    const patches: string[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH') patches.push(r.url()); });
    let message = '';
    page.once('dialog', (d) => { message = d.message(); void d.dismiss(); });
    const c = card(page, 'แก้ไขบัญชี');
    await c.locator('#edit-uid').fill(uid);
    await c.locator('#edit-account-active').selectOption('false');
    await c.getByRole('button', { name: 'บันทึกบัญชี' }).click();
    await expect.poll(() => message).toContain('UID นี้คือบัญชีที่คุณใช้อยู่');
    expect(patches).toEqual([]);
  });

  test('K29: a 403 on the member list locks the page with the access message', async ({ page }) => {
    await page.route('**/api/v1/members', (route) => route.fulfill({ status: 403, contentType: 'application/json',
      body: JSON.stringify({ code: 'ACCESS_DENIED', message: 'denied' }) }));
    await page.goto('/admin');
    await expect(page.getByRole('alert').filter({ hasText: '403' }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#members-reload')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'สร้างสมาชิก', exact: true })).toBeDisabled();
  });

  test('K30: lost response on account creation, then retry, explains the 409', async ({ page }) => {
    const m = await apiMember(token);
    const username = unique('e2e-adm-u');
    // server performs the create, the response is dropped
    await page.route('**/api/v1/admin/accounts', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await route.fetch();
      await route.abort('connectionreset');
    });
    await uiCreateAccount(page, username, 'Pw-123456', 'MEMBER', m.memberId);
    const c = card(page, 'สร้างบัญชี');
    await expect(c.getByRole('alert')).toContainText(`ไม่ได้รับผลตอบกลับ บัญชี ${username} อาจถูกสร้างไปแล้ว`, { timeout: 30_000 });
    await expect(c.getByRole('alert')).toContainText('Firebase Console');
    await page.unroute('**/api/v1/admin/accounts');
    await uiCreateAccount(page, username, 'Pw-123456', 'MEMBER', m.memberId);
    await expect(c.getByRole('alert')).toContainText(`ชื่อผู้ใช้ ${username} มีอยู่แล้ว น่าจะถูกสร้างจากครั้งก่อน`);
  });

  test('K31: lost response on member creation locks the form until the list is rechecked', async ({ page }) => {
    const name = unique('e2e-adm-m');
    await page.route('**/api/v1/admin/members', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await route.fetch();
      await route.abort('connectionreset');
    });
    await uiCreateMember(page, name);
    const c = card(page, 'สร้างสมาชิก');
    // the list reload that follows finds the member (it was created) and says so
    await expect(c.getByRole('alert')).toContainText(`พบสมาชิกชื่อ "${name}" ในรายการล่าสุดแล้ว น่าจะสร้างสำเร็จ`, { timeout: 30_000 });
    await expect(row(page, name)).toHaveCount(1);
  });
});

test.describe('admin page: focus, reload, loading and authorization states', () => {
  let token: string;
  test.beforeAll(async () => { token = await adminToken(); });
  test.beforeEach(async ({ page }) => {
    await login(page, ADMIN.user, ADMIN.pass);
    await openAdmin(page);
  });

  test('G1: list buttons carry the row name and move focus to the form field', async ({ page }) => {
    const name = unique('e2e-adm-m');
    await uiCreateMember(page, name);
    await expect(row(page, name)).toHaveCount(1);
    const memberBtn = page.getByRole('button', { name: `ใช้ memberId นี้แก้ไข ของ ${name}` });
    await expect(memberBtn).toHaveCount(1);
    await memberBtn.click();
    await expect(page.locator('#edit-game')).toBeFocused();
    await expect(page.locator('#edit-member-id')).not.toHaveValue('');

    const m = await apiMember(token);
    const username = unique('e2e-adm-u');
    await uiCreateAccount(page, username, 'Pw-123456', 'MEMBER', m.memberId);
    await expect(row(page, username)).toHaveCount(1);
    const accBtn = page.getByRole('button', { name: `ใช้ UID นี้แก้ไข / reset ของ ${username}` });
    await expect(accBtn).toHaveCount(1);
    await accBtn.click();
    await expect(page.locator('#edit-uid')).toBeFocused();
    const uid = await page.locator('#edit-uid').inputValue();
    expect(uid).not.toBe('');
    await expect(page.locator('#reset-uid')).toHaveValue(uid);
  });

  test('G3: every form shows a role=alert when submitted empty or invalid', async ({ page }) => {
    const submitEmpty = async (title: string, button: string) => {
      const c = card(page, title);
      await c.getByRole('button', { name: button, exact: true }).click();
      await expect(c.getByRole('alert')).toBeVisible();
      await expect(c.getByRole('alert')).not.toHaveText('');
    };
    await submitEmpty('สร้างสมาชิก', 'สร้างสมาชิก');
    await submitEmpty('แก้ไขสมาชิก', 'บันทึกสมาชิก');
    await submitEmpty('สร้างบัญชี', 'สร้างบัญชี');
    await submitEmpty('แก้ไขบัญชี', 'บันทึกบัญชี');
    await submitEmpty('Reset password', 'ตั้งรหัสผ่านใหม่');
  });

  test('G5: reloading /admin never flashes the 403 lock message', async ({ page }) => {
    await page.addInitScript(() => {
      (window as any).__saw403 = false;
      const check = () => { if (document.body && /(^|\s)403 /.test(document.body.innerText)) (window as any).__saw403 = true; };
      new MutationObserver(check).observe(document, { childList: true, subtree: true, characterData: true });
    });
    for (let i = 0; i < 3; i++) {
      await page.reload();
      await expect(page.locator('#members-reload')).toBeEnabled({ timeout: 20_000 });
    }
    expect(await page.evaluate(() => (window as any).__saw403)).toBe(false);
  });

  test('I18: the reload button fetches the list once and returns focus to itself', async ({ page }) => {
    let gets = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && /\/api\/v1\/members(\?|$)/.test(r.url())) gets++; });
    await page.locator('#members-reload').click();
    await expect(page.locator('#members-reload')).toBeEnabled();
    await expect(page.locator('#members-reload')).toBeFocused();
    expect(gets).toBe(1);
  });

  test('I18: the retry button inside the list error recovers the list and returns focus to reload', async ({ page }) => {
    const members = '**/api/v1/members';
    await page.route(members, (route) => route.request().method() === 'GET'
      ? route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'INVALID_REQUEST', message: 'boom-members' }) })
      : route.continue());
    await page.locator('#members-reload').click();
    const err = page.getByRole('alert').filter({ hasText: 'ลองโหลดใหม่' });
    await expect(err).toBeVisible();
    await page.unroute(members);
    await err.getByRole('button', { name: 'ลองโหลดใหม่' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'ลองโหลดใหม่' })).toHaveCount(0);
    await expect(page.locator('ul.summaries li').first()).toBeVisible();
    await expect(page.locator('#members-reload')).toBeFocused();
  });

  test('K8: a member created while the list is still loading is not the only row afterwards', async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>((res) => { release = res; });
    await page.route('**/api/v1/members', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      await gate;
      await route.continue();
    });
    // Fresh page load: the list is empty and its first read is held back.
    await page.goto('/admin');
    await expect(page.getByText('กำลังโหลดรายชื่อสมาชิก')).toBeVisible();
    const name = unique('e2e-adm-m');
    await uiCreateMember(page, name);
    await expect(card(page, 'สร้างสมาชิก').locator('.success')).toContainText(`สร้างสมาชิก ${name} สำเร็จ`);
    release();
    await expect(page.locator('#members-reload')).toBeEnabled();
    await expect(row(page, name)).toHaveCount(1);
    expect(await page.locator('ul.summaries li').count()).toBeGreaterThan(5);
    await page.unroute('**/api/v1/members');
  });

  test('K29: after a 403 on the list the page does not claim there are no members', async ({ page }) => {
    await page.route('**/api/v1/members', (route) => route.fulfill({ status: 403, contentType: 'application/json',
      body: JSON.stringify({ code: 'ACCESS_DENIED', message: 'denied' }) }));
    await page.locator('#members-reload').click();
    await expect(page.getByRole('alert').filter({ hasText: '403' }).first()).toBeVisible();
    await expect(page.getByText('ยังไม่มีสมาชิกในรายการนี้')).toHaveCount(0);
    await expect(page.locator('ul.summaries li')).toHaveCount(0);
  });

  test('K39: while the profile is being re-checked the admin page shows the pending banner and locks writes; retry clears it', async ({ page }) => {
    const ME = '**/api/v1/auth/me*';
    // A mid-session 401 on a data request makes the app re-check /auth/me; keep that check failing (500) so the state is stable.
    await page.route(ME, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await page.route('**/api/v1/members', (route) => route.request().method() === 'GET'
      ? route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ code: 'UNAUTHENTICATED', message: 'expired' }) })
      : route.continue());
    await page.locator('#members-reload').click();
    const banner = page.getByRole('status').filter({ hasText: 'ยังยืนยันสิทธิ์ไม่ได้' });
    await expect(banner).toBeVisible({ timeout: 30_000 });
    await expect(banner).toContainText('แบบร่างยังอยู่ แต่ยังบันทึกไม่ได้');
    await expect(page.getByRole('button', { name: 'สร้างสมาชิก', exact: true })).toBeDisabled();
    await expect(page.locator('#members-reload')).toBeDisabled();
    await page.unroute(ME);
    await page.unroute('**/api/v1/members');
    await banner.getByRole('button', { name: 'ลองยืนยันสิทธิ์อีกครั้ง' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'ยังยืนยันสิทธิ์ไม่ได้' })).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'สร้างสมาชิก', exact: true })).toBeEnabled();
  });
});
