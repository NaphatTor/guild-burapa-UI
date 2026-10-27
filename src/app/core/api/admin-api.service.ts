import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import { apiSegment } from './api-config';
import type { AccountSummary, CreateAccountRequest, CreateMemberRequest, MemberSummary,
  PatchAccountRequest, PatchMemberRequest, ResetPasswordRequest } from './api.models';

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly api = inject(ApiClient);
  createAccount(request: CreateAccountRequest) { return this.api.post<AccountSummary>('/admin/accounts', request); }
  patchAccount(uid: string, request: PatchAccountRequest) {
    return this.api.patch<AccountSummary>(`/admin/accounts/${apiSegment(uid)}`, request);
  }
  resetPassword(uid: string, request: ResetPasswordRequest) {
    return this.api.post<void>(`/admin/accounts/${apiSegment(uid)}/reset-password`, request);
  }
  createMember(request: CreateMemberRequest) { return this.api.post<MemberSummary>('/admin/members', request); }
  patchMember(memberId: string, request: PatchMemberRequest) {
    return this.api.patch<MemberSummary>(`/admin/members/${apiSegment(memberId)}`, request);
  }
}
