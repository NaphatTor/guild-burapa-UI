import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from './auth.service';
import { authErrorMessage, isCredentialError } from './auth.errors';
import { AppModalComponent } from '../../shared/modal/app-modal.component';

const USERNAME_RULE = /^[A-Za-z0-9._-]{3,50}$/;
const ADMIN_PHONE = '0910039370';
const ADMIN_PHONE_TEXT = '091 003 9370';
const CREDENTIAL_MESSAGE = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';

@Component({
  selector: 'app-login-page',
  imports: [CommonModule, FormsModule, RouterLink, AppModalComponent],
  templateUrl: './login-page.component.html',
  styleUrls: ['./login-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager
})
export class LoginPageComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);
  private returnAfterRetry = false;
  username = '';
  password = '';
  showPassword = false;
  submitting = false;
  errorMessage = '';
  usernameError = '';
  passwordError = '';
  /** Firebase rejected the pair: both fields get the red frame, the message sits under the password field. */
  credentialsRejected = false;
  /** Validation messages only appear after the first submit, then follow what the user types. */
  private attempted = false;
  contactOpen = false;
  copyMessage = '';
  shaking = false;
  /** The access-denied route reuses this page; say why the user landed here. */
  readonly deniedPage = this.route.snapshot.routeConfig?.path === 'auth/access-denied';
  // Decorative petals only; each one drifts at its own pace (hidden for reduced motion and from assistive technology).
  readonly petals = [
    { x: '6%', size: 14, duration: '19s', delay: '-3s', dx: '7vw' }, { x: '17%', size: 10, duration: '23s', delay: '-11s', dx: '-5vw' },
    { x: '29%', size: 18, duration: '27s', delay: '-7s', dx: '9vw' }, { x: '41%', size: 12, duration: '21s', delay: '-16s', dx: '-8vw' },
    { x: '54%', size: 16, duration: '25s', delay: '-2s', dx: '6vw' }, { x: '66%', size: 10, duration: '20s', delay: '-13s', dx: '-6vw' },
    { x: '78%', size: 20, duration: '29s', delay: '-9s', dx: '8vw' }, { x: '90%', size: 12, duration: '22s', delay: '-5s', dx: '-9vw' }
  ];
  private shakeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => { if (this.shakeTimer) clearTimeout(this.shakeTimer); });
    this.auth.state$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((state) => {
      const path = this.route.snapshot.routeConfig?.path;
      if (state.status === 'authenticated' && (path === 'auth/login' ||
          (path === 'auth/access-denied' && this.returnAfterRetry))) {
        this.returnAfterRetry = false;
        const requested = this.route.snapshot.queryParamMap.get('returnUrl') ?? '';
        // Only internal routes of this app are allowed as a post-login destination (never an external URL).
        // /admin is included so an ADMIN sent to sign in by the admin guard returns there; its guard still decides access.
        const returnUrl = /^\/(?:inventory|admin)(?:\/|$)/.test(requested) && !requested.includes('\\')
          ? requested : '/inventory/member';
        void this.router.navigateByUrl(returnUrl);
      }
      if (state.status === 'error' || state.status === 'accessDenied' || state.status === 'signedOut') {
        this.returnAfterRetry = false;
      }
    });
  }

  onFieldInput(field: 'username' | 'password'): void {
    this.credentialsRejected = false;
    if (this.passwordError === CREDENTIAL_MESSAGE) this.passwordError = '';
    if (this.attempted) this.validate(field);
  }

  /** Field rules, kept equal to AuthService.login so the same text never fails twice. */
  private validate(only?: 'username' | 'password'): boolean {
    const name = this.username.trim();
    if (!only || only === 'username') {
      this.usernameError = !name ? 'กรุณากรอกชื่อผู้ใช้'
        : !USERNAME_RULE.test(name) ? 'ชื่อผู้ใช้ต้องยาว 3–50 ตัว และใช้เฉพาะ A–Z, a–z, 0–9, จุด, ขีดกลาง หรือขีดล่าง' : '';
    }
    if (!only || only === 'password') {
      this.passwordError = !this.password ? 'กรุณากรอกรหัสผ่าน'
        : this.password.length < 6 || this.password.length > 20 ? 'รหัสผ่านต้องยาว 6–20 ตัวอักษร' : '';
    }
    return !this.usernameError && !this.passwordError;
  }

  async login(): Promise<void> {
    if (this.submitting) return;
    this.attempted = true; this.errorMessage = ''; this.credentialsRejected = false;
    if (!this.validate()) {
      this.shake();
      setTimeout(() => document.getElementById(this.usernameError ? 'username' : 'password')?.focus());
      return;
    }
    this.submitting = true;
    const password = this.password;
    this.password = '';
    try {
      await this.auth.login(this.username, password);
    } catch (error) {
      if (isCredentialError(error)) {
        this.credentialsRejected = true; this.passwordError = CREDENTIAL_MESSAGE;
      } else {
        this.errorMessage = authErrorMessage(error);
      }
      this.shake();
    } finally {
      this.submitting = false;
      this.cdr.markForCheck();
    }
  }

  openContact(): void { this.copyMessage = ''; this.contactOpen = true; }
  closeContact(): void { this.contactOpen = false; }

  /** Copies the number only. Nothing here dials, and the call button is an ordinary tel: link. */
  async copyPhone(): Promise<void> {
    try {
      await navigator.clipboard.writeText(ADMIN_PHONE);
      this.copyMessage = 'คัดลอกเบอร์โทรแล้ว';
    } catch {
      this.copyMessage = `คัดลอกอัตโนมัติไม่ได้ เบอร์ผู้ดูแลคือ ${ADMIN_PHONE_TEXT}`;
    }
    this.cdr.markForCheck();
  }

  private shake(): void {
    this.shaking = false;
    if (this.shakeTimer) clearTimeout(this.shakeTimer);
    // Re-add the class on the next frame so the animation restarts on every failed attempt.
    this.shakeTimer = setTimeout(() => {
      this.shaking = true; this.cdr.markForCheck();
      this.shakeTimer = setTimeout(() => { this.shaking = false; this.cdr.markForCheck(); }, 520);
    }, 20);
  }

  retryProfile(): void {
    // Resume navigation only for an explicit retry, never merely because a denied user is signed in.
    this.returnAfterRetry = true;
    this.auth.retryProfile();
  }

  async logout(): Promise<void> {
    this.returnAfterRetry = false;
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
