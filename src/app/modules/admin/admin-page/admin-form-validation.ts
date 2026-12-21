import type {
  CreateAccountRequest,
  CreateMemberRequest,
  PatchAccountRequest,
  PatchMemberRequest,
  ResetPasswordRequest,
} from '../../../core/api/api.models';
import type { UserRole } from '../../../core/auth/auth.models';
import type { ValidatorFn } from '@angular/forms';
import {
  ACCOUNT_UID_MAX_LENGTH,
  MEMBER_ID_PATTERN,
  NAME_MAX_LENGTH,
  isValidNormalizedUsername,
  isValidPasswordLength,
} from '../../../shared/validation/field-limits';

export type ActiveChoice = '' | 'true' | 'false';
export class AdminFormError extends Error {}

/** นำกติกาที่ใช้สร้าง payload มาเป็น Validator ของ FormGroup โดยใช้ข้อความเดิม */
export function adminFormValidator<T>(validate: (value: T) => unknown): ValidatorFn {
  return (form) => {
    try {
      validate(form.getRawValue());
      return null;
    } catch (error) {
      console.debug('Admin form validation failed', error instanceof Error ? error.name : typeof error);
      if (error instanceof AdminFormError) return { adminForm: error.message };
      throw error;
    }
  };
}
/** โยน AdminFormError พร้อมข้อความไทยเมื่อเงื่อนไขไม่ผ่าน ใช้ตรวจฟอร์มทุกตัว */
function requireValue(valid: boolean, message: string): void {
  if (!valid) throw new AdminFormError(message);
}
/** ตรวจว่าเป็น MEMBER หรือ ADMIN */
function role(value: string): UserRole {
  requireValue(value === 'MEMBER' || value === 'ADMIN', 'กรุณาเลือกสิทธิ์ MEMBER หรือ ADMIN');
  return value as UserRole;
}
/** ตรวจ memberId (ตัวอักษรที่อนุญาตและไม่ใช่ . หรือ ..) แล้วคืนค่าที่ตัดช่องว่างแล้ว memberId ที่อยู่ในรายการจาก API (known) ยอมรับตามนั้น */
export function memberId(value: string, known: readonly string[] = []): string {
  const id = value.trim();
  // An id the API itself listed must stay editable even if it falls outside the format new ids use.
  if (id && known.includes(id)) return id;
  requireValue(MEMBER_ID_PATTERN.test(id) && id !== '.' && id !== '..', 'สมาชิกที่เลือกไม่ถูกต้อง');
  return id;
}
/** ตรวจ UID บัญชี (ไม่ว่าง ไม่เกิน 128 ไม่มี / หรืออักขระควบคุม) */
export function accountUid(value: string): string {
  const id = value.trim();
  requireValue(
    id.length > 0 &&
      id.length <= ACCOUNT_UID_MAX_LENGTH &&
      !id.includes('/') &&
      id !== '.' &&
      id !== '..' &&
      !/[\u0000-\u001f\u007f-\u009f]/u.test(id),
    'กรุณาระบุ UID บัญชีให้ถูกต้อง',
  );
  return id;
}
/** ตรวจความยาวรหัสผ่าน 6 ถึง 20 ตัวอักษร */
function password(value: string): string {
  requireValue(isValidPasswordLength(value), 'รหัสผ่านต้องยาว 6–20 ตัวอักษร');
  return value;
}
/** ตรวจชื่อในเกม 1 ถึง 100 ตัวอักษร */
function name(value: string): string {
  const clean = value.trim();
  requireValue(clean.length > 0 && clean.length <= NAME_MAX_LENGTH, 'ชื่อในเกมต้องยาว 1–100 ตัวอักษร');
  return clean;
}
/** ตรวจชื่อเล่น (ไม่เกิน 100) ค่าว่างกลายเป็น null */
function nickname(value: string): string | null {
  const clean = value.trim();
  requireValue(clean.length <= NAME_MAX_LENGTH, 'ชื่อเล่นต้องยาวไม่เกิน 100 ตัวอักษร');
  return clean || null;
}
/** แปลงตัวเลือก 'true'/'false' เป็น boolean */
function active(value: ActiveChoice): boolean {
  requireValue(value === 'true' || value === 'false', 'สถานะ active ไม่ถูกต้อง');
  return value === 'true';
}

/** ตรวจฟอร์มสร้างบัญชีและสร้าง payload: ชื่อผู้ใช้ตัวพิมพ์เล็ก, MEMBER ต้องมี memberId, ADMIN ผูก memberId หรือไม่ก็ได้ */
export function createAccountPayload(
  form: { username: string; password: string; role: string; memberId: string },
  knownMemberIds: readonly string[] = [],
): CreateAccountRequest {
  const username = form.username.trim().toLowerCase();
  requireValue(isValidNormalizedUsername(username), 'ชื่อผู้ใช้ต้องยาว 3–50 ตัว ใช้เฉพาะ A–Z, 0–9, . - หรือ _');
  const selectedRole = role(form.role);
  const mapping = form.memberId.trim() ? memberId(form.memberId, knownMemberIds) : null;
  requireValue(selectedRole !== 'MEMBER' || mapping !== null, 'บัญชี MEMBER ต้องเลือกสมาชิก');
  const common = { username, temporaryPassword: password(form.password) };
  return selectedRole === 'MEMBER'
    ? { ...common, role: 'MEMBER', memberId: mapping! }
    : { ...common, role: 'ADMIN', memberId: mapping };
}

