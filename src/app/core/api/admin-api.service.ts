import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import { apiSegment } from './api-url-config';
import type { Registration } from '../auth/auth.models';
import type {
  AccountSummary,
  CreateAccountRequest,
  CreateMemberRequest,
  MemberSummary,
  PatchAccountRequest,
  PatchMemberRequest,
  ResetPasswordRequest,
} from './api.models';

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly api = inject(ApiClient);
  registrations() {
    return this.api.get<Registration[]>('/admin/registrations');
  }
  approveRegistration(uid: string, username: string, memberId: string) {
    return this.api.post<AccountSummary>(`/admin/registrations/${apiSegment(uid)}/approve`, { username, memberId });
  }
  /** ปฏิเสธส่วนที่เกี่ยวกับ Registration */
  rejectRegistration(uid: string) {
    return this.api.post<void>(`/admin/registrations/${apiSegment(uid)}/reject`, {});
  }
  /** สร้างบัญชีผู้ใช้ใหม่ (ADMIN เท่านั้น) เซิร์ฟเวอร์ตรวจสิทธิ์ซ้ำทุกครั้ง */
  createAccount(request: CreateAccountRequest) {
    return this.api.post<AccountSummary>('/admin/accounts', request);
  }
  /** แก้ไขบัญชี (role, memberId, active) ตาม uid ผ่าน apiSegment เพื่อกัน path แปลก ๆ */
  patchAccount(uid: string, request: PatchAccountRequest) {
    return this.api.patch<AccountSummary>(`/admin/accounts/${apiSegment(uid)}`, request);
  }
  /** ตั้งรหัสผ่านชั่วคราวใหม่ให้บัญชี ไม่คืนรหัสผ่านกลับมา */
  resetPassword(uid: string, request: ResetPasswordRequest) {
    return this.api.post<void>(`/admin/accounts/${apiSegment(uid)}/reset-password`, request);
  }
  /** สร้างสมาชิกกิลด์ใหม่ (ชื่อในเกม ชื่อเล่น สถานะ active) */
  createMember(request: CreateMemberRequest) {
    return this.api.post<MemberSummary>('/admin/members', request);
  }
  /** แก้ข้อมูลสมาชิกตาม memberId ส่งเฉพาะฟิลด์ที่เปลี่ยน */
  patchMember(memberId: string, request: PatchMemberRequest) {
    return this.api.patch<MemberSummary>(`/admin/members/${apiSegment(memberId)}`, request);
  }
}
