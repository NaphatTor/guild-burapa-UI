import { expect, Page, test } from '@playwright/test';
import { adminToken, api, unique } from '../fixtures/api';
import { ADMIN, MEMBER } from '../fixtures/env';
import { login } from '../fixtures/login';
import {
  clearRounds, createFreeRound, errorBox, findMember, getOverview, LeagueMember, LeagueOverview, memberLabel,
  openLeague, openRecord, overviewRow, pickRound, saveScoresButton, scoreInput, subTab, successBox, thaiDate,
} from '../fixtures/league-helpers';
import { ensureMembers, failOverview, mockOverview, OVERVIEW_URL, SCORES_WRITE_URL, setScores } from '../fixtures/league-extra';

// Second league spec: rounds X and Y belong to this file. Seeded rounds are only read.
const DATE_X = '2027-02-07';
const DATE_Y = '2027-02-14';
const CORS = { 'access-control-allow-origin': '*' };
let token = '';
let roundX = 0;
let roundY = 0;
let m: Record<number, LeagueMember>;
let donA: { memberId: string; gameName: string; nickname: null };
let donB: { memberId: string; gameName: string; nickname: null };

const num = (text: string) => (/\d/.test(text) ? Number(text.replace(/[^\d]/g, '')) : -1);

test.beforeAll(async () => {
  token = await adminToken();
  roundX = await createFreeRound(token, DATE_X);
  roundY = await createFreeRound(token, DATE_Y);
  const ov = await getOverview(token);
  m = Object.fromEntries([10, 11, 12, 13, 14, 15].map((n) => [n, findMember(ov, `สมาชิกจำลอง ${n}`)]));
  donA = { ...(await api('POST', '/admin/members', token, { gameName: unique('e2e-lg-donA'), nickname: null })), nickname: null };
  donB = { ...(await api('POST', '/admin/members', token, { gameName: unique('e2e-lg-donB'), nickname: null })), nickname: null };
});

test.afterAll(async () => {
  await clearRounds(token, [roundX, roundY]);
  await api('PUT', '/admin/performance/settings', token, { passThreshold: 230 });
});

const expectNoPageOverflow = async (page: Page) => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(1);
};

test.describe('roster filters, sort, badges', () => {
  test('E2: the four filter chips, the three sorts and the clear button work', async ({ page }) => {
    await clearRounds(token, [roundX, roundY]);
    await setScores(token, roundY, [
      { memberId: m[10].memberId, kind: 'SCORE', score: 300 }, { memberId: m[11].memberId, kind: 'SCORE', score: 100 },
      { memberId: m[12].memberId, kind: 'NO_SCORE' }, { memberId: m[13].memberId, kind: 'ABSENT' }]);
    await openLeague(page);
    const chip = (text: string) => page.getByRole('group', { name: 'ตัวกรอง' }).getByRole('button', { name: text, exact: true });
    const names = () => page.locator('table tbody .name-btn').allInnerTexts();

    await chip('ไม่ผ่านเกณฑ์').click();
    await expect(chip('ไม่ผ่านเกณฑ์')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('table tbody tr').first()).toBeVisible();
    await expect.poll(names).toContain(memberLabel(m[11]));
    await expect.poll(names).not.toContain(memberLabel(m[10]));
    await expect(page.locator('table tbody tr:not(.flag)')).toHaveCount(0);

    await chip('ไม่มีคะแนน').click();
    await expect.poll(names).toContain(memberLabel(m[12]));
    await expect.poll(names).not.toContain(memberLabel(m[11]));
    await expect(page.locator('td.latest-col:not(.noScore)')).toHaveCount(0);

    await chip('รอบันทึก').click();
    await expect.poll(names).toContain(memberLabel(m[14]));
    const pending = await names();
    expect(pending).toContain(memberLabel(m[14]));
    for (const x of [10, 11, 12, 13]) expect(pending).not.toContain(memberLabel(m[x]));
    await expect(page.locator('td.latest-col:not(.pending)')).toHaveCount(0);

    await chip('ทั้งหมด').click();
    await expect.poll(names).toContain(memberLabel(m[10]));
    const all = await names();
    for (const x of [10, 11, 12, 13, 14]) expect(all).toContain(memberLabel(m[x]));

    await page.locator('#roster-sort').selectOption('name');
    const byName = await names();
    expect(byName).toEqual([...byName].sort((a, b) => a.localeCompare(b, 'th')));

    await page.locator('#roster-sort').selectOption('latest');
    const latest = (await page.locator('td.latest-col strong').allInnerTexts()).map(num);
    expect(latest.length).toBeGreaterThan(5);
    expect(latest).toEqual([...latest].sort((a, b) => b - a));
    expect(latest[0]).toBeGreaterThanOrEqual(300);

    await page.locator('#roster-sort').selectOption('donation');
    const don = (await page.locator('td.don-col').allInnerTexts()).map(num);
    expect(don).toEqual([...don].sort((a, b) => b - a));

    // The clear button of the empty state resets both the query and the chip.
    await chip('ไม่ผ่านเกณฑ์').click();
    await page.locator('#roster-search').fill('ไม่มีชื่อนี้แน่นอน');
    await page.getByRole('button', { name: 'ล้างตัวกรอง' }).click();
    await expect(chip('ทั้งหมด')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#roster-search')).toHaveValue('');
  });

  test('E4: every status label in the "latest" column stays on one line (1280px and 390px)', async ({ page }) => {
    await clearRounds(token, [roundX, roundY]);
    await setScores(token, roundY, [
      { memberId: m[10].memberId, kind: 'SCORE', score: 300 }, { memberId: m[11].memberId, kind: 'SCORE', score: 100 },
      { memberId: m[12].memberId, kind: 'NO_SCORE' }, { memberId: m[13].memberId, kind: 'ABSENT' }]);
    await openLeague(page);
    const lineCounts = () => page.$$eval('td.latest-col small', (els) => els.map((e) => {
      const range = document.createRange(); range.selectNodeContents(e);
      return { text: e.textContent!.trim(), lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size };
    }));
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.locator('#roster-search').fill('');
      const counts = await lineCounts();
      const texts = new Set(counts.map((c) => c.text));
      for (const label of ['ผ่าน', 'ไม่ผ่าน', 'ไม่มีคะแนน', 'ไม่อยู่ในกิลด์', 'รอบันทึก']) expect(texts, `label ${label} at ${width}px`).toContain(label);
      expect(counts.filter((c) => c.lines !== 1), `labels on more than one line at ${width}px`).toEqual([]);
    }
  });

  test('E6: "แสดงทุกรอบ" adds the older round columns and "แสดง 6 รอบล่าสุด" goes back', async ({ page }) => {
    await openLeague(page);
    const toggle = page.locator('app-league-member-standings .meta button');
    await expect(toggle).toHaveText(/^\s*แสดงทุกรอบ \(\d+\)\s*$/);
    const total = Number(/\((\d+)\)/.exec((await toggle.innerText()))![1]);
    expect(total).toBeGreaterThan(6);
    await expect(page.locator('th.round-col')).toHaveCount(6);
    await toggle.click();
    await expect(page.locator('th.round-col')).toHaveCount(total);
    await expect(toggle).toHaveText(/แสดง 6 รอบล่าสุด/);
    await toggle.click();
    await expect(page.locator('th.round-col')).toHaveCount(6);
  });

  test('E6/#32: with 6 rounds or fewer the toggle button is not offered', async ({ page }) => {
    // Rounds cannot be deleted, so the short list is simulated on the response.
    await mockOverview(page, (ov) => {
      const keep = [...ov.rounds].sort((a: any, b: any) => a.roundNo - b.roundNo).slice(0, 3);
      const nos = new Set(keep.map((r: any) => r.roundNo));
      ov.rounds = keep; ov.scoreRounds = keep.map((r: any) => r.roundNo);
      ov.members.forEach((x: any) => { x.scores = x.scores.filter((s: any) => nos.has(s.roundNo)); });
    });
    await openLeague(page);
    await expect(page.locator('th.round-col')).toHaveCount(3);
    await expect(page.locator('app-league-member-standings .meta button')).toHaveCount(0);
  });
});

