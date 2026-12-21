import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { STATE_LABEL, ScoreCell, thaiDate, formatNumber, scoreOrStateLabel } from '../../performance/league-score-and-donation-display';

/** ความสูงกราฟ (px) ของโหมดเล็กในตารางและโหมดเต็ม */
const MINI_CHART_HEIGHT_PX = 28;
const FULL_CHART_HEIGHT_PX = 104;
/** แท่งของรอบที่ไม่มีคะแนน (และคะแนนน้อยมาก) สูงอย่างน้อยเท่านี้ ให้ยังมองเห็น */
const MIN_BAR_HEIGHT_PX = 4;

interface Bar {
  key: number;
  height: number;
  cssClass: string;
  label: string;
  date: string;
  title: string;
}

/** CSS-only bar chart for a member's rounds. No chart library. */
@Component({
  standalone: false,
  selector: 'app-league-score-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // แสดงแถบคะแนนตามข้อมูลแต่ละรอบและเกณฑ์ผ่านที่รับมา
  templateUrl: './league-score-bars.component.html',
  styleUrls: ['./league-score-bars.component.scss'],
})
export class LeagueScoreBarsComponent {
  @Input() cells: ScoreCell[] = [];
  @Input() threshold = 0;
  @Input() mini = false;

  /** ความสูงกราฟ (px) ของโหมดเล็กและโหมดเต็ม */
  private get chartHeight(): number {
    return this.mini ? MINI_CHART_HEIGHT_PX : FULL_CHART_HEIGHT_PX;
  }
  /** ค่าสูงสุดสำหรับสเกลกราฟ รวมเกณฑ์ผ่านด้วย เพื่อให้เส้นเกณฑ์อยู่ในกราฟเสมอ */
  private get max(): number {
    return Math.max(1, this.threshold, ...this.cells.map((cell) => cell.score ?? 0));
  }
  /** แสดงเส้นเกณฑ์ผ่านเฉพาะกราฟเต็มที่มีเกณฑ์ผ่านมากกว่า 0 */
  get showThreshold(): boolean {
    return !this.mini && this.threshold > 0;
  }
  /** ตำแหน่งเส้นเกณฑ์ผ่านจากขอบล่าง (px) */
  get thresholdBottom(): number {
    return Math.round((this.threshold / this.max) * this.chartHeight);
  }

  /** แปลงแต่ละรอบเป็นแท่ง: ความสูงตามคะแนน, รอบรอบันทึกเต็มความสูง, ไม่มีคะแนนหรือไม่อยู่ในกิลด์เป็นแท่งเตี้ย */
  get bars(): Bar[] {
    return this.cells.map((cell) => {
      const numeric = cell.score !== null;
      const height =
        cell.state === 'pending'
          ? this.chartHeight
          : numeric
            ? Math.max(MIN_BAR_HEIGHT_PX, Math.round(((cell.score ?? 0) / this.max) * this.chartHeight))
            : MIN_BAR_HEIGHT_PX;
      const label = numeric
        ? formatNumber(cell.score)
        : cell.state === 'pending'
          ? 'รอ'
          : cell.state === 'noScore'
            ? 'ไม่มี'
            : '-';
      return {
        key: cell.roundNo,
        height,
        cssClass: cell.state,
        label,
        date: thaiDate(cell.date, false),
        title: `รอบ ${cell.roundNo}: ${scoreOrStateLabel(cell)}`,
      };
    });
  }

  /** ข้อความสรุปทุกรอบสำหรับ screen reader (aria-label ของกราฟ) */
  get summary(): string {
    if (!this.cells.length) return 'ยังไม่มีรอบแข่ง';
    return this.cells
      .map((cell) =>
        `รอบ ${cell.roundNo} ${cell.score !== null ? formatNumber(cell.score) : ''} ${STATE_LABEL[cell.state]}`.replace(
          /\s+/g,
          ' ',
        ),
      )
      .join(', ');
  }

  /** trackBy ตามเลขรอบ ไม่ต้องสร้าง DOM ของแท่งใหม่ทั้งหมดเมื่ออัปเดต */
  trackRound(_: number, bar: Bar): number {
    return bar.key;
  }
}
