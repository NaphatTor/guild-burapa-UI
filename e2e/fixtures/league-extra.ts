import { Page } from '@playwright/test';
import { api, unique } from './api';
import { getOverview, LeagueMember, LeagueOverview } from './league-helpers';

/** GET /performance and GET /performance?recentRounds=N (not /performance/rounds, not the admin endpoints). */
export const OVERVIEW_URL = /\/api\/v1\/performance(\?.*)?$/;
export const SCORES_WRITE_URL = /\/admin\/performance\/rounds\/\d+\/scores$/;

type ScoreEntry = { memberId: string; kind: 'SCORE' | 'NO_SCORE' | 'ABSENT' | 'CLEAR'; score?: number };

/** Writes score entries straight through the API (setup only). */
export const setScores = (token: string, roundNo: number, entries: ScoreEntry[]) =>
  api('PUT', `/admin/performance/rounds/${roundNo}/scores`, token, { entries });

/** Makes every overview request fail with a real-looking 500 (a state the real API cannot be put in on demand). */
export async function failOverview(page: Page): Promise<void> {
  await page.route(OVERVIEW_URL, (route) => route.request().method() === 'GET'
    ? route.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"code":"INTERNAL","message":"boom"}' })
    : route.continue());
}

/** Lets the real overview answer, then changes the JSON before the page sees it (for states the data cannot be put in). */
export async function mockOverview(page: Page, mutate: (overview: any) => void): Promise<void> {
  await page.route(OVERVIEW_URL, async (route) => {
    if (route.request().method() !== 'GET') { await route.continue(); return; }
    const response = await route.fetch();
    const overview = await response.json();
    mutate(overview);
    const headers = { ...response.headers() };
    for (const name of ['content-length', 'content-encoding', 'transfer-encoding']) delete headers[name];
    await route.fulfill({ status: response.status(), headers, body: JSON.stringify(overview) });
  });
}

/** Creates members until the guild has at least `target` active members; returns the count afterwards. */
export async function ensureMembers(token: string, target: number): Promise<number> {
  let count = (await getOverview(token)).members.length;
  while (count < target) {
    const batch = Math.min(10, target - count);
    await Promise.all(Array.from({ length: batch }, () =>
      api('POST', '/admin/members', token, { gameName: unique('e2e-lg-bulk'), nickname: null })));
    count += batch;
  }
  return (await getOverview(token)).members.length;
}

/** Newest round number that has at least one stored entry (what the table calls "latest"). */
export const latestRecordedRound = (ov: LeagueOverview) =>
  Math.max(0, ...ov.members.flatMap((m: LeagueMember) => m.scores.map((s) => s.roundNo)));
