import { USERNAME_PATTERN } from '../../shared/validation/field-limits';

export type UserRole = 'MEMBER' | 'ADMIN';

// Contract for GET /api/v1/auth/me; the server derives these fields from users/{uid}.
export interface AuthProfile {
  uid: string;
  username: string;
  role: UserRole;
  memberId: string | null;
  active: boolean;
}

export type AuthStatus = 'initializing' | 'signedOut' | 'loadingProfile' | 'authenticated' | 'accessDenied' | 'error';

export interface Registration {
  uid: string;
  username?: string | null;
  gameName: string;
  email: string;
  status: 'NEW' | 'SETUP' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'BLOCKED';
}

export interface AuthState {
  status: AuthStatus;
  uid: string | null;
  profile: AuthProfile | null;
  message: string;
  /** เซิร์ฟเวอร์ยืนยันว่าเซสชันใช้ไม่ได้ด้วย HTTP 401 */
  authenticationRequired?: true;
  registration?: Registration;
  // Only network/dependency failures may retain an existing same-account draft.
  profileUnavailable?: boolean;
  // Set only with status 'loadingProfile' when the same uid was already verified (a silent re-check such as a token refresh).
  // Display only (shell name, role and menu links): it never grants access; guards and pages still wait for 'authenticated'.
  lastVerifiedProfile?: AuthProfile | null;
}

/** ตรวจรูปแบบโปรไฟล์จาก /auth/me อย่างเข้มงวด (uid ตรงกัน, ชื่อผู้ใช้, role, MEMBER ต้องมี memberId) ผิดรูปแบบโยน error */
export function readAuthProfile(value: unknown, uid: string): AuthProfile {
  if (!value || typeof value !== 'object') throw new Error('Invalid auth profile');
  const data = value as Record<string, unknown>;
  if (
    data['uid'] !== uid ||
    typeof data['username'] !== 'string' ||
    !USERNAME_PATTERN.test(data['username']) ||
    (data['role'] !== 'MEMBER' && data['role'] !== 'ADMIN') ||
    typeof data['active'] !== 'boolean' ||
    (data['memberId'] != null && typeof data['memberId'] !== 'string') ||
    (data['role'] === 'MEMBER' && (typeof data['memberId'] !== 'string' || !data['memberId'].trim()))
  ) {
    throw new Error('Invalid auth profile');
  }
  return {
    uid,
    username: data['username'],
    role: data['role'],
    memberId: typeof data['memberId'] === 'string' ? data['memberId'] : null,
    active: data['active'],
  };
}
