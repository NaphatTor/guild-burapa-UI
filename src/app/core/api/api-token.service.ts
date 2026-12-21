import { Injectable, inject } from '@angular/core';
import { TimeoutError, firstValueFrom, take, timeout } from 'rxjs';
import { FirebaseAuthClient } from '../auth/firebase-auth.client';
import { ApiError } from './api-error';

@Injectable({ providedIn: 'root' })
export class ApiTokenService {
  private readonly client = inject(FirebaseAuthClient);

  /**
   * ขอ Firebase ID token ของผู้ใช้ปัจจุบัน และยืนยันว่ายังเป็นบัญชีเดิมหลังได้ token
   * แปลง error ของ Firebase เป็น ApiError (timeout, เครือข่าย, ต้องเข้าสู่ระบบใหม่)
   */
  // Independent of AuthService's server-profile state: /auth/me needs a token to bootstrap that state.
  async getToken(): Promise<string> {
    try {
      const user = await firstValueFrom(this.client.user$.pipe(take(1), timeout(10000)));
      if (!user) throw new ApiError('AUTHENTICATION_REQUIRED', 401);
      const token = await user.getIdToken();
      const current = await firstValueFrom(this.client.user$.pipe(take(1), timeout(10000)));
      if (!token.trim() || !current || current.uid !== user.uid) throw new ApiError('AUTHENTICATION_REQUIRED', 401);
      return token;
    } catch (error: unknown) {
      console.warn('Could not obtain API authentication token', error instanceof Error ? error.name : typeof error);
      if (error instanceof ApiError) throw error;
      if (error instanceof TimeoutError) throw new ApiError('TIMEOUT');
      const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
      if (code === 'auth/network-request-failed' || code === 'auth/timeout') throw new ApiError('NETWORK_ERROR');
      if (code === 'auth/user-token-expired' || code === 'auth/invalid-user-token' || code === 'auth/user-disabled') {
        throw new ApiError('AUTHENTICATION_REQUIRED', 401);
      }
      throw new ApiError('UNKNOWN_ERROR');
    }
  }
}
