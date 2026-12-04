import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cellFor, cellsFor, lastCells, latestRecorded, latestRecordedRound, previousNumber, thaiDate, todayIso
} from '../src/app/shared/performance/league-score-and-donation-display';
import type { CompetitionRound, MemberPerformance } from '../src/app/core/api/api.models';

const rounds: CompetitionRound[] = Array.from({ length: 8 }, (_, index) => ({ roundNo: index + 1, date: `2026-11-0${index + 1}` }));

test('the five display states never collapse into each other', () => {
  const round = rounds[0];
  assert.equal(cellFor(round, { roundNo: 1, kind: 'SCORE', score: 230 }, 230).state, 'pass');
  assert.equal(cellFor(round, { roundNo: 1, kind: 'SCORE', score: 229 }, 230).state, 'fail');
  const zero = cellFor(round, { roundNo: 1, kind: 'SCORE', score: 0 }, 230);
  assert.equal(zero.state, 'fail'); assert.equal(zero.score, 0);
  assert.equal(cellFor(round, { roundNo: 1, kind: 'NO_SCORE', score: null }, 230).state, 'noScore');
  assert.equal(cellFor(round, { roundNo: 1, kind: 'ABSENT', score: null }, 230).state, 'absent');
  assert.equal(cellFor(round, undefined, 230).state, 'pending');
});

test('any number of rounds: six newest by default, latest skips pending rounds', () => {
  const cells = cellsFor([...rounds].reverse(), [
    { roundNo: 3, kind: 'SCORE', score: 500 }, { roundNo: 6, kind: 'SCORE', score: 700 }, { roundNo: 7, kind: 'NO_SCORE', score: null }
  ], 230);
  assert.deepEqual(cells.map((cell) => cell.roundNo), [1, 2, 3, 4, 5, 6, 7, 8], 'sorted oldest first');
  assert.deepEqual(lastCells(cells, 6).map((cell) => cell.roundNo), [3, 4, 5, 6, 7, 8]);
  assert.equal(latestRecorded(cells)?.roundNo, 7, 'round 8 exists but is not recorded');
  assert.equal(previousNumber(cells, 7), 700);
  assert.equal(latestRecorded(cellsFor(rounds, [], 230)), null);
});

test('guild latest round is the newest one with any entry', () => {
  const members: MemberPerformance[] = [
    { memberId: 'a', gameName: 'A', nickname: null, donation: null, scores: [{ roundNo: 6, kind: 'SCORE', score: 1 }] },
    { memberId: 'b', gameName: 'B', nickname: null, donation: null, scores: [{ roundNo: 4, kind: 'ABSENT', score: null }] }
  ];
  assert.equal(latestRecordedRound(rounds, members)?.roundNo, 6);
  assert.equal(latestRecordedRound(rounds, []), null);
});

test('Thai dates and local today', () => {
  assert.equal(thaiDate('2026-10-25'), '25 ต.ค. 69');
  assert.equal(thaiDate('2026-11-01', false), '1 พ.ย.');
  assert.equal(thaiDate('not a date'), 'not a date');
  assert.equal(todayIso(new Date(2026, 9, 29, 23, 30)), '2026-10-29');
});

import { matchByGameName, parsePastedScores } from '../src/app/shared/performance/pasted-league-score-parser';

const MAX = 10_000_000;
const pick = (text: string) => parsePastedScores(text, MAX).map(({ lineNo, name, score, issue }) => ({ lineNo, name, score, issue }));

test('paste: tab, comma and Markdown table lines with spaces in names, 0 and grouped digits', () => {
  const text = [
    'มะลิ ขาว\t512',
    'Rose Queen,1,208',
    '',
    '| อันดับ | ชื่อ | คะแนน |',
    '|---|:---|---:|',
    '| 6 | ดาวเรือง ทอง | 0 |',
    '| 7 |  Lotus  | 1,021 |'
  ].join('\r\n');
  assert.deepEqual(pick(text), [
    { lineNo: 1, name: 'มะลิ ขาว', score: 512, issue: null },
    { lineNo: 2, name: 'Rose Queen', score: 1208, issue: null },
    { lineNo: 6, name: 'ดาวเรือง ทอง', score: 0, issue: null },
    { lineNo: 7, name: 'Lotus', score: 1021, issue: null }
  ]);
});

