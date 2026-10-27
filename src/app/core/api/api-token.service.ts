import { Injectable, inject } from '@angular/core';
import { firstValueFrom, take, timeout } from 'rxjs';
import { FirebaseAuthClient } from '../auth/firebase-auth.client';
import { ApiError } from './api-error';

@Injectable({ providedIn: 'root' })
export class ApiTokenService {
  private readonly client = inject(FirebaseAuthClient);

  // Independent of AuthService's server-profile state: /auth/me needs a token to bootstrap that state.
  async getToken(): Promise<string> {
    try {
      const user = await firstValueFrom(this.client.user$.pipe(take(1), timeout(10000)));
      if (!user) throw new Error();
      const token = await user.getIdToken();
      const current = await firstValueFrom(this.client.user$.pipe(take(1), timeout(10000)));
      if (!token.trim() || !current || current.uid !== user.uid) throw new Error();
      return token;
    } catch {
      throw new ApiError('AUTHENTICATION_REQUIRED', 401);
    }
  }
}
