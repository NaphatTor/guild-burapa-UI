import { FormControl } from '@angular/forms';
import type { ScoreWrite } from '../../../../../core/api/api.models';
import { formatNumber } from '../../../../../shared/performance/league-score-and-donation-display';
import { MAX_SCORE, type EntryKind } from '../../../../../shared/performance/league-score-entry';
import { matchByGameName, parsePastedScores, type PasteParseIssue } from '../../../../../shared/performance/pasted-league-score-parser';
import { Memo } from '../../../../../shared/utils/memo';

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

/** สถานะสั้น ๆ ของแต่ละบรรทัดในตัวอย่าง */
export type PasteStatus = 'save' | 'same' | 'skip' | 'problem';

/** สมาชิกของรอบที่ใช้จับคู่ชื่อและเป็นคะแนนเดิม (แถวของฟอร์มกรอกทีละคนมีรูปนี้อยู่แล้ว) */
export interface PasteMember {
  memberId: string;
  name: string;
  /** ชื่อในเกมล้วน ใช้จับคู่กับชื่อที่วาง */
  gameName: string;
  originalKind: EntryKind;
  originalScore: string;
}

/**
 * สถานะและกติกาของ “วางรายชื่อและคะแนน”: ข้อความที่วาง ตัวอย่างที่ตรวจแล้ว การจับคู่สมาชิก และการเลือกแถวที่จะบันทึก
 * แยกเป็นคลาสธรรมดา (ไม่ใช่ state ของ component ลูก) เพราะแท็บคะแนนถูกสร้างใหม่ทุกครั้งที่สลับแท็บ
 * component แม่จึงถือ instance นี้ไว้ ข้อความและตัวอย่างที่ค้างอยู่จะไม่หายเมื่อสลับแท็บหรือปิดแผง
 *
 * แถวในตัวอย่างต้องแก้ผ่านเมธอดของคลาสนี้เท่านั้น (check, chooseMember, toggle, markSaved, resetPreview)
 * เพราะเมธอดเหล่านี้นับ version ใหม่ ซึ่งใช้ล้างผลตรวจสถานะ/ปัญหาที่จำไว้ (ดู analysis)
 */
export class PastedScoresDraft {
  readonly text = new FormControl('', { nonNullable: true });
  /** ข้อความที่ใช้สร้างตัวอย่างล่าสุด null = ยังไม่ได้ตรวจ ถ้าต่างจาก text ต้องตรวจใหม่ก่อนบันทึก */
  checkedText: string | null = null;
  /** รอบที่ตัวอย่างนี้ตรวจไว้ ถ้ารอบเปลี่ยนตัวอย่างใช้ไม่ได้แล้ว */
  round = 0;
  rows: PastePreviewRow[] = [];
  note = '';
  /** คะแนนที่เก็บไว้ของแต่ละสมาชิก ณ ตอนตรวจ (ใช้แสดงคะแนนเดิมและตัดคนที่คะแนนเท่าเดิมออก) */
  private baseline = new Map<string, { kind: EntryKind; score: string }>();
  /** เพิ่มขึ้นทุกครั้งที่ตัวอย่างหรือคะแนนเดิมเปลี่ยน ผลตรวจที่จำไว้ของ version เก่าจะถูกคำนวณใหม่ */
  private version = 0;
  private readonly analysisMemo = new Memo<Map<PastePreviewRow, { problems: string[]; status: PasteStatus }>>();

  /** ข้อความถูกแก้หลังตรวจแล้ว ต้องกดตรวจใหม่ก่อนบันทึก */
  get stale(): boolean {
    return this.checkedText !== null && this.text.value !== this.checkedText;
  }

  /** ห้ามแก้หรือบันทึกตัวอย่างระหว่างที่ระบบกำลังบันทึก หรือเมื่อข้อความถูกแก้หลังตรวจ */
  isLocked(busy: boolean): boolean {
    return busy || this.stale;
  }

