import { DestroyRef, Injectable, NgZone, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { User } from 'firebase/auth';
import { BehaviorSubject, Observable, Subject, catchError, defer, filter, firstValueFrom, map, of, startWith, switchMap, take, timeout, TimeoutError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { FirebaseAuthClient } from './firebase-auth.client';
import { AuthState, readAuthProfile } from './auth.models';
import { ApiError } from '../api/api-error';

const initialState: AuthState = { status: 'initializing', uid: null, profile: null, message: '' };

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly client = inject(FirebaseAuthClient);
  private readonly http = inject(HttpClient);
  private readonly zone = inject(NgZone);
  private readonly stateSubject = new BehaviorSubject<AuthState>(initialState);
  private readonly refreshSubject = new Subject<void>();
  readonly state$ = this.stateSubject.asObservable();

  /** เริ่มฟังสถานะ Firebase user แล้วโหลดโปรไฟล์จากเซิร์ฟเวอร์ทุกครั้งที่ผู้ใช้หรือ token เปลี่ยน (switchMap ยกเลิกคำขอเก่า) */
  constructor() {
    const subscription = this.client.user$.pipe(
      // A logout, account change or token change cancels the previous profile request.
      switchMap((user) => this.refreshSubject.pipe(
        startWith(undefined),
        switchMap(() => user ? this.loadProfile(user) : of<AuthState>({
          status: 'signedOut', uid: null, profile: null, message: ''
        }))
      )),
      catchError(() => of<AuthState>({
        status: 'error', uid: null, profile: null, message: 'ตรวจสอบสถานะการเข้าสู่ระบบไม่ได้ กรุณาโหลดหน้าใหม่'
      }))
    ).subscribe((state) => this.zone.run(() => this.stateSubject.next(state)));
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  /** ตรวจรูปแบบชื่อผู้ใช้/รหัสผ่านฝั่งหน้าเว็บ แล้วส่งให้ Firebase Auth เท่านั้น (ไม่ส่ง credential ให้ API หรือเก็บไว้) */
  login(username: string, password: string): Promise<void> {
    const name = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,50}$/.test(name)) {
      return Promise.reject(Object.assign(new Error('Invalid username'), { code: 'app/invalid-username' }));
    }
    if (password.length < 6 || password.length > 20) {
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
    const state = await firstValueFrom(this.state$.pipe(
      filter((current) => current.status !== 'initializing' && current.status !== 'loadingProfile'), take(1)
    ));
    if (state.status !== 'authenticated') throw new Error('AUTHENTICATION_REQUIRED');
    const user = await firstValueFrom(this.client.user$.pipe(take(1)));
    if (!user || user.uid !== state.uid) throw new Error('AUTHENTICATION_REQUIRED');
    const token = await user.getIdToken();
    // A refresh can trigger onIdTokenChanged and another profile check while awaiting the token.
    const current = await firstValueFrom(this.state$.pipe(
      filter((value) => value.status !== 'initializing' && value.status !== 'loadingProfile'), take(1)
    ));
    if (current.status !== 'authenticated' || current.uid !== user.uid) throw new Error('AUTHENTICATION_REQUIRED');
    return token;
  }

  /**
   * ขอ token แล้วเรียก /auth/me เพื่อสร้าง AuthState: active = authenticated, ไม่ active หรือ 401/403 = accessDenied
   * เครือข่ายล่ม/เซิร์ฟเวอร์ตื่นช้า = error พร้อม profileUnavailable เพื่อให้หน้าเก็บร่างไว้ได้
   */
  private loadProfile(user: User): Observable<AuthState> {
    return defer(() => {
      if (environment.apiBaseUrl.includes('REPLACE_WITH_')) {
        throw new Error('BACKEND_NOT_CONFIGURED');
      }
      return user.getIdToken();
    }).pipe(
      // Bound Firebase token retrieval separately. The interceptor owns the backend cold-start/retry window.
      timeout(10000),
      switchMap((token) => this.http.get<unknown>(`${environment.apiBaseUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      })),
      map((value): AuthState => {
        const profile = readAuthProfile(value, user.uid);
        return profile.active
          ? { status: 'authenticated', uid: user.uid, profile, message: '' }
          : { status: 'accessDenied', uid: user.uid, profile: null, message: 'บัญชีนี้ยังไม่มีสิทธิ์ใช้งาน' };
      }),
      catchError((error: unknown) => {
        const denied = (error instanceof HttpErrorResponse || error instanceof ApiError) && (error.status === 401 || error.status === 403);
        const firebaseCode = error && typeof error === 'object' && 'code' in error ? error.code : null;
        const unavailable = error instanceof TimeoutError
          || (error instanceof HttpErrorResponse && error.status === 0)
          || ((error instanceof HttpErrorResponse || error instanceof ApiError) && [502, 503, 504].includes(error.status))
          || (error instanceof ApiError && ['NETWORK_ERROR', 'TIMEOUT', 'DATA_UNAVAILABLE'].includes(error.code))
          || firebaseCode === 'auth/network-request-failed' || firebaseCode === 'auth/timeout';
        return of<AuthState>({
          profileUnavailable: !denied && unavailable,
          status: denied ? 'accessDenied' : 'error', uid: user.uid, profile: null,
          message: denied
            ? 'ไม่สามารถยืนยันสิทธิ์บัญชีนี้ได้ กรุณาเข้าสู่ระบบอีกครั้ง'
            : 'เข้าสู่ Firebase แล้ว แต่ยังเชื่อมต่อระบบกลางไม่ได้ เซิร์ฟเวอร์อาจกำลังเริ่มทำงานหรือเครือข่ายขัดข้อง กรุณาลองเชื่อมต่อใหม่'
        });
      }),
      startWith<AuthState>({ status: 'loadingProfile', uid: user.uid, profile: null, message: '' })
    );
  }
}
