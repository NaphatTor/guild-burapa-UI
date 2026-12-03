import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ThemeService } from '../../core/theme/theme.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/** ปุ่มสลับโหมดมืด/สว่าง ไอคอนดวงจันทร์กับดวงอาทิตย์หมุนสลับกัน และบอกผู้ใช้โปรแกรมอ่านหน้าจอว่ากดแล้วจะได้โหมดไหน */
@Component({
  selector: 'app-theme-toggle',
  imports: [AsyncPipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <button type="button" class="theme-toggle" [class.is-light]="(theme.theme$ | async) === 'light'"
      [attr.aria-label]="(theme.theme$ | async) === 'light' ? ('theme.toDark' | t) : ('theme.toLight' | t)"
      [attr.title]="(theme.theme$ | async) === 'light' ? ('theme.dark' | t) : ('theme.light' | t)" (click)="toggle($event)">
      <span class="track" aria-hidden="true">
        <svg class="ico moon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>
        <svg class="ico sun" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/></svg>
      </span>
    </button>`,
  styles: [`
    :host { display: inline-flex; }
    .theme-toggle { position: relative; width: 40px; height: 40px; min-height: 40px; padding: 0; border-radius: 50%; display: inline-grid; place-items: center;
      color: var(--gold); overflow: hidden; }
    .track { position: relative; width: 18px; height: 18px; display: block; }
    .ico { position: absolute; inset: 0; transition: transform 520ms var(--ease), opacity 320ms var(--ease); }
    .sun { transform: rotate(-90deg) scale(.4); opacity: 0; }
    .is-light .moon { transform: rotate(90deg) scale(.4); opacity: 0; }
    .is-light .sun { transform: none; opacity: 1; }
    .theme-toggle:hover:not(:disabled) .ico { transition-duration: 260ms; }
    .theme-toggle:hover:not(:disabled) .sun { filter: drop-shadow(0 0 6px currentColor); }
    @media (prefers-reduced-motion: reduce) { .ico { transition: none; } }
  `]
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
