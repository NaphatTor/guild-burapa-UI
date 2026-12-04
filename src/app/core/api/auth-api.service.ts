import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import type { AuthMeResponse } from './api.models';

@Injectable({ providedIn: 'root' })
export class AuthApiService {
  private readonly api = inject(ApiClient);
  /** ดึงโปรไฟล์ของผู้ใช้ปัจจุบัน (uid, username, role, memberId, active) จากเซิร์ฟเวอร์ เป็นแหล่งความจริงของสิทธิ์ */
  me() {
    return this.api.get<AuthMeResponse>('/auth/me');
  }
}
