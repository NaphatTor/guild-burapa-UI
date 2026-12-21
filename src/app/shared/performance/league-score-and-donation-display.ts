import type { CompetitionRound, DonationHistory, MemberPerformance, RoundScore } from '../../core/api/api.models';

/**
 * Display state of one member in one round. The five states never collapse into each other:
 * pass / fail come from a number (0 is a number and fails), noScore = in the guild but not on the board,
 * absent = not in the guild that round, pending = the round exists but nothing was recorded for this member yet.
 */
export type CellState = 'pass' | 'fail' | 'noScore' | 'absent' | 'pending';

export interface ScoreCell {
  roundNo: number;
  date: string;
  state: CellState;
  score: number | null;
}

export const STATE_LABEL: Record<CellState, string> = {
  pass: 'ผ่าน',
  fail: 'ไม่ผ่าน',
  noScore: 'ไม่มีคะแนน',
  absent: 'ไม่อยู่ในกิลด์',
  pending: 'รอบันทึก',
};

/** สร้างช่องคะแนนของสมาชิกหนึ่งคนในหนึ่งรอบ: ไม่มีรายการ = pending, NO_SCORE/ABSENT แยกกัน, 0 เป็นตัวเลขและต่ำกว่าเกณฑ์ = fail */
export function cellFor(round: CompetitionRound, score: RoundScore | undefined, threshold: number): ScoreCell {
  const base = { roundNo: round.roundNo, date: round.date };
  if (!score) return { ...base, state: 'pending', score: null };
  if (score.kind === 'NO_SCORE') return { ...base, state: 'noScore', score: null };
  if (score.kind === 'ABSENT') return { ...base, state: 'absent', score: null };
  const value = score.score ?? 0;
  return { ...base, state: value < threshold ? 'fail' : 'pass', score: value };
}

/** One cell per round, oldest first. */
export function cellsFor(rounds: CompetitionRound[], scores: RoundScore[], threshold: number): ScoreCell[] {
  const byRound = new Map(scores.map((score) => [score.roundNo, score]));
  return [...rounds]
    .sort((a, b) => a.roundNo - b.roundNo)
    .map((round) => cellFor(round, byRound.get(round.roundNo), threshold));
}

/** เอา count รอบล่าสุดจากท้ายรายการ (รายการเรียงเก่าไปใหม่) */
/** จำนวนรอบล่าสุดที่แสดงโดยค่าเริ่มต้น (ตรงกับค่า default ของ API) */
export const RECENT_ROUND_COUNT = 6;
/** ปี พ.ศ. = ค.ศ. + 543 */
const BUDDHIST_ERA_OFFSET = 543;

/** คะแนนของรอบ หรือข้อความว่างถ้าไม่มีคะแนน */
export function scoreOrBlank(cell: ScoreCell): string {
  return cell.score !== null ? formatNumber(cell.score) : '';
}

/** คะแนนของรอบ หรือชื่อสถานะถ้าไม่มีคะแนน (เช่น "รอบันทึก") */
export function scoreOrStateLabel(cell: ScoreCell): string {
  return cell.score !== null ? formatNumber(cell.score) : STATE_LABEL[cell.state];
}

export function lastCells(cells: ScoreCell[], count: number): ScoreCell[] {
  return cells.slice(Math.max(0, cells.length - count));
}

/** Newest round that has any stored entry for this member (pending rounds are skipped). */
export function latestRecorded(cells: ScoreCell[]): ScoreCell | null {
  for (let index = cells.length - 1; index >= 0; index--) if (cells[index].state !== 'pending') return cells[index];
  return null;
}

/** Newest round that has at least one stored entry among the given members. */
export function latestRecordedRound(rounds: CompetitionRound[], members: MemberPerformance[]): CompetitionRound | null {
  const recorded = new Set(members.flatMap((member) => member.scores.map((score) => score.roundNo)));
  const sorted = [...rounds].sort((a, b) => b.roundNo - a.roundNo);
  return sorted.find((round) => recorded.has(round.roundNo)) ?? null;
}

/** Previous numeric score before the given round, for "+450 from last round". */
export function previousNumber(cells: ScoreCell[], roundNo: number): number | null {
  return previousScored(cells, roundNo)?.score ?? null;
}

/** Newest earlier round (cells oldest first) that has a number; noScore, absent and pending rounds are skipped. */
export function previousScored(cells: ScoreCell[], roundNo: number): ScoreCell | null {
  const earlier = cells.filter((cell) => cell.roundNo < roundNo && cell.score !== null);
  return earlier.length ? earlier[earlier.length - 1] : null;
}

/**
 * Donation history newest recordedOn first, whatever order the server sent. Entries on the same day keep the
 * server's own latest first (there is no created time to compare), then the server order. latest follows the sorted list.
 */
export function newestDonationsFirst(history: DonationHistory | null): DonationHistory | null {
  if (!history) return null;
  const latest = history.latest;
  /** 0 = รายการเดียวกับ latest ที่ server ส่งมา ให้อยู่บนสุดเมื่อวันที่ตรงกัน */
  const rank = (record: { total: number; recordedOn: string }) =>
    latest && record.total === latest.total && record.recordedOn === latest.recordedOn ? 0 : 1;
  const updates = (history.updates ?? [])
    .map((record, index) => ({ record, index }))
    .sort(
      (a, b) =>
        b.record.recordedOn.localeCompare(a.record.recordedOn) || rank(a.record) - rank(b.record) || a.index - b.index,
    )
    .map((item) => item.record);
  return { ...history, updates, latest: updates[0] ?? latest };
}

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** "2026-10-25" to "25 ต.ค. 69" (Buddhist year, two digits). Unknown input is returned unchanged. */
export function thaiDate(iso: string, withYear = true): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const month = THAI_MONTHS[Number(match[2]) - 1];
  if (!month) return iso;
  const day = Number(match[3]);
  return withYear ? `${day} ${month} ${String(Number(match[1]) + BUDDHIST_ERA_OFFSET).slice(-2)}` : `${day} ${month}`;
}

/** จัดรูปตัวเลขแบบมีจุลภาค ค่า null/undefined แสดงเป็น - */
/** ตัวจัดรูปตัวเลขสร้างครั้งเดียวแล้วใช้ซ้ำ (toLocaleString('en-US') สร้างตัวใหม่ทุกครั้งที่เรียก และให้ผลเหมือนกัน) */
const NUMBER_FORMAT = new Intl.NumberFormat('en-US');

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? '-' : NUMBER_FORMAT.format(value);
}

/** Today in the user's local calendar as yyyy-MM-dd (not UTC, so an evening entry in Bangkok keeps its date). */
export function todayIso(now = new Date()): string {
  /** เติม 0 ข้างหน้าให้เป็นสองหลัก */
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