/** สร้าง payload แก้บัญชีเฉพาะฟิลด์ที่เลือก (keep/set/clear memberId) ต้องแก้อย่างน้อยหนึ่งอย่าง ส่วนความถูกต้องของผลลัพธ์เซิร์ฟเวอร์ตรวจอีกชั้น */
export function patchAccountPayload(
  form: { role: string; mapping: string; memberId: string; active: ActiveChoice },
  knownMemberIds: readonly string[] = [],
): PatchAccountRequest {
  const patch: { role?: UserRole; memberId?: string | null; active?: boolean } = {};
  if (form.role) patch.role = role(form.role);
  requireValue(['keep', 'set', 'clear'].includes(form.mapping), 'กรุณาเลือกวิธีแก้การผูกสมาชิก');
  if (form.mapping === 'set') patch.memberId = memberId(form.memberId, knownMemberIds);
  if (form.mapping === 'clear') patch.memberId = null;
  requireValue(!(patch.role === 'MEMBER' && patch.memberId === null), 'บัญชี MEMBER ต้องผูกสมาชิก');
  if (form.active) patch.active = active(form.active);
  requireValue(Object.keys(patch).length > 0, 'กรุณาเลือกข้อมูลบัญชีที่ต้องการแก้ไขอย่างน้อยหนึ่งรายการ');
  // With no account-read endpoint the server validates the resulting role/mapping.
  return patch as PatchAccountRequest;
}
/** ข้อความเมื่อเซิร์ฟเวอร์ปฏิเสธ (400) การตั้ง role MEMBER โดยคง memberId เดิม ซึ่งฝั่ง client ตรวจล่วงหน้าไม่ได้ */
export const memberMappingRequired = 'บัญชี MEMBER ต้องผูกสมาชิก เลือก "เปลี่ยนสมาชิกที่ผูก" แล้วเลือกสมาชิก';
/** true เมื่อ patch ตั้ง role MEMBER แต่ไม่ได้ส่ง memberId (คงค่าเดิมที่ client ไม่รู้) */
export function setsMemberWithoutMapping(patch: PatchAccountRequest): boolean {
  return patch.role === 'MEMBER' && !('memberId' in patch);
}
/** ข้อความเมื่อเซิร์ฟเวอร์ปฏิเสธ (400) การล้าง memberId โดยคง role เดิม ซึ่งฝั่ง client ไม่รู้ว่าเป็น MEMBER หรือไม่ */
export const clearMappingAdminOnly =
  'ยกเลิกการผูกสมาชิกได้เฉพาะบัญชี ADMIN หากบัญชีนี้เป็น MEMBER ให้เลือก "เปลี่ยนสมาชิกที่ผูก" หรือตั้งสิทธิ์เป็น ADMIN ในครั้งเดียวกัน';
/** true เมื่อ patch ล้าง memberId แต่ไม่ได้ส่ง role (คง role เดิมที่ client ไม่รู้) */
export function clearsMappingKeepingRole(patch: PatchAccountRequest): boolean {
  return 'memberId' in patch && patch.memberId === null && !('role' in patch);
}

/** ตรวจรหัสผ่านใหม่และการยืนยันว่าตรงกัน */
export function resetPasswordPayload(form: { password: string; confirmation: string }): ResetPasswordRequest {
  const temporaryPassword = password(form.password);
  requireValue(form.password === form.confirmation, 'รหัสผ่านยืนยันไม่ตรงกัน');
  return { temporaryPassword };
}
/** ตรวจฟอร์มสร้างสมาชิก */
export function createMemberPayload(form: {
  gameName: string;
  nickname: string;
  active: boolean;
}): CreateMemberRequest {
  requireValue(typeof form.active === 'boolean', 'สถานะ active ไม่ถูกต้อง');
  return { gameName: name(form.gameName), nickname: nickname(form.nickname), active: form.active };
}
/** สร้าง payload แก้สมาชิกเฉพาะฟิลด์ที่เลือก ต้องแก้อย่างน้อยหนึ่งอย่าง */
export function patchMemberPayload(form: {
  gameName: string;
  changeNickname: boolean;
  nickname: string;
  active: ActiveChoice;
}): PatchMemberRequest {
  const patch: { gameName?: string; nickname?: string | null; active?: boolean } = {};
  // "เว้นว่างเพื่อคงเดิม": a box holding only spaces counts as empty, not as an invalid new name.
  if (form.gameName.trim()) patch.gameName = name(form.gameName);
  if (form.changeNickname) patch.nickname = nickname(form.nickname);
  if (form.active) patch.active = active(form.active);
  requireValue(Object.keys(patch).length > 0, 'กรุณาเลือกข้อมูลสมาชิกที่ต้องการแก้ไขอย่างน้อยหนึ่งรายการ');
  return patch as PatchMemberRequest;
}
