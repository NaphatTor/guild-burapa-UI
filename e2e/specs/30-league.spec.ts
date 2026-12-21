import { expect, test } from '@playwright/test';
import { adminToken, api } from '../fixtures/api';
import { MEMBER } from '../fixtures/env';
import { login } from '../fixtures/login';
import {
  clearRounds, createFreeRound, errorBox, findMember, getOverview, kindButton, LeagueMember, LeagueOverview, memberLabel,
  openLeague, openRecord, overviewRow, pickRound, saveScoresButton, scoreInput, scoreRow, subTab, successBox, thaiDate,
} from '../fixtures/league-helpers';

// Two rounds owned by this file. Seeded rounds 1-6 are only read, never written.
const DATE_A = '2026-12-06';
const DATE_B = '2026-12-13';
let token = '';
let roundA = 0;
let roundB = 0;
let ov: LeagueOverview;
let m: Record<string, LeagueMember>;

test.beforeAll(async () => {
  token = await adminToken();
  roundA = await createFreeRound(token, DATE_A);
  roundB = await createFreeRound(token, DATE_B);
  ov = await getOverview(token);
  m = Object.fromEntries([5, 6, 7, 8, 9, 34].map((n) => [n, findMember(ov, `สมาชิกจำลอง ${String(n).padStart(2, '0')}`)]));
});

test.afterAll(async () => {
  // Own rounds go back to "no scores"; the shared threshold goes back to the seeded value.
  await clearRounds(token, [roundA, roundB]);
  await api('PUT', '/admin/performance/settings', token, { passThreshold: 230 });
});

test.describe('access', () => {
  test('K12-access: a MEMBER cannot open the league page', async ({ page }) => {
    await login(page, MEMBER.user, MEMBER.pass);
    await page.goto('/inventory/league');
    await expect(page).toHaveURL(/\/auth\/access-denied/);
    await expect(page.getByRole('heading', { name: 'คะแนนลีกกิลด์' })).toHaveCount(0);
  });

  test('E1/F1: main and sub tabs follow arrow keys, Home and End', async ({ page }) => {
    await openLeague(page);
    const main = page.getByRole('tab', { name: 'ภาพรวมคะแนน', exact: true });
    await main.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'บันทึกคะแนน', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Home');
    await expect(main).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'บันทึกคะแนน', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('section.admin')).toBeVisible();
    await subTab(page, 'คะแนนรายรอบ').focus();
    await page.keyboard.press('End');
    await expect(subTab(page, 'เกณฑ์ผ่าน')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(subTab(page, 'คะแนนรายรอบ')).toHaveAttribute('aria-selected', 'true');
  });
});

test('K17: a round with no scores shows the "created, no scores yet" note', async ({ page }) => {
  await openLeague(page);
  await expect(page.locator('.pending-note')).toContainText(`รอบ ${roundB} (${thaiDate(DATE_B)}) สร้างแล้ว ยังไม่มีคะแนนที่บันทึก`);
});

