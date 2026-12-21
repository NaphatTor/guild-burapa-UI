import type { ScoreKind } from '../../core/api/api.models';

/** คะแนนสูงสุดต่อรอบที่ API รับ (PerformanceRequests) เกณฑ์ผ่านก็ใช้เพดานเดียวกัน */
export const MAX_SCORE = 10_000_000;

/** ประเภทผลของสมาชิกในรอบ ('' = ยังไม่ได้บันทึก) */
export type EntryKind = ScoreKind | '';