test.describe('member detail', () => {
  const open = async (page: Page, x: LeagueMember) => {
    await page.locator('#roster-search').fill(x.gameName);
    const button = page.getByRole('button', { name: memberLabel(x), exact: true });
    await button.click();
    return button;
  };

  test('E3/L3: on a narrow screen the detail is a dialog that traps Tab, closes on a backdrop tap and returns focus', async ({ page }) => {
    await setScores(token, roundY, [{ memberId: m[10].memberId, kind: 'SCORE', score: 300 }]);
    await page.setViewportSize({ width: 800, height: 900 });
    await openLeague(page);
    const opener = await open(page, m[10]);
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: memberLabel(m[10]) })).toBeVisible();
    await expect(dialog.locator('.round-list li').first()).toBeVisible();
    await expect(dialog.locator('.close')).toBeFocused();
    await expect(page.locator('section.detail')).toHaveCount(0);
    // A modal <dialog> makes the page behind it inert: Tab cycles inside it (or leaves to the browser UI, where activeElement is body),
    // and never reaches a control of the page behind.
    let insideAtLeastOnce = false;
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab');
      const where = await page.evaluate(() => {
        const el = document.activeElement;
        return !el || el === document.body ? 'browser' : el.closest('dialog[open]') ? 'dialog' : 'page-behind';
      });
      expect(where, `Tab press ${i + 1}`).not.toBe('page-behind');
      if (where === 'dialog') insideAtLeastOnce = true;
    }
    expect(insideAtLeastOnce).toBe(true);
    // Tap on the dim area outside the sheet (top-left corner is outside it).
    await page.mouse.click(4, 4);
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    // Escape closes too, and the opener gets focus again.
    await opener.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test('J2: crossing 1100px with the detail open keeps focus inside and Escape still works, both directions', async ({ page }) => {
    await setScores(token, roundY, [{ memberId: m[10].memberId, kind: 'SCORE', score: 300 }]);
    await page.setViewportSize({ width: 1300, height: 900 });
    await openLeague(page);
    const opener = await open(page, m[10]);
    await expect(page.locator('section.detail')).toBeVisible();
    await page.setViewportSize({ width: 900, height: 900 });
    await expect(page.locator('dialog[open]')).toBeVisible();
    await expect(page.locator('section.detail')).toHaveCount(0);
    await expect(page.locator('dialog[open] .close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(opener).toBeFocused();

    await opener.click();
    await expect(page.locator('dialog[open]')).toBeVisible();
    await page.setViewportSize({ width: 1300, height: 900 });
    await expect(page.locator('section.detail')).toBeVisible();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.locator('section.detail .close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('section.detail')).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test('E5: a slow answer for the first member never overwrites the member opened after it', async ({ page }) => {
    await clearRounds(token, [roundX, roundY]);
    await setScores(token, roundY, [{ memberId: m[10].memberId, kind: 'SCORE', score: 300 }, { memberId: m[11].memberId, kind: 'SCORE', score: 101 }]);
    await openLeague(page);
    await page.route(new RegExp(`/performance/members/${m[10].memberId}/(scores|donations)$`), async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1800));
      await route.continue();
    });
    await page.locator('#roster-search').fill('สมาชิกจำลอง 1');
    await page.getByRole('button', { name: memberLabel(m[10]), exact: true }).click();
    await page.getByRole('button', { name: memberLabel(m[11]), exact: true }).click();
    const panel = page.locator('section.detail');
    await expect(panel.getByRole('heading', { name: memberLabel(m[11]) })).toBeVisible();
    await expect(panel.locator('.round-list li').filter({ hasText: `รอบ ${roundY}` })).toContainText('101');
    await page.waitForTimeout(2600);
    await expect(panel.getByRole('heading', { name: memberLabel(m[11]) })).toBeVisible();
    await expect(panel.locator('.round-list li').filter({ hasText: `รอบ ${roundY}` })).toContainText('101');
    await expect(panel.locator('.round-list')).not.toContainText('300');
  });

  test('E5: the open detail is re-graded when the pass threshold changes and the overview reloads', async ({ page }) => {
    await clearRounds(token, [roundX, roundY]);
    await setScores(token, roundY, [{ memberId: m[10].memberId, kind: 'SCORE', score: 300 }]);
    const failures = async (threshold: number) => {
      const ov = await getOverview(token);
      const mine = ov.members.find((x) => x.memberId === m[10].memberId)!;
      return `ไม่ผ่านเกณฑ์ ${mine.scores.filter((s) => s.kind === 'SCORE' && (s.score ?? 0) < threshold).length} จาก ${ov.rounds.length} รอบ`;
    };
    try {
      await openLeague(page);
      await open(page, m[10]);
      const panel = page.locator('section.detail');
      await expect(panel.locator('.detail-sub')).toHaveText(await failures(230));
      await expect(panel.locator('.round-list li').filter({ hasText: `รอบ ${roundY}` })).toHaveClass(/\bpass\b/);
      await api('PUT', '/admin/performance/settings', token, { passThreshold: 400 });
      const reloaded = page.waitForResponse((r) => OVERVIEW_URL.test(r.url()) && r.request().method() === 'GET');
      await page.locator('app-league-member-standings .meta button').click();
      await reloaded;
      await expect(panel.locator('.detail-sub')).toHaveText(await failures(400));
      await expect(panel.locator('.round-list li').filter({ hasText: `รอบ ${roundY}` })).toHaveClass(/\bfail\b/);
    } finally {
      await api('PUT', '/admin/performance/settings', token, { passThreshold: 230 });
    }
  });

  test('K15: exactly the threshold passes in the detail list; one below fails', async ({ page }) => {
    await clearRounds(token, [roundX, roundY]);
    await setScores(token, roundX, [{ memberId: m[10].memberId, kind: 'SCORE', score: 229 }]);
    await setScores(token, roundY, [{ memberId: m[10].memberId, kind: 'SCORE', score: 230 }]);
    await openLeague(page);
    await open(page, m[10]);
    const panel = page.locator('section.detail');
    await expect(panel.locator('.round-list li').filter({ hasText: `รอบ ${roundY}` })).toHaveClass(/\bpass\b/);
    await expect(panel.locator('.round-list li').filter({ hasText: `รอบ ${roundX}` })).toHaveClass(/\bfail\b/);
  });
});

