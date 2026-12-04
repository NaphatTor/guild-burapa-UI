/**
 * อ่านรายชื่อและคะแนนที่แอดมินวางมาจากแชตหรือชีต (ไม่ยุ่งกับ API) รองรับ 3 รูปแบบต่อบรรทัด:
 *   ชื่อ<TAB>คะแนน          (คัดลอกจาก Google Sheets / Excel มีคอลัมน์อันดับนำหน้าได้)
 *   ชื่อ,คะแนน              (คะแนนมีจุลภาคคั่นหลักพันได้ เช่น "Name,1,208")
 *   | อันดับ | ชื่อ | คะแนน |  (ตาราง Markdown แถวหัวตารางและแถว |---| ถูกข้าม)
 * ชื่อมีช่องว่างได้ ตัดเฉพาะช่องว่างหัวท้าย บรรทัดว่างถูกข้าม แถวหัวตารางกำหนดตำแหน่งคอลัมน์ชื่อ/คะแนนให้บรรทัดถัดไป
 */
export type PasteParseIssue = 'format' | 'missingName' | 'missingScore' | 'badScore';

export interface PastedLine {
  /** เลขบรรทัดในข้อความที่วาง (เริ่มที่ 1) ใช้อ้างอิงในตัวอย่าง */
  lineNo: number;
  /** ข้อความเดิมของบรรทัด (ตัดช่องว่างหัวท้าย) */
  text: string;
  name: string;
  scoreText: string;
  /** คะแนนที่อ่านได้ (0 เป็นคะแนนที่ถูกต้อง) หรือ null ถ้าไม่มี/ไม่ถูกต้อง */
  score: number | null;
  issue: PasteParseIssue | null;
}

/**
 * เหมือน stripDigitGrouping ในฟอร์ม ("1,208" -> "1208") แต่ไม่ import Angular เพื่อให้ไฟล์นี้ทดสอบใน Node ได้ตรง ๆ
 * ตัดตัวคั่นเฉพาะเมื่อครบกลุ่มละ 3 หลัก: "1,2,3" หรือ "12,34" เป็นคะแนนที่ไม่ถูกต้อง ไม่ใช่ 123 หรือ 1234
 */
const stripDigitGrouping = (value: string) => {
  const text = value.trim();
  return /^\d{1,3}(?:[,\s]\d{3})+$/u.test(text) ? text.replace(/[,\s]/gu, '') : text;
};

const NAME_HEADER = /^(ชื่อ.*|name|player|ผู้เล่น|สมาชิก)$/iu;
const SCORE_HEADER = /^(คะแนน.*|score|scores|points?|แต้ม)$/iu;

/** แปลงข้อความทั้งก้อนเป็นรายการบรรทัด พร้อมปัญหาที่อ่านได้จากตัวข้อความเอง (ยังไม่จับคู่สมาชิก) */
export function parsePastedScores(text: string, maxScore: number): PastedLine[] {
  const result: PastedLine[] = [];
  let columns: Columns | null = null;
  String(text ?? '')
    .replace(/\r\n?/gu, '\n')
    .split('\n')
    .forEach((raw, index) => {
      const line = raw.trim();
      if (!line) return;
      const lineNo = index + 1;
      let cells: string[] | null = null;
      let headerCells: string[] | null = null;
      if (line.startsWith('|')) {
        if (/^[|\s:-]+$/u.test(line) && line.includes('-')) return; // |---|:---:|
        cells = splitMarkdown(line);
        headerCells = cells;
      } else if (raw.includes('\t')) {
        cells = raw.split('\t').map((cell) => cell.trim());
        headerCells = cells;
      } else if (line.includes(',')) {
        cells = splitComma(line);
        headerCells = line.split(',').map((cell) => cell.trim());
      }
      if (headerCells) {
        const header = headerColumns(headerCells);
        if (header) {
          columns = header;
          return;
        }
      }
      if (!cells) {
        result.push(entry(lineNo, line, line, '', 'format', maxScore));
        return;
      }
      const picked = pick(cells, columns);
      if (!picked) {
        result.push(entry(lineNo, line, cells.join(' '), '', 'format', maxScore));
        return;
      }
      result.push(entry(lineNo, line, picked.name, picked.score, null, maxScore));
    });
  return result;
}

/** กุญแจเทียบชื่อ: Unicode NFC และตัดช่องว่างหัวท้าย (ช่องว่างกลางชื่อและตัวพิมพ์ต้องตรงกัน) */
export function nameKey(name: string): string {
  return String(name ?? '')
    .normalize('NFC')
    .trim();
}

