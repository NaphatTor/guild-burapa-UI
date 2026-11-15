import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { Observable, Subscription, concat, tap, toArray } from 'rxjs';
import { PerformanceApiService } from '../../../../core/api/performance-api.service';
import { toApiError } from '../../../../core/api/api-error';
import type { CompetitionRound, MemberPerformance, PerformanceOverview, ScoreKind, ScoreWrite } from '../../../../core/api/api.models';
import { formatNumber, thaiDate, todayIso } from '../../../../shared/performance/performance-view';
import { stripDigitGrouping } from '../../../../shared/validation/integer-range.directive';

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
/** Limits the API enforces (PerformanceRequests): a score or threshold up to 10,000,000 and a round number up to 100,000. */
const MAX_SCORE = 10_000_000;
const MAX_ROUND_NO = 100_000;
/** Donation totals: up to 12 digits (999,999,999,999), well inside the exact integer range of a JS number. */
const MAX_DONATION_DIGITS = 12;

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
  /** Loading the rows of the chosen round failed; shown inside the sheet with a retry button. */
  rowsError = '';
  /** Set after a save was blocked by invalid scores, so only then are the bad inputs marked aria-invalid. */
  scoresChecked = false;
  // New round
  /** Text, not type=number: a number input turns "1e2" into 100 and an empty box into null. */
  newRoundNo = '1';
  newRoundDate = '';
  // Edit the date of an existing round
  editRoundNo = 0;
  editRoundDate = '';
  // Donation
  donationMemberId = '';
  donationTotal = '';
  donationDate = todayIso();
  /** The admin picked a date by hand; until then the date follows today each time the donation tab opens. */
  donationDateEdited = false;
  confirmLowerTotal = false;
  // Threshold
  threshold = '';

  readonly thaiDate = thaiDate;
  readonly formatNumber = formatNumber;
  readonly tabs: { key: AdminTab; text: string }[] = [
    { key: 'scores', text: 'คะแนนรายรอบ' }, { key: 'round', text: 'สร้างรอบใหม่' },
    { key: 'donation', text: 'ยอดบริจาค' }, { key: 'threshold', text: 'เกณฑ์ผ่าน' }
  ];
  readonly kinds: { key: ScoreKind; text: string }[] = [
    { key: 'SCORE', text: 'คะแนน' }, { key: 'NO_SCORE', text: 'ไม่มีคะแนน' }, { key: 'ABSENT', text: 'ไม่อยู่' }
  ];
  /** Writes (save, create round, donation, threshold). A reload of the rows must never cancel one of these. */
  private request = new Subscription();
  /** Reading the rows of another round. Kept apart from `request` so a refresh cannot abort a pending write. */
  private rowsRequest = new Subscription();
  // Values the form fields were last filled from, so a refresh only overwrites a field when the stored value really changed.
  private seededRoundNo = -1;
  private seededThreshold = -1;
  private seededEditDate = '';

  /** รับ API กับ ChangeDetectorRef สำหรับสั่งวาดหน้าใหม่หลังคำขอ async */
  constructor(private readonly api: PerformanceApiService, private readonly changeDetector: ChangeDetectorRef) {}

  /** เมื่อ overview เปลี่ยน: ตั้งค่าเริ่มต้นของฟอร์มสร้างรอบ (รอบถัดไป วัน +7), เกณฑ์ผ่าน, สมาชิกที่ใช้บันทึกบริจาค และรอบที่เลือก แล้วโหลดฟอร์มคะแนนใหม่เฉพาะเมื่อยังไม่มีรายการที่แก้ค้างอยู่ */
  ngOnChanges(): void {
    const overview = this.overview;
    if (!overview) return;
    // The API does not promise an order: take the newest by roundNo, not the last item.
    const rounds = overview.rounds;
    const newest = this.roundsNewestFirst[0];
    const nextRoundNo = newest ? newest.roundNo + 1 : 1;
    if (nextRoundNo !== this.seededRoundNo) {
      this.seededRoundNo = nextRoundNo; this.newRoundNo = String(nextRoundNo);
      this.newRoundDate = newest ? this.addDays(newest.date, 7) : todayIso();
    }
    if (overview.passThreshold !== this.seededThreshold) {
      this.seededThreshold = overview.passThreshold; this.threshold = String(overview.passThreshold);
    }
    if (!overview.members.some((member) => member.memberId === this.donationMemberId))
      this.donationMemberId = overview.members[0]?.memberId ?? '';
    if (!rounds.some((round) => round.roundNo === this.roundNo)) this.roundNo = newest?.roundNo ?? 0;
    const editing = rounds.find((round) => round.roundNo === this.editRoundNo);
    if (!editing) this.seedEditRound(newest);
    else if (editing.date !== this.seededEditDate) this.seedEditRound(editing);
    if (!this.dirtyCount) this.loadRound();
  }

  /** ยกเลิก request ที่ค้างอยู่เมื่อออกจากหน้า */
  ngOnDestroy(): void { this.request.unsubscribe(); this.rowsRequest.unsubscribe(); }

  /** รายชื่อสมาชิกจาก overview (ว่างถ้ายังไม่โหลด) */
  get members(): MemberPerformance[] { return this.overview?.members ?? []; }
  /** รอบทั้งหมดเรียงจากเลขรอบมากไปน้อย (ไม่พึ่งลำดับที่ API ส่งมา) ใช้ในตัวเลือกรอบ */
  get roundsNewestFirst(): CompetitionRound[] { return [...(this.overview?.rounds ?? [])].sort((a, b) => b.roundNo - a.roundNo); }
  /** เลขรอบใหม่ที่กรอก ถ้าเป็นจำนวนเต็มตั้งแต่ 1 (ไม่เกิน 8 หลัก) หรือ null ถ้ายังว่างหรือไม่ถูกต้อง */
  get newRoundNoValue(): number | null {
    const text = String(this.newRoundNo ?? '').trim();
    return /^\d{1,8}$/.test(text) && Number(text) >= 1 && Number(text) <= MAX_ROUND_NO ? Number(text) : null;
  }
  /** ชื่อที่แสดง: ชื่อในเกม และชื่อเล่นในวงเล็บถ้ามี */
  memberName(member: MemberPerformance): string { return member.nickname ? `${member.gameName} (${member.nickname})` : member.gameName; }

  /** แถวที่ผู้ดูแลแก้แล้วต่างจากค่าที่เก็บไว้ (ประเภทเปลี่ยน หรือคะแนนเปลี่ยน) ส่งเฉพาะแถวเหล่านี้ตอนบันทึก */
  get dirtyRows(): ScoreFormRow[] { return this.rows.filter((row) => row.kind !== row.originalKind || (row.kind === 'SCORE' && stripDigitGrouping(row.score) !== row.originalScore)); }
  /** จำนวนแถวที่แก้ค้างอยู่ ใช้เปิดปุ่มบันทึกและกันการโหลดทับ */
  get dirtyCount(): number { return this.dirtyRows.length; }
  /** จำนวนแถวที่มีการบันทึกแล้ว (ประเภทไม่ว่าง) 0 กับยังไม่บันทึกแยกกัน */
  get recordedCount(): number { return this.rows.filter((row) => row.kind !== '').length; }
  /** แถวที่เลือกประเภทคะแนนแต่กรอกตัวเลขไม่ถูกต้อง ใช้บล็อกการบันทึก */
  get invalidRows(): ScoreFormRow[] { return this.rows.filter((row) => row.kind === 'SCORE' && !this.validScore(row.score)); }
  /** แถวนี้ถูกบล็อกการบันทึกเพราะคะแนนไม่ถูกต้อง (แสดงหลังกดบันทึกแล้วเท่านั้น) ใช้ตั้ง aria-invalid */
  isInvalid(row: ScoreFormRow): boolean { return this.scoresChecked && row.kind === 'SCORE' && !this.validScore(row.score); }
  /** ข้อความที่พิมพ์ค้นหาชื่อสมาชิกเหนือรายการคะแนน (กรองเฉพาะการแสดงผล ไม่กระทบการบันทึก) */
  memberQuery = '';
  /** แถวที่ตรงกับคำค้น (ไม่สนตัวพิมพ์เล็กใหญ่) ถ้าไม่พิมพ์อะไรแสดงทุกแถว แถวที่ซ่อนยังอยู่ใน rows จึงยังนับและบันทึกตามปกติ */
  get visibleRows(): ScoreFormRow[] {
    /** NFC + ช่องว่างซ้ำเหลือช่องเดียว + ตัวพิมพ์เล็ก ให้ตรงกับช่องค้นหาในแท็บภาพรวม */
    const normalize = (value: string) => value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase();
    const query = normalize(this.memberQuery);
    return query ? this.rows.filter((row) => normalize(row.name).includes(query)) : this.rows;
  }
  /** Limits handed to appIntegerRange so the live check uses the same bounds as the save-time check. */
  readonly maxScore = MAX_SCORE;
  readonly maxRoundNo = MAX_ROUND_NO;
  readonly maxDonation = 10 ** MAX_DONATION_DIGITS - 1;
  /** คะแนนที่พิมพ์อยู่ไม่ใช่จำนวนเต็ม 0..MAX_SCORE: ใช้เตือนทันทีใต้ช่อง (ไม่ผูกกับการกดบันทึก) */
  hasBadScore(row: ScoreFormRow): boolean { return row.kind === 'SCORE' && !this.validScore(row.score); }
  /** คะแนนที่กรอกต่ำกว่าเกณฑ์ผ่านหรือไม่ (เฉพาะคะแนนที่กรอกถูกต้อง) ใช้เตือนในฟอร์ม */
  isBelow(row: ScoreFormRow): boolean {
    return row.kind === 'SCORE' && this.validScore(row.score) && Number(stripDigitGrouping(row.score)) < (this.overview?.passThreshold ?? 0);
  }

  /** ยอดบริจาคสะสมปัจจุบันของสมาชิกที่เลือก หรือ null ถ้ายังไม่เคยบันทึก */
  get currentDonation(): number | null {
    return this.members.find((member) => member.memberId === this.donationMemberId)?.donation?.total ?? null;
  }

  /** สลับแท็บเครื่องมือผู้ดูแล และล้างข้อความสถานะเดิม */
  selectTab(tab: AdminTab): void {
    this.tab = tab; this.message = ''; this.errorMessage = '';
    // The page can stay open past midnight; refresh the default date unless the admin chose one.
    if (tab === 'donation' && !this.donationDateEdited) this.donationDate = todayIso();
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
    this.rowsRequest.unsubscribe(); this.rowsLoading = false; this.rowsError = ''; this.scoresChecked = false;
    if (!overview || !this.roundNo) { this.rows = []; return; }
    if (overview.scoreRounds.includes(this.roundNo)) { this.rows = this.formRows(overview.members); return; }
    // Window = this round and every newer one (by roundNo, whatever the API order). A round just created and not in
    // this overview yet counts itself too. The old rows are dropped first so they never sit under the new round's name.
    const known = overview.rounds.some((round) => round.roundNo === this.roundNo);
    const wanted = overview.rounds.filter((round) => round.roundNo >= this.roundNo).length + (known ? 0 : 1);
    this.rows = []; this.rowsLoading = true;
    this.rowsRequest = this.api.overview(wanted).subscribe({
      next: (wider) => { this.rows = this.formRows(wider.members); this.rowsLoading = false; this.changeDetector.markForCheck(); },
      error: (error: unknown) => {
        this.rowsLoading = false; this.rowsError = `โหลดคะแนนรอบ ${this.roundNo} ไม่สำเร็จ: ${toApiError(error).message}`;
        this.changeDetector.markForCheck();
      }
    });
  }

  /** ปุ่มลองโหลดใหม่ของฟอร์มคะแนน ถ้ารอบนี้ยังไม่อยู่ใน overview (เช่นเพิ่งสร้างแล้วโหลดภาพรวมไม่สำเร็จ) ขอให้หน้าแม่โหลดภาพรวมใหม่ด้วย */
  retryRows(): void {
    if (!this.overview?.rounds.some((round) => round.roundNo === this.roundNo)) this.changed.emit();
    this.loadRound();
  }

  /** ยกเลิกการแก้ไข: คืนค่าเดิมทุกแถวทันที ล้างข้อความผิดพลาดเก่า โหลดฟอร์มของรอบนี้ใหม่ แล้วพา focus ไปที่ตัวเลือกรอบ (ปุ่มยกเลิกจะถูกปิด) */
  cancelEdits(): void {
    this.rows.forEach((row) => { row.kind = row.originalKind; row.score = row.originalScore; });
    this.errorMessage = '';
    this.loadRound();
    this.changeDetector.detectChanges();
    const select = document.getElementById('admin-round');
    (select instanceof HTMLSelectElement && !select.disabled ? select : document.getElementById('admin-tab-scores'))?.focus();
  }

  /**
   * กดประเภทเดิมซ้ำเพื่อยกเลิก (ว่าง) ประเภทที่ไม่ใช่ SCORE จะล้างตัวเลขคะแนนทิ้ง
   * "คะแนน" ไม่ยกเลิกตัวเอง: ตัวเลขยังอยู่ในช่อง จึงต้องไม่กลายเป็น CLEAR โดยไม่ตั้งใจ ถ้าจะล้างให้ลบตัวเลขในช่อง
   */
  setKind(row: ScoreFormRow, kind: ScoreKind): void {
    if (kind === 'SCORE' && row.kind === 'SCORE') return;
    row.kind = row.kind === kind ? '' : kind; if (kind !== 'SCORE') row.score = '';
  }

  /** บันทึกเฉพาะแถวที่แก้ แบ่งส่งทีละไม่เกิน 200 รายการ (MAX_BATCH) ประเภทว่างส่งเป็น CLEAR สำเร็จแล้วตั้งค่า original ให้ตรงกับที่เก็บ */
  saveScores(): void {
    if (this.busy || !this.dirtyCount) return;
    const invalid = this.invalidRows;
    if (invalid.length) {
      // Name the rows (first three, then a count) and put the keyboard on the first one, so a long sheet stays usable.
      const names = invalid.slice(0, 3).map((row) => row.name).join(', ') + (invalid.length > 3 ? ` และอีก ${invalid.length - 3} คน` : '');
      this.errorMessage = `กรอกคะแนนเป็นจำนวนเต็มตั้งแต่ 0 ถึง ${formatNumber(MAX_SCORE)} (${invalid.length} คน): ${names}`;
      this.scoresChecked = true;
      this.changeDetector.detectChanges();
      document.getElementById('score-' + invalid[0].memberId)?.focus();
      return;
    }
    const dirty = this.dirtyRows;
    const entries: ScoreWrite[] = dirty.map((row) => row.kind === 'SCORE'
      ? { memberId: row.memberId, kind: 'SCORE', score: Number(stripDigitGrouping(row.score)) }
      : { memberId: row.memberId, kind: row.kind === '' ? 'CLEAR' : row.kind });
    const batches: Observable<void>[] = [];
    let savedCount = 0;
    for (let start = 0; start < entries.length; start += MAX_BATCH) {
      const chunk = entries.slice(start, start + MAX_BATCH);
      batches.push(this.api.saveScores(this.roundNo, chunk).pipe(tap({ complete: () => { savedCount += chunk.length; } })));
    }
    /** ทำให้แถวตรงกับค่าที่เก็บแล้ว (ประเภทและคะแนนปัจจุบันกลายเป็นค่าเดิม) */
    const markSaved = (row: ScoreFormRow) => { row.originalKind = row.kind; row.originalScore = row.kind === 'SCORE' ? stripDigitGrouping(row.score) : ''; };
    this.run(concat(...batches).pipe(toArray()), () => {
      this.rows.forEach(markSaved);
      return `บันทึกคะแนนรอบ ${this.roundNo} แล้ว ${entries.length} คน`;
    }, undefined, (message) => {
      if (!savedCount) return message;
      // A later batch failed after earlier ones were stored: keep only the unsaved rows dirty and refresh the overview.
      dirty.slice(0, savedCount).forEach(markSaved);
      this.changed.emit();
      return `บันทึกคะแนนรอบ ${this.roundNo} แล้ว ${savedCount} คน แต่อีก ${entries.length - savedCount} คนยังไม่ได้บันทึก (${message}) กดบันทึกอีกครั้งเพื่อส่งส่วนที่เหลือ`;
    });
  }

  /** สร้างรอบใหม่หลังตรวจเลขรอบและรูปแบบวันที่ ถ้าเลขรอบซ้ำ API ตอบ CONFLICT แล้วแสดงข้อความให้เลือกเลขอื่น */
  createRound(): void {
    if (this.busy) return;
    const roundNo = this.newRoundNoValue;
    if (roundNo === null || !/^\d{4}-\d{2}-\d{2}$/.test(this.newRoundDate)) {
      this.errorMessage = `กรอกเลขรอบเป็นจำนวนเต็มตั้งแต่ 1 ถึง ${formatNumber(MAX_ROUND_NO)} และเลือกวันที่แข่ง`; return;
    }
    // Creating a round empties the score sheet; ask first instead of dropping unsaved edits silently.
    if (this.dirtyCount && !window.confirm(`คะแนนรอบ ${this.roundNo} ที่แก้ไว้ ${this.dirtyCount} คนยังไม่ได้บันทึก ถ้าสร้างรอบใหม่ รายการที่แก้จะหายไป ต้องการสร้างรอบต่อใช่ไหม?`)) return;
    this.run(this.api.createRound({ roundNo, date: this.newRoundDate }), () => {
      // The new round has no scores yet: load its (empty) sheet now instead of showing the previous round's numbers under the
      // new round's name. The sheet fetches on its own, so a failed overview reload ends in an error with retry, not a spinner.
      this.roundNo = roundNo; this.tab = 'scores'; this.loadRound();
      return `สร้างรอบ ${roundNo} (${thaiDate(this.newRoundDate)}) แล้ว`;
    }, 'มีรอบนี้อยู่แล้ว เลือกเลขรอบอื่น');
  }

  /** เลือกรอบที่จะแก้วันที่ แล้วเติมวันที่เดิมของรอบนั้นลงในช่อง */
  onEditRoundChange(roundNo: number | string): void {
    this.seedEditRound(this.overview?.rounds.find((round) => round.roundNo === Number(roundNo)));
  }

  /** แก้วันที่ของรอบที่มีอยู่ (PATCH) สำเร็จแล้วส่ง changed ให้หน้าแม่โหลดภาพรวมใหม่ */
  saveRoundDate(): void {
    if (this.busy) return;
    const roundNo = this.editRoundNo;
    const round = this.overview?.rounds.find((item) => item.roundNo === roundNo);
    const date = this.editRoundDate;
    if (!round || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { this.errorMessage = 'เลือกรอบและวันที่แข่งใหม่ให้ครบ'; return; }
    if (date === round.date) { this.errorMessage = `รอบ ${roundNo} เป็นวันที่ ${thaiDate(date)} อยู่แล้ว เลือกวันที่อื่น`; return; }
    this.run(this.api.updateRoundDate(roundNo, date), () => `แก้วันที่รอบ ${roundNo} เป็น ${thaiDate(date)} แล้ว`);
  }

  /** เพิ่มยอดบริจาคสะสมเป็น snapshot ใหม่ (ไม่ใช่ยอดที่บวกเพิ่ม) ถ้ายอดต่ำกว่าเดิมต้องกดยืนยันอีกครั้งก่อนบันทึก */
  addDonation(): void {
    if (this.busy) return;
    if (!this.donationMemberId || !/^\d{4}-\d{2}-\d{2}$/.test(this.donationDate)) {
      this.errorMessage = 'เลือกสมาชิก กรอกยอดสะสมเป็นจำนวนเต็ม และเลือกวันที่'; return;
    }
    if (!new RegExp(`^\\d{1,${MAX_DONATION_DIGITS}}$`).test(stripDigitGrouping(this.donationTotal))) {
      this.errorMessage = `กรอกยอดสะสมเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป ไม่เกิน ${MAX_DONATION_DIGITS} หลัก`; return;
    }
    const total = Number(stripDigitGrouping(this.donationTotal));
    const current = this.currentDonation;
    // Cumulative totals do not normally go down; ask once before storing a lower value.
    if (current !== null && total < current && !this.confirmLowerTotal) { this.confirmLowerTotal = true; return; }
    this.run(this.api.addDonation(this.donationMemberId, { total, recordedOn: this.donationDate }), () => {
      this.donationTotal = ''; this.confirmLowerTotal = false;
      return `บันทึกยอดบริจาคสะสม ${formatNumber(total)} แล้ว`;
    });
  }

  /** บันทึกเกณฑ์ผ่านเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป */
  saveThreshold(): void {
    if (this.busy) return;
    // Same cap as a score: a threshold above the highest possible score would fail everyone.
    if (!this.validScore(this.threshold)) { this.errorMessage = `กรอกเกณฑ์เป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป ไม่เกิน ${formatNumber(MAX_SCORE)}`; return; }
    const value = Number(stripDigitGrouping(this.threshold));
    this.run(this.api.saveThreshold(value), () => `ตั้งเกณฑ์ผ่านเป็น ${formatNumber(value)} คะแนนแล้ว`);
  }

  /** trackBy ของแถวฟอร์มคะแนน ใช้ memberId */
  trackMember(_: number, row: ScoreFormRow): string { return row.memberId; }

  /** ตัวช่วยกลางสำหรับทุกคำสั่งเขียน: ยกเลิกคำขอเก่า ตั้ง busy, เมื่อสำเร็จแสดงข้อความและส่ง changed ให้หน้าแม่โหลดใหม่, เมื่อพลาดแสดงข้อความจาก API (CONFLICT ใช้ conflictMessage ถ้าคำสั่งนั้นระบุไว้) */
  private run<T>(operation: Observable<T>, done: () => string, conflictMessage?: string, failed?: (message: string) => string): void {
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
        const message = apiError.code === 'CONFLICT' && conflictMessage ? conflictMessage : apiError.message;
        this.errorMessage = failed ? failed(message) : message;
        this.changeDetector.markForCheck();
      }
    });
  }

  /** สร้างแถวฟอร์มของรอบที่เลือกจากค่าที่เก็บไว้ เรียงตามชื่อ (ยังไม่บันทึก = ประเภทว่าง) */
  private formRows(members: MemberPerformance[]): ScoreFormRow[] {
    return members.map((member) => {
      const stored = member.scores.find((score) => score.roundNo === this.roundNo);
      const kind: EntryKind = stored?.kind ?? '';
      const score = stored?.kind === 'SCORE' && stored.score !== null ? String(stored.score) : '';
      return { memberId: member.memberId, name: this.memberName(member), kind, score, originalKind: kind, originalScore: score };
    }).sort((a, b) => a.name.localeCompare(b.name, 'th'));
  }

  /** ตรวจว่าเป็นเลขจำนวนเต็มตั้งแต่ 0 ถึง MAX_SCORE (ขอบเขตเดียวกับ API ไม่ให้ส่งค่าที่เซิร์ฟเวอร์ปฏิเสธเป็น "Request is invalid") */
  private validScore(value: string): boolean { const text = stripDigitGrouping(value); return /^\d{1,8}$/.test(text) && Number(text) <= MAX_SCORE; }

  /** ตั้งรอบที่จะแก้วันที่ และเติมวันที่ที่เก็บไว้ของรอบนั้น (ไม่มีรอบ = ล้างค่า) */
  private seedEditRound(round: CompetitionRound | undefined): void {
    this.editRoundNo = round?.roundNo ?? 0; this.editRoundDate = round?.date ?? ''; this.seededEditDate = this.editRoundDate;
  }

  /** บวกวันให้วันที่ ISO (YYYY-MM-DD) ถ้ารูปแบบผิดใช้วันนี้แทน */
  private addDays(iso: string, days: number): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!match) return todayIso();
    return todayIso(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  }
}