test.describe('score sheet', () => {
  test('F8: changing the round loads that round, and the stored value comes back', async ({ page }) => {
    await clearRounds(token, [roundX, roundY]);
    await setScores(token, roundX, [{ memberId: m[10].memberId, kind: 'SCORE', score: 111 }]);
    await setScores(token, roundY, [{ memberId: m[10].memberId, kind: 'SCORE', score: 300 }]);
    await openLeague(page);
    await openRecord(page);
    await pickRound(page.locator('#admin-round'), roundX);
    await expect(scoreInput(page, m[10])).toHaveValue('111');
    await pickRound(page.locator('#admin-round'), roundY);
    await expect(scoreInput(page, m[10])).toHaveValue('300');
  });

  test('F2/F4: typed scores and a typed threshold survive an overview refresh', async ({ page }) => {
    await clearRounds(token, [roundX, roundY]);
    await openLeague(page);
    await openRecord(page);
    await pickRound(page.locator('#admin-round'), roundY);
    await scoreInput(page, m[10]).fill('123');
    // The refresh button of the (hidden) overview tab is the same path "after a save" takes.
    const refresh = async () => {
      const reloaded = page.waitForResponse((r) => OVERVIEW_URL.test(r.url()) && r.request().method() === 'GET');
      await page.locator('app-league-member-standings .meta button').dispatchEvent('click');
      await reloaded;
      await page.waitForTimeout(300);
    };
    await refresh();
    await expect(scoreInput(page, m[10])).toHaveValue('123');
    await expect(saveScoresButton(page)).toHaveText(/\(1 คน\)/);
    await expect(page.locator('#admin-round')).toBeDisabled();

    await subTab(page, 'เกณฑ์ผ่าน').click();
    await page.locator('#threshold').fill('777');
    await refresh();
    await expect(page.locator('#threshold')).toHaveValue('777');
    await subTab(page, 'คะแนนรายรอบ').click();
    await expect(scoreInput(page, m[10])).toHaveValue('123');
  });

  test('F2: a refresh while a save is in flight does not cancel the save', async ({ page }) => {
    await clearRounds(token, [roundX, roundY]);
    await openLeague(page);
    await openRecord(page);
    await pickRound(page.locator('#admin-round'), roundY);
    await scoreInput(page, m[11]).fill('222');
    await page.route(SCORES_WRITE_URL, async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
    await saveScoresButton(page).click();
    const reloaded = page.waitForResponse((r) => OVERVIEW_URL.test(r.url()) && r.request().method() === 'GET');
    await page.locator('app-league-member-standings .meta button').dispatchEvent('click');
    await reloaded;
    await expect(successBox(page)).toHaveText(`บันทึกคะแนนรอบ ${roundY} แล้ว 1 คน`);
    const stored = (await getOverview(token)).members.find((x) => x.memberId === m[11].memberId)!.scores.find((s) => s.roundNo === roundY);
    expect(stored).toMatchObject({ kind: 'SCORE', score: 222 });
  });

  test('K2: a 409 on saving scores, a donation or the threshold never says "the round already exists"', async ({ page }) => {
    await clearRounds(token, [roundX, roundY]);
    await openLeague(page);
    await openRecord(page);
    await pickRound(page.locator('#admin-round'), roundY);
    const conflict = (route: import('@playwright/test').Route) => route.fulfill({
      status: 409, contentType: 'application/json', headers: CORS, body: '{"code":"CONFLICT","message":"conflict"}' });
    await page.route(/\/admin\/performance\//, (route) => route.request().method() === 'OPTIONS' ? route.continue() : conflict(route));
    await scoreInput(page, m[12]).fill('200');
    await saveScoresButton(page).click();
    await expect(errorBox(page)).toBeVisible();
    const message = (await errorBox(page).innerText()).trim();
    expect(message).not.toContain('มีรอบนี้อยู่แล้ว');
    await expect(scoreInput(page, m[12])).toHaveValue('200');
    await expect(saveScoresButton(page)).toBeEnabled();

    await subTab(page, 'เกณฑ์ผ่าน').click();
    await page.locator('#threshold').fill('231');
    await page.getByRole('button', { name: 'บันทึกเกณฑ์' }).click();
    await expect(errorBox(page)).toHaveText(message);

    await subTab(page, 'ยอดบริจาค').click();
    await page.locator('#don-member').selectOption({ label: donA.gameName });
    await page.locator('#don-total').fill('10');
    await page.getByRole('button', { name: 'บันทึกยอดสะสม' }).click();
    await expect(errorBox(page)).toHaveText(message);
  });

  test('K19: numbers with too many digits are refused without a request; 12-digit donation and 8-digit score are stored exactly', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    await pickRound(page.locator('#admin-round'), roundY);
    let writes = 0;
    page.on('request', (r) => { if (['PUT', 'POST'].includes(r.method()) && r.url().includes('/admin/performance')) writes++; });
    // The API accepts scores and thresholds only up to 10,000,000 and round numbers up to 100,000: the form must say so itself.
    for (const bad of ['12345678901234567890', '10000001', '99999999']) {
      await scoreInput(page, m[14]).fill(bad);
      await saveScoresButton(page).click();
      await expect(errorBox(page)).toContainText('กรอกคะแนนเป็นจำนวนเต็มตั้งแต่ 0 ถึง 10,000,000');
      await expect(scoreInput(page, m[14])).toHaveClass(/\bng-invalid\b/);
      await expect(scoreInput(page, m[14])).toHaveClass(/\bng-touched\b/);
    }
    await scoreInput(page, m[14]).fill('');
    await subTab(page, 'เกณฑ์ผ่าน').click();
    for (const bad of ['123456789', '10000001']) {
      await page.locator('#threshold').fill(bad);
      await page.getByRole('button', { name: 'บันทึกเกณฑ์' }).click();
      await expect(errorBox(page)).toContainText('ไม่เกิน 10,000,000');
    }
    await page.locator('#threshold').fill('230');
    await subTab(page, 'สร้างรอบใหม่').click();
    await page.locator('#new-round-no').fill('100001');
    await page.getByRole('button', { name: /^สร้างรอบ/ }).click();
    await expect(errorBox(page)).toHaveText('กรอกเลขรอบเป็นจำนวนเต็มตั้งแต่ 1 ถึง 100,000 และเลือกวันที่แข่ง');
    await subTab(page, 'เกณฑ์ผ่าน').click();
    await page.locator('#threshold').fill('230');
    await subTab(page, 'ยอดบริจาค').click();
    await page.locator('#don-member').selectOption({ label: donB.gameName });
    await page.locator('#don-total').fill('12345678901234567890');
    await page.getByRole('button', { name: 'บันทึกยอดสะสม' }).click();
    await expect(errorBox(page)).toContainText('ไม่เกิน 12 หลัก');
    expect(writes).toBe(0);

    await page.locator('#don-total').fill('999999999999');
    await page.getByRole('button', { name: 'บันทึกยอดสะสม' }).click();
    await expect(successBox(page)).toHaveText('บันทึกยอดบริจาคสะสม 999,999,999,999 แล้ว');
    const history = await api<{ latest: { total: number } }>('GET', `/performance/members/${donB.memberId}/donations`, token);
    expect(history.latest.total).toBe(999999999999);
    await subTab(page, 'คะแนนรายรอบ').click();
    await scoreInput(page, m[14]).fill('10000000');
    await saveScoresButton(page).click();
    await expect(successBox(page)).toContainText('แล้ว 1 คน');
    const stored = (await getOverview(token)).members.find((x) => x.memberId === m[14].memberId)!.scores.find((s) => s.roundNo === roundY);
    expect(stored).toMatchObject({ kind: 'SCORE', score: 10000000 });
  });

  test('K24: a long member name stays fully readable in the score form (390px)', async ({ page }) => {
    const spaced = `e2e-lg-ชื่อยาวมากสำหรับทดสอบการแสดงผล ${'คำยาว '.repeat(8)}${unique('s')}`;
    const solid = `e2e-lg-${'ก'.repeat(40)}${unique('u')}`;
    const made = [await api<{ memberId: string }>('POST', '/admin/members', token, { gameName: spaced, nickname: 'ชื่อเล่นยาว ๆ ด้วย' }),
      await api<{ memberId: string }>('POST', '/admin/members', token, { gameName: solid, nickname: null })];
    await page.setViewportSize({ width: 390, height: 900 });
    await openLeague(page);
    await openRecord(page);
    await pickRound(page.locator('#admin-round'), roundY);
    for (const member of made) {
      const row = page.locator('.score-rows li').filter({ has: page.locator(`#score-${member.memberId}`) });
      await row.scrollIntoViewIfNeeded();
      const box = await row.evaluate((li) => {
        const who = li.querySelector('.who') as HTMLElement;
        const style = getComputedStyle(who);
        const liRect = li.getBoundingClientRect(); const whoRect = who.getBoundingClientRect();
        return { clipped: who.scrollWidth > who.clientWidth + 1, ellipsis: style.textOverflow === 'ellipsis' && style.whiteSpace === 'nowrap',
          outside: whoRect.right > liRect.right + 1 || whoRect.left < liRect.left - 1, overflowY: who.scrollHeight > who.clientHeight + 1 };
      });
      expect(box, 'name is cut off or leaves its row').toEqual({ clipped: false, ellipsis: false, outside: false, overflowY: false });
    }
    await expectNoPageOverflow(page);
  });
});

test.describe('donations', () => {
  test('K18: history is newest date first, the latest total agrees everywhere, and a back-dated lower total is not "latest"', async ({ page }) => {
    const post = (total: number, recordedOn: string) => api('POST', `/admin/performance/members/${donA.memberId}/donations`, token, { total, recordedOn });
    await post(1000, '2026-09-10');
    await post(1500, '2026-09-20');
    await post(1600, '2026-09-20');
    await post(800, '2026-09-01');
    const history = await api<{ latest: { total: number; recordedOn: string }; updates: { total: number; recordedOn: string }[] }>(
      'GET', `/performance/members/${donA.memberId}/donations`, token);
    const ov = await getOverview(token);
    const shown = ov.members.find((x) => x.memberId === donA.memberId)!.donation!;
    await openLeague(page);
    await page.locator('#roster-search').fill(donA.gameName);
    const row = page.locator('table tbody tr').filter({ has: page.getByRole('button', { name: donA.gameName, exact: true }) });
    await expect(row.locator('td.don-col')).toHaveText(shown.total.toLocaleString('en-US'));
    await row.getByRole('button', { name: donA.gameName, exact: true }).click();
    const panel = page.locator('section.detail');
    await expect(panel.locator('.don-latest strong')).toHaveText(shown.total.toLocaleString('en-US'));
    const dates = await panel.locator('.donation-list li span').allInnerTexts();
    const expectedDates = [...history.updates].map((u) => u.recordedOn).sort().reverse().map((d) => thaiDate(d));
    expect(dates).toEqual(expectedDates);
    // The input form compares against the same total the table shows.
    await openRecord(page);
    await subTab(page, 'ยอดบริจาค').click();
    await page.locator('#don-member').selectOption({ label: donA.gameName });
    await expect(page.getByText(`ยอดสะสมล่าสุดตอนนี้ ${shown.total.toLocaleString('en-US')}`)).toBeVisible();
    expect(history.latest.total).toBe(shown.total);
  });

  test('K26: the default date of the donation form follows midnight, a hand-picked date does not', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    // Fixed fake clock (timers keep running); Bangkok is UTC+7.
    await page.clock.setFixedTime(new Date('2030-03-01T16:30:00Z'));
    await subTab(page, 'ยอดบริจาค').click();
    await expect(page.locator('#don-date')).toHaveValue('2030-03-01');
    await subTab(page, 'เกณฑ์ผ่าน').click();
    await page.clock.setFixedTime(new Date('2030-03-01T17:30:00Z'));
    await subTab(page, 'ยอดบริจาค').click();
    await expect(page.locator('#don-date')).toHaveValue('2030-03-02');
    await page.locator('#don-date').fill('2030-02-15');
    await subTab(page, 'เกณฑ์ผ่าน').click();
    await page.clock.setFixedTime(new Date('2030-03-02T17:30:00Z'));
    await subTab(page, 'ยอดบริจาค').click();
    await expect(page.locator('#don-date')).toHaveValue('2030-02-15');
  });
});

