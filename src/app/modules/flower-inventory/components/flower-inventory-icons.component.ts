import { Component } from '@angular/core';

@Component({
  selector: 'app-search-icon',
  standalone: true,
  // โหลดไอคอนค้นหาจากไฟล์ SVG
  template: `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">
    <use href="assets/icons/search.svg#search"></use>
  </svg>`,
  // ขนาดไอคอนค้นหา
  styles: [
    `
      :host {
        display: inline-block;
        width: 22px;
        height: 22px;
      }
    `,
  ],
})
export class SearchIconComponent {}

@Component({
  selector: 'app-save-icon',
  standalone: true,
  // โหลดไอคอนบันทึกจากไฟล์ SVG
  template: `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">
    <use href="assets/icons/save.svg#save"></use>
  </svg>`,
  // ขนาดไอคอนบันทึก
  styles: [
    `
      :host {
        display: inline-block;
        width: 20px;
        height: 20px;
      }
    `,
  ],
})
export class SaveIconComponent {}

@Component({
  selector: 'app-check-icon',
  standalone: true,
  // โหลดไอคอนเครื่องหมายถูกจากไฟล์ SVG
  template: `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">
    <use href="assets/icons/check.svg#check"></use>
  </svg>`,
  // ขนาดและภาพเคลื่อนไหวของไอคอนเมื่อบันทึกสำเร็จ
  styles: [
    `
      :host {
        display: inline-block;
        width: 20px;
        height: 20px;
      }
      use {
        stroke-dasharray: 1;
        stroke-dashoffset: 1;
        animation: draw 420ms var(--ease) forwards;
      }
      @keyframes draw {
        to {
          stroke-dashoffset: 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        use {
          animation: none;
          stroke-dashoffset: 0;
        }
      }
    `,
  ],
})
export class CheckIconComponent {}
