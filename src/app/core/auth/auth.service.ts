import { DestroyRef, Injectable, NgZone, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { User } from 'firebase/auth';
import {
  BehaviorSubject,
  Observable,
  Subject,
  catchError,
  defer,
  filter,
  firstValueFrom,
  fromEvent,
  map,
  of,
  startWith,
  switchMap,
  take,
  throttleTime,
  timeout,
  TimeoutError,
} from 'rxjs';
import { environment } from '../../../environments/environment';
import { FirebaseAuthClient } from './firebase-auth.client';
import { AuthState, Registration, readAuthProfile } from './auth.models';
import { ApiError } from '../api/api-error';
import { apiBaseUrl } from '../api/api-url-config';
import { ApiAuthRejectionEvents } from '../api/api-auth-rejection-events';
import { translate } from '../i18n/translate';
import { isValidNormalizedUsername, isValidPasswordLength } from '../../shared/validation/field-limits';

/** ตรวจโปรไฟล์ใหม่หลัง API ตอบ 401/403 ได้ไม่เกินครั้งละ 30 วินาที กันวนลูป */
const PROFILE_RECHECK_THROTTLE_MS = 30_000;
const initialState: AuthState = { status: 'initializing', uid: null, profile: null, message: '' };

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly client = inject(FirebaseAuthClient);
  private readonly http = inject(HttpClient);
  private readonly zone = inject(NgZone);
  private readonly stateSubject = new BehaviorSubject<AuthState>(initialState);
  private readonly refreshSubject = new Subject<void>();
  readonly state$ = this.stateSubject.asObservable();
  readonly googleLinked$ = this.client.googleLinked$;

  loginGoogle(): Promise<void> {
    return this.client.signInGoogle();
  }

  async linkGoogle(): Promise<void> {
    if (this.stateSubject.value.status !== 'authenticated') throw new Error('AUTHENTICATION_REQUIRED');
    await this.client.linkGoogle();
    this.retryProfile();
  }

  async registerGoogle(gameName: string, username: string, password: string): Promise<void> {
    const state = this.stateSubject.value;
    if (state.status !== 'accessDenied' || !state.uid || !['NEW', 'SETUP'].includes(state.registration?.status ?? ''))
      throw new Error('REGISTRATION_UNAVAILABLE');
    const name = username.trim().toLowerCase();
    if (!isValidNormalizedUsername(name))
      throw Object.assign(new Error('Invalid username'), { code: 'app/invalid-username' });
    if (!isValidPasswordLength(password))
      throw Object.assign(new Error('Invalid password'), { code: 'app/invalid-password' });
    const body = { gameName: gameName.trim(), username: name };
    apiBaseUrl(environment.apiBaseUrl); // same address rule as the interceptor and loadProfile
    const pending = await firstValueFrom(
      this.http.post<Registration>(`${environment.apiBaseUrl}/auth/registration`, body),
    );
    if (this.stateSubject.value.uid !== state.uid || pending.uid !== state.uid)
      throw new Error('AUTHENTICATION_REQUIRED');
    if (pending.status === 'SETUP') {
      await this.client.setupPassword(state.uid, name, password);
      if (this.stateSubject.value.uid !== state.uid) throw new Error('AUTHENTICATION_REQUIRED');
      const completed = await firstValueFrom(
        this.http.post<Registration>(`${environment.apiBaseUrl}/auth/registration`, body),
      );
      if (completed.uid !== state.uid || completed.status === 'SETUP') {
        this.retryProfile();
        throw new Error('REGISTRATION_INCOMPLETE');
      }
    }
    this.retryProfile();
  }
  /**
   * true while the shell runs an explicit logout (navigate first, sign out after): the unsaved-changes guards ask
   * for this navigation, and the login page does not send the still-authenticated user back.
   */
  logoutPending = false;

  /** เริ่มฟังสถานะ Firebase user แล้วโหลดโปรไฟล์จากเซิร์ฟเวอร์ทุกครั้งที่ผู้ใช้หรือ token เปลี่ยน (switchMap ยกเลิกคำขอเก่า) */
  constructor() {
    const subscription = this.client.user$
      .pipe(
        // A logout, account change or token change cancels the previous profile request.
        switchMap((user) =>
          this.refreshSubject.pipe(
            startWith(undefined),
            switchMap(() =>
              user
                ? this.loadProfile(user)
                : of<AuthState>({
                    status: 'signedOut',
                    uid: null,
                    profile: null,
                    message: '',
                  }),
            ),
          ),
        ),
        catchError((error: unknown) => {
          console.error('Could not check authentication state', error instanceof Error ? error.name : typeof error);
          return of<AuthState>({
            status: 'error',
            uid: null,
            profile: null,
            message: 'ตรวจสอบสถานะการเข้าสู่ระบบไม่ได้ กรุณาโหลดหน้าใหม่',
          });
        }),
      )
      .subscribe((state) => this.zone.run(() => this.stateSubject.next(state)));
    // A data request answered 401 or 403 mid-session (token rejected, account deactivated or role changed):
    // re-check the profile so the shell can route to login or access-denied.
    // Only from 'authenticated' (the /auth/me check itself runs while 'loadingProfile'), at most once per 30 s to avoid a loop.
    subscription.add(
      inject(ApiAuthRejectionEvents)
        .unauthorized$.pipe(
          filter(() => this.stateSubject.value.status === 'authenticated'),
          throttleTime(PROFILE_RECHECK_THROTTLE_MS),
        )
        .subscribe(() => this.retryProfile()),
    );
    // Mobile devices can change networks after Firebase signs in. Re-check the existing session
    // when connectivity returns, without asking for credentials again or bypassing authorization.
    if (typeof window !== 'undefined') {
      subscription.add(
        fromEvent(window, 'online')
          .pipe(filter(() => {
            const state = this.stateSubject.value;
            return !this.logoutPending && state.status === 'error' && !!state.uid && state.profileUnavailable === true;
          }))
          .subscribe(() => this.retryProfile()),
      );
    }
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  /** ตรวจรูปแบบชื่อผู้ใช้/รหัสผ่านฝั่งหน้าเว็บ แล้วส่งให้ Firebase Auth เท่านั้น (ไม่ส่ง credential ให้ API หรือเก็บไว้) */
  login(username: string, password: string): Promise<void> {
    const name = username.trim().toLowerCase();
    if (!isValidNormalizedUsername(name)) {
      return Promise.reject(Object.assign(new Error('Invalid username'), { code: 'app/invalid-username' }));
    }
    if (!isValidPasswordLength(password)) {
      return Promise.reject(Object.assign(new Error('Invalid password'), { code: 'app/invalid-password' }));
    }
    // Credentials go only to Firebase Auth; never to the Spring API or application storage.
    return this.client.signIn(`${name}@${environment.internalEmailDomain}`, password);
  }

  /** ออกจากระบบ Firebase */
  logout(): Promise<void> {
    return this.client.signOut();
  }

  /** สั่งโหลดโปรไฟล์จากเซิร์ฟเวอร์ใหม่ ใช้ตอนเชื่อมต่อไม่ได้หรือหลังสิทธิ์ถูกแก้ */
  retryProfile(): void {
    this.refreshSubject.next();
  }

  /** คืน Firebase ID token เมื่อสถานะเป็น authenticated และบัญชียังเป็นคนเดิมหลังได้ token ไม่งั้นโยน AUTHENTICATION_REQUIRED */
  async getIdToken(): Promise<string> {
    const state = await firstValueFrom(
      this.state$.pipe(
        filter((current) => current.status !== 'initializing' && current.status !== 'loadingProfile'),
        take(1),
      ),
    );
    if (state.status !== 'authenticated') throw new Error('AUTHENTICATION_REQUIRED');
    const user = await firstValueFrom(this.client.user$.pipe(take(1)));
    if (!user || user.uid !== state.uid) throw new Error('AUTHENTICATION_REQUIRED');
    const token = await user.getIdToken();
    // A refresh can trigger onIdTokenChanged and another profile check while awaiting the token.
    const current = await firstValueFrom(
      this.state$.pipe(
        filter((value) => value.status !== 'initializing' && value.status !== 'loadingProfile'),
        take(1),
      ),
    );
    if (current.status !== 'authenticated' || current.uid !== user.uid) throw new Error('AUTHENTICATION_REQUIRED');
    return token;
  }

  /**
   * ขอ token แล้วเรียก /auth/me เพื่อสร้าง AuthState: active = authenticated, ไม่ active หรือ 401/403 = accessDenied
   * เครือข่ายล่ม/เซิร์ฟเวอร์ตื่นช้า/เซิร์ฟเวอร์ตอบ 5xx หรือข้อมูลผิดรูปแบบ = error พร้อม profileUnavailable เพื่อให้หน้าเก็บร่างไว้ได้
   */
  private loadProfile(user: User): Observable<AuthState> {
    // A re-check of the same, already verified uid keeps that profile for display; any other uid starts blank.
    const previous = this.stateSubject.value;
    const lastVerifiedProfile =
      previous.uid !== user.uid
        ? null
        : previous.status === 'authenticated' && previous.profile?.active && previous.profile.uid === user.uid
          ? previous.profile
          : previous.status === 'loadingProfile' && previous.lastVerifiedProfile?.uid === user.uid
            ? previous.lastVerifiedProfile
            : null;
    let tokenReceived = false;
    return defer(() => {
      // Same address rule as the interceptor: an invalid value throws ApiError BACKEND_NOT_CONFIGURED.
      apiBaseUrl(environment.apiBaseUrl);
      return user.getIdToken();
    }).pipe(
      // Bound Firebase token retrieval separately. The interceptor owns the backend cold-start/retry window.
      timeout(10000),
      switchMap((token) => {
        tokenReceived = true;
        return this.http.get<unknown>(`${environment.apiBaseUrl}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
      }),
      map((value): AuthState => {
        const profile = readAuthProfile(value, user.uid);
        return profile.active
          ? { status: 'authenticated', uid: user.uid, profile, message: '' }
          : { status: 'accessDenied', uid: user.uid, profile: null, message: 'บัญชีนี้ยังไม่มีสิทธิ์ใช้งาน' };
      }),
      catchError((error: unknown) => {
        console.debug('Could not load authentication profile', error instanceof ApiError ? error.code : error instanceof Error ? error.name : typeof error);
        const denied =
          (error instanceof HttpErrorResponse || error instanceof ApiError) &&
          (error.status === 401 || error.status === 403);
        const forbidden = (error instanceof HttpErrorResponse || error instanceof ApiError) && error.status === 403;
        if (forbidden && user.providerData?.some((provider) => provider.providerId === 'google.com')) {
          return this.http.get<Registration>(`${environment.apiBaseUrl}/auth/registration`).pipe(
            map((registration): AuthState => {
              if (
                registration.uid !== user.uid ||
                !['NEW', 'SETUP', 'PENDING', 'APPROVED', 'REJECTED', 'BLOCKED'].includes(registration.status)
              )
                throw new Error('Invalid registration');
              return {
                status: 'accessDenied',
                uid: user.uid,
                profile: null,
                registration,
                message: ['NEW', 'SETUP'].includes(registration.status)
                  ? 'กรอกชื่อในเกม ชื่อผู้ใช้ และรหัสผ่าน เพื่อส่งคำขอสมัครสมาชิก'
                  : registration.status === 'PENDING'
                    ? 'ส่งคำขอแล้ว กำลังรอแอดมินอนุมัติ'
                    : registration.status === 'REJECTED'
                      ? 'คำขอสมัครไม่ได้รับอนุมัติ กรุณาติดต่อผู้ดูแล'
                      : 'บัญชีนี้ยังไม่มีสิทธิ์ใช้งาน กรุณาติดต่อผู้ดูแล',
              };
            }),
            catchError((error: unknown) => {
              console.warn('Could not check registration status', error instanceof Error ? error.name : typeof error);
              return of<AuthState>({
                status: 'error',
                uid: user.uid,
                profile: null,
                message: 'ตรวจสอบคำขอสมัครไม่ได้ กรุณาลองเชื่อมต่อใหม่',
              });
            }),
          );
        }
        const firebaseCode = error && typeof error === 'object' && 'code' in error ? error.code : null;
        const notConfigured = error instanceof ApiError && error.code === 'BACKEND_NOT_CONFIGURED';
        // A 5xx answer or a malformed /auth/me body is a server fault, not a verdict on the account,
        // so a same-account draft is kept (writes stay disabled until a re-check passes).
        const serverFault =
          ((error instanceof HttpErrorResponse || error instanceof ApiError) && error.status >= 500) ||
          (error instanceof Error && error.message === 'Invalid auth profile');
        const unavailable =
          error instanceof TimeoutError ||
          (error instanceof HttpErrorResponse && error.status === 0) ||
          ((error instanceof HttpErrorResponse || error instanceof ApiError) &&
            [502, 503, 504].includes(error.status)) ||
          (error instanceof ApiError && ['NETWORK_ERROR', 'TIMEOUT', 'DATA_UNAVAILABLE'].includes(error.code)) ||
          firebaseCode === 'auth/network-request-failed' ||
          firebaseCode === 'auth/timeout';
        return of<AuthState>({
          ...(denied && !forbidden ? { authenticationRequired: true } : {}),
          profileUnavailable: !denied && (unavailable || serverFault),
          status: denied ? 'accessDenied' : 'error',
          uid: user.uid,
          profile: null,
          // 403 (inactive or not allowed: the API does not say which) is not fixed by signing in again; 401 (token rejected) is.
          message: denied
            ? forbidden
              ? 'บัญชีนี้ถูกปิดใช้งานหรือยังไม่มีสิทธิ์ใช้งาน กรุณาติดต่อผู้ดูแล'
              : translate('authErrorPage.unauthorizedMessage')
            : notConfigured
              ? 'ยังไม่ได้ตั้งค่าที่อยู่ระบบกลาง กรุณาติดต่อผู้ดูแล'
              : unavailable
                ? !tokenReceived
                  ? 'เข้าสู่ระบบแล้ว แต่ยังยืนยันเซสชันกับ Firebase ไม่สำเร็จ กรุณาลองเชื่อมต่อใหม่ (AUTH-TOKEN)'
                  : 'เข้าสู่ระบบแล้ว แต่เชื่อมต่อระบบกลางไม่ได้ กรุณาลองสลับ Wi-Fi กับเน็ตมือถือ แล้วลองเชื่อมต่อใหม่ (AUTH-API)'
                : serverFault
                  ? 'เข้าสู่ Firebase แล้ว แต่ระบบกลางตอบกลับผิดพลาด กรุณาลองเชื่อมต่อใหม่ ถ้ายังไม่ได้ให้ติดต่อผู้ดูแล'
                  : 'เข้าสู่ Firebase แล้ว แต่ตรวจสอบสิทธิ์กับระบบกลางไม่สำเร็จ กรุณาลองเชื่อมต่อใหม่',
        });
      }),
      startWith<AuthState>({
        status: 'loadingProfile',
        uid: user.uid,
        profile: null,
        message: '',
        lastVerifiedProfile,
      }),
    );
  }
}
