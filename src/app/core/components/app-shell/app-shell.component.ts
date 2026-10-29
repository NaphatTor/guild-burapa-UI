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
  readonly router = inject(Router);
  logoutError = '';
  // UID whose profile was last verified as active. Only that account may stay on a page during an outage.
  private verifiedUid: string | null = null;

  constructor() {
    this.auth.state$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((state) => {
      if (state.status === 'authenticated' && state.profile?.active) this.verifiedUid = state.uid;
      else if (state.status !== 'loadingProfile' && !(state.status === 'error' && state.profileUnavailable)) this.verifiedUid = null;
      // A dependency outage for the same account keeps the page mounted so it can retain its draft.
      // The page itself disables writes until the profile is verified again.
      if (state.status === 'error' && state.profileUnavailable && state.uid !== null && state.uid === this.verifiedUid) return;
      const adminPage = this.router.url.split(/[?#]/u)[0] === '/admin';
      if (((this.router.url.startsWith('/inventory') || adminPage) &&
          (state.status === 'signedOut' || state.status === 'accessDenied' || state.status === 'error')) ||
          (adminPage && state.status === 'authenticated' && (!state.profile?.active || state.profile.role !== 'ADMIN'))) {
        void this.router.navigate([state.status === 'signedOut' ? '/auth/login' : '/auth/access-denied']);
      }
    });
  }

  // The brand-new route outlet has no anchor to jump to, so move focus to <main> instead of navigating.
  skipToMain(event: Event, main: HTMLElement): void {
    event.preventDefault();
    main.focus();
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
