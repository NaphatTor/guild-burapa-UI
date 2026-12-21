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
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../auth.service';
import { AuthErrorComponent } from '../auth-error/auth-error.component';
import { authErrorMessage, isCredentialError } from '../firebase-auth-error-messages';
import { ThemeToggleComponent } from '../../../shared/components/theme-toggle/theme-toggle.component';
import { TranslatePipe } from '../../i18n/translate.pipe';
import type { I18nKey } from '../../i18n/translate';
import type { AuthState } from '../auth.models';
import { toApiError } from '../../api/api-error';
import { startLoginMotion } from './login-garden-animation';
import { environment } from '../../../../environments/environment';
import { matchingPasswords, passwordValidators, trimmedLength, usernameValidators } from '../../../shared/validation/form-validators';
import { FIELD_LIMITS, NAME_MAX_LENGTH } from '../../../shared/validation/field-limits';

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
  readonly previewMotion = !environment.production || this.route.snapshot.queryParamMap.get('meteors') === 'on';
  private readonly location = inject(Location);
  private readonly cdr = inject(ChangeDetectorRef);
  // Set by an explicit action on this page (retry or sign-in); access-denied then continues to returnUrl.
  private returnAfterRetry = false;
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  readonly loginForm = this.formBuilder.group({
    username: ['', usernameValidators],
    password: ['', passwordValidators],
  });
  readonly registrationForm = this.formBuilder.group(
    {
      gameName: ['', [Validators.required, trimmedLength(1, NAME_MAX_LENGTH)]],
      username: ['', usernameValidators],
      password: ['', passwordValidators],
      confirmation: ['', Validators.required],
    },
    { updateOn: 'submit', validators: matchingPasswords },
  );
  private registrationUid: string | null = null;
  registrationBusy = false;
  /** ข้อความผิดพลาดของฟอร์มสมัคร แสดงเหนือปุ่มส่งคำขอ (ไม่ใช่ท้ายการ์ดที่มือถือต้องเลื่อนลงไปหา) */
  registrationError = '';
  /** ส่งคำขอสมัครสำเร็จแล้วในหน้านี้ แสดงข้อความยืนยันจนกว่าบัญชีจะเปลี่ยน */
  registrationSent = false;
  /** ความยาวสูงสุดของช่องกรอก (ผูกกับ maxlength ใน template) */
  readonly limits = FIELD_LIMITS;
  showPassword = false;
  submitting = false;
  signingOut = false;
  errorMessage = '';
  /** Validation messages only appear after the first submit, then follow what the user types. */
  private attempted = false;
  shaking = false;
  /** The access-denied route reuses this page; say why the user landed here. */
  private readonly routePath = this.route.snapshot.routeConfig?.path;
  readonly deniedPage = this.routePath === 'auth/access-denied';
  private sceneEl: HTMLElement | null = null;
  private stopMotion: (() => void) | null = null;
  /** เริ่มหิมะโปรยและ motion ตกแต่งเมื่อฉากถูกสร้าง และหยุดเมื่อฉากหายไป */
  @ViewChild('scene') set scene(ref: ElementRef<HTMLElement> | undefined) {
    const el = ref?.nativeElement ?? null;
    if (el === this.sceneEl) return;
    this.stopMotion?.();
    this.sceneEl = el;
    this.stopMotion = el ? startLoginMotion(el, this.previewMotion) : null;
  }
  private shakeTimer: ReturnType<typeof setTimeout> | null = null;

  /** ล้าง timer ตอนปิดหน้า และเมื่อล็อกอินสำเร็จพาไปหน้าที่ขอ (เฉพาะ /inventory หรือ /admin ภายในแอป ไม่รับ URL ภายนอก) */
  constructor() {
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => {
      if (this.shakeTimer) clearTimeout(this.shakeTimer);
      this.stopMotion?.();
    });
    this.loginForm.valueChanges.pipe(takeUntilDestroyed(destroy)).subscribe(() => this.clearCredentialErrors());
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
      const path = this.routePath;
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

  /** ล้างข้อผิดพลาดจาก Firebase เมื่อผู้ใช้แก้ข้อมูล แล้วให้ Validators ตรวจค่าใหม่ */
  private clearCredentialErrors(): void {
    const { username, password } = this.loginForm.controls;
    if (!username.hasError('credentials') && !password.hasError('credentials')) return;
    username.updateValueAndValidity({ emitEvent: false });
    password.updateValueAndValidity({ emitEvent: false });
    if (!password.value) password.markAsUntouched();
  }

  /** ยังไม่ล็อกอินและตรวจสถานะเริ่มต้นเสร็จแล้ว: แสดงฟอร์มล็อกอินและปุ่ม Google */
  showSignIn(state: AuthState): boolean {
    return !state.uid && state.status !== 'initializing';
  }
  /** เปิดหน้า access-denied ทั้งที่ยืนยันตัวตนแล้ว (ไม่มีสิทธิ์ใช้หน้าที่ขอ) */
  showAccessDenied(state: AuthState): boolean {
    return this.deniedPage && state.status === 'authenticated';
  }
  /** Firebase กำลังตรวจว่าเคยล็อกอินค้างไว้ไหม */
  isInitializing(state: AuthState): boolean {
    return state.status === 'initializing';
  }
  /** ล็อกอินแล้ว กำลังโหลดโปรไฟล์จากเซิร์ฟเวอร์ */
  isLoadingProfile(state: AuthState): boolean {
    return state.status === 'loadingProfile';
  }
  /** บัญชี Google ใหม่ (NEW) หรือรอตั้งค่าต่อ (SETUP) จึงแสดงฟอร์มสมัคร */
  showRegistrationForm(state: AuthState): boolean {
    return state.registration?.status === 'NEW' || state.registration?.status === 'SETUP';
  }
  /** สมัครไว้แล้ว (SETUP) ชื่อในเกมและชื่อผู้ใช้จึงแก้ไม่ได้ */
  isRegistrationSetup(state: AuthState): boolean {
    return state.registration?.status === 'SETUP';
  }
  /** ส่งคำขอสมัครสำเร็จในหน้านี้ และยังล็อกอินอยู่ */
  showRegistrationSent(state: AuthState): boolean {
    return this.registrationSent && !!state.uid;
  }
  /** ข้อความจากสถานะ auth (ไม่ซ้ำกับหน้า 401 และไม่ซ้ำกับข้อความ "ส่งคำขอแล้ว" ที่เพิ่งแสดง) */
  showStateMessage(state: AuthState): boolean {
    return !state.authenticationRequired && !!state.message && !(this.registrationSent && state.registration?.status === 'PENDING');
  }
  /** ข้อความเกี่ยวกับการสมัครเป็นข้อความแจ้ง (notice) ไม่ใช่ error */
  isRegistrationMessage(state: AuthState): boolean {
    return !!state.registration;
  }
  /** role ของข้อความสถานะ: status สำหรับเรื่องสมัคร alert สำหรับ error */
  stateMessageRole(state: AuthState): 'status' | 'alert' {
    return state.registration ? 'status' : 'alert';
  }
  /** ปุ่มของบัญชีที่ล็อกอินแล้ว (ไม่แสดงในหน้า 401 ซึ่งมีปุ่มของตัวเอง) */
  showAccountActions(state: AuthState): boolean {
    return !!state.uid && !state.authenticationRequired;
  }
  /** ลิงก์กลับคลังดอกไม้ เมื่อยืนยันตัวตนแล้วและไม่ได้อยู่หน้า access-denied */
  showBackToInventory(state: AuthState): boolean {
    return state.status === 'authenticated' && !this.deniedPage;
  }
  /** ปุ่มลองใหม่เมื่อเชื่อมต่อไม่ได้หรือไม่มีสิทธิ์ */
  showRetryProfile(state: AuthState): boolean {
    return state.status === 'error' || state.status === 'accessDenied';
  }
  /** ข้อความปุ่มลองใหม่: เชื่อมต่อใหม่ หรือตรวจสิทธิ์อีกครั้ง */
  retryProfileLabelKey(state: AuthState): I18nKey {
    return state.status === 'error' ? 'login.retryConnect' : 'login.recheckAccess';
  }
  /** ช่องรหัสผ่านแสดงตัวอักษรเมื่อกดปุ่มรูปตา */
  get passwordInputType(): 'text' | 'password' {
    return this.showPassword ? 'text' : 'password';
  }
  /** ชื่อปุ่มรูปตาสำหรับโปรแกรมอ่านหน้าจอ */
  get passwordToggleLabelKey(): I18nKey {
    return this.showPassword ? 'login.hidePassword' : 'login.showPassword';
  }
  /** ข้อความปุ่มล็อกอินระหว่างส่งและตอนปกติ */
  get submitLabelKey(): I18nKey {
    return this.submitting ? 'login.submitting' : 'login.submit';
  }
  /** ข้อความปุ่มส่งคำขอสมัครระหว่างส่งและตอนปกติ */
  get registerLabelKey(): I18nKey {
    return this.registrationBusy ? 'login.registering' : 'login.register';
  }
  /** สลับแสดง/ซ่อนรหัสผ่าน */
  togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
  }

  /** เลือกข้อความภาษาไทยจากผล Validators หลังผู้ใช้ส่งฟอร์ม */
  get usernameError(): string {
    const username = this.loginForm.controls.username;
    if (!this.attempted || (!username.touched && !username.dirty) || !username.invalid || username.hasError('credentials')) return '';
    return username.hasError('required') || !username.value.trim()
      ? 'กรุณากรอกชื่อผู้ใช้'
      : 'ชื่อผู้ใช้ต้องยาว 3–50 ตัว และใช้เฉพาะ A–Z, a–z, 0–9, . - หรือ _';
  }

  get passwordError(): string {
    const password = this.loginForm.controls.password;
    if (password.hasError('credentials')) return CREDENTIAL_MESSAGE;
    if (password.hasError('maxlength')) return PASSWORD_LENGTH_MESSAGE;
    if (!this.attempted || (!password.touched && !password.dirty) || !password.invalid) return '';
    return password.hasError('required') ? 'กรุณากรอกรหัสผ่าน' : PASSWORD_LENGTH_MESSAGE;
  }

  /** ตรวจฟอร์ม แล้วล็อกอิน ถ้ารหัสผิดแสดงกรอบแดงทั้งสองช่อง ล้างรหัสผ่านออกจาก memory ของฟอร์มทันทีหลังส่ง */
  async login(): Promise<void> {
    if (this.submitting) return;
    this.attempted = true;
    this.errorMessage = '';
    this.clearCredentialErrors();
    this.loginForm.markAllAsTouched();
    if (this.loginForm.invalid) {
      this.shake();
      this.focusField(this.usernameError ? 'username' : 'password');
      return;
    }
    this.submitting = true;
    const { username, password } = this.loginForm.getRawValue();
    this.loginForm.controls.password.reset('', { emitEvent: false });
    this.loginForm.disable({ emitEvent: false });
    let failed = false;
    let rejectedCredentials = false;
    // Signing in on access-denied (no page was refused yet) goes on to returnUrl or the member page.
    this.returnAfterRetry = true;
    try {
      await this.auth.login(username, password);
    } catch (error) {
      console.warn('Username login failed', error instanceof Error ? error.name : typeof error);
      failed = true;
      this.returnAfterRetry = false;
      if (isCredentialError(error)) {
        rejectedCredentials = true;
      } else {
        this.errorMessage = authErrorMessage(error);
      }
      this.shake();
    } finally {
      this.submitting = false;
      this.loginForm.enable({ emitEvent: false });
      if (rejectedCredentials) {
        this.loginForm.controls.username.setErrors({ credentials: true });
        this.loginForm.controls.password.setErrors({ credentials: true });
        this.loginForm.markAllAsTouched();
      }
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
      console.warn('Google login failed', error instanceof Error ? error.name : typeof error);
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
    const { gameName, username, password } = this.registrationForm.getRawValue();
    const controls = this.registrationForm.controls;
    this.registrationForm.markAllAsTouched();
    if (controls.gameName.invalid) {
      this.failRegistration('register-game', 'กรุณากรอกชื่อในเกม 1–100 ตัวอักษร (พิมพ์ภาษาไทยได้)');
      return;
    }
    if (controls.username.invalid) {
      this.failRegistration(
        'register-username',
        /[\u0E00-\u0E7F]/u.test(username)
          ? 'ชื่อผู้ใช้ใช้ภาษาไทยไม่ได้ เพราะใช้เป็นชื่อเข้าสู่ระบบ ใช้ A–Z, a–z, 0–9, . - หรือ _ (ชื่อในเกมพิมพ์ภาษาไทยได้ตามปกติ)'
          : 'ชื่อผู้ใช้ต้องยาว 3–50 ตัว และใช้เฉพาะ A–Z, a–z, 0–9, . - หรือ _',
      );
      return;
    }
    if (controls.password.invalid) {
      this.failRegistration('register-password', PASSWORD_LENGTH_MESSAGE);
      return;
    }
    if (this.registrationForm.hasError('passwordMismatch') || controls.confirmation.invalid) {
      this.failRegistration('register-password-confirm', 'รหัสผ่านทั้งสองช่องไม่ตรงกัน');
      return;
    }
    this.registrationBusy = true;
    this.registrationForm.disable({ emitEvent: false });
    try {
      await this.auth.registerGoogle(gameName, username, password);
      this.registrationSent = true;
    } catch (error) {
      console.warn('Registration failed', error instanceof Error ? error.name : typeof error);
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
      console.warn('Sign out failed', error instanceof Error ? error.name : typeof error);
      this.errorMessage = authErrorMessage(error);
    } finally {
      this.signingOut = false;
      this.cdr.markForCheck();
    }
  }
}
