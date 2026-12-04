import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../i18n/translate.pipe';

@Component({
  selector: 'app-auth-error',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (status() === 401) {
      <h1 id="auth-title">{{ 'authError.unauthorizedTitle' | translate }}</h1>
      <p class="error" role="alert">{{ 'authError.unauthorizedMessage' | translate }}</p>
      <button type="button" class="primary" [disabled]="signingOut()" (click)="returnHome.emit()">
        {{ 'authError.backHome' | translate }}
      </button>
    } @else {
      <h1 id="auth-title">{{ 'login.deniedTitle' | translate }}</h1>
      <p class="error" role="alert">{{ 'login.deniedMessage' | translate }}</p>
      <a class="btn primary" routerLink="/">{{ 'authError.backHome' | translate }}</a>
    }
  `,
})
export class AuthErrorComponent {
  readonly status = input.required<401 | 403>();
  readonly signingOut = input(false);
  readonly returnHome = output<void>();
}
