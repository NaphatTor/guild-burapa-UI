import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { Subscription, forkJoin } from 'rxjs';
import { PerformanceApiService } from '../../../../core/api/performance-api.service';
import { toApiError } from '../../../../core/api/api-error';
import type { DonationHistory, RoundStandings, StandingEntry } from '../../../../core/api/api.models';
import {
  noRankReason,
  rankChangeText,
  provisionalSuffix,
  rankLine,
  scoreChangeText,
} from '../../../../shared/performance/league-standings-and-history-formatters';
import {
  STATE_LABEL,
  ScoreCell,
  cellsFor,
  formatNumber,
  lastCells,
  latestRecorded,
  newestDonationsFirst,
  previousScored,
  RECENT_ROUND_COUNT,
  scoreOrBlank,
  scoreOrStateLabel,
  thaiDate,
} from '../../../../shared/performance/league-score-and-donation-display';
import { translate } from '../../../../core/i18n/translate';

/**
 * Read-only results for the member chosen on the seeds page. It loads on its own, so a failure here never
 * blocks loading, editing or saving seeds.
 */
@Component({
  standalone: false,
  selector: 'app-member-score-and-donation-summary',
  templateUrl: './member-score-and-donation-summary.component.html',
  styleUrls: ['./member-score-and-donation-summary.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class MemberScoreAndDonationSummaryComponent implements OnChanges, OnDestroy {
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
  /** อันดับของกิลด์ในรอบล่าสุดที่มีผล (จาก API เดียวกับหน้าลีก) ถ้าโหลดไม่ได้จะไม่แสดง แต่ส่วนอื่นยังใช้ได้ */
  standings: RoundStandings | null = null;
  private standingsRequest = new Subscription();
  readonly label = STATE_LABEL;
  readonly thaiDate = thaiDate;
  readonly formatNumber = formatNumber;
  readonly scoreOrBlank = scoreOrBlank;
  readonly scoreOrStateLabel = scoreOrStateLabel;
  private request = new Subscription();

  /** รับ API กับ ChangeDetectorRef สำหรับสั่งวาดหน้าใหม่หลังโหลดข้อมูลแบบ async */
  constructor(
    private readonly api: PerformanceApiService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  /** เมื่อ memberId เปลี่ยน: รีเซ็ตการเปิด/ปิดแถบ (MEMBER เปิดไว้ตาม startOpen) แล้วโหลดผลงานของสมาชิกคนนั้นใหม่ */
  ngOnChanges(): void {
    this.expanded = this.startOpen;
    this.showAllRounds = false;
    this.showDonationHistory = false;
    this.load();
  }

  /** ยกเลิก request ที่ค้างอยู่เมื่อออกจากหน้า */
  ngOnDestroy(): void {
    this.request.unsubscribe();
    this.standingsRequest.unsubscribe();
  }

  /** แถวอันดับของสมาชิกคนนี้ในรอบล่าสุดที่มีผล หรือ null */
  get standing(): StandingEntry | null {
    return this.standings?.entries.find((entry) => entry.memberId === this.memberId) ?? null;
  }
  /** "อันดับ 4 · ↑ 3 · +120 คะแนน" หรือ '' ถ้าไม่มีอันดับ */
  get rankText(): string {
    return rankLine(this.standing);
  }
  /** การขยับอันดับและคะแนนเทียบรอบก่อน ("↑ 3 · +120 คะแนน") ไม่รวมเลขอันดับที่แสดงอยู่แล้ว หรือ '' ถ้าเทียบไม่ได้ */
  get rankMoveText(): string {
    const entry = this.standing;
    if (!entry || entry.rank === null) return '';
    return [rankChangeText(entry.rankChange), scoreChangeText(entry.scoreChange)].filter(Boolean).join(' · ');
  }
  /** เหตุที่ไม่มีอันดับในรอบนั้น (ยังไม่ได้บันทึก / ไม่มีคะแนน / ไม่อยู่ในกิลด์) */
  get noRankText(): string {
    return this.standings && !this.rankText ? noRankReason(this.standing) : '';
  }

  /** 6 รอบล่าสุดที่ใช้วาดกราฟแท่งและ chip คะแนน */
  get recentCells(): ScoreCell[] {
    return lastCells(this.cells, RECENT_ROUND_COUNT);
  }
  /** รอบล่าสุดที่มีการบันทึกจริง (ข้ามรอบที่ยังเป็น pending) */
  get latest(): ScoreCell | null {
    return latestRecorded(this.cells);
  }
  /** รอบก่อนหน้าที่มีตัวเลขให้เทียบกับคะแนนล่าสุด (ข้ามรอบไม่มีคะแนน ไม่อยู่ และรอบันทึก) หรือ null */
  get previous(): ScoreCell | null {
    const latest = this.latest;
    return latest && latest.score !== null ? previousScored(this.cells, latest.roundNo) : null;
  }
  /** ผลต่างคะแนนล่าสุดกับรอบก่อนหน้าที่เป็นตัวเลข เป็น null ถ้าไม่มีตัวเลขให้เทียบ (ไม่นับ 0 กับไม่มีคะแนนรวมกัน) */
  get delta(): number | null {
    const latest = this.latest;
    const previous = this.previous;
    if (!latest || latest.score === null || !previous || previous.score === null) return null;
    return latest.score - previous.score;
  }
  /** ข้อความผลต่าง: 0 = เท่าเดิม, ถ้ารอบที่เทียบไม่ใช่รอบก่อนหน้าติดกันให้บอกเลขรอบนั้น */
  get deltaText(): string {
    const delta = this.delta;
    const previous = this.previous;
    const latest = this.latest;
    if (delta === null || !previous || !latest) return '';
    const index = this.cells.findIndex((cell) => cell.roundNo === latest.roundNo);
    const adjacent = index > 0 && this.cells[index - 1].roundNo === previous.roundNo;
    const against = adjacent ? 'รอบก่อน' : `รอบ ${previous.roundNo}`;
    return delta === 0 ? `เท่าเดิมกับ${against}` : `${delta > 0 ? '+' : ''}${formatNumber(delta)} จาก${against}`;
  }
  /** รอบใหม่ล่าสุดที่ยังไม่ได้บันทึก ใช้แสดงข้อความ 'ยังไม่ได้บันทึก' แยกจากคะแนน 0 */
  get newestPending(): ScoreCell | null {
    const newest = this.cells[this.cells.length - 1];
    return newest && newest.state === 'pending' ? newest : null;
  }
  /** รายการทุกรอบเรียงล่าสุดอยู่บน */
  get allCellsNewestFirst(): ScoreCell[] {
    return [...this.cells].reverse();
  }
  /** มีข้อมูลให้แสดงหรือไม่ (มีคะแนนที่บันทึกแล้ว หรือมียอดบริจาค) ถ้าไม่มีจะแสดงสถานะว่าง */
  get hasAnything(): boolean {
    return this.cells.some((cell) => cell.state !== 'pending') || !!this.donations?.latest;
  }

  /** โหลดเสร็จแล้วแต่ไม่พบคะแนนหรือยอดบริจาคของสมาชิกนี้ */
  get showNotFound(): boolean {
    return this.loaded && !this.hasAnything;
  }
  /** โหลดเสร็จและมีข้อมูลให้แสดง */
  get showSummary(): boolean {
    return this.loaded && this.hasAnything;
  }
  /** ข้อความไม่พบข้อมูล ใช้ชื่อสมาชิกถ้ามี */
  get notFoundText(): string {
    return translate('memberScoreSummary.notFound', { name: this.memberName || translate('memberScoreSummary.thisMember') });
  }
  /** รอบและวันที่ของคะแนนล่าสุดที่บันทึกแล้ว */
  get latestScoreRoundText(): string {
    return this.latest ? translate('memberScoreSummary.latestScoreRound', { round: this.latest.roundNo, date: thaiDate(this.latest.date) }) : '';
  }
  /** รอบล่าสุดมีคะแนนเป็นตัวเลข จึงแสดงป้ายผ่าน/ไม่ผ่านเทียบเกณฑ์ */
  get latestHasScore(): boolean {
    return !!this.latest && this.latest.score !== null;
  }
  /** ป้ายผลรอบล่าสุด เช่น "ผ่าน (เกณฑ์ 1,000)" */
  get latestResultTagText(): string {
    if (!this.latest) return '';
    return this.label[this.latest.state] + translate('memberScoreSummary.thresholdSuffix', { value: formatNumber(this.threshold) });
  }
  /** มีทั้งผลอันดับรอบและข้อความอันดับให้แสดงในหัวสรุป */
  get showRankLine(): boolean {
    return !!this.standings && !!this.rankText;
  }
  /** บรรทัดอันดับในหัวสรุป */
  get rankLineText(): string {
    if (!this.standings) return '';
    return translate('memberScoreSummary.rankLine', { rank: this.rankText, round: this.standings.roundNo, provisional: provisionalSuffix(this.standings) });
  }
  /** ยอดบริจาคสะสมล่าสุดในหัวสรุป */
  get donationTotalText(): string {
    return translate('common.donationTotalValue', { total: formatNumber(this.donations?.latest?.total) });
  }
  /** หัวกล่องคะแนนล่าสุด บอกเลขรอบถ้ามี */
  get latestScoreHeadingText(): string {
    return this.latest ? translate('memberScoreSummary.latestScoreInRound', { round: this.latest.roundNo }) : translate('memberScoreSummary.latestScore');
  }
  /** คะแนนล่าสุด หรือ "-" ถ้ายังไม่มีคะแนน */
  get latestScoreValueText(): string {
    return this.latest && this.latest.score !== null ? formatNumber(this.latest.score) : '-';
  }
  /** มีรอบก่อนหน้าให้เทียบคะแนน */
  get hasDelta(): boolean {
    return this.delta !== null;
  }
  /** คะแนนเพิ่มขึ้นจากรอบก่อน (ใช้สีขึ้น) */
  get isScoreUp(): boolean {
    return (this.delta ?? 0) > 0;
  }
  /** หัวกล่องอันดับในกิลด์ */
  get rankInGuildHeadingText(): string {
    if (!this.standings) return '';
    return translate('memberScoreSummary.rankInGuild', { round: this.standings.roundNo, provisional: provisionalSuffix(this.standings) });
  }
  /** อันดับของสมาชิก หรือ "-" */
  get rankValueText(): string | number {
    return this.standing?.rank ?? '-';
  }
  /** ยอดบริจาคสะสมล่าสุด หรือ "-" */
  get donationTotalValueText(): string {
    return this.donations?.latest ? formatNumber(this.donations.latest.total) : '-';
  }
  /** วันที่อัปเดตยอดบริจาค (ในกล่องสถิติ) */
  get donationUpdatedText(): string {
    return translate('memberScoreSummary.updated', { date: thaiDate(this.donations?.latest?.recordedOn || '') });
  }
  /** วันที่อัปเดตยอดบริจาค (หัวประวัติบริจาค) */
  get donationLastUpdatedText(): string {
    return translate('common.lastUpdated', { date: thaiDate(this.donations?.latest?.recordedOn || '') });
  }
  /** ข้อความรอบใหม่ที่ยังไม่ได้บันทึก */
  get pendingRoundText(): string {
    const pending = this.newestPending;
    return pending ? translate('memberScoreSummary.pendingRound', { round: pending.roundNo, date: thaiDate(pending.date) }) : '';
  }
  /** คำอธิบายเส้นเกณฑ์ผ่านใต้กราฟ */
  get thresholdLineText(): string {
    return translate('memberScoreSummary.thresholdLine', { value: formatNumber(this.threshold) });
  }
  /** ข้อความปุ่มแสดง/ซ่อนทุกรอบ */
  get allRoundsToggleText(): string {
    return this.showAllRounds ? translate('memberScoreSummary.hideAllRounds') : translate('memberScoreSummary.showAllRounds', { count: this.cells.length });
  }
  /** แสดง/ซ่อนรายการทุกรอบ */
  toggleAllRounds(): void {
    this.showAllRounds = !this.showAllRounds;
  }
  /** แสดง/ซ่อนประวัติยอดบริจาค */
  toggleDonationHistory(): void {
    this.showDonationHistory = !this.showDonationHistory;
  }

  /** โหลดรอบ คะแนน และยอดบริจาคของสมาชิกพร้อมกัน ทิ้งผลถ้าเปลี่ยนสมาชิกไปแล้ว ไม่พบข้อมูล (NOT_FOUND) ถือเป็นสถานะว่าง ไม่ใช่ error */
  load(): void {
    this.request.unsubscribe();
    this.loading = false;
    this.loaded = false;
    this.errorMessage = '';
    this.cells = [];
    this.donations = null;
    this.standingsRequest.unsubscribe();
    this.standings = null;
    if (!this.memberId) return;
    const memberId = this.memberId;
    this.loading = true;
    this.standingsRequest = this.api.standings().subscribe({
      next: (standings) => {
        if (memberId === this.memberId) {
          this.standings = standings;
          this.changeDetector.markForCheck();
        }
      },
      error: () => {
        /* no rounds yet or the call failed: the rank line is simply not shown */
      },
    });
    this.request = forkJoin({
      info: this.api.rounds(),
      scores: this.api.memberScores(memberId),
      donations: this.api.donations(memberId),
    }).subscribe({
      next: ({ info, scores, donations }) => {
        if (memberId !== this.memberId) return;
        this.threshold = info.passThreshold;
        this.cells = cellsFor(info.rounds, scores, info.passThreshold);
        this.donations = newestDonationsFirst(donations);
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        if (memberId !== this.memberId) return;
        this.loading = false;
        const apiError = toApiError(error);
        // A member who left or is not linked has no results; that is an empty state, not a failure.
        if (apiError.code === 'NOT_FOUND') {
          this.loaded = true;
          this.cells = [];
          this.donations = null;
        } else this.errorMessage = 'โหลดผลงานกิลด์ไม่สำเร็จ ข้อมูลเมล็ดพันธุ์ยังใช้งานได้ตามปกติ';
        this.changeDetector.markForCheck();
      },
    });
  }

  /** เปิดหรือพับรายละเอียดของแถบผลงาน */
  toggle(): void {
    this.expanded = !this.expanded;
  }
}
