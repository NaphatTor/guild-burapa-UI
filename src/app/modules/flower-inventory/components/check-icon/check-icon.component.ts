import { Component } from '@angular/core';

@Component({
  selector: 'app-check-icon',
  standalone: true,
  // โหลดไอคอนเครื่องหมายถูกจากไฟล์ SVG
  templateUrl: './check-icon.component.html',
  // ขนาดและภาพเคลื่อนไหวของไอคอนเมื่อบันทึกสำเร็จ
  styleUrl: './check-icon.component.scss',
})
export class CheckIconComponent {}
