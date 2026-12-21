import { Component, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef, HostListener, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { Location } from '@angular/common';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../auth/auth.service';
import { authErrorMessage } from '../../auth/firebase-auth-error-messages';
import { AuthProfile, AuthState } from '../../auth/auth.models';
import { translate, type I18nKey } from '../../i18n/translate';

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
  private readonly title = inject(Title);
  private readonly location = inject(Location);
  private readonly cdr = inject(ChangeDetectorRef);
  private navigations = 0;
  logoutError = '';
  googleMessage = '';
  googleBusy = false;

  async linkGoogle(): Promise<void> {
    if (this.googleBusy) return;
    this.googleBusy = true;
    this.googleMessage = '';
    try {
      await this.auth.linkGoogle();
      this.googleMessage = 'ผูก Google สำเร็จ ครั้งต่อไปเข้าสู่ระบบด้วย Google นี้ได้เลย';
    } catch (error) {
      console.warn('Could not link Google account', error instanceof Error ? error.name : typeof error);
      this.googleMessage = authErrorMessage(error);
    } finally {
      this.googleBusy = false;
      this.cdr.markForCheck();
    }
  }
  menuOpen = false;
  // UID whose profile was last verified as active. Only that account may stay on a page during an outage.
  private verifiedUid: string | null = null;
  // Latest auth state, so the tab title can follow it on the auth pages.
  private authState: AuthState | null = null;

  /**
   * ปิดเมนูเมื่อเปลี่ยนหน้า และเฝ้าสถานะ auth: ถ้าออกจากระบบหรือสิทธิ์หายขณะอยู่หน้าที่ต้องมีสิทธิ์ จะพาไปหน้า login/access-denied
   * ช่วงเซิร์ฟเวอร์ล่มของบัญชีเดิมจะไม่ไล่ออก เพื่อไม่ให้ร่างที่แก้ค้างอยู่หาย
   */
  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => {
        this.menuOpen = false;
        this.updateTitle();
        // Move focus to <main> after navigation, including the direct admin entry so keyboard and screen reader users land on the new page.
        if ((++this.navigations > 1 || this.isSidebarPage('/admin')) && !this.router.url.startsWith('/auth/'))
          setTimeout(() => document.getElementById('main')?.focus({ preventScroll: true }));
      });
    this.auth.state$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((state) => {
      if (state.uid !== this.authState?.uid) this.googleMessage = '';
      this.authState = state;
      // The URL can stay the same while the state changes (outage, retry, sign-out), so refresh the title here too.
      if (this.navigations > 0) this.updateTitle();
      if (state.status === 'authenticated' && state.profile?.active) this.verifiedUid = state.uid;
      else if (state.status !== 'loadingProfile' && !(state.status === 'error' && state.profileUnavailable))
        this.verifiedUid = null;
      // A dependency outage for the same account keeps the page mounted so it can retain its draft.
      // The page itself disables writes until the profile is verified again.
      if (state.status === 'error' && state.profileUnavailable && state.uid !== null && state.uid === this.verifiedUid)
        return;
      const adminPage = ADMIN_ONLY_PATHS.includes(this.router.url.split(/[?#]/u)[0]);
      if (
        ((this.router.url.startsWith('/inventory') || adminPage) &&
          (state.status === 'signedOut' || state.status === 'accessDenied' || state.status === 'error')) ||
        (adminPage && state.status === 'authenticated' && (!state.profile?.active || state.profile.role !== 'ADMIN'))
      ) {
        const returnUrl = this.router.url;
        if (state.status === 'signedOut') {
          void this.router.navigate(['/auth/login'], { state: { returnUrl } });
        } else {
          void this.router.navigate(['/auth/access-denied'], { queryParams: { returnUrl } });
        }
      }
    });
    // Widening past the drawer breakpoint turns the drawer back into the sidebar, so close it there.
    const wide = typeof window !== 'undefined' ? window.matchMedia?.('(min-width: 601px)') : undefined;
    if (wide) {
      const onWide = (event: MediaQueryListEvent) => {
        if (event.matches && this.menuOpen) {
          this.menuOpen = false;
          this.cdr.markForCheck();
        }
      };
      wide.addEventListener('change', onWide);
      inject(DestroyRef).onDestroy(() => wide.removeEventListener('change', onWide));
    }
  }

  /** อยู่ในหน้า /auth/ (ล็อกอิน, ไม่มีสิทธิ์) ซึ่งใช้เลย์เอาต์ไม่มีเมนู */
  get onAuthPage(): boolean {
    return this.router.url.startsWith('/auth/');
  }

  /** ล็อกอิน Firebase แล้ว (มี uid) จึงจองที่ให้เมนูข้าง */
  isSignedIn(state: AuthState): boolean {
    return !!state.uid;
  }

  /** ตอนเปิดเมนูบนมือถือ ส่วนอื่นของหน้าใส่ inert ให้กดหรือ Tab ไม่ได้ ปิดเมนูแล้วเอา attribute ออก */
  get inertWhileMenuOpen(): '' | null {
    return this.menuOpen ? '' : null;
  }

  /** ตัวอักษรแรกของชื่อผู้ใช้ (ตัวพิมพ์ใหญ่) สำหรับวงกลมรูปโปรไฟล์ */
  avatarInitial(profile: AuthProfile): string {
    return profile.username.slice(0, 1).toUpperCase();
  }

  /** ชวนผูกบัญชี Google เมื่อยืนยันตัวตนแล้วแต่ยังไม่ได้ผูก */
  showGoogleLinkPrompt(state: AuthState, googleLinked: boolean | null): boolean {
    return state.status === 'authenticated' && !googleLinked;
  }

  /** ข้อความปุ่มผูก Google ระหว่างกำลังผูกและตอนปกติ */
  get googleLinkButtonKey(): I18nKey {
    return this.googleBusy ? 'shell.linkingGoogle' : 'shell.linkGoogle';
  }

  /** ข้อความ "กำลังเชื่อมต่อระบบ" ระหว่างตรวจโปรไฟล์ครั้งแรก (ไม่มีโปรไฟล์เดิมให้แสดง) นอกหน้า /auth/ */
  showConnecting(state: AuthState): boolean {
    return state.status === 'loadingProfile' && !this.shownProfile(state) && !this.onAuthPage;
  }

  /** true เมื่อเป็น ADMIN ที่ active และยืนยันแล้ว ใช้ซ่อนเมนูของ ADMIN (ไม่ใช่การตรวจสิทธิ์จริง) */
  isAdmin(state: AuthState): boolean {
    const profile = this.shownProfile(state);
    return !!profile?.active && profile.role === 'ADMIN';
  }

  /**
   * โปรไฟล์ที่แสดงในแถบบนและเมนู: โปรไฟล์ที่ยืนยันแล้ว หรือระหว่างตรวจซ้ำแบบเงียบของ uid เดิม (เช่น refresh token) ใช้โปรไฟล์ล่าสุดที่ยืนยันแล้ว
   * ใช้แสดงผลเท่านั้น ไม่ใช่การตรวจสิทธิ์
   */
  shownProfile(state: AuthState): AuthProfile | null {
    if (state.status === 'authenticated') return state.profile;
    if (state.status === 'loadingProfile' && state.lastVerifiedProfile && state.lastVerifiedProfile.uid === state.uid) {
      return state.lastVerifiedProfile;
    }
    return null;
  }

  /**
   * Path of the page being shown. Until the first navigation finishes (the guard waits for the profile) router.url is still "/",
   * so the address bar is used instead; otherwise the trail said "คลังดอกไม้" while another page was loading.
   */
  private get currentPath(): string {
    const url = this.router.navigated ? this.router.url : this.location.path();
    return url.split(/[?#]/u)[0] || '/';
  }

  /** Name of the current page for the header trail. */
  get pageTitle(): string {
    const path = this.currentPath;
    if (path === '/inventory/overview') return 'ดอกไม้ในกิลด์';
    if (path === '/inventory/league') return 'คะแนนลีกกิลด์';
    if (path === '/admin') return 'จัดการบัญชีและสมาชิก';
    return 'คลังดอกไม้';
  }

  /** ตั้งชื่อแท็บของเบราว์เซอร์ตามหน้าและสถานะ auth ปัจจุบัน */
  private updateTitle(): void {
    this.title.setTitle(`${this.documentPageName} | วังบูรพา`);
  }

  /**
   * Name used in the browser tab: the auth pages have no entry in the header trail.
   * /auth/access-denied also serves signed-out users (login form) and backend outages, so the name follows the auth state.
   */
  private get documentPageName(): string {
    const path = this.currentPath;
    if (!path.startsWith('/auth/')) return this.pageTitle;
    const state = this.authState;
    if (!state?.uid) return 'เข้าสู่ระบบ';
    if (state.authenticationRequired) return translate('authError.unauthorizedTitle');
    if (state.status === 'error') return 'เชื่อมต่อระบบไม่ได้';
    if (state.status === 'accessDenied') return 'ไม่มีสิทธิ์เข้าใช้งาน';
    if (path === '/auth/login') return 'เข้าสู่ระบบ';
    if (state.status === 'loadingProfile') return 'กำลังตรวจสอบสิทธิ์';
    return 'ไม่มีสิทธิ์เข้าใช้งาน';
  }

  /** สลับเปิด/ปิดเมนูข้างบนมือถือ */
  toggleMenu(): void {
    this.menuOpen = !this.menuOpen;
    // The drawer sits before the top bar in the DOM, so move focus into it or Tab would skip it entirely.
    if (this.menuOpen) setTimeout(() => document.querySelector<HTMLElement>('#app-menu a.nav-link')?.focus());
  }
  /** ปิดเมนูข้างบนมือถือ */
  closeMenu(): void {
    this.menuOpen = false;
  }

  /** ตรวจว่าใช่หรือไม่ส่วนที่เกี่ยวกับ Sidebar Page */
  isSidebarPage(path: string): boolean {
    return this.currentPath === path;
  }

  /** ลิงก์ของหน้าปัจจุบันใส่ aria-current="page" ลิงก์อื่นไม่มี attribute นี้ */
  ariaCurrentFor(path: string): 'page' | null {
    return this.isSidebarPage(path) ? 'page' : null;
  }

  /** These sidebar links load a document. Keep drafts when the user clicks the current page. */
  onSidebarLinkClick(event: MouseEvent, path: string): void {
    if (this.isSidebarPage(path) && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
    }
    this.closeMenu();
  }

  /** กด Esc แล้วปิดเมนู */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.menuOpen) return;
    this.menuOpen = false;
    // Render first: the menu button sits in the part that was inert while the drawer was open.
    this.cdr.detectChanges();
    document.querySelector<HTMLElement>('.menu-button')?.focus();
  }

  /** ลิงก์ข้ามไปเนื้อหาหลัก: ย้าย focus ไปที่ main สำหรับคนใช้คีย์บอร์ดหรือ screen reader */
  // The brand-new route outlet has no anchor to jump to, so move focus to <main> instead of navigating.
  skipToMain(event: Event, main: HTMLElement): void {
    event.preventDefault();
    main.focus();
  }

  /**
   * ออกจากระบบ: พาไปหน้า login ก่อน (หน้าที่มีรายการยังไม่บันทึกจะถามก่อน) ถ้าผู้ใช้ยกเลิกก็ยังอยู่หน้าเดิมและยังไม่ออกจากระบบ
   * ไปถึงหน้า login แล้วจึงออกจาก Firebase ถ้าล้มเหลวแสดงข้อความที่ logoutError
   */
  async logout(): Promise<void> {
    this.logoutError = '';
    // The flag makes the canDeactivate guards ask for this navigation (auth-driven redirects stay exempt).
    this.auth.logoutPending = true;
    try {
      if (!(await this.router.navigateByUrl('/auth/login'))) return;
      await this.auth.logout();
    } catch (error) {
      console.warn('Sign out failed', error instanceof Error ? error.name : typeof error);
      this.logoutError = authErrorMessage(error);
    } finally {
      this.auth.logoutPending = false;
      this.cdr.markForCheck();
    }
  }
}
