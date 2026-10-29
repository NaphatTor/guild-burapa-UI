import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { Observable, Subscription, concat, toArray } from 'rxjs';
import { PerformanceApiService } from '../../../../core/api/performance-api.service';
import { toApiError } from '../../../../core/api/api-error';
import type { MemberPerformance, PerformanceOverview, ScoreKind, ScoreWrite } from '../../../../core/api/api.models';
import { formatNumber, thaiDate, todayIso } from '../../../../shared/performance/performance-view';

export type AdminTab = 'scores' | 'round' | 'donation' | 'threshold';
type EntryKind = ScoreKind | '';

export interface ScoreFormRow {
  memberId: string;
  name: string;
  kind: EntryKind;
  score: string;
  originalKind: EntryKind;
  originalScore: string;
}

const MAX_BATCH = 200;

/** ADMIN tools. Every write goes to the API, which checks the ADMIN role again. */
@Component({
  standalone: false,
  selector: 'app-performance-admin',
  templateUrl: './performance-admin.component.html',
  styleUrls: ['./performance-admin.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class PerformanceAdminComponent implements OnChanges, OnDestroy {
  @Input() overview: PerformanceOverview | null = null;
  @Output() readonly changed = new EventEmitter<void>();

  tab: AdminTab = 'scores';
  busy = false;
  message = '';
  errorMessage = '';

  // Scores
  roundNo = 0;
  rows: ScoreFormRow[] = [];
  rowsLoading = false;
  // New round
  newRoundNo = 1;
  newRoundDate = '';
  // Donation
  donationMemberId = '';
  donationTotal = '';
  donationDate = todayIso();
  confirmLowerTotal = false;
  // Threshold
  threshold = '';

  readonly thaiDate = thaiDate;
  readonly formatNumber = formatNumber;
  readonly kinds: { key: ScoreKind; text: string }[] = [
    { key: 'SCORE', text: 'คะแนน' }, { key: 'NO_SCORE', text: 'ไม่มีคะแนน' }, { key: 'ABSENT', text: 'ไม่อยู่' }
  ];
  private request = new Subscription();

  constructor(private readonly api: PerformanceApiService, private readonly changeDetector: ChangeDetectorRef) {}

  ngOnChanges(): void {
    const overview = this.overview;
    if (!overview) return;
    const rounds = overview.rounds;
    const newest = rounds[rounds.length - 1];
    this.newRoundNo = newest ? newest.roundNo + 1 : 1;
    this.newRoundDate = newest ? this.addDays(newest.date, 7) : todayIso();
    this.threshold = String(overview.passThreshold);
    if (!overview.members.some((member) => member.memberId === this.donationMemberId))
      this.donationMemberId = overview.members[0]?.memberId ?? '';
    if (!rounds.some((round) => round.roundNo === this.roundNo)) this.roundNo = newest?.roundNo ?? 0;
    if (!this.dirtyCount) this.loadRound();
  }

  ngOnDestroy(): void { this.request.unsubscribe(); }

  get members(): MemberPerformance[] { return this.overview?.members ?? []; }
  memberName(member: MemberPerformance): string { return member.nickname ? `${member.gameName} (${member.nickname})` : member.gameName; }

  get dirtyRows(): ScoreFormRow[] { return this.rows.filter((row) => row.kind !== row.originalKind || (row.kind === 'SCORE' && row.score.trim() !== row.originalScore)); }
  get dirtyCount(): number { return this.dirtyRows.length; }
  get recordedCount(): number { return this.rows.filter((row) => row.kind !== '').length; }
  get invalidRows(): ScoreFormRow[] { return this.rows.filter((row) => row.kind === 'SCORE' && !this.validScore(row.score)); }
  isBelow(row: ScoreFormRow): boolean {
    return row.kind === 'SCORE' && this.validScore(row.score) && Number(row.score) < (this.overview?.passThreshold ?? 0);
  }

  get currentDonation(): number | null {
    return this.members.find((member) => member.memberId === this.donationMemberId)?.donation?.total ?? null;
  }

  selectTab(tab: AdminTab): void { this.tab = tab; this.message = ''; this.errorMessage = ''; }

  onRoundChange(roundNo: number | string): void {
    this.roundNo = Number(roundNo);
    this.loadRound();
  }

  /** Fills the form with what is stored for the chosen round. Rounds outside the loaded window are fetched. */
  loadRound(): void {
    const overview = this.overview;
    this.request.unsubscribe();
    if (!overview || !this.roundNo) { this.rows = []; return; }
    if (overview.scoreRounds.includes(this.roundNo)) { this.rows = this.formRows(overview.members); return; }
    const index = overview.rounds.findIndex((round) => round.roundNo === this.roundNo);
    this.rowsLoading = true;
    this.request = this.api.overview(overview.rounds.length - index).subscribe({
      next: (wider) => { this.rows = this.formRows(wider.members); this.rowsLoading = false; this.changeDetector.markForCheck(); },
      error: (error: unknown) => { this.rowsLoading = false; this.errorMessage = toApiError(error).message; this.changeDetector.markForCheck(); }
    });
  }

  setKind(row: ScoreFormRow, kind: ScoreKind): void { row.kind = row.kind === kind ? '' : kind; if (kind !== 'SCORE') row.score = ''; }

  saveScores(): void {
    if (this.busy || !this.dirtyCount) return;
    if (this.invalidRows.length) { this.errorMessage = `กรอกคะแนนเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป (${this.invalidRows.length} คน)`; return; }
    const entries: ScoreWrite[] = this.dirtyRows.map((row) => row.kind === 'SCORE'
      ? { memberId: row.memberId, kind: 'SCORE', score: Number(row.score) }
      : { memberId: row.memberId, kind: row.kind === '' ? 'CLEAR' : row.kind });
    const batches: Observable<void>[] = [];
    for (let start = 0; start < entries.length; start += MAX_BATCH)
      batches.push(this.api.saveScores(this.roundNo, entries.slice(start, start + MAX_BATCH)));
    this.run(concat(...batches).pipe(toArray()), () => {
      this.rows.forEach((row) => { row.originalKind = row.kind; row.originalScore = row.kind === 'SCORE' ? row.score.trim() : ''; });
      return `บันทึกคะแนนรอบ ${this.roundNo} แล้ว ${entries.length} คน`;
    });
  }

  createRound(): void {
    if (this.busy) return;
    if (!Number.isInteger(Number(this.newRoundNo)) || Number(this.newRoundNo) < 1 || !/^\d{4}-\d{2}-\d{2}$/.test(this.newRoundDate)) {
      this.errorMessage = 'กรอกเลขรอบและวันที่แข่งให้ครบ'; return;
    }
    const roundNo = Number(this.newRoundNo);
    this.run(this.api.createRound({ roundNo, date: this.newRoundDate }), () => {
      this.roundNo = roundNo; this.tab = 'scores';
      return `สร้างรอบ ${roundNo} (${thaiDate(this.newRoundDate)}) แล้ว`;
    });
  }

  addDonation(): void {
    if (this.busy) return;
    if (!this.donationMemberId || !/^\d+$/.test(this.donationTotal.trim()) || !/^\d{4}-\d{2}-\d{2}$/.test(this.donationDate)) {
      this.errorMessage = 'เลือกสมาชิก กรอกยอดสะสมเป็นจำนวนเต็ม และเลือกวันที่'; return;
    }
    const total = Number(this.donationTotal.trim());
    const current = this.currentDonation;
    // Cumulative totals do not normally go down; ask once before storing a lower value.
    if (current !== null && total < current && !this.confirmLowerTotal) { this.confirmLowerTotal = true; return; }
    this.run(this.api.addDonation(this.donationMemberId, { total, recordedOn: this.donationDate }), () => {
      this.donationTotal = ''; this.confirmLowerTotal = false;
      return `บันทึกยอดบริจาคสะสม ${formatNumber(total)} แล้ว`;
    });
  }

  saveThreshold(): void {
    if (this.busy) return;
    if (!/^\d+$/.test(this.threshold.trim())) { this.errorMessage = 'กรอกเกณฑ์เป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป'; return; }
    const value = Number(this.threshold.trim());
    this.run(this.api.saveThreshold(value), () => `ตั้งเกณฑ์ผ่านเป็น ${formatNumber(value)} คะแนนแล้ว`);
  }

  trackMember(_: number, row: ScoreFormRow): string { return row.memberId; }

  private run<T>(operation: Observable<T>, done: () => string): void {
    this.request.unsubscribe();
    this.busy = true; this.message = ''; this.errorMessage = '';
    this.request = operation.subscribe({
      next: () => {
        this.busy = false; this.message = done();
        this.changed.emit();
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.busy = false;
        const apiError = toApiError(error);
        this.errorMessage = apiError.code === 'CONFLICT' ? 'มีรอบนี้อยู่แล้ว เลือกเลขรอบอื่น' : apiError.message;
        this.changeDetector.markForCheck();
      }
    });
  }

  private formRows(members: MemberPerformance[]): ScoreFormRow[] {
    return members.map((member) => {
      const stored = member.scores.find((score) => score.roundNo === this.roundNo);
      const kind: EntryKind = stored?.kind ?? '';
      const score = stored?.kind === 'SCORE' && stored.score !== null ? String(stored.score) : '';
      return { memberId: member.memberId, name: this.memberName(member), kind, score, originalKind: kind, originalScore: score };
    }).sort((a, b) => a.name.localeCompare(b.name, 'th'));
  }

  private validScore(value: string): boolean { return /^\d{1,8}$/.test(value.trim()); }

  private addDays(iso: string, days: number): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!match) return todayIso();
    return todayIso(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  }
}
