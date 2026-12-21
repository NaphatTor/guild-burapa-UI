import { ChangeDetectionStrategy, Component, HostBinding, Input } from '@angular/core';
import { FlowerArtVariant, findFlowerArt, flowerArtUrl } from './flower-image-catalog';

/** Soft botanical colours from the design tokens. A flower always gets the same one, picked from its id. */
const BLOOM_COLORS = [
  '#A78A9E',
  '#9382A7',
  '#C6B9C8',
  '#8A789F',
  '#C4B68F',
  '#A58B9F',
  '#9B758A',
  '#B6BDCA',
  '#93AA9D',
];

/**
 * Decorative flower art used on seed cards and in dialogs. Shows the real picture when the flower has one
 * (see flower-image-catalog.ts), otherwise the soft drawing. It carries no information, so it is hidden from assistive technology.
 */
@Component({
  selector: 'app-flower-bloom',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // วาดรูปดอกไม้ตามข้อมูลที่รับมา และเลือกแบบกรอบหรือแบบตัดพื้นหลัง
  templateUrl: './flower-bloom.component.html',
  // จัดขนาดและการวางรูปดอกไม้ในแต่ละแบบ
  styleUrl: './flower-bloom.component.scss',
})
export class FlowerBloomComponent {
  @Input() seed = '';
  /** ชื่อดอกไม้ ใช้หารูปจริงของดอกไม้ */
  @Input() name: string | null | undefined = '';
  /** framed = ภาพเต็มพร้อมกรอบเดิม (หน้าคลังดอกไม้), cutout = ตัดพื้นหลังเหลือดอกไม้กับแผ่นดิน (หน้าดอกไม้ในกิลด์) */
  @Input() variant: FlowerArtVariant = 'cutout';
  /** รูปแบบมีกรอบ (ใช้ในหน้าคลังดอกไม้) */
  get isFramed(): boolean {
    return this.variant === 'framed';
  }

  /** ให้หน้าที่ใช้งานปรับขนาดกล่องได้ เมื่อดอกไม้นี้มีรูปจริง */
  @HostBinding('class.has-art') get hasArt(): boolean {
    return !!findFlowerArt(this.name);
  }

  /** รูปจริงของดอกไม้ ถ้าไม่มีจะคืน null แล้วใช้ภาพวาดแทน */
  get art(): { src: string; width: number; height: number } | null {
    const found = findFlowerArt(this.name);
    if (!found) return null;
    const [width, height] = found[this.variant];
    return { src: flowerArtUrl(found, this.variant), width, height };
  }

  /** สีของดอกไม้ ได้จาก hash ของ seed จึงเป็นสีเดิมทุกครั้งสำหรับดอกไม้ชนิดเดียวกัน */
  get color(): string {
    let hash = 0;
    for (const char of this.seed) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
    return BLOOM_COLORS[hash % BLOOM_COLORS.length];
  }
}
