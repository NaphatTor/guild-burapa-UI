import type { CreateAccountRequest, CreateMemberRequest, PatchAccountRequest, PatchMemberRequest, ResetPasswordRequest } from '../../core/api/api.models';
import type { UserRole } from '../../core/auth/auth.models';

export type ActiveChoice = '' | 'true' | 'false';
export class AdminFormError extends Error {}
function requireValue(valid: boolean, message: string): void { if (!valid) throw new AdminFormError(message); }
function role(value: string): UserRole {
  requireValue(value === 'MEMBER' || value === 'ADMIN', 'กรุณาเลือกสิทธิ์ MEMBER หรือ ADMIN');
  return value as UserRole;
}
export function memberId(value: string): string {
  const id = value.trim();
  requireValue(/^[A-Za-z0-9._-]{1,1500}$/.test(id) && id !== '.' && id !== '..', 'memberId ไม่ถูกต้อง');
  return id;
}
export function accountUid(value: string): string {
  const id = value.trim();
  requireValue(id.length > 0 && id.length <= 128 && !id.includes('/') && id !== '.' && id !== '..'
    && !/[\u0000-\u001f\u007f-\u009f]/u.test(id), 'กรุณาระบุ UID บัญชีให้ถูกต้อง');
  return id;
}
function password(value: string): string {
  requireValue(value.length >= 6 && value.length <= 20, 'รหัสผ่านต้องยาว 6–20 ตัวอักษร');
  return value;
}
function name(value: string): string {
  const clean = value.trim();
  requireValue(clean.length > 0 && clean.length <= 100, 'ชื่อในเกมต้องยาว 1–100 ตัวอักษร');
  return clean;
}
function nickname(value: string): string | null {
  const clean = value.trim();
  requireValue(clean.length <= 100, 'ชื่อเล่นต้องยาวไม่เกิน 100 ตัวอักษร');
  return clean || null;
}
function active(value: ActiveChoice): boolean {
  requireValue(value === 'true' || value === 'false', 'สถานะ active ไม่ถูกต้อง');
  return value === 'true';
}

export function createAccountPayload(form: { username: string; password: string; role: string; memberId: string }): CreateAccountRequest {
  const username = form.username.trim().toLowerCase();
  requireValue(/^[a-z0-9._-]{3,50}$/.test(username), 'ชื่อผู้ใช้ต้องยาว 3–50 ตัว ใช้เฉพาะ A–Z, 0–9, จุด, ขีดกลาง หรือขีดล่าง');
  const selectedRole = role(form.role);
  const mapping = form.memberId.trim() ? memberId(form.memberId) : null;
  requireValue(selectedRole !== 'MEMBER' || mapping !== null, 'บัญชี MEMBER ต้องระบุ memberId');
  const common = { username, temporaryPassword: password(form.password) };
  return selectedRole === 'MEMBER' ? { ...common, role: 'MEMBER', memberId: mapping! }
    : { ...common, role: 'ADMIN', memberId: mapping };
}

export function patchAccountPayload(form: { role: string; mapping: string; memberId: string; active: ActiveChoice }): PatchAccountRequest {
  const patch: { role?: UserRole; memberId?: string | null; active?: boolean } = {};
  if (form.role) patch.role = role(form.role);
  requireValue(['keep', 'set', 'clear'].includes(form.mapping), 'กรุณาเลือกวิธีแก้ memberId');
  if (form.mapping === 'set') patch.memberId = memberId(form.memberId);
  if (form.mapping === 'clear') patch.memberId = null;
  requireValue(!(patch.role === 'MEMBER' && patch.memberId === null), 'บัญชี MEMBER ต้องมี memberId');
  if (form.active) patch.active = active(form.active);
  requireValue(Object.keys(patch).length > 0, 'กรุณาเลือกข้อมูลบัญชีที่ต้องการแก้ไขอย่างน้อยหนึ่งรายการ');
  // With no account-read endpoint the server validates the resulting role/mapping.
  return patch as PatchAccountRequest;
}

export function resetPasswordPayload(form: { password: string; confirmation: string }): ResetPasswordRequest {
  const temporaryPassword = password(form.password);
  requireValue(form.password === form.confirmation, 'รหัสผ่านยืนยันไม่ตรงกัน');
  return { temporaryPassword };
}
export function createMemberPayload(form: { gameName: string; nickname: string; active: boolean }): CreateMemberRequest {
  requireValue(typeof form.active === 'boolean', 'สถานะ active ไม่ถูกต้อง');
  return { gameName: name(form.gameName), nickname: nickname(form.nickname), active: form.active };
}
export function patchMemberPayload(form: { gameName: string; changeNickname: boolean; nickname: string; active: ActiveChoice }): PatchMemberRequest {
  const patch: { gameName?: string; nickname?: string | null; active?: boolean } = {};
  if (form.gameName) patch.gameName = name(form.gameName);
  if (form.changeNickname) patch.nickname = nickname(form.nickname);
  if (form.active) patch.active = active(form.active);
  requireValue(Object.keys(patch).length > 0, 'กรุณาเลือกข้อมูลสมาชิกที่ต้องการแก้ไขอย่างน้อยหนึ่งรายการ');
  return patch as PatchMemberRequest;
}
