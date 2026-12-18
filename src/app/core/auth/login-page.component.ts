import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from './auth.service';
import { AuthErrorComponent } from './auth-error.component';
import { authErrorMessage, isCredentialError } from './firebase-auth-error-messages';
import { ThemeToggleComponent } from '../../shared/theme-toggle/theme-toggle.component';
import { TranslatePipe } from '../i18n/translate.pipe';
import { toApiError } from '../api/api-error';
import { startLoginMotion } from './login-garden-animation';

const USERNAME_RULE = /^[A-Za-z0-9._-]{3,50}$/;
const CREDENTIAL_MESSAGE = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
const PASSWORD_LENGTH_MESSAGE = 'รหัสผ่านต้องยาว 6–20 ตัวอักษร';

@Component({
  selector: 'app-login-page',
  imports: [CommonModule, ReactiveFormsModule, RouterLink, ThemeToggleComponent, TranslatePipe, AuthErrorComponent],
  templateUrl: './login-page.component.html',
  styleUrls: ['./login-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class LoginPageComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly cdr = inject(ChangeDetectorRef);
  // Set by an explicit action on this page (retry or sign-in); access-denied then continues to returnUrl.
  private returnAfterRetry = false;
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  readonly loginForm = this.formBuilder.group({ username: '', password: '' });
  readonly registrationForm = this.formBuilder.group(
    { gameName: '', username: '', password: '', confirmation: '' },
    { updateOn: 'submit' },
  );
  private registrationUid: string | null = null;
  registrationBusy = false;
  /** ข้อความผิดพลาดของฟอร์มสมัคร แสดงเหนือปุ่มส่งคำขอ (ไม่ใช่ท้ายการ์ดที่มือถือต้องเลื่อนลงไปหา) */
  registrationError = '';
  /** ส่งคำขอสมัครสำเร็จแล้วในหน้านี้ แสดงข้อความยืนยันจนกว่าบัญชีจะเปลี่ยน */
  registrationSent = false;
  showPassword = false;
  submitting = false;
  signingOut = false;
  errorMessage = '';
  usernameError = '';
  passwordError = '';
  /** Firebase rejected the pair: both fields get the red frame, the message sits under the password field. */
  credentialsRejected = false;
  /** Validation messages only appear after the first submit, then follow what the user types. */
  private attempted = false;
  shaking = false;
  /** The access-denied route reuses this page; say why the user landed here. */
  readonly deniedPage = this.route.snapshot.routeConfig?.path === 'auth/access-denied';
  private sceneEl: HTMLElement | null = null;
  private stopMotion: (() => void) | null = null;
  /** เริ่ม motion ตกแต่ง (หิ่งห้อย, parallax, การ์ดเอียง) เมื่อฉากถูกสร้าง และหยุดเมื่อฉากหายไป */
  @ViewChild('scene') set scene(ref: ElementRef<HTMLElement> | undefined) {
    const el = ref?.nativeElement ?? null;
    if (el === this.sceneEl) return;
    this.stopMotion?.();
    this.sceneEl = el;
    this.stopMotion = el ? startLoginMotion(el) : null;
  }
  private shakeTimer: ReturnType<typeof setTimeout> | null = null;

  /** ล้าง timer ตอนปิดหน้า และเมื่อล็อกอินสำเร็จพาไปหน้าที่ขอ (เฉพาะ /inventory หรือ /admin ภายในแอป ไม่รับ URL ภายนอก) */
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.shakeTimer) clearTimeout(this.shakeTimer);
      this.stopMotion?.();
    });
    const destroy = inject(DestroyRef);
    this.loginForm.controls.username.valueChanges.pipe(takeUntilDestroyed(destroy)).subscribe(() => this.onFieldInput('username'));
    this.loginForm.controls.password.valueChanges.pipe(takeUntilDestroyed(destroy)).subscribe(() => this.onFieldInput('password'));
    this.auth.state$.pipe(takeUntilDestroyed(destroy)).subscribe((state) => {
      if (state.uid !== this.registrationUid) {
        this.registrationUid = state.uid;
        this.registrationError = '';
        this.registrationSent = false;
        this.registrationForm.reset();
      }
      if (state.registration?.status === 'SETUP') {
        this.registrationForm.patchValue({ gameName: state.registration.gameName, username: state.registration.username ?? '' });
      }
      if (!state.uid || state.registration?.status === 'PENDING' || state.status === 'authenticated') {
        this.clearRegistrationPasswords();
      }
      const path = this.route.snapshot.routeConfig?.path;
      // While the shell is signing out (auth.logoutPending) the still-authenticated state must not bounce back.
      if (
        state.status === 'authenticated' &&
        !this.auth.logoutPending &&
        (path === 'auth/login' || (path === 'auth/access-denied' && this.returnAfterRetry))
      ) {
        this.returnAfterRetry = false;
        const historyState = this.location.getState() as { returnUrl?: unknown } | null;
        const requested = this.route.snapshot.queryParamMap.get('returnUrl') ??
          (path === 'auth/login' ? historyState?.returnUrl : undefined);
        // Only internal routes of this app are allowed as a post-login destination (never an external URL).
        // /admin is included so an ADMIN sent to sign in by the admin guard returns there; its guard still decides access.
        const returnUrl =
          typeof requested === 'string' && /^\/(?:inventory|admin)(?:\/|$)/.test(requested) && !requested.includes('\\')
            ? requested
            : '/inventory/member';
        void this.router.navigateByUrl(returnUrl);
      }
      if (state.status === 'error' || state.status === 'accessDenied' || state.status === 'signedOut') {
        this.returnAfterRetry = false;
      }
    });
  }

  /** เมื่อผู้ใช้พิมพ์: ล้างสถานะ credential ผิด และตรวจช่องนั้นใหม่ถ้าเคยกดส่งแล้ว */
  private onFieldInput(field: 'username' | 'password'): void {
    this.credentialsRejected = false;
    if (this.passwordError === CREDENTIAL_MESSAGE) this.passwordError = '';
    if (this.attempted) this.validate(field);
    // Before the first submit, still say at once when a typed or pasted password is longer than allowed.
    else if (field === 'password')
      this.passwordError = this.loginForm.controls.password.value.length > 20 ? PASSWORD_LENGTH_MESSAGE : '';
  }

  /** Field rules, kept equal to AuthService.login so the same text never fails twice. */
  private validate(only?: 'username' | 'password'): boolean {
    const { username, password } = this.loginForm.getRawValue();
    const name = username.trim();
    if (!only || only === 'username') {
      this.usernameError = !name
        ? 'กรุณากรอกชื่อผู้ใช้'
        : !USERNAME_RULE.test(name)
          ? 'ชื่อผู้ใช้ต้องยาว 3–50 ตัว และใช้เฉพาะ A–Z, a–z, 0–9, . - หรือ _'
          : '';
    }
    if (!only || only === 'password') {
      this.passwordError = !password
        ? 'กรุณากรอกรหัสผ่าน'
        : password.length < 6 || password.length > 20
          ? PASSWORD_LENGTH_MESSAGE
          : '';
    }
    return !this.usernameError && !this.passwordError;
  }

  /** ตรวจฟอร์ม แล้วล็อกอิน ถ้ารหัสผิดแสดงกรอบแดงทั้งสองช่อง ล้างรหัสผ่านออกจาก memory ของฟอร์มทันทีหลังส่ง */
  async login(): Promise<void> {
    if (this.submitting) return;
    this.attempted = true;
    this.errorMessage = '';
    this.credentialsRejected = false;
    if (!this.validate()) {
      this.shake();
      this.focusField(this.usernameError ? 'username' : 'password');
      return;
    }
    this.submitting = true;
    const { username, password } = this.loginForm.getRawValue();
    this.loginForm.controls.password.reset('', { emitEvent: false });
    this.loginForm.disable({ emitEvent: false });
    let failed = false;
    // Signing in on access-denied (no page was refused yet) goes on to returnUrl or the member page.
    this.returnAfterRetry = true;
    try {
      await this.auth.login(username, password);
    } catch (error) {
      failed = true;
      this.returnAfterRetry = false;
      if (isCredentialError(error)) {
        this.credentialsRejected = true;
        this.passwordError = CREDENTIAL_MESSAGE;
      } else {
        this.errorMessage = authErrorMessage(error);
      }
      this.shake();
    } finally {
      this.submitting = false;
      this.loginForm.enable({ emitEvent: false });
      this.cdr.markForCheck();
    }
    // The fields were disabled while submitting, so focus fell to <body>; return it to the field to retype.
    if (failed) this.focusField(this.usernameError ? 'username' : 'password');
  }

  async loginGoogle(): Promise<void> {
    if (this.submitting) return;
    this.submitting = true;
    this.errorMessage = '';
    this.loginForm.controls.password.reset('', { emitEvent: false });
    this.loginForm.disable({ emitEvent: false });
    this.returnAfterRetry = true;
    try {
      await this.auth.loginGoogle();
    } catch (error) {
      this.returnAfterRetry = false;
      this.errorMessage = authErrorMessage(error);
    } finally {
      this.submitting = false;
      this.loginForm.enable({ emitEvent: false });
      this.cdr.markForCheck();
    }
  }

  /** ส่งข้อมูลจากแบบฟอร์มสมัคร */
  async register(): Promise<void> {
    if (this.registrationBusy) return;
    this.errorMessage = '';
    this.registrationError = '';
    // The game name may be Thai or any language; only the username (the sign-in name) is limited to a-z, 0-9, . - _.
    const { gameName, username, password, confirmation } = this.registrationForm.getRawValue();
    if (!gameName.trim() || gameName.trim().length > 100) {
      this.failRegistration('register-game', 'กรุณากรอกชื่อในเกม 1–100 ตัวอักษร (พิมพ์ภาษาไทยได้)');
      return;
    }
    if (!USERNAME_RULE.test(username.trim())) {
      this.failRegistration(
        'register-username',
        /[\u0E00-\u0E7F]/u.test(username)
          ? 'ชื่อผู้ใช้ใช้ภาษาไทยไม่ได้ เพราะใช้เป็นชื่อเข้าสู่ระบบ ใช้ A–Z, a–z, 0–9, . - หรือ _ (ชื่อในเกมพิมพ์ภาษาไทยได้ตามปกติ)'
          : 'ชื่อผู้ใช้ต้องยาว 3–50 ตัว และใช้เฉพาะ A–Z, a–z, 0–9, . - หรือ _',
      );
      return;
    }
    if (password.length < 6 || password.length > 20) {
      this.failRegistration('register-password', PASSWORD_LENGTH_MESSAGE);
      return;
    }
    if (password !== confirmation) {
      this.failRegistration('register-password-confirm', 'รหัสผ่านทั้งสองช่องไม่ตรงกัน');
      return;
    }
    this.registrationBusy = true;
    this.registrationForm.disable({ emitEvent: false });
    try {
      await this.auth.registerGoogle(gameName, username, password);
      this.registrationSent = true;
    } catch (error) {
      const failure = toApiError(error);
      this.registrationError =
        failure.status === 409
          ? 'ชื่อผู้ใช้นี้ถูกใช้แล้ว หรือข้อมูลคำขอไม่ตรงกับที่จองไว้ กรุณาตรวจสอบสิทธิ์อีกครั้ง'
          : error && typeof error === 'object' && 'code' in error && String(error.code).startsWith('auth/')
            ? authErrorMessage(error)
            : 'ส่งคำขอไม่สำเร็จ กดตรวจสอบสิทธิ์อีกครั้งเพื่อตรวจสถานะก่อนลองใหม่';
    } finally {
      this.clearRegistrationPasswords();
      this.registrationBusy = false;
      this.registrationForm.enable({ emitEvent: false });
      this.cdr.markForCheck();
    }
  }

  private clearRegistrationPasswords(): void {
    this.registrationForm.controls.password.reset();
    this.registrationForm.controls.confirmation.reset();
  }

  /** แสดงข้อผิดพลาดของฟอร์มสมัครเหนือปุ่มส่ง แล้วพา focus ไปช่องที่ต้องแก้ */
  private failRegistration(field: string, message: string): void {
    this.registrationError = message;
    setTimeout(() => document.getElementById(field)?.focus());
  }

  /** ย้าย focus ไปช่องที่ระบุหลังหน้าจออัปเดต ถ้าช่องยังถูกปิดอยู่ (กำลังเปิดกลับหลังส่งฟอร์ม) จะลองอีกครั้งในรอบถัดไป */
  private focusField(id: 'username' | 'password', retry = true): void {
    setTimeout(() => {
      const field = document.getElementById(id) as HTMLInputElement | null;
      if (field?.disabled && retry) this.focusField(id, false);
      else field?.focus();
    });
  }

  /** เล่นแอนิเมชันสั่นของฟอร์มเมื่อกรอกผิด รีสตาร์ทได้ทุกครั้งที่ล้มเหลว */
  private shake(): void {
    this.shaking = false;
    if (this.shakeTimer) clearTimeout(this.shakeTimer);
    // Re-add the class on the next frame so the animation restarts on every failed attempt.
    this.shakeTimer = setTimeout(() => {
      this.shaking = true;
      this.cdr.markForCheck();
      this.shakeTimer = setTimeout(() => {
        this.shaking = false;
        this.cdr.markForCheck();
      }, 520);
    }, 20);
  }

  /** ตรวจสิทธิ์ใหม่ตามที่ผู้ใช้กดเอง */
  retryProfile(): void {
    // Resume navigation only for an explicit retry, never merely because a denied user is signed in.
    this.returnAfterRetry = true;
    this.auth.retryProfile();
  }

  /** ล้างเซสชันก่อนพาไปหน้าเข้าสู่ระบบ ถ้ามาจาก 401 จะกลับคลังดอกไม้หลังเข้าสู่ระบบสำเร็จ */
  async logout(returnHome = false): Promise<void> {
    if (this.signingOut) return;
    this.signingOut = true;
    this.returnAfterRetry = false;
    this.errorMessage = '';
    try {
      await this.auth.logout();
      if (returnHome) {
        await this.router.navigate(['/auth/login'], { state: { returnUrl: '/inventory/member' } });
      } else {
        await this.router.navigateByUrl('/auth/login');
      }
    } catch (error) {
      this.errorMessage = authErrorMessage(error);
    } finally {
      this.signingOut = false;
      this.cdr.markForCheck();
    }
  }
}
