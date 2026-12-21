import { Component, ChangeDetectionStrategy } from '@angular/core';

@Component({
  standalone: false,
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.Eager,
  // วาง app-shell เป็นโครงหลักที่ครอบทุกหน้าของแอป
  templateUrl: './app.component.html',
})
export class AppComponent {}