test.describe('score entry', () => {
  test('SCORE, NO_SCORE and ABSENT are saved and persist after reload', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    await scoreInput(page, m[5]).fill('300');
    await kindButton(page, m[6], 'ไม่มีคะแนน').click();
    await kindButton(page, m[7], 'ไม่อยู่').click();
    await expect(scoreInput(page, m[6])).toBeDisabled();
    await expect(kindButton(page, m[7], 'ไม่อยู่')).toHaveAttribute('aria-pressed', 'true');
    await expect(saveScoresButton(page)).toHaveText(new RegExp(`บันทึกคะแนนรอบ ${roundB} \\(3 คน\\)`));
    await saveScoresButton(page).click();
    await expect(successBox(page)).toHaveText(`บันทึกคะแนนรอบ ${roundB} แล้ว 3 คน`);
    await expect(saveScoresButton(page)).toBeDisabled();

    const saved = (await getOverview(token)).members;
    const entry = (id: string) => saved.find((x) => x.memberId === id)!.scores.find((s) => s.roundNo === roundB);
    expect(entry(m[5].memberId)).toMatchObject({ kind: 'SCORE', score: 300 });
    expect(entry(m[6].memberId)).toMatchObject({ kind: 'NO_SCORE' });
    expect(entry(m[7].memberId)).toMatchObject({ kind: 'ABSENT' });

    await page.reload();
    await openRecord(page);
    await expect(scoreInput(page, m[5])).toHaveValue('300');
    await expect(kindButton(page, m[6], 'ไม่มีคะแนน')).toHaveAttribute('aria-pressed', 'true');
    await expect(kindButton(page, m[7], 'ไม่อยู่')).toHaveAttribute('aria-pressed', 'true');
    await expect(scoreInput(page, m[7])).toBeDisabled();
  });

  test('K12: clearing a recorded score sends CLEAR and the round goes back to "not recorded"', async ({ page }) => {
    await api('PUT', `/admin/performance/rounds/${roundB}/scores`, token, { entries: [{ memberId: m[8].memberId, kind: 'SCORE', score: 260 }] });
    await openLeague(page);
    await openRecord(page);
    await expect(scoreInput(page, m[8])).toHaveValue('260');
    await scoreInput(page, m[8]).fill('');
    await expect(scoreRow(page, m[8]).getByText('จะล้างกลับเป็นยังไม่บันทึก')).toBeVisible();
    await saveScoresButton(page).click();
    await expect(successBox(page)).toContainText(`บันทึกคะแนนรอบ ${roundB} แล้ว 1 คน`);
    const after = (await getOverview(token)).members.find((x) => x.memberId === m[8].memberId)!;
    expect(after.scores.find((s) => s.roundNo === roundB)).toBeUndefined();
  });

  test('malformed scores are refused with the member name, invalid control and focus, and nothing is sent', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    let puts = 0;
    page.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/scores')) puts++; });
    for (const bad of ['abc', '-5', '12.5', '123456789']) {
      await scoreInput(page, m[9]).fill(bad);
      await saveScoresButton(page).click();
      await expect(errorBox(page)).toContainText(`กรอกคะแนนเป็นจำนวนเต็มตั้งแต่ 0 ถึง 10,000,000 (1 คน): ${m[9].gameName}`);
      await expect(scoreInput(page, m[9])).toHaveClass(/\bng-invalid\b/);
      await expect(scoreInput(page, m[9])).toHaveClass(/\bng-touched\b/);
      await expect(scoreInput(page, m[9])).toBeFocused();
    }
    expect(puts).toBe(0);
  });

  test('pressing "คะแนน" again keeps the typed number (no accidental CLEAR)', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    await scoreInput(page, m[9]).fill('250');
    const button = kindButton(page, m[9], 'คะแนน');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await button.click();
    await expect(scoreInput(page, m[9])).toHaveValue('250');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(saveScoresButton(page)).toHaveText(new RegExp(`\\(1 คน\\)`));
  });

  test('cancel restores the old values, clears the old error and unlocks the round select', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    await scoreInput(page, m[9]).fill('xyz');
    await expect(page.locator('#admin-round')).toBeDisabled();
    await expect(page.getByText('บันทึกหรือยกเลิกการแก้ไขก่อนเปลี่ยนรอบ')).toBeVisible();
    await saveScoresButton(page).click();
    await expect(errorBox(page)).toBeVisible();
    await page.getByRole('button', { name: 'ยกเลิกการแก้ไข' }).click();
    await expect(scoreInput(page, m[9])).toHaveValue('');
    await expect(errorBox(page)).toHaveCount(0);
    await expect(saveScoresButton(page)).toBeDisabled();
    await expect(page.locator('#admin-round')).toBeEnabled();
    // The select is still disabled at that instant (ngModel applies it async), so focus falls back to the sheet tab.
    await expect(subTab(page, 'คะแนนรายรอบ')).toBeFocused();
  });

  test('K13: an older round outside the loaded window is fetched; a failed fetch shows an error and retry works', async ({ page }) => {
    const first = ov.members.find((x) => x.scores.some((s) => s.roundNo === 1 && s.kind === 'SCORE'))!;
    const expected = first.scores.find((s) => s.roundNo === 1)!.score!;
    await openLeague(page);
    await openRecord(page);
    // Real 5xx is not producible on demand; fail only the wider overview request.
    await page.route(/\/performance\?recentRounds=/, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"INTERNAL","message":"boom"}' }));
    await pickRound(page.locator('#admin-round'), 1);
    await expect(page.locator('section.admin [role=alert]').filter({ hasText: 'โหลดคะแนนรอบ 1 ไม่สำเร็จ' })).toBeVisible();
    await page.unroute(/\/performance\?recentRounds=/);
    const request = page.waitForRequest(/\/performance\?recentRounds=(\d+)/);
    await page.getByRole('button', { name: 'ลองโหลดใหม่' }).click();
    const wanted = Number(/recentRounds=(\d+)/.exec((await request).url())![1]);
    expect(wanted).toBeGreaterThanOrEqual(ov.rounds.length);
    await expect(scoreInput(page, first)).toHaveValue(String(expected));
  });

  test('the score sheet shows the pass threshold and notes scores below it', async ({ page }) => {
    await api('PUT', `/admin/performance/rounds/${roundB}/scores`, token, { entries: [
      { memberId: m[5].memberId, kind: 'SCORE', score: 230 }, { memberId: m[6].memberId, kind: 'SCORE', score: 229 },
      { memberId: m[7].memberId, kind: 'SCORE', score: 0 }] });
    await openLeague(page);
    await openRecord(page);
    await expect(page.getByText('เกณฑ์ผ่าน 230')).toBeVisible();
    // K15: exactly the threshold passes, one below fails, 0 is a score and fails.
    await expect(scoreRow(page, m[5]).getByText('ต่ำกว่าเกณฑ์')).toHaveCount(0);
    await expect(scoreRow(page, m[6]).getByText('ต่ำกว่าเกณฑ์')).toBeVisible();
    await expect(scoreRow(page, m[7]).getByText('ได้ 0 คะแนน · ต่ำกว่าเกณฑ์')).toBeVisible();
  });
});

