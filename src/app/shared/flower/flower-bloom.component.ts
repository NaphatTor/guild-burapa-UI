import { ChangeDetectionStrategy, Component, HostBinding, Input } from '@angular/core';
import { FlowerArtVariant, findFlowerArt, flowerArtUrl } from './flower-art';

/** Soft botanical colours from the design tokens. A flower always gets the same one, picked from its id. */
const BLOOM_COLORS = ['#A78A9E', '#9382A7', '#C6B9C8', '#8A789F', '#C4B68F', '#A58B9F', '#9B758A', '#B6BDCA', '#93AA9D'];

/**
 * Decorative flower art used on seed cards and in dialogs. Shows the real picture when the flower has one
 * (see flower-art.ts), otherwise the soft drawing. It carries no information, so it is hidden from assistive technology.
 */
@Component({
  selector: 'app-flower-bloom',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (art; as a) {
    <img class="art-img" [class.framed]="variant === 'framed'" [src]="a.src" [attr.width]="a.width" [attr.height]="a.height"
      alt="" aria-hidden="true" loading="lazy" decoding="async" draggable="false">
    } @else {
    <svg class="bloom" aria-hidden="true" focusable="false" viewBox="0 0 140 120" fill="none" [style.color]="color">
      <path d="M70 113V64M70 95Q35 97 39 76Q60 72 70 95M70 88Q97 89 101 66Q77 66 70 88" stroke="#83968B" stroke-width="1.5"/>
      <g stroke="currentColor" stroke-width="1.1" fill="currentColor" fill-opacity=".23">
        <path d="M70 72Q43 46 70 10Q97 46 70 72Z"/><path d="M70 72Q27 69 24 33Q59 31 70 72Z"/><path d="M70 72Q113 69 116 33Q81 31 70 72Z"/>
        <path d="M70 72Q35 94 14 59Q45 45 70 72Z"/><path d="M70 72Q105 94 126 59Q95 45 70 72Z"/>
      </g>
      <circle cx="70" cy="65" r="5" fill="#CFB78E"/>
      <path d="M14 20h8m-4-4v8M116 99h6m-3-3v6" stroke="#CFB78E" opacity=".5"/>
    </svg>
    }`,
  styles: [`
    :host { display: block; }
    .bloom { display: block; width: 100%; height: 100%; filter: drop-shadow(0 0 13px rgba(143, 108, 134, .13)); }
    .art-img { display: block; width: 100%; height: 100%; object-fit: contain; user-select: none; filter: drop-shadow(0 3px 8px rgba(60, 40, 70, .18)); }
    .art-img.framed { height: auto; object-fit: cover; border-radius: 10px; filter: none; box-shadow: 0 4px 14px rgba(60, 40, 70, .16); }
  `],
})
export class FlowerBloomComponent {
  @Input() seed = '';
  /** ชื่อดอกไม้ ใช้หารูปจริงของดอกไม้ */
  @Input() name: string | null | undefined = '';
  /** framed = ภาพเต็มพร้อมกรอบเดิม (หน้าคลังดอกไม้), cutout = ตัดพื้นหลังเหลือดอกไม้กับแผ่นดิน (หน้าดอกไม้ในกิลด์) */
  @Input() variant: FlowerArtVariant = 'cutout';

  /** ให้หน้าที่ใช้งานปรับขนาดกล่องได้ เมื่อดอกไม้นี้มีรูปจริง */
  @HostBinding('class.has-art') get hasArt(): boolean { return !!findFlowerArt(this.name); }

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