test('paste: sheet copies with rank column, header row and trailing empty cells', () => {
  assert.deepEqual(pick('อันดับ\tชื่อ\tคะแนน\n6\tA B\t300\n7\tC\t\n'), [
    { lineNo: 2, name: 'A B', score: 300, issue: null },
    { lineNo: 3, name: 'C', score: null, issue: 'missingScore' }
  ]);
  assert.deepEqual(pick('6\tA\t300\t\t'), [{ lineNo: 1, name: 'A', score: 300, issue: null }]);
  assert.deepEqual(pick('ชื่อ,คะแนน\n6,Ann,1,500'), [{ lineNo: 2, name: 'Ann', score: 1500, issue: null }]);
});

test('paste: empty score is "no data", bad scores and unreadable lines are reported, never guessed', () => {
  assert.deepEqual(pick('A,\nB\t-\nC,12.5\nD,-3\nE,abc\nF,10000001\nG 500\n,40'), [
    { lineNo: 1, name: 'A', score: null, issue: 'missingScore' },
    { lineNo: 2, name: 'B', score: null, issue: 'missingScore' },
    { lineNo: 3, name: 'C', score: null, issue: 'badScore' },
    { lineNo: 4, name: 'D', score: null, issue: 'badScore' },
    { lineNo: 5, name: 'E', score: null, issue: 'badScore' },
    { lineNo: 6, name: 'F', score: null, issue: 'badScore' },
    { lineNo: 7, name: 'G 500', score: null, issue: 'format' },
    { lineNo: 8, name: '', score: null, issue: 'missingName' }
  ]);
});

test('paste: match by trimmed in-game name only, exact otherwise; several matches are returned for the admin', () => {
  const members = [{ gameName: 'Rose Queen' }, { gameName: ' Twin ' }, { gameName: 'Twin' }, { gameName: 'rose queen' }];
  assert.deepEqual(matchByGameName('  Rose Queen ', members), [members[0]]);
  assert.equal(matchByGameName('Twin', members).length, 2);
  assert.deepEqual(matchByGameName('RoseQueen', members), []);
  assert.deepEqual(matchByGameName('', members), []);
});

import {
  leagueSummaryText, noRankReason, rankLine, scoreValueText, topThree, hasAnyResult
} from '../src/app/shared/performance/league-standings-and-history-formatters';
import type { RoundStandings, StandingEntry } from '../src/app/core/api/api.models';

/** แถวอันดับสำหรับทดสอบ */
const standing = (memberId: string, rank: number | null, score: number | null, extra: Partial<StandingEntry> = {}): StandingEntry => ({
  memberId, gameName: memberId.toUpperCase(), nickname: null, kind: score === null ? null : 'SCORE', score, rank,
  previousKind: null, previousScore: null, previousRank: null, rankChange: null, scoreChange: null, ...extra
});
const standings = (overrides: Partial<RoundStandings> = {}): RoundStandings => ({
  roundNo: 8, date: '2026-11-08', previousRoundNo: 7, previousDate: '2026-11-01', complete: true, previousComplete: true,
  passThreshold: 230, activeMembers: 5, recorded: 5, notRecorded: 0, passed: 3, noScore: 1, absent: 0,
  entries: [standing('a', 1, 900), standing('b', 1, 900), standing('c', 3, 0), standing('d', 4, 0),
    standing('e', null, null, { kind: 'NO_SCORE' })],
  ...overrides
});