test.describe('overview reflects entries', () => {
  test('K15/K22: pass at the threshold, fail below it, no-score and absent labels in the table', async ({ page }) => {
    await api('PUT', `/admin/performance/rounds/${roundB}/scores`, token, { entries: [
      { memberId: m[5].memberId, kind: 'SCORE', score: 230 }, { memberId: m[6].memberId, kind: 'SCORE', score: 229 },
      { memberId: m[7].memberId, kind: 'NO_SCORE' }, { memberId: m[9].memberId, kind: 'ABSENT' }] });
    await openLeague(page);
    const latest = async (x: LeagueMember) => (await overviewRow(page, x)).locator('td.latest-col');
    await expect(await latest(m[5])).toHaveClass(/\bpass\b/);
    await expect(await latest(m[5])).toContainText('ผ่าน');
    await expect(await latest(m[6])).toHaveClass(/\bfail\b/);
    await expect(await latest(m[6])).toContainText('ไม่ผ่าน');
    await expect(await latest(m[7])).toContainText('ไม่มีคะแนน');
    await expect(await latest(m[9])).toContainText('ไม่อยู่ในกิลด์');
  });

  test('I16: saving a new pass threshold re-grades the table, and a bad value is refused', async ({ page }) => {
    await api('PUT', `/admin/performance/rounds/${roundB}/scores`, token, { entries: [{ memberId: m[5].memberId, kind: 'SCORE', score: 250 }] });
    try {
      await openLeague(page);
      await expect(await overviewRow(page, m[5]).then((r) => r.locator('td.latest-col'))).toHaveClass(/\bpass\b/);
      await openRecord(page);
      await subTab(page, 'เกณฑ์ผ่าน').click();
      await expect(page.locator('#threshold')).toHaveValue('230');
      await page.locator('#threshold').fill('abc');
      await page.getByRole('button', { name: 'บันทึกเกณฑ์' }).click();
      await expect(errorBox(page)).toHaveText('กรอกเกณฑ์เป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป ไม่เกิน 10,000,000');
      await page.locator('#threshold').fill('300');
      await page.getByRole('button', { name: 'บันทึกเกณฑ์' }).click();
      await expect(successBox(page)).toHaveText('ตั้งเกณฑ์ผ่านเป็น 300 คะแนนแล้ว');
      expect((await getOverview(token)).passThreshold).toBe(300);
      await page.getByRole('tab', { name: 'ภาพรวมคะแนน', exact: true }).click();
      await expect(await overviewRow(page, m[5]).then((r) => r.locator('td.latest-col'))).toHaveClass(/\bfail\b/);
    } finally {
      await api('PUT', '/admin/performance/settings', token, { passThreshold: 230 });
    }
  });

  test('E2: search narrows the table and "ล้างตัวกรอง" restores it with focus on the search box', async ({ page }) => {
    await openLeague(page);
    await page.locator('#roster-search').fill('ไม่มีชื่อนี้แน่นอน');
    await expect(page.getByText('ไม่พบสมาชิกที่ตรงกับคำค้นหาหรือตัวกรอง')).toBeVisible();
    await page.getByRole('button', { name: 'ล้างตัวกรอง' }).click();
    await expect(page.locator('#roster-search')).toHaveValue('');
    await expect(page.locator('table tbody tr').nth(5)).toBeVisible();
    await expect(page.locator('#roster-search')).toBeFocused();
  });

  test('E3: member detail panel lists rounds and donations, and closes', async ({ page }) => {
    await openLeague(page);
    const row = await overviewRow(page, m[5]);
    await row.getByRole('button', { name: m[5].gameName }).click();
    const panel = page.locator('section.detail');
    await expect(panel.getByRole('heading', { name: memberLabel(m[5]) })).toBeVisible();
    await expect(panel.getByRole('heading', { name: /คะแนนทุกรอบ/ })).toBeVisible();
    await expect(panel.getByRole('heading', { name: 'ยอดบริจาคสะสม' })).toBeVisible();
    await expect(panel.locator('.round-list li').first()).toContainText(`รอบ ${roundB}`);
    await panel.getByRole('button', { name: 'ปิดรายละเอียด' }).click();
    await expect(panel).toHaveCount(0);
  });
});

