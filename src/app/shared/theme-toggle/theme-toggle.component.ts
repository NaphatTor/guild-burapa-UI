import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ThemeService } from '../../core/theme/theme.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/** ปุ่มสลับโหมดมืด/สว่าง ไอคอนดวงจันทร์กับดวงอาทิตย์หมุนสลับกัน และบอกผู้ใช้โปรแกรมอ่านหน้าจอว่ากดแล้วจะได้โหมดไหน */
@Component({
  selector: 'app-theme-toggle',
  imports: [AsyncPipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  // ปุ่มเปลี่ยนธีม แสดงไอคอนและชื่อให้ตรงกับสถานะ
  template: ` <button
    type="button"
    class="theme-toggle"
    [class.is-light]="(theme.theme$ | async) === 'light'"
    [attr.aria-label]="(theme.theme$ | async) === 'light' ? ('theme.toDark' | translate) : ('theme.toLight' | translate)"
    [attr.title]="(theme.theme$ | async) === 'light' ? ('theme.dark' | translate) : ('theme.light' | translate)"
    (click)="toggle($event)"
  >
    <span class="track" aria-hidden="true">
      <svg class="ico moon" width="18" height="18">
        <use href="assets/icons/moon.svg#moon"></use>
      </svg>
      <svg class="ico sun" width="18" height="18">
        <use href="assets/icons/sun.svg#sun"></use>
      </svg>
    </span>
  </button>`,
  // กำหนดขนาดและตำแหน่งของปุ่มกับไอคอนเปลี่ยนธีม
  styles: [
    `
      :host {
        display: inline-flex;
      }
      .theme-toggle {
        position: relative;
        width: 40px;
        height: 40px;
        min-height: 40px;
        padding: 0;
        border-radius: 50%;
        display: inline-grid;
        place-items: center;
        color: var(--gold);
        overflow: hidden;
      }
      .track {
        position: relative;
        width: 18px;
        height: 18px;
        display: block;
      }
      .ico {
        position: absolute;
        inset: 0;
        transition:
          transform 520ms var(--ease),
          opacity 320ms var(--ease);
      }
      .sun {
        transform: rotate(-90deg) scale(0.4);
        opacity: 0;
      }
      .is-light .moon {
        transform: rotate(90deg) scale(0.4);
        opacity: 0;
      }
      .is-light .sun {
        transform: none;
        opacity: 1;
      }
      .theme-toggle:hover:not(:disabled) .ico {
        transition-duration: 260ms;
      }
      .theme-toggle:hover:not(:disabled) .sun {
        filter: drop-shadow(0 0 6px currentColor);
      }
      @media (prefers-reduced-motion: reduce) {
        .ico {
          transition: none;
        }
      }
    `,
  ],
})
export class ThemeToggleComponent {
  readonly theme = inject(ThemeService);

  /** สลับธีม ส่งจุดกึ่งกลางปุ่มไปเป็นจุดเริ่มวงกลมของภาพเปลี่ยน */
  toggle(event: MouseEvent): void {
    const target = event.currentTarget as HTMLElement | null;
    const box = target?.getBoundingClientRect();
    this.theme.toggle(box && box.width ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : undefined);
  }
}
