import type { RoundStandings, ScoreChangeAction, ScoreValue, StandingEntry } from '../../core/api/api.models';
import { formatNumber, thaiDate } from './league-score-and-donation-display';
import { translate } from '../../core/i18n/translate';

/**
 * Pure text helpers for the league summary, rank lines and edit history. Ranks and movement come from the API
 * (RoundStandings), so the league page, the copied summary and the member page always agree.
 */

/** ชื่อที่แสดง: ชื่อในเกม (ชื่อเล่น) */
export function displayName(entry: { gameName: string; nickname?: string | null }): string {
  return entry.nickname ? `${entry.gameName} (${entry.nickname})` : entry.gameName;
}

/** อันดับของรอบนี้ยังเป็นแบบชั่วคราว เพราะยังบันทึกผลไม่ครบทุกคน */
export function isProvisional(standings: RoundStandings | null): boolean {
  return !!standings && !standings.complete;
}

/** ต่อท้าย "(ชั่วคราว)" หลังอันดับชั่วคราว (อันดับที่ครบแล้วได้ข้อความว่าง) */
export function provisionalSuffix(standings: RoundStandings | null): string {
  return isProvisional(standings) ? translate('common.provisionalSuffix') : '';
}

/** รอบที่ยังไม่มีผลบันทึกเลย: ไม่ให้คัดลอกสรุป */
export function hasAnyResult(standings: RoundStandings | null): boolean {
  return !!standings && standings.recorded > 0;
}

/** ผู้ที่อยู่ใน Top 3 ตามอันดับ (คะแนนเสมอกันที่อันดับ 3 ได้ทุกคน จึงอาจมีมากกว่า 3 คน) */
export function topThree(standings: RoundStandings): StandingEntry[] {
  return standings.entries.filter((entry) => entry.rank !== null && entry.rank <= 3);
}

const MEDAL: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };

/**
 * Text pasted into the guild chat. It uses only the API's standings for the chosen round, so search boxes and filters on
 * the page never change it. "ผลชั่วคราว" appears while any active member is still unrecorded.
 */
export function leagueSummaryText(standings: RoundStandings): string {
  const lines: string[] = [];
  lines.push(`🏁 สรุปผลลีกกิลด์ รอบ ${standings.roundNo} · แข่ง ${thaiDate(standings.date)}`);
  if (!standings.complete) lines.push(`⚠️ ผลชั่วคราว: ยังบันทึกไม่ครบ`);
  lines.push('');
  const top = topThree(standings);
  if (top.length) {
    lines.push('Top 3');
    for (const entry of top)
      lines.push(
        `${MEDAL[entry.rank ?? 0] ?? ''} ${entry.rank}. ${displayName(entry)} — ${formatNumber(entry.score)} คะแนน`.trim(),
      );
  } else {
    lines.push('Top 3: ยังไม่มีคะแนนตัวเลขในรอบนี้');
  }
  lines.push('');
  lines.push(
    `✅ ผ่านเกณฑ์ ${formatNumber(standings.passThreshold)}: ${standings.passed} จาก ${standings.activeMembers} คน`,
  );
  lines.push(`⏳ ยังไม่ได้บันทึกผล: ${standings.notRecorded} คน`);
  return lines.join('\n');
}

/** การขยับอันดับ: ↑ 3 / ↓ 2 / อันดับเดิม หรือ '' ถ้าเทียบไม่ได้ */
export function rankChangeText(change: number | null): string {
  if (change === null || change === undefined) return '';
  if (change === 0) return 'อันดับเดิม';
  return change > 0 ? `↑ ${change}` : `↓ ${Math.abs(change)}`;
}

/** ผลต่างคะแนน: +120 คะแนน / -40 คะแนน / คะแนนเท่าเดิม หรือ '' ถ้าเทียบไม่ได้ */
export function scoreChangeText(change: number | null): string {
  if (change === null || change === undefined) return '';
  if (change === 0) return 'คะแนนเท่าเดิม';
  return `${change > 0 ? '+' : '-'}${formatNumber(Math.abs(change))} คะแนน`;
}

/** "อันดับ 4 · ↑ 3 · +120 คะแนน" (ส่วนการขยับแสดงเฉพาะเมื่อ API เทียบให้ได้) หรือ '' ถ้าไม่มีอันดับ */
export function rankLine(entry: StandingEntry | null | undefined): string {
  if (!entry || entry.rank === null) return '';
  return [`อันดับ ${entry.rank}`, rankChangeText(entry.rankChange), scoreChangeText(entry.scoreChange)]
    .filter(Boolean)
    .join(' · ');
}

/** เหตุที่ไม่มีอันดับ แยก 4 สถานะตามโมเดลเดิม (ไม่รวม 0 ซึ่งเป็นตัวเลขและมีอันดับ) */
export function noRankReason(entry: StandingEntry | null | undefined): string {
  if (!entry || entry.kind === null) return 'ยังไม่ได้บันทึก';
  if (entry.kind === 'NO_SCORE') return 'ไม่มีคะแนน';
  if (entry.kind === 'ABSENT') return 'ไม่อยู่ในกิลด์';
  return '';
}

export const ACTION_LABEL: Record<ScoreChangeAction, string> = {
  RECORD: 'กรอกครั้งแรก',
  SCORE_CHANGE: 'แก้คะแนน',
  STATUS_CHANGE: 'เปลี่ยนสถานะ',
  CLEAR: 'ล้างผล',
};

/** ค่าในประวัติเป็นข้อความ: null = ยังไม่บันทึก, 0 แสดงเป็นตัวเลข */
export function scoreValueText(value: ScoreValue | null): string {
  if (!value) return 'ยังไม่บันทึก';
  if (value.kind === 'SCORE') return formatNumber(value.score);
  if (value.kind === 'NO_SCORE') return 'ไม่มีคะแนน';
  if (value.kind === 'ABSENT') return 'ไม่อยู่ในกิลด์';
  return 'ไม่ทราบค่าเดิม';
}

/** เวลาเป็นเวลาท้องถิ่น เช่น "19 พ.ย. 69 14:05" */
export function historyTime(iso: string | null): string {
  if (!iso) return 'กำลังบันทึก';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number) => String(value).padStart(2, '0');
  const local = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${thaiDate(local)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