test.describe('donations', () => {
  const pick = async (page: import('@playwright/test').Page) => {
    await openLeague(page);
    await openRecord(page);
    await subTab(page, 'ยอดบริจาค').click();
    await page.locator('#don-member').selectOption({ label: memberLabel(m[34]) });
  };

  test('a total lower than the latest one asks for confirmation; editing the value withdraws the question', async ({ page }) => {
    const before = (await getOverview(token)).members.find((x) => x.memberId === m[34].memberId)!.donation!;
    await pick(page);
    await expect(page.getByText(`ยอดสะสมล่าสุดตอนนี้ ${before.total.toLocaleString('en-US')}`)).toBeVisible();
    await page.locator('#don-total').fill('1');
    await page.getByRole('button', { name: 'บันทึกยอดสะสม' }).click();
    await expect(page.locator('.notice')).toContainText(`ยอดนี้น้อยกว่ายอดสะสมล่าสุด (${before.total.toLocaleString('en-US')}) กดบันทึกอีกครั้งเพื่อยืนยัน`);
    await page.locator('#don-total').fill('2');
    await expect(page.locator('.notice')).toHaveCount(0);
    // Nothing was stored.
    const after = (await getOverview(token)).members.find((x) => x.memberId === m[34].memberId)!.donation!;
    expect(after).toEqual(before);
  });

  test('malformed totals are refused (letters, negative, decimal, 13 digits)', async ({ page }) => {
    await pick(page);
    for (const bad of ['abc', '-3', '1.5', '1000000000000'.padEnd(13, '0')]) {
      await page.locator('#don-total').fill(bad);
      await page.getByRole('button', { name: 'บันทึกยอดสะสม' }).click();
      await expect(errorBox(page)).toContainText('กรอกยอดสะสมเป็นจำนวนเต็ม');
    }
  });

  test('a higher total is stored as a new snapshot and becomes the latest', async ({ page }) => {
    const before = (await getOverview(token)).members.find((x) => x.memberId === m[34].memberId)!.donation!;
    await pick(page);
    const total = before.total + 1000;
    const date = await page.locator('#don-date').inputValue();
    await page.locator('#don-total').fill(String(total));
    await page.getByRole('button', { name: 'บันทึกยอดสะสม' }).click();
    await expect(successBox(page)).toHaveText(`บันทึกยอดบริจาคสะสม ${total.toLocaleString('en-US')} แล้ว`);
    await expect(page.locator('#don-total')).toHaveValue('');
    const history = await api<{ latest: { total: number; recordedOn: string }; updates: { total: number; recordedOn: string }[] }>(
      'GET', `/performance/members/${m[34].memberId}/donations`, token);
    expect(history.updates).toContainEqual({ total, recordedOn: date });
    expect(history.latest.total).toBe(total);
    await expect(page.getByText(`ยอดสะสมล่าสุดตอนนี้ ${total.toLocaleString('en-US')}`)).toBeVisible();
  });
});

