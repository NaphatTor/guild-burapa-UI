import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

let nextId = 0;

/**
 * Reusable dialog: a centred modal on desktop and a bottom sheet on a phone.
 * Built on the native <dialog>, so focus stays inside, Escape closes it and focus returns to the opener.
 * The parent owns the `open` state and listens to `closed` (Escape, the × button or a click on the backdrop).
 */
@Component({
  selector: 'app-detail-dialog',
  imports: [CommonModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  // โครงหน้าต่างรายละเอียด มีส่วนหัว ปุ่มปิด และพื้นที่รับเนื้อหาจากหน้าที่เรียกใช้
  template: ` <dialog
    #dialog
    class="modal"
    [attr.aria-labelledby]="titleId"
    (cancel)="requestClose($event)"
    (click)="onBackdropClick($event)"
  >
    <div class="modal-head">
      <span class="eyebrow">{{ eyebrow }}</span>
      <button type="button" class="close" [attr.aria-label]="'common.closeDialog' | translate" (click)="requestClose()">
        <span aria-hidden="true">×</span>
      </button>
    </div>
    <h2 [id]="titleId">{{ heading }}</h2>
    <ng-container *ngIf="visible"><ng-content></ng-content></ng-container>
  </dialog>`,
  styleUrls: ['./detail-dialog.component.scss'],
})
export class DetailDialogComponent implements OnChanges, OnDestroy {
  @Input() open = false;
  @Input() heading = '';
  @Input() eyebrow = 'GUILD BURAPA';
  @Output() readonly closed = new EventEmitter<void>();
  @ViewChild('dialog', { static: true }) private dialog!: ElementRef<HTMLDialogElement>;

  readonly titleId = `modal-title-${++nextId}`;
  visible = false;
  private opener: HTMLElement | null = null;

  /** ซิงก์สถานะ open กับ <dialog>: เปิดแบบ modal และจำปุ่มที่เปิดไว้ ปิดแล้วคืน focus */
  ngOnChanges(): void {
    const dialog = this.dialog.nativeElement;
    if (this.open && !dialog.hasAttribute('open')) {
      this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.visible = true;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } else if (!this.open && dialog.hasAttribute('open')) {
      this.shut();
    }
  }

  /** ปิด dialog ที่ยังเปิดอยู่ตอนคอมโพเนนต์ถูกทำลาย */
  ngOnDestroy(): void {
    if (this.dialog.nativeElement.hasAttribute('open')) this.shut();
  }

  /** ผู้ใช้ขอปิด (Esc, ปุ่ม × หรือคลิกฉาก): แจ้งผ่าน closed ให้ parent ตัดสินใจ ไม่ปิดเอง */
  requestClose(event?: Event): void {
    // Escape fires "cancel": let the parent decide, so the native dialog never closes behind its back.
    event?.preventDefault();
    this.closed.emit();
  }

  /** คลิกนอกกล่องหน้าต่าง (บน backdrop) ถือเป็นขอปิด */
  onBackdropClick(event: MouseEvent): void {
    const dialog = this.dialog.nativeElement;
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)
      this.closed.emit();
  }

  /** ปิด dialog จริง ซ่อนเนื้อหา และคืน focus ไปที่ปุ่มที่เปิดไว้ */
  private shut(): void {
    const dialog = this.dialog.nativeElement;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    this.visible = false;
    this.opener?.focus();
    this.opener = null;
  }
}
