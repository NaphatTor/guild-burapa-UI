import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import { apiSegment } from './api-config';
import type {
  CompetitionRound, DonationHistory, DonationRecord, PerformanceOverview, RoundScore, RoundsInfo, ScoreWrite
} from './api.models';

@Injectable({ providedIn: 'root' })
export class PerformanceApiService {
  private readonly api = inject(ApiClient);

  /** Active members with scores for the newest recentRounds rounds (server default 6). */
  overview(recentRounds?: number) {
    const query = recentRounds ? `?recentRounds=${encodeURIComponent(String(recentRounds))}` : '';
    return this.api.get<PerformanceOverview>(`/performance${query}`);
  }
  rounds() { return this.api.get<RoundsInfo>('/performance/rounds'); }
  memberScores(memberId: string) { return this.api.get<RoundScore[]>(`/performance/members/${apiSegment(memberId)}/scores`); }
  donations(memberId: string) { return this.api.get<DonationHistory>(`/performance/members/${apiSegment(memberId)}/donations`); }

  // ADMIN only. The server checks the role again on every call.
  createRound(round: CompetitionRound) { return this.api.post<CompetitionRound>('/admin/performance/rounds', round); }
  updateRoundDate(roundNo: number, date: string) {
    return this.api.patch<CompetitionRound>(`/admin/performance/rounds/${roundNo}`, { date });
  }
  saveScores(roundNo: number, entries: ScoreWrite[]) {
    return this.api.put<void>(`/admin/performance/rounds/${roundNo}/scores`, { entries });
  }
  addDonation(memberId: string, record: DonationRecord) {
    return this.api.post<DonationRecord>(`/admin/performance/members/${apiSegment(memberId)}/donations`, record);
  }
  saveThreshold(passThreshold: number) {
    return this.api.put<{ passThreshold: number }>('/admin/performance/settings', { passThreshold });
  }
}
