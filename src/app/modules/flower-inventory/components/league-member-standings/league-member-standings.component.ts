import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  HostListener,
  OnDestroy,
  OnInit,
  Output,
} from '@angular/core';
import { FormControl } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { PerformanceApiService } from '../../../../core/api/performance-api.service';
import { toApiError } from '../../../../core/api/api-error';
import type {
  CompetitionRound,
  DonationHistory,
  MemberPerformance,
  PerformanceOverview,
  RoundScore,
  RoundStandings,
  StandingEntry,
} from '../../../../core/api/api.models';
import {
  displayName,
  hasAnyResult,
  isProvisional,
  leagueSummaryText,
  provisionalSuffix,
  rankLine,
} from '../../../../shared/performance/league-standings-and-history-formatters';
import {
  STATE_LABEL,
  ScoreCell,
  cellFor,
  cellsFor,
  formatNumber,
  latestRecordedRound,
  newestDonationsFirst,
  RECENT_ROUND_COUNT,
  scoreOrBlank,
  thaiDate,
} from '../../../../shared/performance/league-score-and-donation-display';
import { searchKey } from '../../../../shared/utils/search-text';
import { translate } from '../../../../core/i18n/translate';
import { Memo } from '../../../../shared/utils/memo';

/** ข้อความคงที่ในช่องตาราง แปลครั้งเดียวตอนโหลดไฟล์ (ตารางเรียกทุกช่องทุกรอบ change detection) */
const NO_SCORE_CELL_TEXT = translate('common.noScore');
const PENDING_CELL_TEXT = translate('common.pendingShort');
const NO_SCORE_YET_TEXT = translate('leagueMemberStandings.noScoreYet');
const NO_ROUND_YET_TEXT = translate('leagueMemberStandings.noRoundYet');

export type RosterFilter = 'all' | 'fail' | 'noScore' | 'pending';
export type RosterSort = 'latest' | 'name' | 'donation';

export interface RosterRow {
  member: MemberPerformance;
  name: string;
  /** ยอดบริจาคสะสมที่แปลแล้ว (แสดงใต้ชื่อตอนเรียงตามยอดบริจาค) */
  donationText: string;
  cells: ScoreCell[];
  latest: ScoreCell | null;
}