test.describe('layout', () => {
  test('K10: date inputs follow the theme (light: light, dark: dark) on the round and donation forms', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    await subTab(page, 'สร้างรอบใหม่').click();
    const scheme = (selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).colorScheme);
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
      expect(await scheme('#new-round-date'), `new round date, ${theme}`).toBe(theme);
      expect(await scheme('#edit-round-date'), `edit round date, ${theme}`).toBe(theme);
    }
    await subTab(page, 'ยอดบริจาค').click();
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
      expect(await scheme('#don-date'), `donation date, ${theme}`).toBe(theme);
    }
  });

  test('K11: sorting by donation at 390px shows the donation total under every name, in descending order', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await openLeague(page);
    await page.locator('#roster-sort').selectOption('donation');
    const rows = page.locator('table tbody tr');
    await expect(rows.first()).toBeVisible();
    const count = await rows.count();
    await expect(page.locator('.don-mobile:visible')).toHaveCount(count);
    const values = (await page.locator('.don-mobile').allInnerTexts()).map(num);
    expect(values).toEqual([...values].sort((a, b) => b - a));
    await expect(page.locator('td.don-col:visible')).toHaveCount(0);
    await expectNoPageOverflow(page);
  });

  test('K21: 8-digit scores fit at 320px (table, detail sheet and member strip)', async ({ page }) => {
    await clearRounds(token, [roundX, roundY]);
    await setScores(token, roundY, [{ memberId: m[14].memberId, kind: 'SCORE', score: 10000000 }, { memberId: m[15].memberId, kind: 'SCORE', score: 8888888 }]);
    await page.setViewportSize({ width: 320, height: 800 });
    await openLeague(page);
    await expectNoPageOverflow(page);
    const row = await overviewRow(page, m[14]);
    await expect(row.locator('.latest-col strong')).toHaveText('10,000,000');
    const clipped = (root: import('@playwright/test').Locator, selector: string) => root.locator(selector).evaluateAll(
      (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className + ':' + (e.textContent ?? '').trim().slice(0, 20)));
    expect(await clipped(row, '.round-chips li, .round-chips span, .latest-col strong, .latest-col')).toEqual([]);
    await row.getByRole('button', { name: memberLabel(m[14]), exact: true }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.locator('.round-list li').filter({ hasText: `รอบ ${roundY}` })).toContainText('10,000,000');
    expect(await clipped(dialog, '.round-list li, .round-list .rv, .detail-body')).toEqual([]);
    await page.keyboard.press('Escape');

    await page.goto('/inventory/member');
    await page.locator('#member-select').selectOption({ label: memberLabel(m[14]) });
    const head = page.locator('.perf-head');
    await expect(head).toBeVisible();
    if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
    await expect(page.locator('.recent-chips li').filter({ hasText: `รอบ ${roundY}` })).toContainText('10,000,000');
    expect(await clipped(page.locator('.perf'), '.recent-chips li, .bars, .stat-box, .stat-box strong, .perf-main')).toEqual([]);
    await expectNoPageOverflow(page);
  });
});

