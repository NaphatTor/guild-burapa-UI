import { Component } from '@angular/core';

@Component({
  selector: 'app-lotus-icon',
  standalone: true,
  // โหลดรูปดอกบัวจากไฟล์ SVG
  template: `<svg viewBox="0 0 32 32" width="100%" height="100%" aria-hidden="true">
    <use href="assets/icons/lotus.svg#lotus"></use>
  </svg>`,
  // กำหนดขนาดปกติและขนาดใหญ่ของไอคอน
  styles: [
    `
      :host {
        display: inline-block;
        width: 22px;
        height: 22px;
      }
      :host(.large) {
        width: 34px;
        height: 34px;
      }
    `,
  ],
})
export class LotusIconComponent {}
