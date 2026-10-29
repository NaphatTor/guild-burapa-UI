import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cellFor, cellsFor, lastCells, latestRecorded, latestRecordedRound, previousNumber, thaiDate, todayIso
} from '../src/app/shared/performance/performance-view';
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