test.describe('rounds', () => {
  test('#41: the date of an existing round can be edited from the "สร้างรอบใหม่" tab', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    await subTab(page, 'สร้างรอบใหม่').click();
    await expect(page.getByRole('heading', { name: 'แก้วันที่ของรอบ' })).toBeVisible();
    await pickRound(page.locator('#edit-round-no'), roundA);
    await expect(page.locator('#edit-round-date')).toHaveValue(DATE_A);
    // Same date is refused without a request.
    await page.getByRole('button', { name: `บันทึกวันที่รอบ ${roundA}` }).click();
    await expect(errorBox(page)).toHaveText(`รอบ ${roundA} เป็นวันที่ ${thaiDate(DATE_A)} อยู่แล้ว เลือกวันที่อื่น`);
    // Picking another round pre-fills that round's own date.
    await pickRound(page.locator('#edit-round-no'), roundB);
    await expect(page.locator('#edit-round-date')).toHaveValue(DATE_B);
    await pickRound(page.locator('#edit-round-no'), roundA);
    const next = '2026-12-07';
    await page.locator('#edit-round-date').fill(next);
    await page.getByRole('button', { name: `บันทึกวันที่รอบ ${roundA}` }).click();
    await expect(successBox(page)).toHaveText(`แก้วันที่รอบ ${roundA} เป็น ${thaiDate(next)} แล้ว`);
    const saved = (await getOverview(token)).rounds.find((r) => r.roundNo === roundA)!;
    expect(saved.date).toBe(next);
    await expect(page.locator('#edit-round-no option').filter({ hasText: new RegExp(`^รอบ ${roundA} ·`) })).toHaveText(`รอบ ${roundA} · ${thaiDate(next)}`);
    await page.reload();
    await openRecord(page);
    await expect(page.locator('#admin-round option').filter({ hasText: new RegExp(`^รอบ ${roundA} ·`) })).toHaveText(`รอบ ${roundA} · ${thaiDate(next)}`);
  });

  test('K25: round number text is validated (zero, 1e2, empty) and a duplicate gets its own message', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    await subTab(page, 'สร้างรอบใหม่').click();
    const create = page.getByRole('button', { name: /^สร้างรอบ/ });
    // Other specs share the database and also add rounds: the default follows the newest round that exists right now.
    const newest = (await getOverview(token)).rounds.reduce((a, b) => (b.roundNo > a.roundNo ? b : a));
    const [y, mo, d] = newest.date.split('-').map(Number);
    await expect(page.locator('#new-round-no')).toHaveValue(String(newest.roundNo + 1));
    await expect(page.locator('#new-round-date')).toHaveValue(new Date(Date.UTC(y, mo - 1, d + 7)).toISOString().slice(0, 10));
    await page.locator('#new-round-no').fill('0');
    await create.click();
    await expect(errorBox(page)).toHaveText('กรอกเลขรอบเป็นจำนวนเต็มตั้งแต่ 1 ถึง 100,000 และเลือกวันที่แข่ง');
    await page.locator('#new-round-no').fill('1e2');
    await expect(create).toHaveText('สร้างรอบ');
    await create.click();
    await expect(errorBox(page)).toBeVisible();
    await page.locator('#new-round-no').fill(String(roundA));
    await expect(create).toHaveText(`สร้างรอบ ${roundA}`);
    await create.click();
    await expect(errorBox(page)).toHaveText('มีรอบนี้อยู่แล้ว เลือกเลขรอบอื่น');
  });
});