  /** อ่านข้อความ จับคู่ชื่อในเกมกับสมาชิกที่ยังอยู่ในกิลด์ แล้วสร้างตัวอย่างพร้อมปัญหาของแต่ละแถว */
  check(members: readonly PasteMember[], roundNo: number): void {
    const parsed = parsePastedScores(this.text.value, MAX_SCORE);
    this.baseline = new Map(members.map((member) => [member.memberId, { kind: member.originalKind, score: member.originalScore }]));
    this.round = roundNo;
    this.checkedText = this.text.value;
    const everyone = members.map((member) => ({ memberId: member.memberId, name: member.name }));
    this.rows = parsed.map((line) => {
      // An unreadable line has the whole text as its "name": do not try to match it to a member.
      const matches = line.name && line.issue !== 'format' ? matchByGameName(line.name, members) : [];
      return {
        lineNo: line.lineNo,
        text: line.text,
        name: line.name,
        scoreText: line.scoreText,
        score: line.score,
        parseIssue: line.issue,
        matchCount: matches.length,
        choices: matches.length > 1 ? matches.map((member) => ({ memberId: member.memberId, name: member.name })) : everyone,
        memberId: matches.length === 1 ? matches[0].memberId : '',
        include: false,
      };
    });
    // ติ๊กให้อัตโนมัติเฉพาะแถวที่ไม่มีปัญหาเลย แถวที่สมาชิกซ้ำกันปล่อยให้แอดมินเลือกเองว่าจะเก็บบรรทัดไหน
    this.rows.forEach((row) => {
      row.include = this.usable(row) && !this.sameMember(row).length;
    });
    this.note = this.rows.length ? '' : 'ไม่พบรายชื่อและคะแนนในข้อความ วางข้อความก่อนแล้วกดตรวจ';
    this.version++;
  }

  /** แอดมินเลือกสมาชิกเองให้แถวที่ชื่อไม่ตรงหรือตรงหลายคน ถ้าชนกับแถวอื่นที่ติ๊กไว้แล้วจะไม่ติ๊กให้ */
  chooseMember(row: PastePreviewRow, memberId: string): void {
    row.memberId = memberId ?? '';
    row.include = this.usable(row) && !this.conflicts(row);
    this.version++;
  }

  /** ติ๊ก/ไม่ติ๊กบันทึกแถวนี้ */
  toggle(row: PastePreviewRow, include: boolean): void {
    row.include = include && this.canInclude(row);
    this.version++;
  }

  /** แถวมีสมาชิก และคะแนนถูกต้อง (ยังไม่ดูเรื่องซ้ำ) */
  usable(row: PastePreviewRow): boolean {
    return !row.parseIssue && row.score !== null && row.memberId !== '';
  }
  /** บรรทัดอื่นที่ชี้ไปสมาชิกคนเดียวกัน */
  sameMember(row: PastePreviewRow): PastePreviewRow[] {
    return row.memberId ? this.rows.filter((other) => other !== row && other.memberId === row.memberId) : [];
  }
  /** มีบรรทัดอื่นของสมาชิกคนเดียวกันที่ติ๊กบันทึกอยู่ */
  private conflicts(row: PastePreviewRow): boolean {
    return this.sameMember(row).some((other) => other.include);
  }
  /** ติ๊กบันทึกได้: ข้อมูลครบ และไม่มีบรรทัดอื่นของคนเดียวกันที่ติ๊กไว้ */
  canInclude(row: PastePreviewRow): boolean {
    return this.usable(row) && !this.conflicts(row);
  }

