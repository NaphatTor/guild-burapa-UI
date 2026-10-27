import type { AuthProfile, UserRole } from '../auth/auth.models';

// These DTOs mirror the backend Java records. List endpoints return bare arrays.
export type AuthMeResponse = AuthProfile;
export type AccountSummary = AuthProfile;

export interface MemberSummary {
  memberId: string;
  gameName: string;
  nickname: string | null;
  active: boolean;
  seedVersion: number;
}

export interface SeedInventory {
  memberId: string;
  seedVersion: number;
  flowerIds: string[];
}

export interface SaveSeedsRequest {
  expectedVersion: number;
  flowerIds: string[];
}

export interface FlowerSummary {
  flowerId: string;
  name: string;
  normalizedName: string;
  active: boolean;
}

export interface CreateFlowerRequest { name: string; }

export interface InventoryRow {
  flowerId: string;
  name: string;
  owners: MemberSummary[];
}

export type CreateAccountRequest = {
  username: string;
  temporaryPassword: string;
} & ({ role: 'MEMBER'; memberId: string } | { role: 'ADMIN'; memberId?: string | null });

type AtLeastOne<T> = { [K in keyof T]: Pick<T, K> & Partial<Omit<T, K>> }[keyof T];

export type PatchAccountRequest = AtLeastOne<{
  // Backend accepts only the unchanged username; renaming is unavailable in MVP.
  username: string;
  role: UserRole;
  memberId: string | null;
  active: boolean;
}>;

export interface ResetPasswordRequest { temporaryPassword: string; }

export interface CreateMemberRequest {
  gameName: string;
  nickname?: string | null;
  active?: boolean;
}

export type PatchMemberRequest = AtLeastOne<{
  gameName: string;
  nickname: string | null;
  active: boolean;
}>;

export type BackendErrorCode = 'AUTHENTICATION_REQUIRED' | 'ACCESS_DENIED' | 'INVALID_REQUEST'
  | 'NOT_FOUND' | 'CONFLICT' | 'DATA_UNAVAILABLE';

export interface ApiErrorEnvelope {
  error: { code: BackendErrorCode; message: string };
}
