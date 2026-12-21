import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../i18n/translate.pipe';

@Component({
  selector: 'app-auth-error',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './auth-error.component.html',
})
export class AuthErrorComponent {
  readonly status = input.required<401 | 403>();
  readonly signingOut = input(false);
  readonly returnHome = output<void>();
  /** 401 = ยังไม่ได้ยืนยันตัวตน แสดงปุ่มกลับหน้าแรก ส่วน 403 แสดงข้อความไม่มีสิทธิ์ */
  readonly isUnauthorized = computed(() => this.status() === 401);
}
