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
import { FormBuilder, FormControl } from '@angular/forms';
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
import { stripDigitGrouping } from '../../../../shared/validation/integer-range.directive';
import { matchByGameName, parsePastedScores, type PasteParseIssue } from '../../../../shared/performance/pasted-league-score-parser';

export type AdminTab = 'scores' | 'round' | 'donation' | 'threshold';
type EntryKind = ScoreKind | '';

export interface ScoreFormRow {
  memberId: string;
  name: string;
  /** ชื่อในเกมล้วน ใช้จับคู่ตอนวางรายชื่อและคะแนน */
  gameName: string;
  kind: EntryKind;
  score: string;
  originalKind: EntryKind;
  originalScore: string;
}

/** หนึ่งบรรทัดในตัวอย่างก่อนบันทึกของ “วางรายชื่อและคะแนน” */
export interface PastePreviewRow {
  lineNo: number;
  text: string;
  name: string;
  scoreText: string;
  score: number | null;
  parseIssue: PasteParseIssue | null;
  /** จำนวนสมาชิกที่ชื่อในเกมตรงกับชื่อที่วาง (0 = ไม่พบ, >1 = ชื่อซ้ำกันหลายคน) */
  matchCount: number;
  /** สมาชิกที่ให้แอดมินเลือกเองเมื่อจับคู่อัตโนมัติไม่ได้ (คนที่ชื่อตรง หรือทุกคนถ้าไม่พบ) */
  choices: { memberId: string; name: string }[];
  /** สมาชิกที่จะบันทึก ('' = ยังไม่ได้เลือก) */
  memberId: string;
  /** แอดมินเลือกให้บันทึกแถวนี้ (ติ๊กออก = ข้าม) */
  include: boolean;
}

