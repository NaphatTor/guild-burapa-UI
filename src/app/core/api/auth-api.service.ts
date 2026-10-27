import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import type { AuthMeResponse } from './api.models';

@Injectable({ providedIn: 'root' })
export class AuthApiService {
  private readonly api = inject(ApiClient);
  me() { return this.api.get<AuthMeResponse>('/auth/me'); }
}
