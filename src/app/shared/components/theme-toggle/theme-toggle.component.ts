import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ThemeService } from '../../../core/theme/theme.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import type { I18nKey } from '../../../core/i18n/translate';

/** ปุ่มสลับโหมดมืด/สว่าง ไอคอนดวงจันทร์กับดวงอาทิตย์หมุนสลับกัน และบอกผู้ใช้โปรแกรมอ่านหน้าจอว่ากดแล้วจะได้โหมดไหน */
@Component({
  selector: 'app-theme-toggle',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  // ปุ่มเปลี่ยนธีม แสดงไอคอนและชื่อให้ตรงกับสถานะ
  templateUrl: './theme-toggle.component.html',
  // กำหนดขนาดและตำแหน่งของปุ่มกับไอคอนเปลี่ยนธีม
  styleUrl: './theme-toggle.component.scss',
})
export class ThemeToggleComponent {
  readonly theme = inject(ThemeService);
  private readonly currentTheme = toSignal(this.theme.theme$, { requireSync: true });
  /** ธีมปัจจุบันเป็นโหมดสว่าง (ใช้สลับตำแหน่งไอคอน) */
  readonly isLight = computed(() => this.currentTheme() === 'light');
  /** ชื่อปุ่มสำหรับโปรแกรมอ่านหน้าจอ บอกว่ากดแล้วจะได้โหมดไหน */
  readonly toggleLabelKey = computed<I18nKey>(() => (this.isLight() ? 'theme.toDark' : 'theme.toLight'));
  /** tooltip ของปุ่ม */
  readonly toggleTitleKey = computed<I18nKey>(() => (this.isLight() ? 'theme.dark' : 'theme.light'));

  /** สลับธีม ส่งจุดกึ่งกลางปุ่มไปเป็นจุดเริ่มวงกลมของภาพเปลี่ยน */
  toggle(event: MouseEvent): void {
    const button = event.currentTarget as HTMLElement | null;
    const origin = button ? this.centerOf(button) : undefined;
    this.theme.toggle(origin);
  }

  /** จุดกึ่งกลางของปุ่มบนจอ คืน undefined ถ้าปุ่มไม่มีขนาด (เช่น ถูกซ่อนอยู่) */
  private centerOf(element: HTMLElement): { x: number; y: number } | undefined {
    const box = element.getBoundingClientRect();
    if (box.width === 0) return undefined;
    return {
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
    };
  }
}
