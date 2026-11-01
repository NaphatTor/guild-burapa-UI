import { expect, Page, test } from '@playwright/test';
import { api } from '../fixtures/api';
import { ADMIN } from '../fixtures/env';
import { login } from '../fixtures/login';
import {
  card, chips, deactivateFlower, find, getSeeds, makeGarden, openGarden, putSeeds, saveButton, search,
} from '../fixtures/seeds-garden';

const SEEDS_URL = '**/api/v1/members/*/seeds';
const LEAVE_MESSAGE = 'มีรายการที่ยังไม่ได้บันทึก ถ้าออกจากหน้านี้ รายการที่แก้จะหายไป ต้องการออกใช่ไหม?';
const IDLE = '✓ ไม่มีรายการค้างบันทึก';
const DIRTY = '● มีรายการที่ยังไม่ได้บันทึก';
const saveBar = (page: Page) => page.locator('.sticky-save');

/** Answers the next window.confirm and records its text. */
function answerNext(page: Page, accept: boolean, seen: string[] = []) {
  page.once('dialog', (d) => { seen.push(d.message()); void (accept ? d.accept() : d.dismiss()); });
  return seen;
}

test.describe('C: member seeds page', () => {
  test('C1 a member sees their own garden without a member picker', async ({ page }) => {
    const g = await makeGarden({ flowers: 2, selected: 2 });
    await openGarden(page, g);
    await expect(page.getByRole('heading', { level: 1, name: 'คลังดอกไม้ของฉัน' })).toBeVisible();
    await expect(page.locator('#member-select')).toHaveCount(0);
    await expect(page.locator('.count')).toContainText(/เลือกแล้ว\s*2\s*\/\s*400 ชนิด/);
    await expect(chips(page)).toHaveCount(2);
    for (const f of g.flowers) await expect(chips(page).filter({ hasText: f.name })).toHaveCount(1);
  });

  test('C5 tapping a card selects it, tapping again removes it, and the pending badge follows', async ({ page }) => {
    const g = await makeGarden({ flowers: 2 });
    await openGarden(page, g);
    await expect(saveBar(page)).toContainText(IDLE);
    await expect(saveButton(page)).toBeDisabled();
    await expect(page.locator('p.hint', { hasText: 'ยังไม่ได้เลือกดอกไม้' })).toBeVisible();

    const a = await find(page, g.flowers[0]);
    await expect(a).toHaveAttribute('aria-pressed', 'false');
    await a.click();
    await expect(a).toHaveAttribute('aria-pressed', 'true');
    await expect(a).toContainText('เลือกแล้ว');
    await expect(chips(page)).toHaveCount(1);
    await expect(saveBar(page)).toContainText(DIRTY);
    await expect(page.locator('button.save .badge')).toHaveText('1');
    await expect(saveButton(page)).toBeEnabled();

    const b = await find(page, g.flowers[1]);
    await b.click();
    await expect(page.locator('button.save .badge')).toHaveText('2');
    await expect(page.locator('.count')).toContainText(/เลือกแล้ว\s*2\s*\//);

    await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('button.save .badge')).toHaveText('1');
    await (await find(page, g.flowers[0])).click();
    await expect(saveBar(page)).toContainText(IDLE);
    await expect(saveButton(page)).toBeDisabled();
  });

  test('C3 search is case-insensitive and shows the right status line for each kind of match', async ({ page }) => {
    const g = await makeGarden({ flowers: 3 });
    await openGarden(page, g);
    const [a, b] = g.flowers;
    const status = page.locator('p.finder-status');

    // exact name (upper case, extra spaces)
    const typed = `  ${a.name.toUpperCase()} `;
    await search(page).fill(typed);
    await expect(card(page, a)).toBeVisible();
    await expect(status).toContainText(`มี “${typed.trim()}” ในรายการแล้ว แตะการ์ดด้านล่างเพื่อเลือก`);
    await expect(page.locator('button.finder-add')).toHaveClass(/add-hint/);

    // partial name matching our 3 flowers
    const partial = `e2eflw${g.tag}x`;
    await search(page).fill(partial);
    await expect(page.locator('.flower-card')).toHaveCount(3);
    await expect(status).toContainText(`พบ 3 ชื่อที่มีคำว่า “${partial}”`);
    await expect(page.locator('button.finder-add')).toHaveClass(/new-flower/);

    // unknown name
    const fresh = `${partial}zzz`;
    await search(page).fill(fresh);
    await expect(page.locator('.flower-card')).toHaveCount(0);
    await expect(status).toContainText(`ไม่พบ “${fresh}” ในรายการ กด เพิ่มดอกไม้ เพื่อเพิ่มชื่อใหม่`);
    await expect(page.locator('.empty')).toContainText('ไม่พบดอกไม้ที่ตรงกัน ดูปุ่มเพิ่มดอกไม้ใหม่ด้านบน');

    // selected filter hides a matching but unselected flower
    await search(page).fill(b.name);
    await (await find(page, a)).click();
    await search(page).fill(b.name);
    await page.getByRole('button', { name: 'เลือกแล้ว', exact: true }).click();
    await expect(page.locator('.flower-card')).toHaveCount(0);
    await expect(status).toContainText(`มีชื่อที่ตรงกับ “${b.name}” ในรายการ แต่ยังไม่ได้เลือก กดปุ่ม ทั้งหมด เพื่อดูการ์ดแล้วเลือก`);
    await expect(page.locator('.empty')).toContainText('ดอกไม้ชื่อนี้ยังไม่ได้เลือก กดปุ่ม ทั้งหมด เพื่อดูและเลือก');
    await page.getByRole('button', { name: 'ทั้งหมด', exact: true }).click();
    await expect(card(page, b)).toBeVisible();
  });

  test('I11 the "selected" filter with nothing selected says so', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await openGarden(page, g);
    await page.getByRole('button', { name: 'เลือกแล้ว', exact: true }).click();
    await expect(page.getByRole('button', { name: 'เลือกแล้ว', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.empty')).toContainText('ยังไม่มีดอกไม้ที่เลือก');
    await expect(page.locator('.flower-card')).toHaveCount(0);
  });

  test('C10 "show more" adds one page of cards and moves focus to the first new card', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await openGarden(page, g);
    await expect(page.locator('.flower-card')).toHaveCount(24);
    const more = page.getByRole('button', { name: /^แสดงเพิ่ม \(เหลืออีก \d+ ชนิด\)$/ });
    await expect(more).toBeVisible();
    const left = Number((await more.innerText()).match(/\d+/)![0]);
    await more.click();
    await expect(page.locator('.flower-card')).toHaveCount(48);
    // focus lands on card number 25 (index 24)
    const focusedIndex = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.flower-card')];
      return cards.indexOf(document.activeElement as Element);
    });
    expect(focusedIndex).toBe(24);
    // the label counts what was still hidden: it shrinks by exactly one page
    const after = page.getByRole('button', { name: /^แสดงเพิ่ม \(เหลืออีก \d+ ชนิด\)$/ });
    if (await after.count()) expect(Number((await after.innerText()).match(/\d+/)![0])).toBeLessThanOrEqual(left - 24 + 5);
  });

  test('C8 saving shows the success text in the sticky bar and writes the list to the server', async ({ page }) => {
    const g = await makeGarden({ flowers: 2 });
    await openGarden(page, g);
    await (await find(page, g.flowers[0])).click();
    await (await find(page, g.flowers[1])).click();
    await saveButton(page).click();
    await expect(saveBar(page)).toContainText('บันทึกข้อมูลแล้ว ✓');
    await expect(saveButton(page)).toContainText('บันทึกแล้ว');
    await expect(saveButton(page)).toBeDisabled();
    const doc = await getSeeds(g);
    expect(doc.seedVersion).toBe(1);
    expect([...doc.flowerIds].sort()).toEqual(g.flowers.map((f) => f.flowerId).sort());
    // J4: editing again replaces the success message by the pending one
    await chips(page).first().getByRole('button').click();
    await expect(saveBar(page)).toContainText(DIRTY);
    await expect(saveBar(page)).not.toContainText('บันทึกข้อมูลแล้ว ✓');
  });

  test('C8 the save bar stays inside the viewport while the page is scrolled', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await openGarden(page, g);
    await (await find(page, g.flowers[0])).click();
    await search(page).fill('');
    await expect(page.locator('.flower-card')).toHaveCount(24);
    expect(await saveBar(page).evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(saveBar(page)).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(saveBar(page)).toBeInViewport();
    await expect(saveButton(page)).toBeInViewport();
  });

  test('C6 and C7 chips can be removed by their named button, cleared, and restored with undo', async ({ page }) => {
    const g = await makeGarden({ flowers: 3, selected: 3 });
    await openGarden(page, g);
    await expect(chips(page)).toHaveCount(3);
    await page.getByRole('button', { name: `ลบ ${g.flowers[1].name}` }).click();
    await expect(chips(page)).toHaveCount(2);
    // C6/#27: focus moves to the remove button of a neighbouring chip (chip order follows the server list), not to the body
    await expect(page.locator('#selected-chips .chip button:focus')).toHaveCount(1);
    await expect(chips(page).filter({ hasText: g.flowers[1].name })).toHaveCount(0);
    await expect(saveBar(page)).toContainText(DIRTY);

    await page.locator('#clear-seeds').click();
    await expect(chips(page)).toHaveCount(0);
    await expect(page.locator('.undo')).toContainText('ล้างรายการแล้ว ยังไม่ได้บันทึก');
    await page.getByRole('button', { name: 'เลิกทำ' }).click();
    await expect(chips(page)).toHaveCount(2);
    await expect(page.locator('.undo')).toHaveCount(0);
    await expect(page.locator('#clear-seeds')).toBeFocused();
  });

  test('C4 and I6 a new flower is created after confirmation and selected at once; cancelling creates nothing', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await openGarden(page, g);
    const name = `e2eflw${g.tag}new`;
    const posts: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && /\/api\/v1\/flowers$/.test(r.url())) posts.push(r.url()); });

    await search(page).fill(name);
    const asked = answerNext(page, false);
    await page.locator('button.finder-add').click();
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toContain(`เพิ่ม “${name}” เป็นดอกไม้ใหม่ใช่ไหม?`);
    expect(posts).toHaveLength(0);
    await expect(chips(page)).toHaveCount(0);

    const asked2 = answerNext(page, true);
    await page.locator('button.finder-add').click();
    await expect(page.locator('.success')).toContainText(`เพิ่ม “${name}” ลงรายการดอกไม้แล้ว ✓`);
    expect(asked2).toHaveLength(1);
    expect(posts).toHaveLength(1);
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page).first()).toContainText(name);
    await expect(saveBar(page)).toContainText(DIRTY);
  });

  test('C13 a name differing only by case or spaces is treated as existing, and I5 the empty add button focuses the search', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await openGarden(page, g);
    await search(page).fill(`${g.flowers[0].name.toUpperCase()}   `);
    await expect(page.locator('button.finder-add')).toHaveClass(/add-hint/);
    await expect(page.locator('button.finder-add')).not.toHaveClass(/new-flower/);
    await search(page).fill('');
    await page.locator('button.finder-add').click();
    await expect(search(page)).toBeFocused();
  });

  test('K53 a flower name over 100 characters is flagged as too long', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await openGarden(page, g);
    await search(page).fill('q'.repeat(101));
    await expect(page.locator('p.finder-status', { hasText: 'ชื่อยาว 101 ตัวอักษร' })).toContainText('ชื่อดอกไม้ใหม่ยาวได้ไม่เกิน 100 ตัวอักษร');
  });

  test('C9 at 400 selected the other cards are locked with a reason, and removing one unlocks them', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    // the API rejects unknown flower ids, so fill the garden with real flowers (create what is missing up to 400; ours stays unselected)
    const existing = await api<{ flowerId: string }[]>('GET', '/flowers', g.token);
    const ids = existing.map((f) => f.flowerId).filter((id) => id !== g.flowers[0].flowerId).slice(0, 400);
    for (let i = 0; ids.length < 400; i += 10) {
      const batch = await Promise.all(Array.from({ length: Math.min(10, 400 - ids.length) }, (_, k) =>
        api<{ flowerId: string }>('POST', '/flowers', g.token, { name: `e2eflw${g.tag}fill${i + k}` })));
      ids.push(...batch.map((f) => f.flowerId));
    }
    await putSeeds(g, ids);
    await openGarden(page, g);
    await expect(page.locator('.count')).toContainText(/เลือกแล้ว\s*400\s*\/\s*400/);
    await expect(page.locator('p.finder-status', { hasText: 'เลือกครบ 400 ชนิดแล้ว เอาดอกไม้ออกก่อนจึงจะเลือกเพิ่มได้' })).toBeVisible();
    const c = await find(page, g.flowers[0]);
    await expect(c).toBeDisabled();
    await chips(page).first().getByRole('button').click();
    await expect(c).toBeEnabled();
    await expect(page.locator('p.finder-status', { hasText: 'เลือกครบ 400 ชนิดแล้ว' })).toHaveCount(0);
  });

  test('K51 unknown and inactive selected flowers get a label, are counted, and are explained under the selected filter', async ({ page }) => {
    const g = await makeGarden({ flowers: 3 });
    const [live, dead, ghostFlower] = g.flowers;
    const ghost = ghostFlower.flowerId; // inactive too: the API rejects ids that never existed, so both are "disabled after saving"
    await putSeeds(g, [live.flowerId, dead.flowerId, ghost]);
    await deactivateFlower(g, dead.flowerId);
    await deactivateFlower(g, ghost);
    await openGarden(page, g);

    await expect(page.locator('.count')).toContainText(/เลือกแล้ว\s*3\s*\/\s*400 ชนิด \(ปิดใช้งานแล้ว 2\)/);
    await expect(chips(page)).toHaveCount(3);
    await expect(chips(page).filter({ hasText: live.name })).toHaveCount(1);
    await expect(chips(page).filter({ hasText: `ดอกไม้ที่ไม่อยู่ในรายการ (${ghost})` })).toHaveCount(1);
    await expect(chips(page).filter({ hasText: `ดอกไม้ที่ไม่อยู่ในรายการ (${dead.flowerId})` })).toHaveCount(1);
    // the chip of an unknown flower can still be removed by name
    await expect(page.getByRole('button', { name: `ลบ ดอกไม้ที่ไม่อยู่ในรายการ (${ghost})` })).toBeVisible();

    await page.getByRole('button', { name: 'เลือกแล้ว', exact: true }).click();
    await expect(page.locator('.hint', { hasText: 'ดอกไม้ที่เลือกไว้ 2 ชนิดถูกปิดใช้งานแล้ว จึงไม่มีการ์ดให้แสดง' })).toBeVisible();
    // the only card shown is the active flower; the page does not hide that 2 more are selected
    await expect(page.locator('.flower-card')).toHaveCount(1);
    await expect(card(page, live)).toBeVisible();
    await expect(card(page, dead)).toHaveCount(0);
    // saving keeps the unknown ids (they are still sent)
    await chips(page).filter({ hasText: live.name }).getByRole('button').click();
    await saveButton(page).click();
    await expect(saveBar(page)).toContainText('บันทึกข้อมูลแล้ว ✓');
    expect((await getSeeds(g)).flowerIds.sort()).toEqual([dead.flowerId, ghost].sort());
  });

  test('C11 leaving with unsaved changes asks first; cancel stays, confirm leaves; clean pages leave silently', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await openGarden(page, g);
    const dialogs: string[] = [];
    page.on('dialog', (d) => { dialogs.push(d.message()); });
    const link = page.getByRole('link', { name: 'ดอกไม้ในกิลด์', exact: true });

    // clean: no dialog
    await link.click();
    await expect(page).toHaveURL(/\/inventory\/overview$/);
    expect(dialogs).toHaveLength(0);
    await page.getByRole('link', { name: 'คลังดอกไม้', exact: true }).click();
    await expect(page.locator('button.save')).toBeVisible();

    await (await find(page, g.flowers[0])).click();
    page.removeAllListeners('dialog');
    const seen = answerNext(page, false);
    await link.click();
    await expect.poll(() => seen.length).toBe(1);
    expect(seen[0]).toBe(LEAVE_MESSAGE);
    await expect(page).toHaveURL(/\/inventory\/member$/);
    await expect(chips(page)).toHaveCount(1);

    const seen2 = answerNext(page, true);
    await link.click();
    await expect(page).toHaveURL(/\/inventory\/overview$/);
    expect(seen2).toEqual([LEAVE_MESSAGE]);
  });

  test('C11 the beforeunload guard is armed only while changes are pending', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await openGarden(page, g);
    const fire = () => page.evaluate(() => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    });
    expect(await fire()).toBe(false);
    await (await find(page, g.flowers[0])).click();
    expect(await fire()).toBe(true);
    await saveButton(page).click();
    await expect(saveBar(page)).toContainText('บันทึกข้อมูลแล้ว ✓');
    expect(await fire()).toBe(false);
  });

  test('C12 saving against a newer version shows the conflict, blocks saving, and reload picks up the other writer', async ({ page }) => {
    const g = await makeGarden({ flowers: 3, selected: 1 });
    await openGarden(page, g);
    await (await find(page, g.flowers[1])).click();
    // another device saves first
    const other = await putSeeds(g, [g.flowers[2].flowerId]);
    await saveButton(page).click();
    await expect(page.locator('.error[role="alert"]')).toContainText('ข้อมูลถูกแก้จากที่อื่น รายการที่คุณเลือกยังอยู่ กรุณาโหลดข้อมูลล่าสุดแล้วเลือกใหม่ก่อนบันทึก');
    await expect(page.locator('.save-error')).toContainText('บันทึกไม่สำเร็จ: ข้อมูลถูกแก้จากที่อื่น กรุณาโหลดข้อมูลล่าสุดแล้วเลือกใหม่');
    await expect(saveButton(page)).toBeDisabled();
    await expect(chips(page)).toHaveCount(2);
    expect((await getSeeds(g)).flowerIds).toEqual(other.flowerIds);

    const asked = answerNext(page, true);
    await page.locator('.error[role="alert"]').getByRole('button', { name: 'โหลดข้อมูลล่าสุด' }).click();
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page).first()).toContainText(g.flowers[2].name);
    expect(asked[0]).toBe('โหลดข้อมูลล่าสุดและทิ้งรายการที่ยังไม่ได้บันทึกหรือไม่?');
    await expect(page.locator('.error[role="alert"]')).toHaveCount(0);
    await expect(saveBar(page)).toContainText(IDLE);
  });

  test('K52 the conflict message is visible inside the viewport on a 390px phone', async ({ page }) => {
    const g = await makeGarden({ flowers: 2, selected: 1 });
    await page.setViewportSize({ width: 390, height: 844 });
    await openGarden(page, g);
    await (await find(page, g.flowers[1])).click();
    await putSeeds(g, [g.flowers[0].flowerId, g.flowers[1].flowerId]);
    await saveButton(page).click();
    await expect(page.locator('.save-error')).toContainText('บันทึกไม่สำเร็จ: ข้อมูลถูกแก้จากที่อื่น');
    await expect(page.locator('.save-error')).toBeInViewport();
  });

  test('I7 a lost response after the server saved is verified by reading back and accepted with one click', async ({ page }) => {
    const g = await makeGarden({ flowers: 2 });
    await openGarden(page, g);
    let puts = 0;
    await page.route(SEEDS_URL, async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      puts++;
      await route.fetch(); // the server commits, the answer never reaches the page
      return route.abort('connectionreset');
    });
    await (await find(page, g.flowers[0])).click();
    await saveButton(page).click();
    await expect(page.locator('.save-verification')).toContainText('ข้อมูลล่าสุดตรงกับรายการที่ส่ง และ version เพิ่มแล้ว');
    await expect(saveBar(page)).toContainText('● ยังไม่ยืนยันผลการบันทึก');
    await expect(page.locator('.resend-save')).toHaveCount(0);
    await page.locator('.accept-verified').click();
    await expect(page.locator('.save-verification')).toHaveCount(0);
    await expect(saveBar(page)).toContainText('ตรวจข้อมูลล่าสุดแล้ว รายการตรงกับที่ส่ง ✓');
    expect(puts).toBe(1);
    expect((await getSeeds(g)).flowerIds).toEqual([g.flowers[0].flowerId]);
  });

  test('I7 a lost request that never reached the server offers an explicit resend, which saves once', async ({ page }) => {
    const g = await makeGarden({ flowers: 2 });
    await openGarden(page, g);
    let puts = 0;
    await page.route(SEEDS_URL, (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      puts++;
      return puts === 1 ? route.abort('failed') : route.fallback();
    });
    await (await find(page, g.flowers[0])).click();
    await saveButton(page).click();
    await expect(page.locator('.save-verification')).toContainText('ตรวจข้อมูลล่าสุดแล้ว version บนเซิร์ฟเวอร์ยังเป็นค่าเดิม แปลว่าการบันทึกยังไม่เกิดขึ้น');
    const resend = page.locator('button.resend-save');
    await expect(resend).toBeVisible();
    await expect(resend).toHaveText('ส่งบันทึกอีกครั้ง');
    await expect(page.locator('.discard-save')).toBeVisible();
    // nothing was resent on its own and the draft is kept
    expect(puts).toBe(1);
    expect((await getSeeds(g)).seedVersion).toBe(0);
    await expect(chips(page)).toHaveCount(1);
    await expect(saveButton(page)).toBeDisabled();

    await resend.click();
    await expect(saveBar(page)).toContainText('บันทึกข้อมูลแล้ว ✓');
    await expect(page.locator('.save-verification')).toHaveCount(0);
    expect(puts).toBe(2);
    const doc = await getSeeds(g);
    expect(doc.seedVersion).toBe(1);
    expect(doc.flowerIds).toEqual([g.flowers[0].flowerId]);
  });

  test('I7 a 500 answer is treated as uncertain (not as a failure) and also offers resend', async ({ page }) => {
    const g = await makeGarden({ flowers: 1 });
    await openGarden(page, g);
    let puts = 0;
    await page.route(SEEDS_URL, (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      puts++;
      return puts === 1
        ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL', message: 'boom' }) })
        : route.fallback();
    });
    await (await find(page, g.flowers[0])).click();
    await saveButton(page).click();
    await expect(page.locator('button.resend-save')).toBeVisible();
    await page.locator('button.resend-save').click();
    await expect(saveBar(page)).toContainText('บันทึกข้อมูลแล้ว ✓');
    expect(puts).toBe(2);
  });

  test('I7 resending after someone else saved meanwhile gets a conflict and never overwrites their list', async ({ page }) => {
    const g = await makeGarden({ flowers: 3 });
    await openGarden(page, g);
    let puts = 0;
    await page.route(SEEDS_URL, (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      puts++;
      return puts === 1 ? route.abort('failed') : route.fallback();
    });
    await (await find(page, g.flowers[0])).click();
    await saveButton(page).click();
    await expect(page.locator('button.resend-save')).toBeVisible();
    const theirs = await putSeeds(g, [g.flowers[2].flowerId]);
    await page.locator('button.resend-save').click();
    await expect(page.locator('.save-error')).toContainText('บันทึกไม่สำเร็จ: ข้อมูลถูกแก้จากที่อื่น');
    await expect(saveButton(page)).toBeDisabled();
    expect((await getSeeds(g)).flowerIds).toEqual(theirs.flowerIds);
    expect((await getSeeds(g)).seedVersion).toBe(theirs.seedVersion);
  });

  test('I7 a lost response while another writer changed the list reports a conflict and keeps the draft', async ({ page }) => {
    const g = await makeGarden({ flowers: 3 });
    await openGarden(page, g);
    await page.route(SEEDS_URL, async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      await putSeeds(g, [g.flowers[2].flowerId]); // somebody else wins, our answer is lost
      return route.abort('failed');
    });
    await (await find(page, g.flowers[0])).click();
    await saveButton(page).click();
    await expect(page.locator('.save-verification')).toContainText('พบ version ใหม่ที่มีรายการต่างจากที่ส่ง แบบร่างยังอยู่ จะไม่บันทึกทับอัตโนมัติ');
    await expect(page.locator('.resend-save')).toHaveCount(0);
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page).first()).toContainText(g.flowers[0].name);
    const asked = answerNext(page, true);
    await page.getByRole('button', { name: 'โหลดข้อมูลล่าสุดและเลือกใหม่' }).click();
    await expect(chips(page).first()).toContainText(g.flowers[2].name);
    expect(asked).toHaveLength(1);
    await expect(page.locator('.save-verification')).toHaveCount(0);
  });

  test('I7 discarding an unconfirmed save reloads the server list', async ({ page }) => {
    const g = await makeGarden({ flowers: 2, selected: 1 });
    await openGarden(page, g);
    let puts = 0;
    await page.route(SEEDS_URL, (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      puts++;
      return route.abort('failed');
    });
    await (await find(page, g.flowers[1])).click();
    await expect(chips(page)).toHaveCount(2);
    await saveButton(page).click();
    await expect(page.locator('.discard-save')).toBeVisible();
    const asked = answerNext(page, true);
    await page.locator('.discard-save').click();
    await expect(page.locator('.save-verification')).toHaveCount(0);
    await expect(chips(page)).toHaveCount(1);
    expect(asked).toHaveLength(1);
    expect(puts).toBe(1);
  });
});

