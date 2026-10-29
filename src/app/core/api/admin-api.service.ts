import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import { apiSegment } from './api-config';
import type { AccountSummary, CreateAccountRequest, CreateMemberRequest, MemberSummary,
  PatchAccountRequest, PatchMemberRequest, ResetPasswordRequest } from './api.models';

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly api = inject(ApiClient);
  /** สร้างบัญชีผู้ใช้ใหม่ (ADMIN เท่านั้น) เซิร์ฟเวอร์ตรวจสิทธิ์ซ้ำทุกครั้ง */
  createAccount(request: CreateAccountRequest) { return this.api.post<AccountSummary>('/admin/accounts', request); }
  /** แก้ไขบัญชี (role, memberId, active) ตาม uid ผ่าน apiSegment เพื่อกัน path แปลก ๆ */
  patchAccount(uid: string, request: PatchAccountRequest) {
    return this.api.patch<AccountSummary>(`/admin/accounts/${apiSegment(uid)}`, request);
  }
  /** ตั้งรหัสผ่านชั่วคราวใหม่ให้บัญชี ไม่คืนรหัสผ่านกลับมา */
  resetPassword(uid: string, request: ResetPasswordRequest) {
    return this.api.post<void>(`/admin/accounts/${apiSegment(uid)}/reset-password`, request);
  }
  /** สร้างสมาชิกกิลด์ใหม่ (ชื่อในเกม ชื่อเล่น สถานะ active) */
  createMember(request: CreateMemberRequest) { return this.api.post<MemberSummary>('/admin/members', request); }
  /** แก้ข้อมูลสมาชิกตาม memberId ส่งเฉพาะฟิลด์ที่เปลี่ยน */
  patchMember(memberId: string, request: PatchMemberRequest) {
    return this.api.patch<MemberSummary>(`/admin/members/${apiSegment(memberId)}`, request);
  }
}
