import { expect, Locator, Page } from '@playwright/test';
import { ADMIN } from './env';
import { api } from './api';
import { login } from './login';

export interface LeagueMember {
  memberId: string; gameName: string; nickname: string | null;
  scores: { roundNo: number; kind: 'SCORE' | 'NO_SCORE' | 'ABSENT'; score: number | null }[];
  donation: { total: number; recordedOn: string } | null;
}
export interface LeagueOverview {
  passThreshold: number; rounds: { roundNo: number; date: string }[]; scoreRounds: number[]; members: LeagueMember[];
}

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
/** Same format as the app: "2026-12-06" -> "6 ธ.ค. 69". */
export function thaiDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${THAI_MONTHS[m - 1]} ${String(y + 543).slice(-2)}`;
}

/** Full overview (all rounds) straight from the API. */
export const getOverview = (token: string) => api<LeagueOverview>('GET', '/performance?recentRounds=1000', token);

/** Name shown by the app for a member: game name plus nickname in parentheses. */
export const memberLabel = (m: LeagueMember) => (m.nickname ? `${m.gameName} (${m.nickname})` : m.gameName);

export function findMember(ov: LeagueOverview, gameName: string): LeagueMember {
  const m = ov.members.find((x) => x.gameName === gameName);
  if (!m) throw new Error(`seed member missing: ${gameName}`);
  return m;
}

/** Creates a round with the first free number above the current maximum (retries on a 409 from a parallel spec). */
export async function createFreeRound(token: string, date: string): Promise<number> {
  const ov = await getOverview(token);
  let no = Math.max(0, ...ov.rounds.map((r) => r.roundNo)) + 1;
  for (let i = 0; i < 20; i++, no++) {
    try { await api('POST', '/admin/performance/rounds', token, { roundNo: no, date }); return no; }
    catch (e) {
      console.debug('E2E league round creation failed', e instanceof Error ? e.name : typeof e);
      if (!String(e).includes('409')) throw e;
    }
  }
  throw new Error('no free round number');
}

/** Resets every member's entry of the given rounds back to "not recorded". */
export async function clearRounds(token: string, roundNos: number[]): Promise<void> {
  const ov = await getOverview(token);
  for (const no of roundNos) {
    // Only members with an entry in this round, in chunks: the API accepts at most 200 entries per request.
    const ids = ov.members.filter((m) => m.scores.some((s) => s.roundNo === no)).map((m) => m.memberId);
    for (let i = 0; i < ids.length; i += 200)
      await api('PUT', `/admin/performance/rounds/${no}/scores`, token, { entries: ids.slice(i, i + 200).map((memberId) => ({ memberId, kind: 'CLEAR' })) });
  }
}

/** Signs in as ADMIN and opens the league page (overview tab). */
export async function openLeague(page: Page): Promise<void> {
  await login(page, ADMIN.user, ADMIN.pass);
  await page.goto('/inventory/league');
  await expect(page.getByRole('heading', { name: 'คะแนนลีกกิลด์', level: 1 })).toBeVisible();
  await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 20_000 });
}

/** Switches to the "บันทึกคะแนน" main tab and waits for the score sheet. */
export async function openRecord(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'บันทึกคะแนน', exact: true }).click();
  await expect(page.locator('section.admin')).toBeVisible({ timeout: 20_000 });
}

export const subTab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });

/** Picks a round in a select whose options read "รอบ N · date". */
export async function pickRound(select: Locator, roundNo: number): Promise<void> {
  const value = await select.locator('option').filter({ hasText: new RegExp(`^รอบ ${roundNo} ·`) }).getAttribute('value');
  if (value === null) throw new Error(`round ${roundNo} not in select`);
  await select.selectOption(value);
}

/** One row of the score sheet. */
export const scoreRow = (page: Page, m: LeagueMember) => page.locator('.score-rows li').filter({ has: page.locator(`#score-${m.memberId}`) });
export const scoreInput = (page: Page, m: LeagueMember) => page.locator(`#score-${m.memberId}`);
export const kindButton = (page: Page, m: LeagueMember, text: string) => scoreRow(page, m).getByRole('button', { name: text, exact: true });
export const saveScoresButton = (page: Page) => page.getByRole('button', { name: /^บันทึกคะแนนรอบ \d+/ });
export const successBox = (page: Page) => page.locator('section.admin .success');
export const errorBox = (page: Page) => page.locator('section.admin > .error');

/** Overview table row of a member, found through the search box. */
export async function overviewRow(page: Page, m: LeagueMember): Promise<Locator> {
  await page.locator('#roster-search').fill(m.gameName);
  const row = page.locator('table tbody tr').filter({ has: page.getByRole('button', { name: m.gameName }) });
  await expect(row).toHaveCount(1);
  return row;
}
