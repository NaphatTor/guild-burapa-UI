import { Component, ChangeDetectionStrategy } from '@angular/core';

@Component({
  standalone: false,
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.Eager,
  // วาง app-shell เป็นโครงหลักที่ครอบทุกหน้าของแอป
  template: '<app-shell></app-shell>',
})
export class AppComponent {}
