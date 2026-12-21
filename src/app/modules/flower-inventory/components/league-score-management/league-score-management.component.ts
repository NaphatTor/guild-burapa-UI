import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
} from '@angular/core';
import { FormBuilder, FormControl, Validators } from '@angular/forms';
import { Observable, Subscription, concat, tap, toArray } from 'rxjs';
import { PerformanceApiService } from '../../../../core/api/performance-api.service';
import { toApiError } from '../../../../core/api/api-error';
import type {
  CompetitionRound,
  MemberPerformance,
  PerformanceOverview,
  ScoreKind,
  ScoreWrite,
} from '../../../../core/api/api.models';
import { formatNumber, thaiDate, todayIso } from '../../../../shared/performance/league-score-and-donation-display';
import { integerRange, stripDigitGrouping } from '../../../../shared/validation/integer-range.directive';
import { MAX_SCORE, type EntryKind } from '../../../../shared/performance/league-score-entry';
import { PastedScoresDraft } from './league-score-paste/pasted-scores-draft';
import { searchKey } from '../../../../shared/utils/search-text';
import { nextTabIndex, rovingTabIndex } from '../../../../shared/utils/tab-keys';
import { displayName } from '../../../../shared/performance/league-standings-and-history-formatters';
import { translate, type I18nKey } from '../../../../core/i18n/translate';

export type AdminTab = 'scores' | 'round' | 'donation' | 'threshold';

export interface ScoreFormRow {
  memberId: string;
  name: string;
  /** ชื่อในเกมล้วน ใช้จับคู่ตอนวางรายชื่อและคะแนน */
  gameName: string;
  kind: EntryKind;
  scoreControl: FormControl<string>;
  originalKind: EntryKind;
  originalScore: string;
}

const MAX_BATCH = 200;
/** Limits the API enforces (PerformanceRequests): a score or threshold up to 10,000,000 and a round number up to 100,000. */
const MAX_ROUND_NO = 100_000;
/** Donation totals: up to 12 digits (999,999,999,999), well inside the exact integer range of a JS number. */
const MAX_DONATION_DIGITS = 12;
const dateValidators = [Validators.required, Validators.pattern(/^\d{4}-\d{2}-\d{2}$/)];
/** ช่องคะแนนและเลขรอบรับได้ไม่เกิน 8 หลัก (ไม่นับคอมมา) */
const NUMBER_INPUT_MAX_DIGITS = 8;
/** รอบแข่งจัดทุกสัปดาห์ รอบใหม่จึงตั้งวันที่ล่วงหน้า 7 วันจากรอบล่าสุด */
const DAYS_BETWEEN_ROUNDS = 7;
/** ข้อความเตือนคะแนนผิดบอกชื่อไม่เกินเท่านี้ ที่เหลือบอกเป็นจำนวน */
const INVALID_NAMES_SHOWN = 3;
const scoreValidators = [Validators.required, Validators.pattern(/\S/), integerRange(0, MAX_SCORE, NUMBER_INPUT_MAX_DIGITS)];

