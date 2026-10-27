import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from './auth.service';
import { authErrorMessage } from './auth.errors';

@Component({
  selector: 'app-login-page',
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './login-page.component.html',
  styleUrls: ['./login-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager
})
export class LoginPageComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);
  username = '';
  password = '';
  submitting = false;
  errorMessage = '';

  constructor() {
    this.auth.state$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((state) => {
      if (state.status === 'authenticated' && this.route.snapshot.routeConfig?.path === 'auth/login') {
        const requested = this.route.snapshot.queryParamMap.get('returnUrl') ?? '';
        // Only allow internal inventory routes as a post-login destination.
        const returnUrl = /^\/inventory(?:\/|$)/.test(requested) && !requested.includes('\\')
          ? requested : '/inventory/member';
        void this.router.navigateByUrl(returnUrl);
      }
    });
  }

  async login(): Promise<void> {
    if (this.submitting) return;
    this.submitting = true;
    this.errorMessage = '';
    const password = this.password;
    this.password = '';
    try {
      await this.auth.login(this.username, password);
    } catch (error) {
      this.errorMessage = authErrorMessage(error);
    } finally {
      this.submitting = false;
      this.cdr.markForCheck();
    }
  }

  async logout(): Promise<void> {
    try {
      await this.auth.logout();
      await this.router.navigateByUrl('/auth/login');
    } catch (error) {
      this.errorMessage = authErrorMessage(error);
    } finally {
      this.cdr.markForCheck();
    }
  }
}
