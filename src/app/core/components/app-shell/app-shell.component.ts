import { Component, ChangeDetectionStrategy, DestroyRef, inject } from '@angular/core';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../auth/auth.service';
import { authErrorMessage } from '../../auth/auth.errors';

@Component({
  standalone: false,
  selector: 'app-shell',
  templateUrl: './app-shell.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./app-shell.component.scss'],
})
export class AppShellComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  logoutError = '';

  constructor() {
    this.auth.state$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((state) => {
      const adminPage = this.router.url.split(/[?#]/u)[0] === '/admin';
      if (((this.router.url.startsWith('/inventory') || adminPage) &&
          (state.status === 'signedOut' || state.status === 'accessDenied' || state.status === 'error')) ||
          (adminPage && state.status === 'authenticated' && (!state.profile?.active || state.profile.role !== 'ADMIN'))) {
        void this.router.navigate([state.status === 'signedOut' ? '/auth/login' : '/auth/access-denied']);
      }
    });
  }

  async logout(): Promise<void> {
    this.logoutError = '';
    try {
      await this.auth.logout();
      await this.router.navigateByUrl('/auth/login');
    } catch (error) {
      this.logoutError = authErrorMessage(error);
    }
  }
}
