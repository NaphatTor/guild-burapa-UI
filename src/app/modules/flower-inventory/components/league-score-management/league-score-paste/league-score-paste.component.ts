import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { formatNumber } from '../../../../../shared/performance/league-score-and-donation-display';
import { translate, type I18nKey } from '../../../../../core/i18n/translate';
import { PastedScoresDraft, type PasteMember, type PastePreviewRow } from './pasted-scores-draft';

/**
 * แผง “วางรายชื่อและคะแนน” ของแท็บคะแนนรายรอบ: ช่องวางข้อความ ปุ่มตรวจ ตัวอย่างพร้อมปัญหาของแต่ละบรรทัด และการเลือกแถวที่จะบันทึก
 * ไม่เรียก API เอง: กดยืนยันแล้วส่ง (confirmed) ให้ component แม่บันทึก เพราะแม่ถือรอบที่เลือก ฟอร์มกรอกทีละคน และสถานะ busy
 * สถานะทั้งหมดอยู่ใน draft ที่แม่ส่งมา (ไม่หายเมื่อปิดแผงหรือสลับแท็บ)
 */
@Component({
  standalone: false,
  selector: 'app-league-score-paste',
  templateUrl: './league-score-paste.component.html',
  styleUrls: ['./league-score-paste.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class LeagueScorePasteComponent {
  @Input({ required: true }) draft!: PastedScoresDraft;
  /** สมาชิกของรอบที่เลือก (แถวฟอร์มกรอกทีละคนของแม่) ใช้จับคู่ชื่อและแสดงชื่อสมาชิก */
  @Input() members: readonly PasteMember[] = [];
  @Input() roundNo = 0;
  /** แม่กำลังบันทึกอยู่ */
  @Input() busy = false;
  /** กดตรวจรายการ (แม่ล้างข้อความแจ้งผลเดิม) */
  @Output() readonly checked = new EventEmitter<void>();
  /** กดกลับไปกรอกทีละคน */
  @Output() readonly closed = new EventEmitter<void>();
  /** กดยืนยันบันทึกแถวที่เลือก */
  @Output() readonly confirmed = new EventEmitter<void>();

  /** ห้ามแก้ตัวอย่างระหว่างบันทึก หรือเมื่อข้อความถูกแก้หลังตรวจ */
  get editingLocked(): boolean {
    return this.draft.isLocked(this.busy);
  }
  /** ปุ่มล้างข้อความ: ไม่มีอะไรให้ล้าง หรือกำลังบันทึก */
  get clearDisabled(): boolean {
    return this.busy || (!this.draft.text.value && !this.draft.rows.length);
  }
  /** ปุ่มตรวจ: ยังไม่ได้วางข้อความ หรือกำลังบันทึก */
  get checkDisabled(): boolean {
    return this.busy || !this.draft.text.value.trim();
  }
  /** ปุ่มตรวจครั้งแรกหรือตรวจใหม่ */
  get checkLabelKey(): I18nKey {
    return this.draft.checkedText === null ? 'leagueScoreManagement.check' : 'leagueScoreManagement.recheck';
  }
  /** ข้อความถูกแก้หลังตรวจ ตัวอย่างที่แสดงจึงเก่าแล้ว */
  get showStaleNotice(): boolean {
    return this.draft.stale && this.draft.rows.length > 0;
  }
  /** สรุปจำนวนบรรทัดแต่ละสถานะในตัวอย่าง */
  get summaryText(): string {
    return translate('leagueScoreManagement.pasteSummary', {
      save: this.draft.count('save'),
      same: this.draft.count('same'),
      problem: this.draft.count('problem'),
      skip: this.draft.count('skip'),
    });
  }
  /** ปุ่มยืนยันบันทึก: ไม่มีแถวที่จะบันทึก หรือแก้ตัวอย่างไม่ได้ */
  get confirmDisabled(): boolean {
    return this.editingLocked || !this.draft.toSave.length;
  }

  /** class สีของแถวตามสถานะ */
  rowClass(row: PastePreviewRow): string {
    return 'paste-' + this.draft.status(row);
  }
  /** id ของช่องติ๊กบันทึกบรรทัดนี้ */
  includeId(row: PastePreviewRow): string {
    return 'paste-include-' + row.lineNo;
  }
  /** บรรทัดนี้จะถูกบันทึก (ติ๊กไว้และพร้อมบันทึก) */
  isIncluded(row: PastePreviewRow): boolean {
    return row.include && this.draft.canInclude(row);
  }
  /** ช่องติ๊กของบรรทัดที่บันทึกไม่ได้ หรือระหว่างบันทึก/ตัวอย่างเก่า */
  includeDisabled(row: PastePreviewRow): boolean {
    return this.editingLocked || !this.draft.canInclude(row);
  }
  /** ชื่อที่วาง หรือทั้งบรรทัดถ้าแยกชื่อไม่ได้ */
  pastedText(row: PastePreviewRow): string {
    return row.name || row.text;
  }
  /** ชื่อตรงกับสมาชิกคนเดียว จับคู่ให้อัตโนมัติ */
  isMatchedAutomatically(row: PastePreviewRow): boolean {
    return row.matchCount === 1;
  }
  /** มีชื่อแต่จับคู่อัตโนมัติไม่ได้ (ไม่พบหรือชื่อซ้ำ) ให้แอดมินเลือกสมาชิก */
  needsMemberChoice(row: PastePreviewRow): boolean {
    return row.matchCount !== 1 && !!row.name && row.parseIssue !== 'format';
  }
  /** แยกชื่อจากบรรทัดไม่ได้ จึงไม่มีสมาชิกให้จับคู่ */
  hasNoNameToMatch(row: PastePreviewRow): boolean {
    return !row.name || row.parseIssue === 'format';
  }
  /** ชื่อที่แสดงของสมาชิกที่จับคู่ได้ในแถวนี้ */
  matchedMemberName(row: PastePreviewRow): string {
    return this.members.find((member) => member.memberId === row.memberId)?.name ?? row.name;
  }
  /** id ของตัวเลือกสมาชิกในบรรทัดนี้ */
  memberSelectId(row: PastePreviewRow): string {
    return 'paste-member-' + row.lineNo;
  }
  /** ยังไม่ได้เลือกสมาชิกให้บรรทัดนี้ */
  hasNoMemberChosen(row: PastePreviewRow): boolean {
    return !row.memberId;
  }
  /** ข้อความตัวเลือกว่าง: ชื่อซ้ำให้เลือกคนที่ถูก หรือไม่พบให้เลือกสมาชิก */
  choosePlaceholderKey(row: PastePreviewRow): I18nKey {
    return row.matchCount > 1 ? 'leagueScoreManagement.chooseCorrect' : 'common.selectMember';
  }
  /** สมาชิกนี้คือคนที่เลือกไว้ในบรรทัดนี้ */
  isChosenMember(row: PastePreviewRow, choice: { memberId: string }): boolean {
    return choice.memberId === row.memberId;
  }
  /** คะแนนใหม่ที่วาง หรือข้อความเดิมถ้าแปลงเป็นตัวเลขไม่ได้ */
  newScoreText(row: PastePreviewRow): string {
    return row.score === null ? row.scoreText || '—' : formatNumber(row.score);
  }
  /** ป้ายสถานะของบรรทัด (บรรทัดที่มีปัญหาแสดงรายการปัญหาแทน) */
  statusLabelKey(row: PastePreviewRow): I18nKey | null {
    const status = this.draft.status(row);
    if (status === 'save') return 'leagueScoreManagement.statusSave';
    if (status === 'same') return 'leagueScoreManagement.statusSame';
    if (status === 'skip') return 'leagueScoreManagement.statusSkip';
    return null;
  }

  /** ตรวจข้อความที่วางกับสมาชิกของรอบนี้ */
  check(): void {
    this.checked.emit();
    this.draft.check(this.members, this.roundNo);
  }
  /** ล้างข้อความและตัวอย่าง */
  clear(): void {
    this.draft.clear(this.roundNo);
  }
  /** เลือกสมาชิกให้บรรทัดที่จับคู่อัตโนมัติไม่ได้ */
  chooseMember(row: PastePreviewRow, memberId: string): void {
    this.draft.chooseMember(row, memberId);
  }
  /** ติ๊ก/เอาติ๊กออกในตัวอย่าง */
  onIncludeChange(row: PastePreviewRow, event: Event): void {
    this.draft.toggle(row, (event.target as HTMLInputElement).checked);
  }
  /** trackBy ของตัวอย่าง ใช้เลขบรรทัด */
  trackLine(_: number, row: PastePreviewRow): number {
    return row.lineNo;
  }
}
