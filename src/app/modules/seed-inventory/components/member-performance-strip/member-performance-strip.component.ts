import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { Subscription, forkJoin } from 'rxjs';
import { PerformanceApiService } from '../../../../core/api/performance-api.service';
import { toApiError } from '../../../../core/api/api-error';
import type { DonationHistory } from '../../../../core/api/api.models';
import {
  STATE_LABEL, ScoreCell, cellsFor, formatNumber, lastCells, latestRecorded, previousNumber, thaiDate
} from '../../../../shared/performance/performance-view';

/**
 * Read-only results for the member chosen on the seeds page. It loads on its own, so a failure here never
 * blocks loading, editing or saving seeds.
 */
@Component({
  standalone: false,
  selector: 'app-member-performance-strip',
  templateUrl: './member-performance-strip.component.html',
  styleUrls: ['./member-performance-strip.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class MemberPerformanceStripComponent implements OnChanges, OnDestroy {
  @Input() memberId = '';
  @Input() memberName = '';
  /** A member looking at their own garden sees the latest score and the last 6 rounds without tapping. */
  @Input() startOpen = false;

  loading = false;
  loaded = false;
  errorMessage = '';
  expanded = false;
  showAllRounds = false;
  showDonationHistory = false;
  threshold = 0;
  cells: ScoreCell[] = [];
  donations: DonationHistory | null = null;
  readonly label = STATE_LABEL;
  readonly thaiDate = thaiDate;
  readonly formatNumber = formatNumber;
  private request = new Subscription();

  constructor(private readonly api: PerformanceApiService, private readonly changeDetector: ChangeDetectorRef) {}

  ngOnChanges(): void {
    this.expanded = this.startOpen; this.showAllRounds = false; this.showDonationHistory = false;
    this.load();
  }

  ngOnDestroy(): void { this.request.unsubscribe(); }

  get recentCells(): ScoreCell[] { return lastCells(this.cells, 6); }
  get latest(): ScoreCell | null { return latestRecorded(this.cells); }
  get delta(): number | null {
    const latest = this.latest;
    if (!latest || latest.score === null) return null;
    const previous = previousNumber(this.cells, latest.roundNo);
    return previous === null ? null : latest.score - previous;
  }
  get newestPending(): ScoreCell | null {
    const newest = this.cells[this.cells.length - 1];
    return newest && newest.state === 'pending' ? newest : null;
  }
  get allCellsNewestFirst(): ScoreCell[] { return [...this.cells].reverse(); }
  get olderUpdates() { return (this.donations?.updates ?? []).slice(1); }
  get hasAnything(): boolean { return this.cells.some((cell) => cell.state !== 'pending') || !!this.donations?.latest; }

  load(): void {
    this.request.unsubscribe();
    this.loading = false; this.loaded = false; this.errorMessage = ''; this.cells = []; this.donations = null;
    if (!this.memberId) return;
    const memberId = this.memberId;
    this.loading = true;
    this.request = forkJoin({ info: this.api.rounds(), scores: this.api.memberScores(memberId), donations: this.api.donations(memberId) })
      .subscribe({
        next: ({ info, scores, donations }) => {
          if (memberId !== this.memberId) return;
          this.threshold = info.passThreshold;
          this.cells = cellsFor(info.rounds, scores, info.passThreshold);
          this.donations = donations;
          this.loading = false; this.loaded = true;
          this.changeDetector.markForCheck();
        },
        error: (error: unknown) => {
          if (memberId !== this.memberId) return;
          this.loading = false;
          const apiError = toApiError(error);
          // A member who left or is not linked has no results; that is an empty state, not a failure.
          if (apiError.code === 'NOT_FOUND') { this.loaded = true; this.cells = []; this.donations = null; }
          else this.errorMessage = 'โหลดผลงานกิลด์ไม่สำเร็จ ข้อมูลเมล็ดพันธุ์ยังใช้งานได้ตามปกติ';
          this.changeDetector.markForCheck();
        }
      });
  }

  toggle(): void { this.expanded = !this.expanded; }
}