/** "ภาพรวมคะแนน" tab of the guild league page: active members only, newest six rounds by default. */
@Component({
  standalone: false,
  selector: 'app-league-member-standings',
  templateUrl: './league-member-standings.component.html',
  styleUrls: ['./league-member-standings.component.scss'],
  // OnPush: the table is skipped while the admin works in the other tabs. Every async result calls markForCheck(),
  // and load() marks itself too because the page also calls it (retry, after a save).
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeagueMemberStandingsComponent implements OnInit, OnDestroy {
  overview: PerformanceOverview | null = null;
  loading = false;
  errorMessage = '';
  readonly query = new FormControl('', { nonNullable: true });
  filter: RosterFilter = 'all';
  readonly sort = new FormControl<RosterSort>('latest', { nonNullable: true });
  showAllRounds = false;

  selectedId = '';
  detailCells: ScoreCell[] = [];
  /** Raw per-round scores of the open member. detailCells is derived from these plus the CURRENT overview, so a reload in any order stays consistent. */
  private detailScores: RoundScore[] = [];
  detailDonations: DonationHistory | null = null;
  detailLoading = false;
  detailError = '';

  /** สรุปผลลีก: รอบที่เลือก (ค่าเริ่มต้น = รอบล่าสุดที่มีผล) และตารางอันดับของรอบนั้นจาก API (ไม่ขึ้นกับช่องค้นหา/ตัวกรอง) */
  summaryRoundNo: number | null = null;
  readonly summaryRound = new FormControl<number | null>(null);
  summary: RoundStandings | null = null;
  summaryLoading = false;
  summaryError = '';
  copyStatus = '';
  /** ตารางอันดับของรอบล่าสุดที่มีผล ใช้แสดงอันดับและการขยับในตาราง */
  rankStandings: RoundStandings | null = null;
  private summaryRequest = new Subscription();
  private rankRequest = new Subscription();
  private readonly summarySelection = this.summaryRound.valueChanges.subscribe((round) => {
    if (round !== null) this.selectSummaryRound(round);
  });

  readonly label = STATE_LABEL;
  // Derived lists, rebuilt only when what they are computed from changes (see Memo).
  private readonly windowRoundsMemo = new Memo<CompetitionRound[]>();
  private readonly latestRoundMemo = new Memo<CompetitionRound | null>();
  private readonly allRowsMemo = new Memo<RosterRow[]>();
  private readonly rowsMemo = new Memo<RosterRow[]>();
  private readonly roundsNewestFirstMemo = new Memo<CompetitionRound[]>();
  readonly thaiDate = thaiDate;
  readonly formatNumber = formatNumber;
  readonly scoreOrBlank = scoreOrBlank;
  readonly filters: { key: RosterFilter; text: string }[] = [
    { key: 'all', text: 'ทั้งหมด' },
    { key: 'fail', text: 'ไม่ผ่านเกณฑ์' },
    { key: 'noScore', text: 'ไม่มีคะแนน' },
    { key: 'pending', text: 'รอบันทึก' },
  ];
  /** Matches the CSS breakpoint where the side panel turns into a bottom sheet (see the scss). */
  private readonly narrowQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 1100px)')
      : null;
  /** True when there is room for the side panel; false means the detail opens in the shared modal instead. */
  wide = !(this.narrowQuery?.matches ?? false);
  private readonly onNarrowChange = (event: MediaQueryListEvent): void => {
    this.wide = !event.matches;
    if (!this.selectedId) {
      this.changeDetector.markForCheck();
      return;
    }
    // The open detail moves between the side panel and the modal. Focus the opener first so the modal remembers it
    // (it returns focus to whatever was focused when it opened), then put the keyboard on the new close button.
    this.opener?.focus();
    this.changeDetector.detectChanges();
    document.querySelector<HTMLElement>(this.wide ? 'section.detail .close' : 'dialog[open] .close')?.focus();
  };
  private request = new Subscription();
  private detailRequest = new Subscription();
  /** The button that opened the detail panel, so focus can go back to it when the panel closes. */
  private opener: HTMLElement | null = null;
  /** Emits every complete overview so the score-recording tab always works from the same data. */
  @Output() readonly overviewChange = new EventEmitter<PerformanceOverview>();

  /** รับ API กับ ChangeDetectorRef สำหรับสั่งวาดหน้าใหม่หลังโหลดข้อมูลแบบ async */
  constructor(
    private readonly api: PerformanceApiService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  /** โหลดภาพรวมคะแนนครั้งแรกเมื่อเปิดแท็บ */
  ngOnInit(): void {
    this.narrowQuery?.addEventListener('change', this.onNarrowChange);
    this.load();
  }

  /** ยกเลิก request ที่ค้างอยู่ทั้งหมด กันผลตอบกลับมาเขียนทับหลังออกจากหน้า */
  ngOnDestroy(): void {
    this.request.unsubscribe();
    this.detailRequest.unsubscribe();
    this.summaryRequest.unsubscribe();
    this.rankRequest.unsubscribe();
    this.summarySelection.unsubscribe();
    this.narrowQuery?.removeEventListener('change', this.onNarrowChange);
  }

  /** Rounds shown as columns, oldest first (sorted by roundNo: the API does not promise an order). */
  get windowRounds(): CompetitionRound[] {
    const overview = this.overview;
    if (!overview) return [];
    return this.windowRoundsMemo.get([overview], () => {
      const wanted = new Set(overview.scoreRounds);
      return overview.rounds.filter((round) => wanted.has(round.roundNo)).sort((a, b) => a.roundNo - b.roundNo);
    });
  }

  /** Newest round with any recorded entry: what "latest score" means across the guild. */
  get latestRound(): CompetitionRound | null {
    const overview = this.overview;
    return overview ? this.latestRoundMemo.get([overview], () => latestRecordedRound(overview.rounds, overview.members)) : null;
  }

  /** Newest round that exists but has no entry for anyone yet (e.g. a round created ahead of the race). */
  get pendingRound(): CompetitionRound | null {
    if (!this.overview?.rounds.length) return null;
    const newest = this.overview.rounds.reduce((max, round) => (round.roundNo > max.roundNo ? round : max));
    const latest = this.latestRound;
    return !latest || newest.roundNo > latest.roundNo ? newest : null;
  }

  /** แปลงสมาชิกทุกคนเป็นแถวตาราง (ชื่อ, คะแนนแต่ละรอบใน window, คะแนนรอบล่าสุด) ยังไม่กรองหรือเรียง */
  get allRows(): RosterRow[] {
    const overview = this.overview;
    if (!overview) return [];
    // overview is replaced as a whole on every load (never edited in place), so the rows only change with it.
    return this.allRowsMemo.get([overview], () => this.buildRows(overview));
  }

  /** สร้างแถวตารางจาก overview (เรียกผ่าน allRows ซึ่งจำผลไว้จนกว่า overview จะเปลี่ยน) */
  private buildRows(overview: PerformanceOverview): RosterRow[] {
    const { passThreshold: threshold } = overview;
    const latestRound = this.latestRound;
    const windowRounds = this.windowRounds;
    return overview.members.map((member) => {
      const name = displayName(member);
      const scores = new Map(member.scores.map((score) => [score.roundNo, score]));
      return {
        member,
        name,
        donationText: translate('common.donationTotalValue', { total: formatNumber(member.donation?.total) }),
        cells: windowRounds.map((round) => cellFor(round, scores.get(round.roundNo), threshold)),
        latest: latestRound ? cellFor(latestRound, scores.get(latestRound.roundNo), threshold) : null,
      };
    });
  }

  /** แถวที่แสดงจริง: กรองด้วยคำค้นกับสถานะรอบล่าสุด แล้วเรียงตามที่เลือก (คะแนนว่างอยู่ท้ายสุด) */
  get rows(): RosterRow[] {
    return this.rowsMemo.get([this.allRows, this.query.value, this.filter, this.sort.value], () => this.filterAndSortRows());
  }

  /** กรองและเรียงแถว (เรียกผ่าน rows ซึ่งจำผลไว้จนกว่าแถว คำค้น ตัวกรอง หรือการเรียงจะเปลี่ยน) */
  private filterAndSortRows(): RosterRow[] {
    // Spaces are ignored on both sides: "เสี่ยว ฮวา" finds "เสี่ยวฮวา" (the same rule as the flower searches and the seeds page member box).
    const term = searchKey(this.query.value);
    // Rounds exist but none has any entry yet: everyone is waiting to be recorded, so "รอบันทึก" matches every row.
    const noneRecorded = this.noneRecorded;
    const rows = this.allRows.filter((row) => {
      if (term && !searchKey(row.name).includes(term)) return false;
      const state = row.latest?.state;
      if (this.filter === 'fail') return state === 'fail';
      if (this.filter === 'noScore') return state === 'noScore';
      if (this.filter === 'pending') return state === 'pending' || (noneRecorded && !row.latest);
      return true;
    });
    /** เทียบชื่อสองแถวตามลำดับตัวอักษรไทย ใช้เรียงและตัดสินเมื่อค่าที่เรียงเท่ากัน */
    const byName = (a: RosterRow, b: RosterRow) => a.name.localeCompare(b.name, 'th');
    if (this.sort.value === 'name') return rows.sort(byName);
    if (this.sort.value === 'donation')
      return rows.sort((a, b) => (b.member.donation?.total ?? -1) - (a.member.donation?.total ?? -1) || byName(a, b));
    return rows.sort((a, b) => (b.latest?.score ?? -1) - (a.latest?.score ?? -1) || byName(a, b));
  }

  /** มีรอบแข่งแล้วแต่ยังไม่มีรายการบันทึกของใครเลย (คอลัมน์ล่าสุดแสดง 'ยังไม่มีคะแนน') */
  get noneRecorded(): boolean {
    return !!this.overview?.rounds.length && !this.latestRound;
  }

  /** นับจำนวนสมาชิกที่สถานะรอบล่าสุดตรงกับ state ที่ระบุ ใช้โชว์ตัวเลขสรุป */
  count(state: 'fail' | 'noScore' | 'pending'): number {
    return this.allRows.filter((row) => row.latest?.state === state).length;
  }

  /** แถวของสมาชิกที่เปิดรายละเอียดอยู่ หรือ null ถ้ายังไม่ได้เลือก */
  get selected(): RosterRow | null {
    return this.allRows.find((row) => row.member.memberId === this.selectedId) ?? null;
  }

  /** โหลด overview จาก API (ยกเลิกคำขอเก่าก่อน) ถ้าเปิดโหมดทุกรอบและมีรอบใหม่เพิ่มจะขอซ้ำอีกครั้งให้ครบ แล้วส่ง overviewChange ให้แท็บบันทึกคะแนน */
  load(refreshStandings = true): void {
    this.request.unsubscribe();
    this.loading = true;
    this.errorMessage = '';
    this.changeDetector.markForCheck();
    const windowSize = this.showAllRounds ? Math.max(1, this.overview?.rounds.length ?? RECENT_ROUND_COUNT) : undefined;
    this.request = this.api.overview(windowSize).subscribe({
      next: (overview) => {
        // A round added since the last load can widen "all rounds"; ask once more for the full set.
        if (this.showAllRounds && (windowSize ?? 0) < overview.rounds.length) {
          this.overview = overview;
          this.load(refreshStandings);
          return;
        }
        this.overview = overview;
        this.loading = false;
        this.overviewChange.emit(overview);
        // Keep the chosen summary round if it still exists, otherwise default to the latest recorded (or newest) round.
        if (this.summaryRoundNo === null || !overview.rounds.some((round) => round.roundNo === this.summaryRoundNo))
          this.summaryRoundNo = (this.latestRound ?? this.roundsNewestFirst[0])?.roundNo ?? null;
        this.summaryRound.setValue(this.summaryRoundNo, { emitEvent: false });
        // Switching between 6 and all rounds does not change any round's standings: keep the loaded summary and ranks
        // unless the rounds themselves moved (another admin added or recorded a round meanwhile).
        const standingsCurrent =
          !refreshStandings &&
          this.summary?.roundNo === this.summaryRoundNo &&
          (this.rankStandings?.roundNo ?? null) === (this.latestRound?.roundNo ?? null);
        if (!standingsCurrent) {
          this.loadSummary();
          this.loadRanks();
        }
        // Rounds or the pass threshold may have changed: re-derive the open member's rows from the new overview.
        this.rebuildDetailCells();
        if (this.selectedId && !overview.members.some((member) => member.memberId === this.selectedId))
          this.closeDetail();
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.loading = false;
        this.errorMessage = toApiError(error).message;
        this.changeDetector.markForCheck();
      },
    });
  }

  /** โหลดภาพรวมครั้งแรก (ยังไม่มีข้อมูลเดิมให้แสดง) */
  get showInitialLoading(): boolean {
    return this.loading && !this.overview;
  }
  /** หัวช่องสถิติ "ไม่ผ่าน" บอกเลขรอบล่าสุดถ้ามี */
  get failStatLabel(): string {
    return this.latestRound ? translate('leagueMemberStandings.failInRound', { round: this.latestRound.roundNo }) : translate('leagueMemberStandings.fail');
  }
  /** หัวช่องสถิติ "ไม่มีคะแนน" บอกเลขรอบล่าสุดถ้ามี */
  get noScoreStatLabel(): string {
    return this.latestRound ? translate('leagueMemberStandings.noScoreInRound', { round: this.latestRound.roundNo }) : translate('leagueMemberStandings.noScore');
  }
  /** สรุปผลของรอบที่เลือกอยู่ เมื่อโหลดเสร็จแล้ว (ระหว่างโหลดหรือยังเป็นรอบเก่าคืน null) */
  get shownSummary(): RoundStandings | null {
    return this.summary && this.summary.roundNo === this.summaryRoundNo && !this.summaryLoading ? this.summary : null;
  }
  /** รอบนี้ยังไม่มีผลบันทึกเลย */
  isSummaryEmpty(summary: RoundStandings): boolean {
    return !hasAnyResult(summary);
  }
  /** มีผลบางส่วนแต่ยังบันทึกไม่ครบทุกคน (อันดับชั่วคราว) */
  isSummaryProvisional(summary: RoundStandings): boolean {
    return hasAnyResult(summary) && !summary.complete;
  }
  /** ข้อความรอบใหม่ที่ยังไม่ได้บันทึก */
  get pendingRoundText(): string {
    const round = this.pendingRound;
    return round ? translate('leagueMemberStandings.pendingRound', { round: round.roundNo, date: thaiDate(round.date) }) : '';
  }
  /** ปุ่มกรองนี้กำลังเลือกอยู่ */
  isFilterOn(filter: RosterFilter): boolean {
    return this.filter === filter;
  }
  /** หมายเหตุรอบล่าสุดต่อท้ายจำนวนที่แสดง (ไม่มีรอบได้ข้อความว่าง) */
  get latestRoundNoteText(): string {
    const round = this.latestRound;
    return round ? translate('leagueMemberStandings.latestRoundNote', { round: round.roundNo, date: thaiDate(round.date) }) : '';
  }
  /** มีมากกว่า 6 รอบ (หรือเปิดดูทุกรอบอยู่) จึงมีปุ่มสลับ */
  get canToggleAllRounds(): boolean {
    return this.showAllRounds || (this.overview?.rounds.length ?? 0) > RECENT_ROUND_COUNT;
  }
  /** ข้อความปุ่มสลับ 6 รอบล่าสุด/ทุกรอบ */
  get allRoundsToggleText(): string {
    return this.showAllRounds
      ? translate('leagueMemberStandings.showLatest6')
      : translate('leagueMemberStandings.showAllRounds', { count: this.overview?.rounds.length ?? 0 });
  }
  /** ไม่มีสมาชิก Active เลย */
  get hasNoMembers(): boolean {
    return !this.overview?.members.length;
  }
  /** มีสมาชิกแต่ยังไม่มีรอบแข่ง */
  get showNoRounds(): boolean {
    return !!this.overview?.members.length && !this.overview.rounds.length;
  }
  /** มีสมาชิกแต่ไม่มีใครตรงกับคำค้นหรือตัวกรอง */
  get showNoMatch(): boolean {
    return !!this.overview?.members.length && !this.rows.length;
  }
  /** หัวคอลัมน์ของรอบล่าสุดที่มีผล (ไฮไลต์) */
  isLatestRound(round: CompetitionRound): boolean {
    return this.latestRound?.roundNo === round.roundNo;
  }
  /** แถวของสมาชิกที่เปิดรายละเอียดอยู่ */
  isSelectedRow(row: RosterRow): boolean {
    return row.member.memberId === this.selectedId;
  }
  /** รอบล่าสุดของสมาชิกนี้ไม่ผ่านเกณฑ์ (ไฮไลต์แถว) */
  isFailingLatest(row: RosterRow): boolean {
    return row.latest?.state === 'fail';
  }
  /** เรียงตามยอดบริจาค จึงแสดงยอดบริจาคใต้ชื่อบนจอเล็ก */
  get sortedByDonation(): boolean {
    return this.sort.value === 'donation';
  }
  /** ยอดบริจาคสะสมของสมาชิก */
  donationTotalText(row: RosterRow): string {
    return row.donationText;
  }
  /** ค่าในช่องคะแนนรายรอบ: คะแนน, "ไม่มี", "รอ" หรือ "-" */
  cellText(cell: ScoreCell): string {
    if (cell.score !== null) return formatNumber(cell.score);
    if (cell.state === 'noScore') return NO_SCORE_CELL_TEXT;
    if (cell.state === 'pending') return PENDING_CELL_TEXT;
    return '-';
  }
  /** class สีของช่องล่าสุด (ยังไม่มีรอบที่บันทึกใช้สี pending) */
  latestStateClass(row: RosterRow): string {
    return row.latest?.state || 'pending';
  }
  /** คะแนนล่าสุด หรือ "-" */
  latestScoreText(row: RosterRow): string {
    return row.latest?.score !== null && row.latest?.score !== undefined ? formatNumber(row.latest?.score) : '-';
  }
  /** สถานะล่าสุด หรือบอกว่ายังไม่มีคะแนน/ยังไม่มีรอบ */
  latestStateText(row: RosterRow): string {
    if (row.latest) return this.label[row.latest.state];
    return this.noneRecorded ? NO_SCORE_YET_TEXT : NO_ROUND_YET_TEXT;
  }
  /** บรรทัดอันดับของสมาชิก (ไม่มีผลอันดับได้ข้อความว่าง ซึ่งจะไม่แสดง) */
  rankLineFor(row: RosterRow): string {
    return this.rankStandings ? rankLine(this.standingFor(row.member.memberId)) : '';
  }
  /** อันดับยังเป็นแบบชั่วคราว เพราะบันทึกรอบไม่ครบ */
  get isRankProvisional(): boolean {
    return isProvisional(this.rankStandings);
  }
  /** tooltip ของอันดับชั่วคราว */
  get provisionalRankTitle(): string {
    return this.isRankProvisional ? translate('leagueMemberStandings.provisionalRank') : '';
  }
  /** ต่อท้าย "(ชั่วคราว)" หลังอันดับชั่วคราว */
  get rankProvisionalSuffix(): string {
    return provisionalSuffix(this.rankStandings);
  }
  /** จอกว้าง: แสดงรายละเอียดเป็นแผงข้างตาราง */
  get sidePanelRow(): RosterRow | null {
    return this.wide ? this.selected : null;
  }
  /** จอแคบ: แสดงรายละเอียดใน dialog */
  get dialogRow(): RosterRow | null {
    return this.wide ? null : this.selected;
  }
  /** เปิด dialog เมื่อเลือกสมาชิกบนจอแคบ */
  get dialogOpen(): boolean {
    return !!this.selectedId && !this.wide;
  }
  /** หัว dialog เป็นชื่อสมาชิกที่เลือก */
  get dialogHeading(): string {
    return this.selected?.name || '';
  }
  /** จำนวนรอบที่มีคะแนนของสมาชิกที่เปิดอยู่ */
  get detailScoredCount(): number {
    return this.scoredCount(this.detailCells);
  }
  /** สรุปจำนวนรอบที่ไม่ผ่านจากรอบที่มีคะแนน */
  get detailFailSummaryText(): string {
    return translate('leagueMemberStandings.failSummary', { fail: this.failCount(this.detailCells), scored: this.detailScoredCount });
  }
  /** โหลดประวัติของสมาชิกเสร็จและไม่มี error */
  get showDetailHistory(): boolean {
    return !this.detailLoading && !this.detailError;
  }
  /** วันที่อัปเดตยอดบริจาคล่าสุดของสมาชิกที่เปิดอยู่ */
  get detailDonationUpdatedText(): string {
    return translate('common.lastUpdated', { date: thaiDate(this.detailDonations?.latest?.recordedOn || '') });
  }
  /** มียอดบริจาคมากกว่าหนึ่งครั้ง จึงแสดงประวัติ */
  get hasDetailDonationHistory(): boolean {
    return (this.detailDonations?.updates?.length || 0) > 1;
  }

  /** รอบทั้งหมดเรียงใหม่ไปเก่า สำหรับตัวเลือกรอบของสรุปผล */
  get roundsNewestFirst(): CompetitionRound[] {
    return this.roundsNewestFirstMemo.get([this.overview], () =>
      [...(this.overview?.rounds ?? [])].sort((a, b) => b.roundNo - a.roundNo),
    );
  }

  /** ข้อความสรุปของรอบที่เลือก หรือ '' ถ้ายังโหลดไม่เสร็จหรือรอบนั้นยังไม่มีผลเลย */
  get summaryText(): string {
    const summary = this.summary;
    return summary && summary.roundNo === this.summaryRoundNo && hasAnyResult(summary)
      ? leagueSummaryText(summary)
      : '';
  }

  /** ปุ่มคัดลอกใช้ได้เมื่อโหลดสรุปของรอบที่เลือกแล้ว และรอบนั้นมีผลบันทึกอย่างน้อยหนึ่งคน */
  get canCopy(): boolean {
    return !this.summaryLoading && !!this.summaryText;
  }

  /** อันดับของสมาชิกในรอบล่าสุดที่มีผล (จาก API) หรือ null ถ้ายังไม่โหลด */
  standingFor(memberId: string): StandingEntry | null {
    return this.rankStandings?.entries.find((entry) => entry.memberId === memberId) ?? null;
  }

  /** เลือกรอบของสรุปผลแล้วโหลดตารางอันดับของรอบนั้น */
  selectSummaryRound(roundNo: number | string): void {
    // The rank column was waiting for the summary of the latest round; switching rounds cancels that, so ask for the ranks on their own.
    const ranksWaiting = this.summaryLoading && this.summaryRoundNo === this.latestRound?.roundNo;
    this.summaryRoundNo = Number(roundNo);
    this.copyStatus = '';
    this.loadSummary();
    if (ranksWaiting) this.loadRanks();
  }

  /** โหลดตารางอันดับของรอบที่เลือกสำหรับสรุปผล (ยกเลิกคำขอเก่าก่อน) */
  loadSummary(): void {
    this.summaryRequest.unsubscribe();
    this.summary = null;
    this.summaryError = '';
    const roundNo = this.summaryRoundNo;
    if (roundNo === null) {
      this.summaryLoading = false;
      return;
    }
    this.summaryLoading = true;
    this.summaryRequest = this.api.standings(roundNo).subscribe({
      next: (standings) => {
        if (roundNo !== this.summaryRoundNo) return;
        this.summary = standings;
        this.summaryLoading = false;
        // Same round as the rank column: reuse this answer instead of asking the API twice (see loadRanks).
        if (standings.roundNo === this.latestRound?.roundNo) this.rankStandings = standings;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        if (roundNo !== this.summaryRoundNo) return;
        this.summaryLoading = false;
        this.summaryError = toApiError(error).message;
        // loadRanks skipped its own request for this round, so the rank column is cleared the same way it was on its own failure.
        if (roundNo === this.latestRound?.roundNo) this.rankStandings = null;
        this.changeDetector.markForCheck();
      },
    });
  }

  /** โหลดอันดับของรอบล่าสุดที่มีผล ถ้าโหลดไม่ได้ ตารางยังใช้งานได้ เพียงไม่แสดงอันดับ */
  private loadRanks(): void {
    this.rankRequest.unsubscribe();
    const latest = this.latestRound;
    if (!latest) {
      this.rankStandings = null;
      return;
    }
    // The summary is loading (or has just loaded) this very round, the default: its answer fills rankStandings, so no second request.
    if (this.summaryRoundNo === latest.roundNo && (this.summaryLoading || this.summary?.roundNo === latest.roundNo)) {
      if (this.summary?.roundNo === latest.roundNo) this.rankStandings = this.summary;
      return;
    }
    this.rankRequest = this.api.standings(latest.roundNo).subscribe({
      next: (standings) => {
        this.rankStandings = standings;
        this.changeDetector.markForCheck();
      },
      error: () => {
        this.rankStandings = null;
        this.changeDetector.markForCheck();
      },
    });
  }

  /** คัดลอกข้อความสรุปไปคลิปบอร์ด ถ้าเบราว์เซอร์ไม่ยอม ให้ผู้ใช้เลือกข้อความในกล่องตัวอย่างเอง */
  async copySummary(): Promise<void> {
    const text = this.summaryText;
    if (!text) return;
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch (error) {
      console.debug('Clipboard copy failed; trying selection fallback', error instanceof Error ? error.name : typeof error);
      copied = copyWithSelection(text);
    }
    this.copyStatus = copied ? 'คัดลอกแล้ว วางในแชตกิลด์ได้เลย' : 'คัดลอกอัตโนมัติไม่ได้ เลือกข้อความในกล่องด้านล่างแล้วคัดลอกเอง';
    this.changeDetector.markForCheck();
  }

  /** สลับระหว่างแสดง 6 รอบล่าสุดกับทุกรอบ แล้วโหลดข้อมูลใหม่ให้ตรงกับช่วงรอบ */
  toggleAllRounds(): void {
    this.showAllRounds = !this.showAllRounds;
    this.load(false);
  }
  /** เปลี่ยนตัวกรองสถานะรอบล่าสุด */
  setFilter(filter: RosterFilter): void {
    this.filter = filter;
  }
  /** ล้างคำค้นและตัวกรองกลับเป็นค่าเริ่มต้น */
  resetFilters(): void {
    this.query.reset();
    this.filter = 'all';
    // The button sits in the empty state that is about to disappear; keep the keyboard on the search box.
    document.getElementById('roster-search')?.focus();
  }

  /** เปิดรายละเอียดสมาชิก โหลดคะแนนทุกรอบกับประวัติบริจาคพร้อมกัน ทิ้งผลถ้าผู้ใช้เปลี่ยนไปเลือกคนอื่นก่อนโหลดเสร็จ */
  open(row: RosterRow, moveFocus = true): void {
    this.detailRequest.unsubscribe();
    if (moveFocus && !this.selectedId && document.activeElement instanceof HTMLElement)
      this.opener = document.activeElement;
    this.selectedId = row.member.memberId;
    this.detailCells = [];
    this.detailDonations = null;
    this.detailError = '';
    this.detailLoading = true;
    const memberId = row.member.memberId;
    this.detailRequest = forkJoin({
      scores: this.api.memberScores(memberId),
      donations: this.api.donations(memberId),
    }).subscribe({
      next: ({ scores, donations }) => {
        if (memberId !== this.selectedId || !this.overview) return;
        this.detailScores = scores;
        this.detailDonations = newestDonationsFirst(donations);
        this.detailLoading = false;
        this.rebuildDetailCells();
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        if (memberId !== this.selectedId) return;
        this.detailLoading = false;
        this.detailError = toApiError(error).message;
        this.changeDetector.markForCheck();
      },
    });
    // Put the keyboard inside the panel or modal, on its close button (also after "ลองใหม่" re-renders the retry button away).
    if (moveFocus) {
      this.changeDetector.detectChanges();
      document.querySelector<HTMLElement>(this.wide ? 'section.detail .close' : 'dialog[open] .close')?.focus();
    }
  }

  /** กด Esc เพื่อปิดแผงข้าง (โหมดจอกว้าง) ส่วน modal จอแคบจัดการ Esc เองผ่าน event cancel ของ <dialog> */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.selectedId && this.wide) this.closeDetail();
  }

  /** ปิดรายละเอียดและล้างข้อมูลของสมาชิกที่เลือก พร้อมยกเลิกคำขอที่ค้าง */
  closeDetail(): void {
    this.detailRequest.unsubscribe();
    this.selectedId = '';
    this.detailCells = [];
    this.detailScores = [];
    this.detailDonations = null;
    this.opener?.focus();
    this.opener = null;
  }

  /** สร้างแถวคะแนนทุกรอบของสมาชิกที่เปิดอยู่จากคะแนนดิบ + overview ล่าสุด (ล่าสุดอยู่บน) ไม่ทำอะไรถ้ายังโหลดไม่เสร็จ */
  private rebuildDetailCells(): void {
    if (!this.overview || !this.selectedId || this.detailLoading || this.detailError) return;
    this.detailCells = cellsFor(this.overview.rounds, this.detailScores, this.overview.passThreshold).reverse();
  }

  /** นับจำนวนรอบที่ไม่ผ่านเกณฑ์ (state = fail) ในรายการ cell */
  failCount(cells: ScoreCell[]): number {
    return cells.filter((cell) => cell.state === 'fail').length;
  }
  /** จำนวนรอบที่มีคะแนนตัวเลข (ผ่านหรือไม่ผ่าน) ใช้เป็นตัวหารของ 'ไม่ผ่านเกณฑ์ X จาก Y รอบ' ไม่นับรอบที่ไม่อยู่ในกิลด์ ไม่มีคะแนน หรือยังไม่บันทึก */
  scoredCount(cells: ScoreCell[]): number {
    return cells.filter((cell) => cell.state === 'pass' || cell.state === 'fail').length;
  }
  /** trackBy ของแถวสมาชิก ใช้ memberId เป็นตัวระบุ */
  trackMember(_: number, row: RosterRow): string {
    return row.member.memberId;
  }
  /** trackBy ของรอบ ใช้เลขรอบเป็นตัวระบุ */
  trackRound(_: number, item: { roundNo: number }): number {
    return item.roundNo;
  }

  /** เรียกหลังผู้ดูแลแก้คะแนนหรือยอดบริจาค: โหลดภาพรวมใหม่ และโหลดรายละเอียดของคนที่เปิดอยู่ซ้ำ */
  onAdminChanged(): void {
    this.load();
    if (this.selected) this.open(this.selected, false);
  }
}

/** วิธีสำรองเมื่อไม่มี Clipboard API (เช่นหน้าไม่ใช่ https): ใช้ textarea ชั่วคราวกับ execCommand('copy') */
function copyWithSelection(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch (error) {
    console.warn('Selection clipboard copy failed', error instanceof Error ? error.name : typeof error);
    return false;
  } finally {
    area.remove();
  }
}
