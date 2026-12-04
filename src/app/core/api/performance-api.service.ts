import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import { apiSegment } from './api-url-config';
import type {
  CompetitionRound,
  DonationHistory,
  DonationRecord,
  PerformanceOverview,
  RoundScore,
  RoundStandings,
  LeagueRoundsAndPassThreshold,
  ScoreHistoryEntry,
  ScoreWrite,
} from './api.models';

@Injectable({ providedIn: 'root' })
export class PerformanceApiService {
  private readonly api = inject(ApiClient);

  /** Active members with scores for the newest recentRounds rounds (server default 6). */
  overview(recentRounds?: number) {
    const query = recentRounds ? `?recentRounds=${encodeURIComponent(String(recentRounds))}` : '';
    return this.api.get<PerformanceOverview>(`/performance${query}`);
  }
  /** ดึงรายการรอบแข่งและเกณฑ์ผ่านปัจจุบัน */
  rounds() {
    return this.api.get<LeagueRoundsAndPassThreshold>('/performance/rounds');
  }
  /** ตารางอันดับของรอบ (ไม่ส่ง roundNo = รอบล่าสุดที่มีผลบันทึก) ใช้กติกาเดียวกันทุกหน้าเพราะคำนวณที่ API */
  standings(roundNo?: number) {
    const query = roundNo ? `?roundNo=${encodeURIComponent(String(roundNo))}` : '';
    return this.api.get<RoundStandings>(`/performance/standings${query}`);
  }
  /** ดึงคะแนนทุกรอบของสมาชิกหนึ่งคน (รอบที่ไม่มีรายการ = ยังไม่บันทึก) */
  memberScores(memberId: string) {
    return this.api.get<RoundScore[]>(`/performance/members/${apiSegment(memberId)}/scores`);
  }
  /** ดึงประวัติยอดบริจาคสะสมของสมาชิก (เป็น snapshot ไม่ใช่ยอดที่ต้องนำมาบวกกัน) */
  donations(memberId: string) {
    return this.api.get<DonationHistory>(`/performance/members/${apiSegment(memberId)}/donations`);
  }

  /** สร้างรอบแข่งใหม่ (ADMIN เท่านั้น) */
  // ADMIN only. The server checks the role again on every call.
  createRound(round: CompetitionRound) {
    return this.api.post<CompetitionRound>('/admin/performance/rounds', round);
  }
  /** แก้วันที่ของรอบแข่งที่มีอยู่ (ADMIN เท่านั้น) */
  updateRoundDate(roundNo: number, date: string) {
    return this.api.patch<CompetitionRound>(`/admin/performance/rounds/${roundNo}`, { date });
  }
  /** บันทึกคะแนนของหลายสมาชิกในรอบเดียว รองรับ SCORE, NO_SCORE, ABSENT และ CLEAR (ล้างกลับเป็นยังไม่บันทึก) */
  saveScores(roundNo: number, entries: ScoreWrite[]) {
    return this.api.put<void>(`/admin/performance/rounds/${roundNo}/scores`, { entries });
  }
  /** ประวัติการแก้คะแนนของรอบ ใหม่สุดก่อน (ADMIN เท่านั้น API ตรวจสิทธิ์เอง) */
  scoreHistory(roundNo: number) {
    return this.api.get<ScoreHistoryEntry[]>(`/admin/performance/rounds/${roundNo}/history`);
  }
  /** เพิ่ม snapshot ยอดบริจาคสะสมของสมาชิก ณ วันที่ระบุ (ADMIN เท่านั้น) */
  addDonation(memberId: string, record: DonationRecord) {
    return this.api.post<DonationRecord>(`/admin/performance/members/${apiSegment(memberId)}/donations`, record);
  }
  /** ตั้งเกณฑ์คะแนนผ่านของกิลด์ (ADMIN เท่านั้น) */
  saveThreshold(passThreshold: number) {
    return this.api.put<{ passThreshold: number }>('/admin/performance/settings', { passThreshold });
  }
}