test.describe('member strip', () => {
  const stripFor = async (page: Page, x: LeagueMember) => {
    await page.locator('#member-select').selectOption({ label: memberLabel(x) });
    const head = page.locator('.perf-head');
    await expect(head).toBeVisible();
    await expect(head).toContainText(`รอบ ${roundY}`);
    if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
    await expect(page.locator('.perf-body')).toBeVisible();
  };
  /** The delta the strip should print, computed from the API data with the rule "against the newest earlier round that has a number". */
  const expectedDelta = (ov: LeagueOverview, x: LeagueMember): string | null => {
    const rounds = [...ov.rounds].sort((a, b) => a.roundNo - b.roundNo);
    const byRound = new Map(x.scores.map((s) => [s.roundNo, s]));
    const recorded = rounds.filter((r) => byRound.has(r.roundNo));
    const latest = recorded[recorded.length - 1];
    const entry = latest && byRound.get(latest.roundNo)!;
    if (!entry || entry.kind !== 'SCORE') return null;
    const earlier = rounds.filter((r) => r.roundNo < latest.roundNo && byRound.get(r.roundNo)?.kind === 'SCORE');
    const previous = earlier[earlier.length - 1];
    if (!previous) return null;
    const delta = entry.score! - byRound.get(previous.roundNo)!.score!;
    const adjacent = rounds[rounds.indexOf(latest) - 1]?.roundNo === previous.roundNo;
    const against = adjacent ? 'รอบก่อน' : `รอบ ${previous.roundNo}`;
    return delta === 0 ? `เท่าเดิมกับ${against}` : `${delta > 0 ? '+' : ''}${delta.toLocaleString('en-US')} จาก${against}`;
  };

  test('K15/K22: the strip passes the threshold exactly, skips no-score rounds for "+N", and +0 is not green', async ({ page }) => {
    await clearRounds(token, [roundX, roundY]);
    await setScores(token, roundX, [
      { memberId: m[11].memberId, kind: 'SCORE', score: 150 }, { memberId: m[12].memberId, kind: 'SCORE', score: 200 }, { memberId: m[13].memberId, kind: 'NO_SCORE' }]);
    await setScores(token, roundY, [
      { memberId: m[10].memberId, kind: 'SCORE', score: 230 }, { memberId: m[11].memberId, kind: 'SCORE', score: 150 },
      { memberId: m[12].memberId, kind: 'NO_SCORE' }, { memberId: m[13].memberId, kind: 'SCORE', score: 300 }]);
    const ov = await getOverview(token);
    await login(page, ADMIN.user, ADMIN.pass);
    await page.goto('/inventory/member');
    await expect(page.locator('#member-select')).toBeEnabled({ timeout: 20_000 });

    await stripFor(page, m[10]);
    await expect(page.locator('.perf-head .tag')).toHaveText('ผ่านเกณฑ์ 230');

    await stripFor(page, m[11]);
    const stat = page.locator('.stat-box').first();
    await expect(stat.locator('.delta')).toHaveText(expectedDelta(ov, ov.members.find((x) => x.memberId === m[11].memberId)!)!);
    await expect(stat.locator('.delta')).toContainText('เท่าเดิม');
    await expect(stat.locator('.delta')).not.toHaveClass(/\bup\b/);

    await stripFor(page, m[12]);
    await expect(page.locator('.perf-head .tag')).toHaveText('ไม่มีคะแนน');
    await expect(page.locator('.stat-box').first().locator('.delta')).toHaveCount(0);

    await stripFor(page, m[13]);
    const wanted = expectedDelta(ov, ov.members.find((x) => x.memberId === m[13].memberId)!);
    if (wanted === null) await expect(page.locator('.stat-box').first().locator('.delta')).toHaveCount(0);
    else {
      await expect(page.locator('.stat-box').first().locator('.delta')).toHaveText(wanted);
      const delta = page.locator('.stat-box').first().locator('.delta');
      if (wanted.startsWith('+')) await expect(delta).toHaveClass(/\bup\b/); else await expect(delta).not.toHaveClass(/\bup\b/);
    }
  });

  test('I13: when the performance API is down the strip says so, keeps the page usable, and retry recovers', async ({ page }) => {
    await page.route(/\/api\/v1\/performance\/rounds$/, (route) => route.fulfill({
      status: 500, contentType: 'application/json', headers: CORS, body: '{"code":"INTERNAL","message":"boom"}' }));
    await login(page, MEMBER.user, MEMBER.pass);
    await page.goto('/inventory/member');
    const error = page.locator('.perf-error');
    await expect(error).toContainText('โหลดผลงานกิลด์ไม่สำเร็จ ข้อมูลเมล็ดพันธุ์ยังใช้งานได้ตามปกติ');
    await expect(page.locator('#seed-search')).toBeVisible();
    await page.unroute(/\/api\/v1\/performance\/rounds$/);
    await error.getByRole('button', { name: 'ลองโหลดใหม่' }).click();
    await expect(error).toHaveCount(0);
    await expect(page.locator('.perf-head')).toBeVisible();
  });

  test('K23: a 404 from the member results is an empty state, not an error', async ({ page }) => {
    await page.route(/\/api\/v1\/performance\/members\/[^/]+\/scores$/, (route) => route.fulfill({
      status: 404, contentType: 'application/json', headers: CORS, body: '{"code":"NOT_FOUND","message":"nope"}' }));
    await login(page, MEMBER.user, MEMBER.pass);
    await page.goto('/inventory/member');
    await expect(page.locator('.perf-empty')).toContainText('ยังไม่พบผลงานของ');
    await expect(page.locator('.perf-error')).toHaveCount(0);
  });
});