const MAX_BATCH = 200;
/** Limits the API enforces (PerformanceRequests): a score or threshold up to 10,000,000 and a round number up to 100,000. */
const MAX_SCORE = 10_000_000;
const MAX_ROUND_NO = 100_000;
/** Donation totals: up to 12 digits (999,999,999,999), well inside the exact integer range of a JS number. */
const MAX_DONATION_DIGITS = 12;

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
  /** Set after a save was blocked by invalid scores, so only then are the bad inputs marked aria-invalid. */
  scoresChecked = false;
  private readonly formBuilder = new FormBuilder().nonNullable;
  readonly newRoundForm = this.formBuilder.group(
    { roundNo: this.formBuilder.control('1', { updateOn: 'change' }), date: '' },
    { updateOn: 'submit' },
  );
  readonly editRoundForm = this.formBuilder.group(
    { roundNo: this.formBuilder.control(0, { updateOn: 'change' }), date: '' },
    { updateOn: 'submit' },
  );
  readonly donationForm = this.formBuilder.group(
    { memberId: this.formBuilder.control('', { updateOn: 'change' }), total: '', date: todayIso() },
    { updateOn: 'submit' },
  );
  readonly thresholdForm = this.formBuilder.group({ threshold: '' }, { updateOn: 'submit' });
  /** The admin picked a date by hand; until then the date follows today each time the donation tab opens. */
  donationDateEdited = false;
  confirmLowerTotal = false;
  // Paste names and scores
  /** แผง “วางรายชื่อและคะแนน” เปิดอยู่ (ซ่อนรายการกรอกทีละคนชั่วคราว ข้อความที่วางไม่หายเมื่อปิด) */
  pasteOpen = false;
  readonly pasteText = new FormControl('', { nonNullable: true });
  /** ข้อความที่ใช้สร้างตัวอย่างล่าสุด null = ยังไม่ได้ตรวจ ถ้าต่างจาก pasteText ต้องตรวจใหม่ก่อนบันทึก */
  pasteCheckedText: string | null = null;
  /** รอบที่ตัวอย่างนี้ตรวจไว้ ถ้ารอบเปลี่ยนตัวอย่างใช้ไม่ได้แล้ว */
  pasteRound = 0;
  pasteRows: PastePreviewRow[] = [];
  pasteNote = '';
  /** คะแนนที่เก็บไว้ของแต่ละสมาชิก ณ ตอนตรวจ (ใช้แสดงคะแนนเดิมและตัดคนที่คะแนนเท่าเดิมออก) */
  private pasteBaseline = new Map<string, { kind: EntryKind; score: string }>();

  readonly thaiDate = thaiDate;
  readonly formatNumber = formatNumber;
  readonly tabs: { key: AdminTab; text: string }[] = [
    { key: 'scores', text: 'คะแนนรายรอบ' },
    { key: 'round', text: 'สร้างรอบใหม่' },
    { key: 'donation', text: 'ยอดบริจาค' },
    { key: 'threshold', text: 'เกณฑ์ผ่าน' },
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
      this.newRoundForm.setValue({ roundNo: String(nextRoundNo), date: newest ? this.addDays(newest.date, 7) : todayIso() });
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
    // Same parsing as the live field check (appIntegerRange): "1,000" is a valid round number, not an empty one.
    const text = stripDigitGrouping(this.newRoundForm.controls.roundNo.value);
    return /^\d{1,8}$/.test(text) && Number(text) >= 1 && Number(text) <= MAX_ROUND_NO ? Number(text) : null;
  }
  /** ชื่อที่แสดง: ชื่อในเกม และชื่อเล่นในวงเล็บถ้ามี */
  memberName(member: MemberPerformance): string {
    return member.nickname ? `${member.gameName} (${member.nickname})` : member.gameName;
  }

  /** แถวที่ผู้ดูแลแก้แล้วต่างจากค่าที่เก็บไว้ (ประเภทเปลี่ยน หรือคะแนนเปลี่ยน) ส่งเฉพาะแถวเหล่านี้ตอนบันทึก */
  get dirtyRows(): ScoreFormRow[] {
    return this.rows.filter(
      (row) =>
        row.kind !== row.originalKind || (row.kind === 'SCORE' && stripDigitGrouping(row.score) !== row.originalScore),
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
    return this.rows.filter((row) => row.kind === 'SCORE' && !this.validScore(row.score));
  }
  /** แถวนี้ถูกบล็อกการบันทึกเพราะคะแนนไม่ถูกต้อง (แสดงหลังกดบันทึกแล้วเท่านั้น) ใช้ตั้ง aria-invalid */
  isInvalid(row: ScoreFormRow): boolean {
    return this.scoresChecked && row.kind === 'SCORE' && !this.validScore(row.score);
  }
  /** ข้อความที่พิมพ์ค้นหาชื่อสมาชิกเหนือรายการคะแนน (กรองเฉพาะการแสดงผล ไม่กระทบการบันทึก) */
  readonly memberQuery = new FormControl('', { nonNullable: true });
  /** แถวที่ตรงกับคำค้น (ไม่สนตัวพิมพ์เล็กใหญ่) ถ้าไม่พิมพ์อะไรแสดงทุกแถว แถวที่ซ่อนยังอยู่ใน rows จึงยังนับและบันทึกตามปกติ */
  get visibleRows(): ScoreFormRow[] {
    /** NFC + ตัดช่องว่างทั้งหมด + ตัวพิมพ์เล็ก ให้ตรงกับช่องค้นหาในแท็บภาพรวมและหน้าคลังดอกไม้ ("เสี่ยว ฮวา" เจอ "เสี่ยวฮวา") */
    const normalize = (value: string) => value.normalize('NFC').replace(/\s/gu, '').toLocaleLowerCase();
    const query = normalize(this.memberQuery.value);
    return query ? this.rows.filter((row) => normalize(row.name).includes(query)) : this.rows;
  }
  /** Limits handed to appIntegerRange so the live check uses the same bounds as the save-time check. */
  readonly maxScore = MAX_SCORE;
  readonly maxRoundNo = MAX_ROUND_NO;
  readonly maxDonation = 10 ** MAX_DONATION_DIGITS - 1;
  /** คะแนนที่พิมพ์อยู่ไม่ใช่จำนวนเต็ม 0..MAX_SCORE: ใช้เตือนทันทีใต้ช่อง (ไม่ผูกกับการกดบันทึก) */
  hasBadScore(row: ScoreFormRow): boolean {
    return row.kind === 'SCORE' && !this.validScore(row.score);
  }
  /** คะแนนที่กรอกต่ำกว่าเกณฑ์ผ่านหรือไม่ (เฉพาะคะแนนที่กรอกถูกต้อง) ใช้เตือนในฟอร์ม */
  isBelow(row: ScoreFormRow): boolean {
    return (
      row.kind === 'SCORE' &&
      this.validScore(row.score) &&
      Number(stripDigitGrouping(row.score)) < (this.overview?.passThreshold ?? 0)
    );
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
    const index = this.tabs.findIndex((item) => item.key === this.tab);
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % this.tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + this.tabs.length) % this.tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = this.tabs.length - 1;
    else return;
    event.preventDefault();
    this.selectTab(this.tabs[next].key);
    queueMicrotask(() => document.getElementById('admin-tab-' + this.tab)?.focus());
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
    this.scoresChecked = false;
    if (this.pasteRound !== this.roundNo) this.resetPastePreview();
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
      row.score = row.originalScore;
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
    if (kind !== 'SCORE') row.score = '';
  }

  updateScore(row: ScoreFormRow, score: string): void {
    row.score = score;
    if (score.trim()) row.kind = 'SCORE';
    else if (row.kind === 'SCORE') row.kind = '';
  }

  /** บันทึกเฉพาะแถวที่แก้ แบ่งส่งทีละไม่เกิน 200 รายการ (MAX_BATCH) ประเภทว่างส่งเป็น CLEAR สำเร็จแล้วตั้งค่า original ให้ตรงกับที่เก็บ */
  saveScores(): void {
    if (this.busy || !this.dirtyCount) return;
    const invalid = this.invalidRows;
    if (invalid.length) {
      // Name the rows (first three, then a count) and put the keyboard on the first one, so a long sheet stays usable.
      const names =
        invalid
          .slice(0, 3)
          .map((row) => row.name)
          .join(', ') + (invalid.length > 3 ? ` และอีก ${invalid.length - 3} คน` : '');
      this.errorMessage = `กรอกคะแนนเป็นจำนวนเต็มตั้งแต่ 0 ถึง ${formatNumber(MAX_SCORE)} (${invalid.length} คน): ${names}`;
      this.scoresChecked = true;
      this.changeDetector.detectChanges();
      document.getElementById('score-' + invalid[0].memberId)?.focus();
      return;
    }
    const dirty = this.dirtyRows;
    const entries: ScoreWrite[] = dirty.map((row) =>
      row.kind === 'SCORE'
        ? { memberId: row.memberId, kind: 'SCORE', score: Number(stripDigitGrouping(row.score)) }
        : { memberId: row.memberId, kind: row.kind === '' ? 'CLEAR' : row.kind },
    );
    const batches: Observable<void>[] = [];
    let savedCount = 0;
    for (let start = 0; start < entries.length; start += MAX_BATCH) {
      const chunk = entries.slice(start, start + MAX_BATCH);
      batches.push(
        this.api.saveScores(this.roundNo, chunk).pipe(
          tap({
            complete: () => {
              savedCount += chunk.length;
            },
          }),
        ),
      );
    }
    /** ทำให้แถวตรงกับค่าที่เก็บแล้ว (ประเภทและคะแนนปัจจุบันกลายเป็นค่าเดิม) */
    const markSaved = (row: ScoreFormRow) => {
      row.originalKind = row.kind;
      row.originalScore = row.kind === 'SCORE' ? stripDigitGrouping(row.score) : '';
    };
    this.run(
      concat(...batches).pipe(toArray()),
      () => {
        this.rows.forEach(markSaved);
        return `บันทึกคะแนนรอบ ${this.roundNo} แล้ว ${entries.length} คน`;
      },
      undefined,
      (message) => {
        if (!savedCount) return message;
        // A later batch failed after earlier ones were stored: keep only the unsaved rows dirty and refresh the overview.
        dirty.slice(0, savedCount).forEach(markSaved);
        this.changed.emit();
        return `บันทึกคะแนนรอบ ${this.roundNo} แล้ว ${savedCount} คน แต่อีก ${entries.length - savedCount} คนยังไม่ได้บันทึก (${message}) กดบันทึกอีกครั้งเพื่อส่งส่วนที่เหลือ`;
      },
    );
  }

  /** สร้างรอบใหม่หลังตรวจเลขรอบและรูปแบบวันที่ ถ้าเลขรอบซ้ำ API ตอบ CONFLICT แล้วแสดงข้อความให้เลือกเลขอื่น */
  createRound(): void {
    if (this.busy) return;
    const roundNo = this.newRoundNoValue;
    const date = this.newRoundForm.controls.date.value;
    if (roundNo === null || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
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
    const { roundNo, date } = this.editRoundForm.getRawValue();
    const round = this.overview?.rounds.find((item) => item.roundNo === roundNo);
    if (!round || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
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
    const { memberId, total: rawTotal, date } = this.donationForm.getRawValue();
    if (!memberId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      this.errorMessage = 'เลือกสมาชิก กรอกยอดสะสมเป็นจำนวนเต็ม และเลือกวันที่';
      return;
    }
    if (!new RegExp(`^\\d{1,${MAX_DONATION_DIGITS}}$`).test(stripDigitGrouping(rawTotal))) {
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
    // Same cap as a score: a threshold above the highest possible score would fail everyone.
    const threshold = this.thresholdForm.controls.threshold.value;
    if (!this.validScore(threshold)) {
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

  /** ปิดแผงกลับไปกรอกทีละคน ข้อความที่วางยังเก็บไว้ (ล้างเองด้วยปุ่มล้างข้อความ) */
  closePaste(): void {
    this.pasteOpen = false;
    this.errorMessage = '';
    this.changeDetector.detectChanges();
    document.getElementById('paste-open')?.focus();
  }

  /** ล้างข้อความและตัวอย่าง */
  clearPaste(): void {
    this.pasteText.reset();
    this.resetPastePreview();
  }

  /** อ่านข้อความ จับคู่ชื่อในเกมกับสมาชิกที่ยังอยู่ในกิลด์ แล้วสร้างตัวอย่างพร้อมปัญหาของแต่ละแถว */
  checkPaste(): void {
    this.errorMessage = '';
    this.message = '';
    const parsed = parsePastedScores(this.pasteText.value, MAX_SCORE);
    this.pasteBaseline = new Map(
      this.rows.map((row) => [row.memberId, { kind: row.originalKind, score: row.originalScore }]),
    );
    this.pasteRound = this.roundNo;
    this.pasteCheckedText = this.pasteText.value;
    const everyone = this.rows.map((row) => ({ memberId: row.memberId, name: row.name }));
    this.pasteRows = parsed.map((line) => {
      // An unreadable line has the whole text as its "name": do not try to match it to a member.
      const matches = line.name && line.issue !== 'format' ? matchByGameName(line.name, this.rows) : [];
      return {
        lineNo: line.lineNo,
        text: line.text,
        name: line.name,
        scoreText: line.scoreText,
        score: line.score,
        parseIssue: line.issue,
        matchCount: matches.length,
        choices: matches.length > 1 ? matches.map((row) => ({ memberId: row.memberId, name: row.name })) : everyone,
        memberId: matches.length === 1 ? matches[0].memberId : '',
        include: false,
      };
    });
    // ติ๊กให้อัตโนมัติเฉพาะแถวที่ไม่มีปัญหาเลย แถวที่สมาชิกซ้ำกันปล่อยให้แอดมินเลือกเองว่าจะเก็บบรรทัดไหน
    this.pasteRows.forEach((row) => {
      row.include = this.pasteUsable(row) && !this.pasteSameMember(row).length;
    });
    this.pasteNote = this.pasteRows.length ? '' : 'ไม่พบรายชื่อและคะแนนในข้อความ วางข้อความก่อนแล้วกดตรวจ';
  }

  /** แอดมินเลือกสมาชิกเองให้แถวที่ชื่อไม่ตรงหรือตรงหลายคน ถ้าชนกับแถวอื่นที่ติ๊กไว้แล้วจะไม่ติ๊กให้ */
  choosePasteMember(row: PastePreviewRow, memberId: string): void {
    row.memberId = memberId ?? '';
    row.include = this.pasteUsable(row) && !this.pasteConflicts(row);
  }

  /** ติ๊ก/ไม่ติ๊กบันทึกแถวนี้ */
  togglePaste(row: PastePreviewRow, include: boolean): void {
    row.include = include && this.canIncludePaste(row);
  }

  /** ข้อความถูกแก้หลังตรวจแล้ว ต้องกดตรวจใหม่ก่อนบันทึก */
  get pasteStale(): boolean {
    return this.pasteCheckedText !== null && this.pasteText.value !== this.pasteCheckedText;
  }

  /** แถวมีสมาชิก และคะแนนถูกต้อง (ยังไม่ดูเรื่องซ้ำ) */
  pasteUsable(row: PastePreviewRow): boolean {
    return !row.parseIssue && row.score !== null && row.memberId !== '';
  }
  /** บรรทัดอื่นที่ชี้ไปสมาชิกคนเดียวกัน */
  pasteSameMember(row: PastePreviewRow): PastePreviewRow[] {
    return row.memberId ? this.pasteRows.filter((other) => other !== row && other.memberId === row.memberId) : [];
  }
  /** มีบรรทัดอื่นของสมาชิกคนเดียวกันที่ติ๊กบันทึกอยู่ */
  private pasteConflicts(row: PastePreviewRow): boolean {
    return this.pasteSameMember(row).some((other) => other.include);
  }
  /** ติ๊กบันทึกได้: ข้อมูลครบ และไม่มีบรรทัดอื่นของคนเดียวกันที่ติ๊กไว้ */
  canIncludePaste(row: PastePreviewRow): boolean {
    return this.pasteUsable(row) && !this.pasteConflicts(row);
  }

  /** ชื่อที่แสดงของสมาชิกที่จับคู่ได้ในแถวนี้ */
  pasteMemberName(row: PastePreviewRow): string {
    return this.rows.find((item) => item.memberId === row.memberId)?.name ?? row.name;
  }

  /** คะแนนเดิมของสมาชิกในแถวนี้ (ข้อความสำหรับแสดง) */
  pasteOld(row: PastePreviewRow): string {
    if (!row.memberId) return '—';
    const old = this.pasteBaseline.get(row.memberId);
    if (!old || old.kind === '') return 'ยังไม่บันทึก';
    if (old.kind === 'SCORE') return formatNumber(Number(old.score));
    return old.kind === 'NO_SCORE' ? 'ไม่มีคะแนน' : 'ไม่อยู่';
  }
  /** คะแนนใหม่ต่างจากที่เก็บไว้ (ต่างประเภท หรือคนละตัวเลข 0 กับยังไม่บันทึกถือว่าต่างกัน) */
  pasteChanged(row: PastePreviewRow): boolean {
    if (row.score === null || !row.memberId) return false;
    const old = this.pasteBaseline.get(row.memberId);
    return !old || old.kind !== 'SCORE' || old.score !== String(row.score);
  }
  /** ปัญหาของแถวที่ต้องให้แอดมินดู (ว่าง = ใช้ได้) */
  pasteProblems(row: PastePreviewRow): string[] {
    const problems: string[] = [];
    if (row.parseIssue === 'format') problems.push('อ่านบรรทัดนี้ไม่ได้ ใช้ ชื่อ⇥คะแนน, ชื่อ,คะแนน หรือ | อันดับ | ชื่อ | คะแนน |');
    if (row.parseIssue === 'missingName') problems.push('ไม่มีชื่อ');
    if (row.parseIssue === 'missingScore') problems.push('ไม่มีข้อมูลคะแนน');
    if (row.parseIssue === 'badScore')
      problems.push(`คะแนนไม่ถูกต้อง “${row.scoreText}” ต้องเป็นจำนวนเต็ม 0 ถึง ${formatNumber(MAX_SCORE)}`);
    // A line that could not be read gets only the format message: "name not found" would point at the wrong fix.
    if (row.name && !row.memberId && row.parseIssue !== 'format') {
      problems.push(
        row.matchCount > 1
          ? `ชื่อนี้ตรงกับสมาชิก ${row.matchCount} คน เลือกให้ถูกคน`
          : 'ไม่พบชื่อนี้ในสมาชิกที่ยังอยู่ในกิลด์ เลือกสมาชิกเองหรือข้ามแถวนี้',
      );
    }
    const same = this.pasteSameMember(row);
    if (same.length) problems.push(`ชื่อซ้ำกับบรรทัดที่ ${same.map((other) => other.lineNo).join(', ')} เลือกบันทึกได้บรรทัดเดียว`);
    return problems;
  }
  /** สถานะสั้น ๆ ของแถว */
  pasteStatus(row: PastePreviewRow): 'save' | 'same' | 'skip' | 'problem' {
    if (row.include && this.canIncludePaste(row)) return this.pasteChanged(row) ? 'save' : 'same';
    return this.pasteProblems(row).length ? 'problem' : 'skip';
  }
  /** แถวที่จะส่งจริง: ติ๊กไว้ ข้อมูลครบ ไม่ชนกับแถวอื่น และคะแนนต่างจากเดิม */
  get pasteToSave(): PastePreviewRow[] {
    return this.pasteRows.filter((row) => this.pasteStatus(row) === 'save');
  }
  /** จำนวนแถวตามสถานะ สำหรับบรรทัดสรุปเหนือตาราง */
  pasteCount(status: 'save' | 'same' | 'skip' | 'problem'): number {
    return this.pasteRows.filter((row) => this.pasteStatus(row) === status).length;
  }

  /**
   * ส่งเฉพาะแถวที่เลือกและคะแนนเปลี่ยนผ่าน API บันทึกคะแนนรายรอบเดิม (PUT .../rounds/{roundNo}/scores) ทีละไม่เกิน 200 คน
   * สมาชิกที่ไม่อยู่ในข้อความไม่ถูกส่งไป คะแนนเดิมจึงคงอยู่ ถ้าไม่สำเร็จข้อความและตัวอย่างยังอยู่ให้ลองใหม่
   */
  confirmPaste(): void {
    if (this.busy || this.pasteStale || this.pasteRound !== this.roundNo) return;
    const rows = this.pasteToSave;
    if (!rows.length) return;
    const roundNo = this.roundNo;
    const entries: ScoreWrite[] = rows.map((row) => ({ memberId: row.memberId, kind: 'SCORE', score: row.score! }));
    const batches: Observable<void>[] = [];
    let savedCount = 0;
    for (let start = 0; start < entries.length; start += MAX_BATCH) {
      const chunk = entries.slice(start, start + MAX_BATCH);
      batches.push(
        this.api.saveScores(roundNo, chunk).pipe(
          tap({
            complete: () => {
              savedCount += chunk.length;
            },
          }),
        ),
      );
    }
    /** ทำให้ฟอร์มกรอกทีละคนและค่าเดิมในตัวอย่างตรงกับที่บันทึกแล้ว */
    const markSaved = (entry: ScoreWrite) => {
      const score = entry.kind === 'SCORE' ? String(entry.score) : '';
      this.pasteBaseline.set(entry.memberId, { kind: 'SCORE', score });
      const formRow = this.rows.find((row) => row.memberId === entry.memberId);
      if (formRow) {
        formRow.kind = 'SCORE';
        formRow.score = score;
        formRow.originalKind = 'SCORE';
        formRow.originalScore = score;
      }
    };
    const skipped = this.pasteRows.length - rows.length;
    this.run(
      concat(...batches).pipe(toArray()),
      () => {
        entries.forEach(markSaved);
        this.pasteOpen = false;
        this.clearPaste();
        return (
          `วางคะแนนรอบ ${roundNo}: บันทึกสำเร็จ ${entries.length} คน` +
          (skipped ? ` (ไม่ได้บันทึก ${skipped} บรรทัดที่ข้าม คะแนนเท่าเดิม หรือมีปัญหา)` : '')
        );
      },
      undefined,
      (message) => {
        if (!savedCount) return `บันทึกคะแนนที่วางไม่สำเร็จ (${message}) ข้อความและตัวอย่างยังอยู่ กดยืนยันอีกครั้งเพื่อลองใหม่`;
        entries.slice(0, savedCount).forEach(markSaved);
        this.changed.emit();
        return `วางคะแนนรอบ ${roundNo}: บันทึกสำเร็จ ${savedCount} คน แต่อีก ${entries.length - savedCount} คนยังไม่ได้บันทึก (${message}) กดยืนยันอีกครั้งเพื่อส่งส่วนที่เหลือ`;
      },
    );
  }

  /** trackBy ของตัวอย่างการวาง ใช้เลขบรรทัด */
  trackPaste(_: number, row: PastePreviewRow): number {
    return row.lineNo;
  }

  /** ล้างตัวอย่าง (ข้อความยังอยู่) */
  private resetPastePreview(): void {
    this.pasteRows = [];
    this.pasteCheckedText = null;
    this.pasteNote = '';
    this.pasteBaseline = new Map();
    this.pasteRound = this.roundNo;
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
    for (const control of [this.newRoundForm, this.editRoundForm, this.donationForm, this.thresholdForm, this.pasteText]) {
      if (busy) control.disable({ emitEvent: false });
      else control.enable({ emitEvent: false });
    }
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
          score,
          originalKind: kind,
          originalScore: score,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'th'));
  }

  /** ตรวจว่าเป็นเลขจำนวนเต็มตั้งแต่ 0 ถึง MAX_SCORE (ขอบเขตเดียวกับ API ไม่ให้ส่งค่าที่เซิร์ฟเวอร์ปฏิเสธเป็น "Request is invalid") */
  private validScore(value: string): boolean {
    const text = stripDigitGrouping(value);
    return /^\d{1,8}$/.test(text) && Number(text) <= MAX_SCORE;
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