test.describe('unsaved edits', () => {
  test('K3: leaving the page with unsaved scores asks first; cancel stays, accept leaves', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    await scoreInput(page, m[34]).fill('111');
    const link = page.locator('a.nav-link[href="/inventory/overview"]');
    let message = '';
    page.once('dialog', (d) => { message = d.message(); void d.dismiss(); });
    await link.click();
    await expect.poll(() => message).toBe('มีคะแนนที่แก้ไว้แต่ยังไม่ได้บันทึก ถ้าออกจากหน้านี้ รายการที่แก้จะหายไป ต้องการออกใช่ไหม?');
    await expect(page).toHaveURL(/\/inventory\/league$/);
    await expect(scoreInput(page, m[34])).toHaveValue('111');
    page.once('dialog', (d) => { void d.accept(); });
    await link.click();
    await expect(page).toHaveURL(/\/inventory\/overview$/);
  });

  test('K3: no confirmation when nothing is edited', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    let dialogs = 0;
    page.on('dialog', (d) => { dialogs++; void d.dismiss(); });
    await page.locator('a.nav-link[href="/inventory/overview"]').click();
    await expect(page).toHaveURL(/\/inventory\/overview$/);
    expect(dialogs).toBe(0);
  });

  test('K5: creating a round with unsaved scores asks first; cancel creates nothing and keeps the edit', async ({ page }) => {
    const roundsBefore = (await getOverview(token)).rounds.length;
    await openLeague(page);
    await openRecord(page);
    await scoreInput(page, m[34]).fill('111');
    await subTab(page, 'สร้างรอบใหม่').click();
    let message = '';
    page.once('dialog', (d) => { message = d.message(); void d.dismiss(); });
    await page.getByRole('button', { name: /^สร้างรอบ/ }).click();
    await expect.poll(() => message).toContain('ที่แก้ไว้ 1 คนยังไม่ได้บันทึก ถ้าสร้างรอบใหม่ รายการที่แก้จะหายไป');
    expect((await getOverview(token)).rounds.length).toBe(roundsBefore);
    await subTab(page, 'คะแนนรายรอบ').click();
    await expect(scoreInput(page, m[34])).toHaveValue('111');
  });
});

// Last on purpose: it adds one more (empty) round.
test('creating a round through the form pre-fills the next number and date, then shows it in the sheet', async ({ page }) => {
  await openLeague(page);
  await openRecord(page);
  await subTab(page, 'สร้างรอบใหม่').click();
  const no = Number(await page.locator('#new-round-no').inputValue());
  const date = await page.locator('#new-round-date').inputValue();
  expect(no).toBeGreaterThan(roundB);
  await page.getByRole('button', { name: new RegExp(`^สร้างรอบ ${no}$`) }).click();
  await expect(successBox(page)).toHaveText(`สร้างรอบ ${no} (${thaiDate(date)}) แล้ว`);
  const saved = (await getOverview(token)).rounds.find((r) => r.roundNo === no);
  expect(saved?.date).toBe(date);
  // The sheet switches to the new, empty round.
  await expect(subTab(page, 'คะแนนรายรอบ')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#admin-round option:checked')).toHaveText(new RegExp(`^รอบ ${no} ·`));
  await expect(page.getByText(/กรอกแล้ว 0 \//)).toBeVisible();
});