/** สมาชิกทุกคนที่ชื่อในเกมตรงกับชื่อที่วาง (0 คน = ไม่พบ, มากกว่า 1 = ต้องให้แอดมินเลือก) */
export function matchByGameName<T extends { gameName: string }>(name: string, members: readonly T[]): T[] {
  const key = nameKey(name);
  return key ? members.filter((member) => nameKey(member.gameName) === key) : [];
}

/** ตัด | หัวท้ายแล้วแยกช่องด้วย | */
function splitMarkdown(line: string): string[] {
  return line
    .replace(/^\|/u, '')
    .replace(/\|$/u, '')
    .split('|')
    .map((cell) => cell.trim());
}

/**
 * แยกที่จุลภาคตัวแรก เพื่อให้คะแนน "1,208" ไม่ถูกตัด ถ้าส่วนแรกเป็นตัวเลขล้วนและยังมีจุลภาคเหลือ
 * ถือว่าเป็นอันดับนำหน้า (อันดับ,ชื่อ,คะแนน)
 */
function splitComma(line: string): string[] {
  const first = line.indexOf(',');
  const head = line.slice(0, first).trim();
  const rest = line.slice(first + 1).trim();
  if (/^\d+$/u.test(head) && rest.includes(',')) {
    const second = rest.indexOf(',');
    return [head, rest.slice(0, second).trim(), rest.slice(second + 1).trim()];
  }
  return [head, rest];
}

/** แถวหัวตาราง: มีทั้งช่องชื่อและช่องคะแนน คืนตำแหน่งคอลัมน์ */
interface Columns {
  name: number;
  score: number;
  width: number;
}

function headerColumns(cells: string[]): Columns | null {
  const name = cells.findIndex((cell) => NAME_HEADER.test(cell));
  const score = cells.findIndex((cell) => SCORE_HEADER.test(cell));
  return name >= 0 && score >= 0 && name !== score ? { name, score, width: trimTrailing(cells, 2).length } : null;
}

/** ตัดช่องว่างท้ายแถว (จากชีต) แต่เหลืออย่างน้อย min ช่อง เพื่อให้ "ชื่อ<TAB>" ยังเป็นแถวที่ไม่มีคะแนน */
function trimTrailing(input: string[], min: number): string[] {
  const cells = [...input];
  while (cells.length > min && cells[cells.length - 1] === '') cells.pop();
  return cells;
}

/** เลือกช่องชื่อและคะแนน: ตามหัวตารางถ้าแถวกว้างเท่าหัวตาราง ไม่งั้น [ชื่อ, คะแนน] หรือ [อันดับ, ชื่อ, คะแนน] */
function pick(input: string[], columns: Columns | null): { name: string; score: string } | null {
  if (columns) {
    const sized = trimTrailing(input, columns.width);
    if (sized.length === columns.width) return { name: sized[columns.name], score: sized[columns.score] ?? '' };
  }
  const cells = trimTrailing(input, 2);
  if (cells.length === 1) return { name: cells[0], score: '' };
  if (cells.length === 2) return { name: cells[0], score: cells[1] };
  if (/^\d+\.?$/u.test(cells[0])) return { name: cells[1], score: cells[2] };
  return null;
}

/** สร้างบรรทัดผลลัพธ์ ตรวจชื่อว่างและคะแนน (ว่างหรือ "-" = ไม่มีข้อมูล, ต้องเป็นจำนวนเต็ม 0..maxScore) */
function entry(
  lineNo: number,
  text: string,
  name: string,
  scoreText: string,
  issue: PasteParseIssue | null,
  maxScore: number,
): PastedLine {
  const cleanName = name.trim();
  const cleanScore = scoreText.trim();
  if (issue) return { lineNo, text, name: cleanName, scoreText: cleanScore, score: null, issue };
  if (!cleanName) return { lineNo, text, name: '', scoreText: cleanScore, score: null, issue: 'missingName' };
  if (cleanScore === '' || /^[-–—]$/u.test(cleanScore))
    return { lineNo, text, name: cleanName, scoreText: cleanScore, score: null, issue: 'missingScore' };
  const digits = stripDigitGrouping(cleanScore);
  if (!/^\d{1,8}$/u.test(digits) || Number(digits) > maxScore)
    return { lineNo, text, name: cleanName, scoreText: cleanScore, score: null, issue: 'badScore' };
  return { lineNo, text, name: cleanName, scoreText: cleanScore, score: Number(digits), issue: null };
}
