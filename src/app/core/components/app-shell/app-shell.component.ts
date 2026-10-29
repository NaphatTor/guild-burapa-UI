import { Component, ChangeDetectionStrategy, DestroyRef, HostListener, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../auth/auth.service';
import { authErrorMessage } from '../../auth/auth.errors';
import { AuthState } from '../../auth/auth.models';

/** Routes that only an ADMIN may open. The guards decide; this list only keeps a rejected session off them. */
const ADMIN_ONLY_PATHS = ['/admin', '/inventory/league'];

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
  menuOpen = false;
  // UID whose profile was last verified as active. Only that account may stay on a page during an outage.
  private verifiedUid: string | null = null;

  constructor() {
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => { this.menuOpen = false; });
    this.auth.state$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((state) => {
      if (state.status === 'authenticated' && state.profile?.active) this.verifiedUid = state.uid;
      else if (state.status !== 'loadingProfile' && !(state.status === 'error' && state.profileUnavailable)) this.verifiedUid = null;
      // A dependency outage for the same account keeps the page mounted so it can retain its draft.
      // The page itself disables writes until the profile is verified again.
      if (state.status === 'error' && state.profileUnavailable && state.uid !== null && state.uid === this.verifiedUid) return;
      const adminPage = ADMIN_ONLY_PATHS.includes(this.router.url.split(/[?#]/u)[0]);
      if (((this.router.url.startsWith('/inventory') || adminPage) &&
          (state.status === 'signedOut' || state.status === 'accessDenied' || state.status === 'error')) ||
          (adminPage && state.status === 'authenticated' && (!state.profile?.active || state.profile.role !== 'ADMIN'))) {
        void this.router.navigate([state.status === 'signedOut' ? '/auth/login' : '/auth/access-denied']);
      }
    });
  }

  isAdmin(state: AuthState): boolean {
    return state.status === 'authenticated' && !!state.profile?.active && state.profile.role === 'ADMIN';
  }

  /** Name of the current page for the header trail. */
  get pageTitle(): string {
    const path = this.router.url.split(/[?#]/u)[0];
    if (path === '/inventory/overview') return 'ดอกไม้ในกิลด์';
    if (path === '/inventory/league') return 'คะแนนลีกกิลด์';
    if (path === '/admin') return 'จัดการบัญชีและสมาชิก';
    return 'คลังเมล็ดพันธุ์';
  }

  toggleMenu(): void { this.menuOpen = !this.menuOpen; }
  closeMenu(): void { this.menuOpen = false; }

  @HostListener('document:keydown.escape')
  onEscape(): void { this.menuOpen = false; }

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