test('summary: round, date, Top 3 with shared ranks (1, 1, 3), pass count and unrecorded count', () => {
  const text = leagueSummaryText(standings());
  assert.match(text, /รอบ 8 · แข่ง 8 พ\.ย\. 69/u);
  assert.doesNotMatch(text, /ผลชั่วคราว/u);
  assert.match(text, /1\. A — 900/u); assert.match(text, /1\. B — 900/u); assert.match(text, /3\. C — 0 คะแนน/u);
  assert.doesNotMatch(text, /D —/u, 'rank 4 is not in the Top 3');
  assert.match(text, /ผ่านเกณฑ์ 230: 3 จาก 5 คน/u);
  assert.match(text, /ยังไม่ได้บันทึกผล: 0 คน/u);
  assert.deepEqual(topThree(standings()).map((entry) => entry.memberId), ['a', 'b', 'c']);
});

test('summary: an incomplete round says "ผลชั่วคราว"; a round with no result cannot be copied', () => {
  const partial = standings({ complete: false, recorded: 3, notRecorded: 2 });
  assert.match(leagueSummaryText(partial), /ผลชั่วคราว/u);
  assert.match(leagueSummaryText(partial), /ยังไม่ได้บันทึกผล: 2 คน/u);
  assert.equal(hasAnyResult(partial), true);
  assert.equal(hasAnyResult(standings({ complete: false, recorded: 0, notRecorded: 5, entries: [] })), false);
  assert.equal(hasAnyResult(null), false);
});

test('rank line: movement only when the API compared both rounds; 0, no score, absent and unrecorded stay distinct', () => {
  assert.equal(rankLine(standing('a', 4, 500, { rankChange: 3, scoreChange: 120 })), 'อันดับ 4 · ↑ 3 · +120 คะแนน');
  assert.equal(rankLine(standing('a', 5, 300, { rankChange: -2, scoreChange: -40 })), 'อันดับ 5 · ↓ 2 · -40 คะแนน');
  assert.equal(rankLine(standing('a', 2, 300, { rankChange: 0, scoreChange: 0 })), 'อันดับ 2 · อันดับเดิม · คะแนนเท่าเดิม');
  assert.equal(rankLine(standing('a', 3, 0)), 'อันดับ 3', 'incomplete round: rank without movement; 0 still ranks');
  assert.equal(rankLine(standing('e', null, null, { kind: 'NO_SCORE' })), '');
  assert.equal(noRankReason(standing('e', null, null, { kind: 'NO_SCORE' })), 'ไม่มีคะแนน');
  assert.equal(noRankReason(standing('e', null, null, { kind: 'ABSENT' })), 'ไม่อยู่ในกิลด์');
  assert.equal(noRankReason(standing('e', null, null)), 'ยังไม่ได้บันทึก');
  assert.equal(noRankReason(null), 'ยังไม่ได้บันทึก');
});

test('history values: not recorded, 0, no score and absent read differently', () => {
  assert.equal(scoreValueText(null), 'ยังไม่บันทึก');
  assert.equal(scoreValueText({ kind: 'SCORE', score: 0 }), '0');
  assert.equal(scoreValueText({ kind: 'SCORE', score: 1208 }), '1,208');
  assert.equal(scoreValueText({ kind: 'NO_SCORE', score: null }), 'ไม่มีคะแนน');
  assert.equal(scoreValueText({ kind: 'ABSENT', score: null }), 'ไม่อยู่ในกิลด์');
  assert.equal(scoreValueText({ kind: null, score: null }), 'ไม่ทราบค่าเดิม');
});


test('paste: a grouping typo like "1,2,3", "12,34" or "1,20" is a bad score, never 123, 1234 or 120', () => {
  assert.deepEqual(pick('A,1,2,3\nB\t12,34\nC\t1,20\nD,1,208'), [
    { lineNo: 1, name: 'A', score: null, issue: 'badScore' },
    { lineNo: 2, name: 'B', score: null, issue: 'badScore' },
    { lineNo: 3, name: 'C', score: null, issue: 'badScore' },
    { lineNo: 4, name: 'D', score: 1208, issue: null }
  ]);
});
