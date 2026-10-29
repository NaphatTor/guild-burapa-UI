import { ChangeDetectionStrategy, ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { Subscription, forkJoin } from 'rxjs';
import { PerformanceApiService } from '../../../../core/api/performance-api.service';
import { toApiError } from '../../../../core/api/api-error';
import type { CompetitionRound, DonationHistory, MemberPerformance, PerformanceOverview } from '../../../../core/api/api.models';
import { AuthService } from '../../../../core/auth/auth.service';
import {
  STATE_LABEL, ScoreCell, cellFor, cellsFor, formatNumber, latestRecordedRound, thaiDate
} from '../../../../shared/performance/performance-view';

export type RosterFilter = 'all' | 'fail' | 'noScore' | 'pending';
export type RosterSort = 'latest' | 'name' | 'donation';

export interface RosterRow {
  member: MemberPerformance;
  name: string;
  cells: ScoreCell[];
  latest: ScoreCell | null;
}

/** "Members" view of the guild overview: active members only, newest six rounds by default. */
@Component({
  standalone: false,
  selector: 'app-guild-roster',
  templateUrl: './guild-roster.component.html',
  styleUrls: ['./guild-roster.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class GuildRosterComponent implements OnInit, OnDestroy {
  overview: PerformanceOverview | null = null;
  loading = false;
  errorMessage = '';
  query = '';
  filter: RosterFilter = 'all';
  sort: RosterSort = 'latest';
  showAllRounds = false;
  isAdmin = false;
  adminOpen = false;

  selectedId = '';
  detailCells: ScoreCell[] = [];
  detailDonations: DonationHistory | null = null;
  detailLoading = false;
  detailError = '';

  readonly label = STATE_LABEL;
  readonly thaiDate = thaiDate;
  readonly formatNumber = formatNumber;
  readonly filters: { key: RosterFilter; text: string }[] = [
    { key: 'all', text: 'ทั้งหมด' }, { key: 'fail', text: 'ไม่ผ่านเกณฑ์' },
    { key: 'noScore', text: 'ไม่มีคะแนน' }, { key: 'pending', text: 'รอบันทึก' }
  ];
  private request = new Subscription();
  private detailRequest = new Subscription();
  private readonly subscriptions = new Subscription();

  constructor(private readonly api: PerformanceApiService, private readonly auth: AuthService,
    private readonly changeDetector: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.subscriptions.add(this.auth.state$.subscribe((state) => {
      this.isAdmin = state.status === 'authenticated' && !!state.profile?.active && state.profile.role === 'ADMIN';
      if (!this.isAdmin) this.adminOpen = false;
      this.changeDetector.markForCheck();
    }));
    this.load();
  }

  ngOnDestroy(): void { this.request.unsubscribe(); this.detailRequest.unsubscribe(); this.subscriptions.unsubscribe(); }

  /** Rounds shown as columns, oldest first. */
  get windowRounds(): CompetitionRound[] {
    if (!this.overview) return [];
    const wanted = new Set(this.overview.scoreRounds);
    return this.overview.rounds.filter((round) => wanted.has(round.roundNo));
  }

  /** Newest round with any recorded entry: what "latest score" means across the guild. */
  get latestRound(): CompetitionRound | null {
    return this.overview ? latestRecordedRound(this.overview.rounds, this.overview.members) : null;
  }

  /** Newest round that exists but has no entry for anyone yet (e.g. a round created ahead of the race). */
  get pendingRound(): CompetitionRound | null {
    if (!this.overview?.rounds.length) return null;
    const newest = this.overview.rounds[this.overview.rounds.length - 1];
    const latest = this.latestRound;
    return !latest || newest.roundNo > latest.roundNo ? newest : null;
  }

  get allRows(): RosterRow[] {
    if (!this.overview) return [];
    const { passThreshold: threshold } = this.overview;
    const latestRound = this.latestRound;
    const windowRounds = this.windowRounds;
    return this.overview.members.map((member) => {
      const name = member.nickname ? `${member.gameName} (${member.nickname})` : member.gameName;
      const scores = new Map(member.scores.map((score) => [score.roundNo, score]));
      return {
        member, name,
        cells: windowRounds.map((round) => cellFor(round, scores.get(round.roundNo), threshold)),
        latest: latestRound ? cellFor(latestRound, scores.get(latestRound.roundNo), threshold) : null
      };
    });
  }

  get rows(): RosterRow[] {
    const term = this.normalize(this.query);
    const rows = this.allRows.filter((row) => {
      if (term && !this.normalize(row.name).includes(term)) return false;
      const state = row.latest?.state;
      if (this.filter === 'fail') return state === 'fail';
      if (this.filter === 'noScore') return state === 'noScore';
      if (this.filter === 'pending') return state === 'pending';
      return true;
    });
    const byName = (a: RosterRow, b: RosterRow) => a.name.localeCompare(b.name, 'th');
    if (this.sort === 'name') return rows.sort(byName);
    if (this.sort === 'donation')
      return rows.sort((a, b) => (b.member.donation?.total ?? -1) - (a.member.donation?.total ?? -1) || byName(a, b));
    return rows.sort((a, b) => (b.latest?.score ?? -1) - (a.latest?.score ?? -1) || byName(a, b));
  }

  count(state: 'fail' | 'noScore' | 'pending'): number { return this.allRows.filter((row) => row.latest?.state === state).length; }

  get selected(): RosterRow | null { return this.allRows.find((row) => row.member.memberId === this.selectedId) ?? null; }

  load(): void {
    this.request.unsubscribe();
    this.loading = true; this.errorMessage = '';
    const windowSize = this.showAllRounds ? Math.max(1, this.overview?.rounds.length ?? 6) : undefined;
    this.request = this.api.overview(windowSize).subscribe({
      next: (overview) => {
        // A round added since the last load can widen "all rounds"; ask once more for the full set.
        if (this.showAllRounds && (windowSize ?? 0) < overview.rounds.length) {
          this.overview = overview; this.load(); return;
        }
        this.overview = overview; this.loading = false;
        if (this.selectedId && !overview.members.some((member) => member.memberId === this.selectedId)) this.closeDetail();
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.loading = false; this.errorMessage = toApiError(error).message;
        this.changeDetector.markForCheck();
      }
    });
  }

  toggleAllRounds(): void { this.showAllRounds = !this.showAllRounds; this.load(); }
  setFilter(filter: RosterFilter): void { this.filter = filter; }
  resetFilters(): void { this.query = ''; this.filter = 'all'; }

  open(row: RosterRow): void {
    this.detailRequest.unsubscribe();
    this.selectedId = row.member.memberId;
    this.detailCells = []; this.detailDonations = null; this.detailError = ''; this.detailLoading = true;
    const memberId = row.member.memberId;
    this.detailRequest = forkJoin({ scores: this.api.memberScores(memberId), donations: this.api.donations(memberId) }).subscribe({
      next: ({ scores, donations }) => {
        if (memberId !== this.selectedId || !this.overview) return;
        this.detailCells = cellsFor(this.overview.rounds, scores, this.overview.passThreshold).reverse();
        this.detailDonations = donations; this.detailLoading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        if (memberId !== this.selectedId) return;
        this.detailLoading = false; this.detailError = toApiError(error).message;
        this.changeDetector.markForCheck();
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void { if (this.selectedId) this.closeDetail(); }

  closeDetail(): void { this.detailRequest.unsubscribe(); this.selectedId = ''; this.detailCells = []; this.detailDonations = null; }

  failCount(cells: ScoreCell[]): number { return cells.filter((cell) => cell.state === 'fail').length; }
  trackMember(_: number, row: RosterRow): string { return row.member.memberId; }
  trackRound(_: number, item: { roundNo: number }): number { return item.roundNo; }

  onAdminChanged(): void { this.load(); if (this.selected) this.open(this.selected); }

  private normalize(value: string): string { return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase(); }
}