test.describe('overview states that real data cannot reach', () => {
  const adminOnLeague = async (page: Page) => {
    await login(page, ADMIN.user, ADMIN.pass);
  };

  test('I13/K4: when the overview cannot load the table and the record tab show an error with a retry that recovers', async ({ page }) => {
    await adminOnLeague(page);
    await failOverview(page);
    await page.goto('/inventory/league');
    const tableError = page.locator('#league-panel-overview [role=alert]');
    await expect(tableError).toBeVisible();
    await expect(tableError.getByRole('button', { name: 'ลองโหลดใหม่' })).toBeVisible();
    await page.getByRole('tab', { name: 'บันทึกคะแนน', exact: true }).click();
    const recordError = page.locator('#league-panel-record [role=alert]');
    await expect(recordError).toBeVisible();
    await expect(page.getByText('กำลังรอข้อมูลรอบแข่ง')).toHaveCount(0);
    await page.unroute(OVERVIEW_URL);
    await recordError.getByRole('button', { name: 'ลองโหลดใหม่' }).click();
    await expect(page.locator('section.admin')).toBeVisible();
    await expect(page.locator('.score-rows li').first()).toBeVisible();
    await page.getByRole('tab', { name: 'ภาพรวมคะแนน', exact: true }).click();
    await expect(page.locator('table tbody tr').first()).toBeVisible();
  });

  test('I14/I15: with no rounds the table says so and the record tab offers "สร้างรอบใหม่" which focuses the round number', async ({ page }) => {
    await adminOnLeague(page);
    await mockOverview(page, (ov) => { ov.rounds = []; ov.scoreRounds = []; ov.members.forEach((x: any) => { x.scores = []; }); });
    await page.goto('/inventory/league');
    await expect(page.getByText('ยังไม่มีรอบแข่ง เมื่อผู้ดูแลสร้างรอบแรก คะแนนจะแสดงที่นี่')).toBeVisible();
    await page.getByRole('tab', { name: 'บันทึกคะแนน', exact: true }).click();
    await expect(page.getByText('ยังไม่มีรอบแข่ง สร้างรอบแรกก่อน')).toBeVisible();
    await page.locator('section.admin').getByRole('button', { name: 'สร้างรอบใหม่', exact: true }).click();
    await expect(subTab(page, 'สร้างรอบใหม่')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#new-round-no')).toBeFocused();
    await expect(page.locator('#new-round-no')).toHaveValue('1');
  });

  test('K17: rounds exist but nothing is recorded: labels, the "รอบันทึก" filter and the pending note', async ({ page }) => {
    await adminOnLeague(page);
    let newest = 0;
    await mockOverview(page, (ov) => {
      ov.members.forEach((x: any) => { x.scores = []; });
      newest = Math.max(...ov.rounds.map((r: any) => r.roundNo));
    });
    await page.goto('/inventory/league');
    await expect(page.locator('td.latest-col small').first()).toHaveText('ยังไม่มีคะแนน');
    await expect(page.locator('.pending-note')).toContainText(`รอบ ${newest} (`);
    const rows = await page.locator('table tbody tr').count();
    await page.getByRole('group', { name: 'ตัวกรอง' }).getByRole('button', { name: 'รอบันทึก', exact: true }).click();
    await expect(page.locator('table tbody tr')).toHaveCount(rows);
    await page.getByRole('group', { name: 'ตัวกรอง' }).getByRole('button', { name: 'ไม่ผ่านเกณฑ์', exact: true }).click();
    await expect(page.getByText('ไม่พบสมาชิกที่ตรงกับคำค้นหาหรือตัวกรอง')).toBeVisible();
  });

  test('K20: rounds sent out of order with a backwards date are still shown oldest first, newest first in the select, next number from the max', async ({ page }) => {
    await adminOnLeague(page);
    let newest = { roundNo: 0, date: '' };
    await mockOverview(page, (ov) => {
      const sorted = [...ov.rounds].sort((a: any, b: any) => a.roundNo - b.roundNo);
      const last = sorted[sorted.length - 1]; const before = sorted[sorted.length - 2];
      const lastDate = last.date; last.date = before.date; before.date = lastDate; // the newest round now has the older date
      newest = { roundNo: last.roundNo, date: last.date };
      ov.rounds = [...sorted].reverse();
      ov.scoreRounds = [...ov.scoreRounds].reverse();
      ov.members.forEach((x: any) => { x.scores = [...x.scores].reverse(); });
    });
    await page.goto('/inventory/league');
    await expect(page.locator('table tbody tr').first()).toBeVisible();
    const heads = (await page.locator('th.round-col').allInnerTexts()).map((t) => Number(/รอบ (\d+)/.exec(t)![1]));
    expect(heads).toEqual([...heads].sort((a, b) => a - b));
    await openRecord(page);
    await expect(page.locator('#admin-round option').first()).toContainText(`รอบ ${newest.roundNo} ·`);
    await subTab(page, 'สร้างรอบใหม่').click();
    await expect(page.locator('#new-round-no')).toHaveValue(String(newest.roundNo + 1));
    const [y, mo, d] = newest.date.split('-').map(Number);
    const plus7 = new Date(Date.UTC(y, mo - 1, d + 7)).toISOString().slice(0, 10);
    await expect(page.locator('#new-round-date')).toHaveValue(plus7);
  });

  test('K14: after creating a round, if the overview cannot reload the sheet shows an error with retry (no endless spinner)', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    await subTab(page, 'สร้างรอบใหม่').click();
    const no = Number(await page.locator('#new-round-no').inputValue());
    await failOverview(page);
    await page.getByRole('button', { name: new RegExp(`^สร้างรอบ ${no}$`) }).click();
    await expect(successBox(page)).toContainText(`สร้างรอบ ${no}`);
    const rowsError = page.locator('section.admin [role=alert]').filter({ hasText: `โหลดคะแนนรอบ ${no} ไม่สำเร็จ` });
    await expect(rowsError).toBeVisible();
    await expect(page.locator('section.admin .loading-line')).toHaveCount(0);
    await page.unroute(OVERVIEW_URL);
    await rowsError.getByRole('button', { name: 'ลองโหลดใหม่' }).click();
    await expect(page.locator('.score-rows li').first()).toBeVisible();
    await expect(page.getByText(/กรอกแล้ว 0 \//)).toBeVisible();
    await expect(page.locator('#admin-round option:checked')).toHaveText(new RegExp(`^รอบ ${no} ·`));
  });
});

test.describe('K27 more than 200 members', () => {
  test.setTimeout(170_000);
  let roundZ = 0;
  test.beforeAll(async () => {
    await ensureMembers(token, 206);
    roundZ = await createFreeRound(token, '2027-03-07');
  });
  test.afterAll(async () => { await clearRounds(token, [roundZ]); });

  test('all rows are saved in batches of 200; if the second batch fails the message says how many were saved and a retry sends the rest', async ({ page }) => {
    await openLeague(page);
    await openRecord(page);
    await pickRound(page.locator('#admin-round'), roundZ);
    const rows = page.locator('.score-rows li');
    await expect.poll(() => rows.count(), { timeout: 30_000 }).toBeGreaterThan(200);
    const n = await rows.count();
    const fillAll = (value: string) => page.evaluate((v) => {
      document.querySelectorAll<HTMLInputElement>('.score-rows input').forEach((input) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); });
    }, value);
    const sizes: number[] = [];
    page.on('request', (r) => { if (r.method() === 'PUT' && SCORES_WRITE_URL.test(r.url())) sizes.push(r.postDataJSON().entries.length); });
    const withScore = async (score: number) => (await getOverview(token)).members.filter((x) => x.scores.some((s) => s.roundNo === roundZ && s.score === score)).length;

    await fillAll('250');
    await expect(saveScoresButton(page)).toHaveText(new RegExp(`\\(${n} คน\\)`));
    await saveScoresButton(page).click();
    await expect(successBox(page)).toHaveText(`บันทึกคะแนนรอบ ${roundZ} แล้ว ${n} คน`);
    expect(sizes).toEqual([200, n - 200]);
    expect(await withScore(250)).toBeGreaterThanOrEqual(n);

    // Second batch fails (a real 5xx cannot be produced on demand).
    sizes.length = 0;
    let puts = 0;
    await page.route(SCORES_WRITE_URL, (route) => {
      if (route.request().method() !== 'PUT') return route.continue();
      puts++;
      return puts === 1 ? route.continue() : route.fulfill({ status: 500, contentType: 'application/json', headers: CORS, body: '{"code":"INTERNAL","message":"boom"}' });
    });
    await fillAll('260');
    await expect(saveScoresButton(page)).toHaveText(new RegExp(`\\(${n} คน\\)`));
    await saveScoresButton(page).click();
    await expect(errorBox(page)).toContainText(`บันทึกคะแนนรอบ ${roundZ} แล้ว 200 คน แต่อีก ${n - 200} คนยังไม่ได้บันทึก`);
    await expect(saveScoresButton(page)).toHaveText(new RegExp(`\\(${n - 200} คน\\)`));
    expect(await withScore(260)).toBe(200);
    await page.unroute(SCORES_WRITE_URL);
    await saveScoresButton(page).click();
    await expect(successBox(page)).toHaveText(`บันทึกคะแนนรอบ ${roundZ} แล้ว ${n - 200} คน`);
    expect(await withScore(260)).toBeGreaterThanOrEqual(n);
  });
});