  /** คะแนนเดิมของสมาชิกในแถวนี้ (ข้อความสำหรับแสดง) */
  oldScoreText(row: PastePreviewRow): string {
    if (!row.memberId) return '—';
    const old = this.baseline.get(row.memberId);
    if (!old || old.kind === '') return 'ยังไม่บันทึก';
    if (old.kind === 'SCORE') return formatNumber(Number(old.score));
    return old.kind === 'NO_SCORE' ? 'ไม่มีคะแนน' : 'ไม่อยู่';
  }
  /** คะแนนใหม่ต่างจากที่เก็บไว้ (ต่างประเภท หรือคนละตัวเลข 0 กับยังไม่บันทึกถือว่าต่างกัน) */
  changed(row: PastePreviewRow): boolean {
    if (row.score === null || !row.memberId) return false;
    const old = this.baseline.get(row.memberId);
    return !old || old.kind !== 'SCORE' || old.score !== String(row.score);
  }
  /**
   * ผลตรวจของทุกแถว (ปัญหาและสถานะ) คำนวณครั้งเดียวต่อ version
   * แต่ละแถวต้องไล่ดูแถวอื่นเพื่อหาสมาชิกซ้ำ ถ้าคำนวณใหม่ทุกครั้งที่ template ถามจะเป็น O(n²) ทุกรอบ change detection
   */
  private get analysis(): Map<PastePreviewRow, { problems: string[]; status: PasteStatus }> {
    return this.analysisMemo.get([this.version], () => {
      const result = new Map<PastePreviewRow, { problems: string[]; status: PasteStatus }>();
      for (const row of this.rows) {
        const problems = this.findProblems(row);
        result.set(row, { problems, status: this.findStatus(row, problems) });
      }
      return result;
    });
  }

  /** ปัญหาของแถวที่ต้องให้แอดมินดู (ว่าง = ใช้ได้) */
  problems(row: PastePreviewRow): string[] {
    return this.analysis.get(row)?.problems ?? this.findProblems(row);
  }
  /** สถานะสั้น ๆ ของแถว */
  status(row: PastePreviewRow): PasteStatus {
    return this.analysis.get(row)?.status ?? this.findStatus(row, this.findProblems(row));
  }

  private findProblems(row: PastePreviewRow): string[] {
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
    const same = this.sameMember(row);
    if (same.length) problems.push(`ชื่อซ้ำกับบรรทัดที่ ${same.map((other) => other.lineNo).join(', ')} เลือกบันทึกได้บรรทัดเดียว`);
    return problems;
  }
  private findStatus(row: PastePreviewRow, problems: string[]): PasteStatus {
    if (row.include && this.canInclude(row)) return this.changed(row) ? 'save' : 'same';
    return problems.length ? 'problem' : 'skip';
  }
  /** แถวที่จะส่งจริง: ติ๊กไว้ ข้อมูลครบ ไม่ชนกับแถวอื่น และคะแนนต่างจากเดิม */
  get toSave(): PastePreviewRow[] {
    return this.rows.filter((row) => this.status(row) === 'save');
  }
  /** รายการที่จะส่งให้ API บันทึกคะแนนรายรอบ */
  get entriesToSave(): ScoreWrite[] {
    return this.toSave.map((row) => ({ memberId: row.memberId, kind: 'SCORE', score: row.score! }));
  }
  /** จำนวนแถวตามสถานะ สำหรับบรรทัดสรุปเหนือตาราง */
  count(status: PasteStatus): number {
    return this.rows.filter((row) => this.status(row) === status).length;
  }

  /** บันทึกสำเร็จแล้ว: คะแนนนี้กลายเป็นคะแนนเดิมในตัวอย่าง (แถวนั้นจึงกลายเป็น "คะแนนเท่าเดิม") */
  markSaved(memberId: string, score: string): void {
    this.baseline.set(memberId, { kind: 'SCORE', score });
    this.version++;
  }

  /** ล้างข้อความและตัวอย่าง */
  clear(roundNo: number): void {
    this.text.reset();
    this.resetPreview(roundNo);
  }

  /** ล้างตัวอย่าง (ข้อความยังอยู่) และผูกกับรอบที่เลือกอยู่ */
  resetPreview(roundNo: number): void {
    this.rows = [];
    this.checkedText = null;
    this.note = '';
    this.baseline = new Map();
    this.round = roundNo;
    this.version++;
  }
}