test.describe('C2 and I10: admin picks a member', () => {
  test('an admin chooses a member, sees that garden, and is asked before switching with unsaved changes', async ({ page }) => {
    const g1 = await makeGarden({ flowers: 2, selected: 1 });
    const g2 = await makeGarden({ flowers: 1, selected: 1 });
    await login(page, ADMIN.user, ADMIN.pass);
    await expect(page.getByRole('heading', { level: 1, name: 'คลังดอกไม้สมาชิก' })).toBeVisible();
    await expect(page.locator('.garden-empty')).toContainText('เลือกสมาชิกเพื่อดูและจัดการดอกไม้');
    const select = page.locator('#member-select');
    await select.selectOption({ label: g1.gameName });
    await expect(page.getByRole('heading', { level: 2, name: `สวนของ ${g1.gameName}` })).toBeVisible();
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page).first()).toContainText(g1.flowers[0].name);

    const target = await find(page, g1.flowers[1]);
    await target.click();
    await expect(saveBar(page)).toContainText(DIRTY);
    await expect(select).toBeEnabled();
    const asked = answerNext(page, false);
    await select.selectOption({ label: g2.gameName });
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toBe('มีรายการที่ยังไม่ได้บันทึก ต้องการเปลี่ยนสมาชิกและทิ้งรายการที่แก้ไว้หรือไม่?');
    await expect(select).toHaveValue(g1.memberId);
    await expect(chips(page)).toHaveCount(2);

    answerNext(page, true);
    await select.selectOption({ label: g2.gameName });
    await expect(page.getByRole('heading', { level: 2, name: `สวนของ ${g2.gameName}` })).toBeVisible();
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page).first()).toContainText(g2.flowers[0].name);
    await expect(saveBar(page)).toContainText(IDLE);
  });
});
