import { ChangeDetectionStrategy, Component } from '@angular/core';
import { NgFor } from '@angular/common';

interface Mote {
  x: string;
  size: number;
  duration: string;
  delay: string;
  dx: string;
  spin: string;
}

/**
 * ชั้นเคลื่อนไหวพื้นหลังของทั้งแอป: โหมดมืดเป็นหิ่งห้อยลอยขึ้นและกะพริบ โหมดสว่างเป็นกลีบดอกไม้นุ่ม ๆ ร่วงลงช้า ๆ
 * ไม่รับการคลิก (pointer-events: none) และซ่อนทั้งหมดเมื่อผู้ใช้ขอลดการเคลื่อนไหว ตำแหน่งสุ่มแบบกำหนดค่าได้ซ้ำทุกครั้ง
 */
@Component({
  selector: 'app-ambient-background',
  imports: [NgFor],
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './ambient-background.component.scss',
  // วาดจุดตกแต่งพื้นหลังตามรายการ motes และซ่อนจากโปรแกรมอ่านหน้าจอ
  templateUrl: './ambient-background.component.html',
})
export class AmbientBackgroundComponent {
  readonly motes: Mote[] = Array.from({ length: 14 }, (_, i) => {
    const r = (n: number) => (Math.sin((i + 1) * n) + 1) / 2;
    return {
      x: `${Math.round(r(12.9898) * 96 + 2)}%`,
      size: Math.round(6 + r(78.233) * 10),
      duration: `${(16 + r(37.719) * 14).toFixed(1)}s`,
      delay: `-${(r(4.1414) * 24).toFixed(1)}s`,
      dx: `${Math.round((r(9.871) - 0.5) * 18)}vw`,
      spin: `${Math.round(120 + r(2.33) * 240)}deg`,
    };
  });
}