/** ADMIN tools. Every write goes to the API, which checks the ADMIN role again. */
@Component({
  standalone: false,
  selector: 'app-league-score-management',
  templateUrl: './league-score-management.component.html',
  styleUrls: ['./league-score-management.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class LeagueScoreManagementComponent implements OnChanges, OnDestroy {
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
  /** Loading the rows of the chosen round failed; shown inside the sheet with a retry button. */
  rowsError = '';
  private readonly formBuilder = new FormBuilder().nonNullable;
  readonly newRoundForm = this.formBuilder.group(
    {
      roundNo: this.formBuilder.control('1', {
        updateOn: 'change',
        validators: [Validators.required, Validators.pattern(/\S/), integerRange(1, MAX_ROUND_NO, NUMBER_INPUT_MAX_DIGITS)],
      }),
      date: ['', dateValidators],
    },
    { updateOn: 'submit' },
  );
  readonly editRoundForm = this.formBuilder.group(
    {
      roundNo: this.formBuilder.control(0, { updateOn: 'change', validators: [Validators.required, Validators.min(1)] }),
      date: ['', dateValidators],
    },
    { updateOn: 'submit' },
  );
  readonly donationForm = this.formBuilder.group(
    {
      memberId: this.formBuilder.control('', { updateOn: 'change', validators: Validators.required }),
      total: ['', [Validators.required, Validators.pattern(/\S/), integerRange(0, 10 ** MAX_DONATION_DIGITS - 1, MAX_DONATION_DIGITS)]],
      date: [todayIso(), dateValidators],
    },
    { updateOn: 'submit' },
  );
  readonly thresholdForm = this.formBuilder.group(
    { threshold: ['', scoreValidators] },
    { updateOn: 'submit' },
  );
  /** The admin picked a date by hand; until then the date follows today each time the donation tab opens. */
  donationDateEdited = false;
  confirmLowerTotal = false;
  // Paste names and scores
  /** แผง “วางรายชื่อและคะแนน” เปิดอยู่ (ซ่อนรายการกรอกทีละคนชั่วคราว ข้อความที่วางไม่หายเมื่อปิด) */
  pasteOpen = false;
  /** ข้อความที่วางและตัวอย่างที่ตรวจแล้ว ถือไว้ที่นี่เพื่อไม่ให้หายเมื่อปิดแผงหรือสลับแท็บ (แผงเป็น component ลูกที่ถูกสร้างใหม่) */
  readonly pasteDraft = new PastedScoresDraft();

  readonly thaiDate = thaiDate;
  /** ปุ่มแท็บ พร้อม id ของปุ่มและ panel ที่ผูกกัน (aria-controls / aria-labelledby) */
  readonly tabs: { key: AdminTab; text: string; tabId: string; panelId: string }[] = [
    { key: 'scores', text: 'คะแนนรายรอบ', tabId: 'admin-tab-scores', panelId: 'admin-panel-scores' },
    { key: 'round', text: 'สร้างรอบใหม่', tabId: 'admin-tab-round', panelId: 'admin-panel-round' },
    { key: 'donation', text: 'ยอดบริจาค', tabId: 'admin-tab-donation', panelId: 'admin-panel-donation' },
    { key: 'threshold', text: 'เกณฑ์ผ่าน', tabId: 'admin-tab-threshold', panelId: 'admin-panel-threshold' },
  ];
  readonly kinds: { key: ScoreKind; text: string }[] = [
    { key: 'SCORE', text: 'คะแนน' },
    { key: 'NO_SCORE', text: 'ไม่มีคะแนน' },
    { key: 'ABSENT', text: 'ไม่อยู่' },
  ];
  /** Writes (save, create round, donation, threshold). A reload of the rows must never cancel one of these. */
  private request = new Subscription();
  /** Reading the rows of another round. Kept apart from `request` so a refresh cannot abort a pending write. */
  private rowsRequest = new Subscription();
  private readonly formChanges = new Subscription();
  // Values the form fields were last filled from, so a refresh only overwrites a field when the stored value really changed.
  private seededRoundNo = -1;
  private seededThreshold = -1;
  private seededEditDate = '';

  /** รับ API กับ ChangeDetectorRef สำหรับสั่งวาดหน้าใหม่หลังคำขอ async */
  constructor(
    private readonly api: PerformanceApiService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {
    this.formChanges.add(this.editRoundForm.controls.roundNo.valueChanges.subscribe((roundNo) => this.onEditRoundChange(roundNo)));
    this.formChanges.add(this.donationForm.controls.memberId.valueChanges.subscribe(() => (this.confirmLowerTotal = false)));
  }

  /** เมื่อ overview เปลี่ยน: ตั้งค่าเริ่มต้นของฟอร์มสร้างรอบ (รอบถัดไป วัน +7), เกณฑ์ผ่าน, สมาชิกที่ใช้บันทึกบริจาค และรอบที่เลือก แล้วโหลดฟอร์มคะแนนใหม่เฉพาะเมื่อยังไม่มีรายการที่แก้ค้างอยู่ */
  ngOnChanges(): void {
    const overview = this.overview;
    if (!overview) return;
    // The API does not promise an order: take the newest by roundNo, not the last item.
    const rounds = overview.rounds;
    const newest = this.roundsNewestFirst[0];
    const nextRoundNo = newest ? newest.roundNo + 1 : 1;
    if (nextRoundNo !== this.seededRoundNo) {
      this.seededRoundNo = nextRoundNo;
      this.newRoundForm.setValue({ roundNo: String(nextRoundNo), date: newest ? this.addDays(newest.date, DAYS_BETWEEN_ROUNDS) : todayIso() });
    }
    if (overview.passThreshold !== this.seededThreshold) {
      this.seededThreshold = overview.passThreshold;
      this.thresholdForm.controls.threshold.setValue(String(overview.passThreshold));
    }
    // Default to the first name in the (Thai-sorted) picker, not whichever member the API happened to list first.
    if (!overview.members.some((member) => member.memberId === this.donationForm.controls.memberId.value))
      this.donationForm.controls.memberId.setValue(this.membersByName[0]?.memberId ?? '', { emitEvent: false });
    if (!rounds.some((round) => round.roundNo === this.roundNo)) this.roundNo = newest?.roundNo ?? 0;
    const editing = rounds.find((round) => round.roundNo === this.editRoundForm.controls.roundNo.value);
    if (!editing) this.seedEditRound(newest);
    else if (editing.date !== this.seededEditDate) this.seedEditRound(editing);
    if (!this.dirtyCount) this.loadRound();
  }

  /** ยกเลิก request ที่ค้างอยู่เมื่อออกจากหน้า */
  ngOnDestroy(): void {
    this.request.unsubscribe();
    this.rowsRequest.unsubscribe();
    this.formChanges.unsubscribe();
  }

  /** รายชื่อสมาชิกจาก overview (ว่างถ้ายังไม่โหลด) */
  get members(): MemberPerformance[] {
    return this.overview?.members ?? [];
  }
  /** สมาชิกเรียงตามชื่อแบบพจนานุกรมไทย (เหมือนรายการกรอกคะแนนและหน้าคลังดอกไม้) ใช้ในตัวเลือกสมาชิกของยอดบริจาค */
  get membersByName(): MemberPerformance[] {
    return [...this.members].sort((a, b) => this.memberName(a).localeCompare(this.memberName(b), 'th'));
  }
  /** รอบทั้งหมดเรียงจากเลขรอบมากไปน้อย (ไม่พึ่งลำดับที่ API ส่งมา) ใช้ในตัวเลือกรอบ */
  get roundsNewestFirst(): CompetitionRound[] {
    return [...(this.overview?.rounds ?? [])].sort((a, b) => b.roundNo - a.roundNo);
  }
  /** เลขรอบใหม่ที่กรอก ถ้าเป็นจำนวนเต็มตั้งแต่ 1 (ไม่เกิน 8 หลัก) หรือ null ถ้ายังว่างหรือไม่ถูกต้อง */
  get newRoundNoValue(): number | null {
    const roundNo = this.newRoundForm.controls.roundNo;
    return roundNo.valid ? Number(stripDigitGrouping(roundNo.value)) : null;
  }
  /** ชื่อที่แสดง: ชื่อในเกม และชื่อเล่นในวงเล็บถ้ามี */
  memberName(member: MemberPerformance): string {
    return displayName(member);
  }

  /** แถวที่ผู้ดูแลแก้แล้วต่างจากค่าที่เก็บไว้ (ประเภทเปลี่ยน หรือคะแนนเปลี่ยน) ส่งเฉพาะแถวเหล่านี้ตอนบันทึก */
  get dirtyRows(): ScoreFormRow[] {
    return this.rows.filter(
      (row) =>
        row.kind !== row.originalKind || (row.kind === 'SCORE' && stripDigitGrouping(row.scoreControl.value) !== row.originalScore),
    );
  }
  /** จำนวนแถวที่แก้ค้างอยู่ ใช้เปิดปุ่มบันทึกและกันการโหลดทับ */
  get dirtyCount(): number {
    return this.dirtyRows.length;
  }
  /** จำนวนแถวที่มีการบันทึกแล้ว (ประเภทไม่ว่าง) 0 กับยังไม่บันทึกแยกกัน */
  get recordedCount(): number {
    return this.rows.filter((row) => row.kind !== '').length;
  }
  /** แถวที่เลือกประเภทคะแนนแต่กรอกตัวเลขไม่ถูกต้อง ใช้บล็อกการบันทึก */
  get invalidRows(): ScoreFormRow[] {
    return this.rows.filter((row) => this.hasBadScore(row));
  }
  /** ข้อความที่พิมพ์ค้นหาชื่อสมาชิกเหนือรายการคะแนน (กรองเฉพาะการแสดงผล ไม่กระทบการบันทึก) */
  readonly memberQuery = new FormControl('', { nonNullable: true });
  /** แถวที่ตรงกับคำค้น (ไม่สนตัวพิมพ์เล็กใหญ่) ถ้าไม่พิมพ์อะไรแสดงทุกแถว แถวที่ซ่อนยังอยู่ใน rows จึงยังนับและบันทึกตามปกติ */
  get visibleRows(): ScoreFormRow[] {
    /** NFC + ตัดช่องว่างทั้งหมด + ตัวพิมพ์เล็ก ให้ตรงกับช่องค้นหาในแท็บภาพรวมและหน้าคลังดอกไม้ ("เสี่ยว ฮวา" เจอ "เสี่ยวฮวา") */
    const query = searchKey(this.memberQuery.value);
    return query ? this.rows.filter((row) => searchKey(row.name).includes(query)) : this.rows;
  }
  /** Maximum score shown in the validation message. */
  readonly maxScore = MAX_SCORE;
  /** คะแนนที่พิมพ์อยู่ไม่ใช่จำนวนเต็ม 0..MAX_SCORE: ใช้เตือนทันทีใต้ช่อง (ไม่ผูกกับการกดบันทึก) */
  hasBadScore(row: ScoreFormRow): boolean {
    return row.kind === 'SCORE' && row.scoreControl.invalid;
  }
  /** คะแนนที่กรอกต่ำกว่าเกณฑ์ผ่านหรือไม่ (เฉพาะคะแนนที่กรอกถูกต้อง) ใช้เตือนในฟอร์ม */
  isBelow(row: ScoreFormRow): boolean {
    return (
      row.kind === 'SCORE' &&
      row.scoreControl.valid &&
      Number(stripDigitGrouping(row.scoreControl.value)) < (this.overview?.passThreshold ?? 0)
    );
  }

  /** แท็บนี้คือแท็บที่เลือกอยู่ */
  isTabSelected(tab: AdminTab): boolean {
    return this.tab === tab;
  }
  /** เฉพาะแท็บที่เลือกอยู่กด Tab เข้าถึงได้ แท็บอื่นใช้ลูกศรแทน (WAI-ARIA tabs pattern) */
  tabIndexFor(tab: AdminTab): number {
    return rovingTabIndex(this.isTabSelected(tab));
  }
  /** ซ่อน panel ของแท็บที่ไม่ได้เลือก (ยัง mount ไว้ ฟอร์มที่กรอกค้างจึงไม่หาย) */
  isPanelHidden(tab: AdminTab): boolean {
    return !this.isTabSelected(tab);
  }
  /** มีรอบแข่งอย่างน้อยหนึ่งรอบ */
  get hasRounds(): boolean {
    return !!this.overview?.rounds?.length;
  }
  /** มีคะแนนที่แก้ไว้แต่ยังไม่ได้บันทึก */
  get hasUnsavedEdits(): boolean {
    return this.dirtyCount > 0;
  }
  /** ห้ามเปลี่ยนรอบระหว่างบันทึก มีคะแนนค้าง หรือเปิดโหมดวางอยู่ */
  get roundSelectDisabled(): boolean {
    return this.busy || this.hasUnsavedEdits || this.pasteOpen;
  }
  /** รอบนี้คือรอบที่กำลังกรอกคะแนน */
  isRecordingRound(round: CompetitionRound): boolean {
    return round.roundNo === this.roundNo;
  }
  /** ความคืบหน้าการบันทึกของรอบและเกณฑ์ผ่าน */
  get progressText(): string {
    return translate('perfAdmin.progress', {
      recorded: this.recordedCount,
      total: this.rows.length,
      threshold: formatNumber(this.overview?.passThreshold),
    });
  }
  /** โหลดแถวของรอบเสร็จและไม่มี error */
  get rowsReady(): boolean {
    return !this.rowsLoading && !this.rowsError;
  }
  /** โหลดแถวเสร็จและมีสมาชิกให้กรอกคะแนน */
  get hasLoadedRows(): boolean {
    return this.rowsReady && this.rows.length > 0;
  }
  /** ปุ่มเปิดโหมดวางรายชื่อและคะแนน (ซ่อนเมื่อเปิดอยู่แล้ว) */
  get showPasteOpener(): boolean {
    return !this.pasteOpen && this.hasLoadedRows;
  }
  /** มีข้อความที่วางค้างไว้ และไม่มีคะแนนที่แก้ค้าง */
  get showPasteDraftHint(): boolean {
    return !this.dirtyCount && !!this.pasteDraft.text.value.trim();
  }
  /** พิมพ์ค้นหาชื่อสมาชิกอยู่ */
  get hasMemberQuery(): boolean {
    return !!this.memberQuery.value.trim();
  }
  /** จำนวนที่แสดงจากทั้งหมด และเตือนว่าคะแนนที่แก้ในแถวที่ซ่อนยังอยู่ */
  get memberFilterSummaryText(): string {
    return (
      translate('perfAdmin.showingOf', { shown: this.visibleRows.length, total: this.rows.length }) +
      (this.dirtyCount ? translate('perfAdmin.hiddenEditsKept') : '')
    );
  }
  /** ค้นหาแล้วไม่พบสมาชิก */
  get showMemberNotFound(): boolean {
    return this.rowsReady && this.hasMemberQuery && !this.visibleRows.length;
  }
  /** ข้อความไม่พบสมาชิกตามคำค้น */
  get memberNotFoundText(): string {
    return translate('common.memberNotFoundQuery', { query: this.memberQuery.value.trim() });
  }
  /** id ของช่องคะแนนของสมาชิก (saveScores ใช้ย้าย focus ไปช่องที่ผิด) */
  scoreInputId(row: ScoreFormRow): string {
    return 'score-' + row.memberId;
  }
  /** ประเภทผลนี้คือที่เลือกไว้ในแถว */
  isKindSelected(row: ScoreFormRow, kind: ScoreKind): boolean {
    return row.kind === kind;
  }
  /** กติกาคะแนนที่กรอกได้ */
  get scoreRuleText(): string {
    return translate('perfAdmin.scoreRule', { max: formatNumber(this.maxScore) });
  }
  /** เตือนต่ำกว่าเกณฑ์ (คะแนน 0 ใช้ข้อความเฉพาะ) */
  belowThresholdNoteKey(row: ScoreFormRow): I18nKey {
    return row.scoreControl.value.trim() === '0' ? 'perfAdmin.zeroBelowThreshold' : 'perfAdmin.belowThreshold';
  }
  /** แถวเคยบันทึกไว้แต่ตอนนี้เลือกเป็นว่าง บันทึกแล้วจะล้างผลเดิม */
  willClear(row: ScoreFormRow): boolean {
    return row.kind === '' && row.originalKind !== '';
  }
  /** ปุ่มยกเลิก/บันทึก: ไม่มีอะไรแก้ หรือกำลังบันทึก */
  get editActionsDisabled(): boolean {
    return this.busy || !this.dirtyCount;
  }
  /** ข้อความปุ่มบันทึกคะแนน บอกจำนวนคนที่แก้ถ้ามี */
  get saveScoresLabelText(): string {
    return this.dirtyCount
      ? translate('perfAdmin.saveRoundScoresCount', { round: this.roundNo, count: this.dirtyCount })
      : translate('perfAdmin.saveRoundScores', { round: this.roundNo });
  }
  /** ข้อความปุ่มสร้างรอบ บอกเลขรอบเมื่อกรอกถูกต้อง */
  get createRoundLabelText(): string {
    const roundNo = this.newRoundNoValue;
    return roundNo !== null ? translate('perfAdmin.createRoundNo', { round: roundNo }) : translate('perfAdmin.createRound');
  }
  /** สมาชิกที่เลือกเคยมียอดบริจาค */
  get hasCurrentDonation(): boolean {
    return this.currentDonation !== null;
  }
  /** ยอดบริจาคปัจจุบันของสมาชิกที่เลือก */
  get currentDonationText(): string {
    return translate('perfAdmin.currentDonation', { total: formatNumber(this.currentDonation) });
  }
  /** เตือนว่ายอดใหม่น้อยกว่ายอดเดิม */
  get donationLowerText(): string {
    return translate('perfAdmin.donationLower', { total: formatNumber(this.currentDonation) });
  }
  /** แก้ยอดบริจาคแล้ว ต้องยืนยันยอดที่ต่ำกว่าใหม่อีกครั้ง */
  onDonationTotalInput(): void {
    this.confirmLowerTotal = false;
  }
  /** แอดมินแก้วันที่เอง จึงไม่ตั้งเป็นวันนี้ให้อีกตอนเปิดแท็บ */
  onDonationDateInput(): void {
    this.donationDateEdited = true;
  }

  /** ยอดบริจาคสะสมปัจจุบันของสมาชิกที่เลือก หรือ null ถ้ายังไม่เคยบันทึก */
  get currentDonation(): number | null {
    return this.members.find((member) => member.memberId === this.donationForm.controls.memberId.value)?.donation?.total ?? null;
  }

  /** สลับแท็บเครื่องมือผู้ดูแล และล้างข้อความสถานะเดิม */
  selectTab(tab: AdminTab): void {
    this.tab = tab;
    this.message = '';
    this.errorMessage = '';
    // The page can stay open past midnight; refresh the default date unless the admin chose one.
    if (tab === 'donation' && !this.donationDateEdited) this.donationForm.controls.date.setValue(todayIso());
  }

  /** ปุ่มสร้างรอบใหม่ในหน้าว่าง: สลับไปแท็บสร้างรอบ แล้วพา focus ไปที่ช่องเลขรอบ (ปุ่มเดิมหายไปพร้อมแท็บ) */
  startNewRound(): void {
    this.selectTab('round');
    this.changeDetector.detectChanges();
    document.getElementById('new-round-no')?.focus();
  }

  /** Arrow keys, Home and End move between the four tabs (WAI-ARIA tabs pattern); only the selected tab is in the Tab order. */
  onTabKey(event: KeyboardEvent): void {
    const next = nextTabIndex(event.key, this.tabs.findIndex((item) => item.key === this.tab), this.tabs.length);
    if (next === null) return;
    event.preventDefault();
    const nextTab = this.tabs[next];
    this.selectTab(nextTab.key);
    queueMicrotask(() => document.getElementById(nextTab.tabId)?.focus());
  }

  /** เปลี่ยนรอบที่แก้คะแนน แล้วโหลดฟอร์มของรอบนั้น */
  onRoundChange(roundNo: number | string): void {
    this.roundNo = Number(roundNo);
    this.loadRound();
  }

  /** Fills the form with what is stored for the chosen round. Rounds outside the loaded window are fetched. */
  loadRound(): void {
    const overview = this.overview;
    this.rowsRequest.unsubscribe();
    this.rowsLoading = false;
    this.rowsError = '';
    if (this.pasteDraft.round !== this.roundNo) this.pasteDraft.resetPreview(this.roundNo);
    if (!overview || !this.roundNo) {
      this.rows = [];
      return;
    }
    if (overview.scoreRounds.includes(this.roundNo)) {
      this.rows = this.formRows(overview.members);
      return;
    }
    // Window = this round and every newer one (by roundNo, whatever the API order). A round just created and not in
    // this overview yet counts itself too. The old rows are dropped first so they never sit under the new round's name.
    const known = overview.rounds.some((round) => round.roundNo === this.roundNo);
    const wanted = overview.rounds.filter((round) => round.roundNo >= this.roundNo).length + (known ? 0 : 1);
    this.rows = [];
    this.rowsLoading = true;
    this.rowsRequest = this.api.overview(wanted).subscribe({
      next: (wider) => {
        this.rows = this.formRows(wider.members);
        this.rowsLoading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.rowsLoading = false;
        this.rowsError = `โหลดคะแนนรอบ ${this.roundNo} ไม่สำเร็จ: ${toApiError(error).message}`;
        this.changeDetector.markForCheck();
      },
    });
  }

  /** ปุ่มลองโหลดใหม่ของฟอร์มคะแนน ถ้ารอบนี้ยังไม่อยู่ใน overview (เช่นเพิ่งสร้างแล้วโหลดภาพรวมไม่สำเร็จ) ขอให้หน้าแม่โหลดภาพรวมใหม่ด้วย */
  retryRows(): void {
    if (!this.overview?.rounds.some((round) => round.roundNo === this.roundNo)) this.changed.emit();
    this.loadRound();
  }

  /** ยกเลิกการแก้ไข: คืนค่าเดิมทุกแถวทันที ล้างข้อความผิดพลาดเก่า โหลดฟอร์มของรอบนี้ใหม่ แล้วพา focus ไปที่ตัวเลือกรอบ (ปุ่มยกเลิกจะถูกปิด) */
  cancelEdits(): void {
    this.rows.forEach((row) => {
      row.kind = row.originalKind;
      row.scoreControl.reset(row.originalScore);
      this.syncScoreControl(row);
    });
    this.errorMessage = '';
    this.loadRound();
    this.changeDetector.detectChanges();
    setTimeout(() => {
      const select = document.getElementById('admin-round');
      (select instanceof HTMLSelectElement && !select.disabled
        ? select
        : document.getElementById('admin-tab-scores')
      )?.focus();
    });
  }

  /**
   * กดประเภทเดิมซ้ำเพื่อยกเลิก (ว่าง) ประเภทที่ไม่ใช่ SCORE จะล้างตัวเลขคะแนนทิ้ง
   * "คะแนน" ไม่ยกเลิกตัวเอง: ตัวเลขยังอยู่ในช่อง จึงต้องไม่กลายเป็น CLEAR โดยไม่ตั้งใจ ถ้าจะล้างให้ลบตัวเลขในช่อง
   */
  setKind(row: ScoreFormRow, kind: ScoreKind): void {
    if (kind === 'SCORE' && row.kind === 'SCORE') return;
    row.kind = row.kind === kind ? '' : kind;
    if (kind !== 'SCORE') row.scoreControl.reset('');
    this.syncScoreControl(row);
  }

  updateScore(row: ScoreFormRow, score: string): void {
    const kind = score.trim() ? 'SCORE' : row.kind === 'SCORE' ? '' : row.kind;
    if (kind === row.kind) return;
    row.kind = kind;
    this.syncScoreControl(row);
  }

  /** บันทึกเฉพาะแถวที่แก้ แบ่งส่งทีละไม่เกิน 200 รายการ (MAX_BATCH) ประเภทว่างส่งเป็น CLEAR สำเร็จแล้วตั้งค่า original ให้ตรงกับที่เก็บ */
  saveScores(): void {
    if (this.busy || !this.dirtyCount) return;
    const invalid = this.invalidRows;
    if (invalid.length) {
      // Name the rows (first three, then a count) and put the keyboard on the first one, so a long sheet stays usable.
      const names =
        invalid
          .slice(0, INVALID_NAMES_SHOWN)
          .map((row) => row.name)
          .join(', ') + (invalid.length > INVALID_NAMES_SHOWN ? ` และอีก ${invalid.length - INVALID_NAMES_SHOWN} คน` : '');
      this.errorMessage = `กรอกคะแนนเป็นจำนวนเต็มตั้งแต่ 0 ถึง ${formatNumber(MAX_SCORE)} (${invalid.length} คน): ${names}`;
      invalid.forEach((row) => row.scoreControl.markAsTouched());
      this.changeDetector.detectChanges();
      document.getElementById(this.scoreInputId(invalid[0]))?.focus();
      return;
    }
    const dirty = this.dirtyRows;
    const entries: ScoreWrite[] = dirty.map((row) =>
      row.kind === 'SCORE'
        ? { memberId: row.memberId, kind: 'SCORE', score: Number(stripDigitGrouping(row.scoreControl.value)) }
        : { memberId: row.memberId, kind: row.kind === '' ? 'CLEAR' : row.kind },
    );
    const batch = this.saveInBatches(this.roundNo, entries);
    /** ทำให้แถวตรงกับค่าที่เก็บแล้ว (ประเภทและคะแนนปัจจุบันกลายเป็นค่าเดิม) */
    const markSaved = (row: ScoreFormRow) => {
      row.originalKind = row.kind;
      row.originalScore = row.kind === 'SCORE' ? stripDigitGrouping(row.scoreControl.value) : '';
    };
    this.run(
      batch.request,
      () => {
        this.rows.forEach(markSaved);
        return `บันทึกคะแนนรอบ ${this.roundNo} แล้ว ${entries.length} คน`;
      },
      undefined,
      (message) => {
        if (!batch.savedCount()) return message;
        // A later batch failed after earlier ones were stored: keep only the unsaved rows dirty and refresh the overview.
        dirty.slice(0, batch.savedCount()).forEach(markSaved);
        this.changed.emit();
        return `บันทึกคะแนนรอบ ${this.roundNo} แล้ว ${batch.savedCount()} คน แต่อีก ${entries.length - batch.savedCount()} คนยังไม่ได้บันทึก (${message}) กดบันทึกอีกครั้งเพื่อส่งส่วนที่เหลือ`;
      },
    );
  }

  /** สร้างรอบใหม่หลังตรวจเลขรอบและรูปแบบวันที่ ถ้าเลขรอบซ้ำ API ตอบ CONFLICT แล้วแสดงข้อความให้เลือกเลขอื่น */
  createRound(): void {
    if (this.busy) return;
    this.newRoundForm.markAllAsTouched();
    const roundNo = this.newRoundNoValue;
    const date = this.newRoundForm.controls.date.value;
    if (roundNo === null || this.newRoundForm.invalid) {
      this.errorMessage = `กรอกเลขรอบเป็นจำนวนเต็มตั้งแต่ 1 ถึง ${formatNumber(MAX_ROUND_NO)} และเลือกวันที่แข่ง`;
      return;
    }
    // Creating a round empties the score sheet; ask first instead of dropping unsaved edits silently.
    if (
      this.dirtyCount &&
      !window.confirm(
        `คะแนนรอบ ${this.roundNo} ที่แก้ไว้ ${this.dirtyCount} คนยังไม่ได้บันทึก ถ้าสร้างรอบใหม่ รายการที่แก้จะหายไป ต้องการสร้างรอบต่อใช่ไหม?`,
      )
    )
      return;
    this.run(
      this.api.createRound({ roundNo, date: date }),
      () => {
        // The new round has no scores yet: load its (empty) sheet now instead of showing the previous round's numbers under the
        // new round's name. The sheet fetches on its own, so a failed overview reload ends in an error with retry, not a spinner.
        this.roundNo = roundNo;
        this.tab = 'scores';
        this.loadRound();
        return `สร้างรอบ ${roundNo} (${thaiDate(date)}) แล้ว`;
      },
      'มีรอบนี้อยู่แล้ว เลือกเลขรอบอื่น',
    );
  }

  /** เลือกรอบที่จะแก้วันที่ แล้วเติมวันที่เดิมของรอบนั้นลงในช่อง */
  onEditRoundChange(roundNo: number | string): void {
    this.seedEditRound(this.overview?.rounds.find((round) => round.roundNo === Number(roundNo)));
  }

  /** แก้วันที่ของรอบที่มีอยู่ (PATCH) สำเร็จแล้วส่ง changed ให้หน้าแม่โหลดภาพรวมใหม่ */
  saveRoundDate(): void {
    if (this.busy) return;
    this.editRoundForm.markAllAsTouched();
    const { roundNo, date } = this.editRoundForm.getRawValue();
    const round = this.overview?.rounds.find((item) => item.roundNo === roundNo);
    if (!round || this.editRoundForm.invalid) {
      this.errorMessage = 'เลือกรอบและวันที่แข่งใหม่ให้ครบ';
      return;
    }
    if (date === round.date) {
      this.errorMessage = `รอบ ${roundNo} เป็นวันที่ ${thaiDate(date)} อยู่แล้ว เลือกวันที่อื่น`;
      return;
    }
    this.run(this.api.updateRoundDate(roundNo, date), () => `แก้วันที่รอบ ${roundNo} เป็น ${thaiDate(date)} แล้ว`);
  }

  /** เพิ่มยอดบริจาคสะสมเป็น snapshot ใหม่ (ไม่ใช่ยอดที่บวกเพิ่ม) ถ้ายอดต่ำกว่าเดิมต้องกดยืนยันอีกครั้งก่อนบันทึก */
  addDonation(): void {
    if (this.busy) return;
    this.donationForm.markAllAsTouched();
    const { memberId, total: rawTotal, date } = this.donationForm.getRawValue();
    if (this.donationForm.controls.memberId.invalid || this.donationForm.controls.date.invalid) {
      this.errorMessage = 'เลือกสมาชิก กรอกยอดสะสมเป็นจำนวนเต็ม และเลือกวันที่';
      return;
    }
    if (this.donationForm.controls.total.invalid) {
      this.errorMessage = `กรอกยอดสะสมเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป ไม่เกิน ${MAX_DONATION_DIGITS} หลัก`;
      return;
    }
    const total = Number(stripDigitGrouping(rawTotal));
    const current = this.currentDonation;
    // Cumulative totals do not normally go down; ask once before storing a lower value.
    if (current !== null && total < current && !this.confirmLowerTotal) {
      this.confirmLowerTotal = true;
      return;
    }
    this.run(this.api.addDonation(memberId, { total, recordedOn: date }), () => {
      this.donationForm.controls.total.reset();
      this.confirmLowerTotal = false;
      return `บันทึกยอดบริจาคสะสม ${formatNumber(total)} แล้ว`;
    });
  }

  /** บันทึกเกณฑ์ผ่านเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป */
  saveThreshold(): void {
    if (this.busy) return;
    this.thresholdForm.markAllAsTouched();
    // Same cap as a score: a threshold above the highest possible score would fail everyone.
    const threshold = this.thresholdForm.controls.threshold.value;
    if (this.thresholdForm.invalid) {
      this.errorMessage = `กรอกเกณฑ์เป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป ไม่เกิน ${formatNumber(MAX_SCORE)}`;
      return;
    }
    const value = Number(stripDigitGrouping(threshold));
    this.run(this.api.saveThreshold(value), () => `ตั้งเกณฑ์ผ่านเป็น ${formatNumber(value)} คะแนนแล้ว`);
  }

  // ---------- วางรายชื่อและคะแนน ----------

  /** เปิดปุ่มวางได้เมื่อโหลดรายชื่อรอบนี้แล้ว และไม่มีคะแนนที่กรอกทีละคนค้างอยู่ (กันสองทางเขียนทับกัน) */
  get canPaste(): boolean {
    return !this.busy && !this.rowsLoading && !this.rowsError && this.rows.length > 0 && !this.dirtyCount;
  }

  /** เปิดแผงวางข้อความ (ข้อความและตัวอย่างเดิมยังอยู่) แล้วพา focus ไปที่ช่องวาง */
  openPaste(): void {
    if (!this.canPaste) return;
    this.pasteOpen = true;
    this.message = '';
    this.errorMessage = '';
    this.changeDetector.detectChanges();
    document.getElementById('paste-text')?.focus();
  }

  /** ล้างข้อความแจ้งผลเดิมเมื่อแอดมินกดตรวจรายการที่วาง */
  clearMessages(): void {
    this.message = '';
    this.errorMessage = '';
  }

  /** ปิดแผงกลับไปกรอกทีละคน ข้อความที่วางยังเก็บไว้ (ล้างเองด้วยปุ่มล้างข้อความ) */
  closePaste(): void {
    this.pasteOpen = false;
    this.errorMessage = '';
    this.changeDetector.detectChanges();
    document.getElementById('paste-open')?.focus();
  }

  /**
   * ส่งเฉพาะแถวที่เลือกและคะแนนเปลี่ยนผ่าน API บันทึกคะแนนรายรอบเดิม (PUT .../rounds/{roundNo}/scores) ทีละไม่เกิน 200 คน
   * สมาชิกที่ไม่อยู่ในข้อความไม่ถูกส่งไป คะแนนเดิมจึงคงอยู่ ถ้าไม่สำเร็จข้อความและตัวอย่างยังอยู่ให้ลองใหม่
   */
  confirmPaste(): void {
    const draft = this.pasteDraft;
    if (draft.isLocked(this.busy) || draft.round !== this.roundNo) return;
    const entries = draft.entriesToSave;
    if (!entries.length) return;
    const roundNo = this.roundNo;
    const batch = this.saveInBatches(roundNo, entries);
    /** ทำให้ฟอร์มกรอกทีละคนและค่าเดิมในตัวอย่างตรงกับที่บันทึกแล้ว */
    const markSaved = (entry: ScoreWrite) => {
      const score = entry.kind === 'SCORE' ? String(entry.score) : '';
      draft.markSaved(entry.memberId, score);
      const formRow = this.rows.find((row) => row.memberId === entry.memberId);
      if (formRow) {
        formRow.kind = 'SCORE';
        formRow.scoreControl.reset(score);
        this.syncScoreControl(formRow);
        formRow.originalKind = 'SCORE';
        formRow.originalScore = score;
      }
    };
    const skipped = draft.rows.length - entries.length;
    this.run(
      batch.request,
      () => {
        entries.forEach(markSaved);
        this.pasteOpen = false;
        draft.clear(this.roundNo);
        return (
          `วางคะแนนรอบ ${roundNo}: บันทึกสำเร็จ ${entries.length} คน` +
          (skipped ? ` (ไม่ได้บันทึก ${skipped} บรรทัดที่ข้าม คะแนนเท่าเดิม หรือมีปัญหา)` : '')
        );
      },
      undefined,
      (message) => {
        if (!batch.savedCount()) return `บันทึกคะแนนที่วางไม่สำเร็จ (${message}) ข้อความและตัวอย่างยังอยู่ กดยืนยันอีกครั้งเพื่อลองใหม่`;
        entries.slice(0, batch.savedCount()).forEach(markSaved);
        this.changed.emit();
        return `วางคะแนนรอบ ${roundNo}: บันทึกสำเร็จ ${batch.savedCount()} คน แต่อีก ${entries.length - batch.savedCount()} คนยังไม่ได้บันทึก (${message}) กดยืนยันอีกครั้งเพื่อส่งส่วนที่เหลือ`;
      },
    );
  }

  /**
   * แบ่ง entries ส่งทีละไม่เกิน MAX_BATCH รายการต่อกันตามลำดับ
   * savedCount() บอกจำนวนที่บันทึกสำเร็จแล้ว ใช้ตอนชุดหลังล้มเหลวเพื่อเก็บเฉพาะแถวที่ยังไม่ได้บันทึก
   */
  private saveInBatches(roundNo: number, entries: ScoreWrite[]): { request: Observable<void[]>; savedCount: () => number } {
    let saved = 0;
    const batches: Observable<void>[] = [];
    for (let start = 0; start < entries.length; start += MAX_BATCH) {
      const chunk = entries.slice(start, start + MAX_BATCH);
      batches.push(this.api.saveScores(roundNo, chunk).pipe(tap({ complete: () => (saved += chunk.length) })));
    }
    return { request: concat(...batches).pipe(toArray()), savedCount: () => saved };
  }

  /** trackBy ของแถวฟอร์มคะแนน ใช้ memberId */
  trackMember(_: number, row: ScoreFormRow): string {
    return row.memberId;
  }

  /** ตัวช่วยกลางสำหรับทุกคำสั่งเขียน: ยกเลิกคำขอเก่า ตั้ง busy, เมื่อสำเร็จแสดงข้อความและส่ง changed ให้หน้าแม่โหลดใหม่, เมื่อพลาดแสดงข้อความจาก API (CONFLICT ใช้ conflictMessage ถ้าคำสั่งนั้นระบุไว้) */
  private run<T>(
    operation: Observable<T>,
    done: () => string,
    conflictMessage?: string,
    failed?: (message: string) => string,
  ): void {
    this.request.unsubscribe();
    this.setBusy(true);
    this.message = '';
    this.errorMessage = '';
    this.request = operation.subscribe({
      next: () => {
        this.setBusy(false);
        this.message = done();
        this.changed.emit();
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.setBusy(false);
        const apiError = toApiError(error);
        const message = apiError.code === 'CONFLICT' && conflictMessage ? conflictMessage : apiError.message;
        this.errorMessage = failed ? failed(message) : message;
        this.changeDetector.markForCheck();
      },
    });
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    for (const control of [this.newRoundForm, this.editRoundForm, this.donationForm, this.thresholdForm, this.pasteDraft.text]) {
      if (busy) control.disable({ emitEvent: false });
      else control.enable({ emitEvent: false });
    }
    this.rows.forEach((row) => this.syncScoreControl(row));
  }

  private syncScoreControl(row: ScoreFormRow): void {
    row.scoreControl.setValidators(row.kind === 'SCORE' ? scoreValidators : null);
    if (this.busy || (row.kind !== '' && row.kind !== 'SCORE')) row.scoreControl.disable({ emitEvent: false });
    else row.scoreControl.enable({ emitEvent: false });
  }

  /** สร้างแถวฟอร์มของรอบที่เลือกจากค่าที่เก็บไว้ เรียงตามชื่อ (ยังไม่บันทึก = ประเภทว่าง) */
  private formRows(members: MemberPerformance[]): ScoreFormRow[] {
    return members
      .map((member) => {
        const stored = member.scores.find((score) => score.roundNo === this.roundNo);
        const kind: EntryKind = stored?.kind ?? '';
        const score = stored?.kind === 'SCORE' && stored.score !== null ? String(stored.score) : '';
        return {
          memberId: member.memberId,
          name: this.memberName(member),
          gameName: member.gameName,
          kind,
          scoreControl: this.formBuilder.control(
            { value: score, disabled: this.busy || (kind !== '' && kind !== 'SCORE') },
            kind === 'SCORE' ? scoreValidators : null,
          ),
          originalKind: kind,
          originalScore: score,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'th'));
  }

  /** ตั้งรอบที่จะแก้วันที่ และเติมวันที่ที่เก็บไว้ของรอบนั้น (ไม่มีรอบ = ล้างค่า) */
  private seedEditRound(round: CompetitionRound | undefined): void {
    this.seededEditDate = round?.date ?? '';
    this.editRoundForm.setValue({ roundNo: round?.roundNo ?? 0, date: this.seededEditDate }, { emitEvent: false });
  }

  /** บวกวันให้วันที่ ISO (YYYY-MM-DD) ถ้ารูปแบบผิดใช้วันนี้แทน */
  private addDays(iso: string, days: number): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!match) return todayIso();
    return todayIso(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  }
}
