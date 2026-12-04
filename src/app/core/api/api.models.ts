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

export interface MemberFlowerInventory {
  memberId: string;
  seedVersion: number;
  flowerIds: string[];
}

export interface SaveMemberFlowerInventoryRequest {
  expectedVersion: number;
  flowerIds: string[];
}

export interface FlowerSummary {
  flowerId: string;
  name: string;
  normalizedName: string;
  active: boolean;
}

export interface CreateFlowerRequest {
  name: string;
}

export interface GuildFlowerInventoryRow {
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

export interface ResetPasswordRequest {
  temporaryPassword: string;
}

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

export type BackendErrorCode =
  'AUTHENTICATION_REQUIRED' | 'ACCESS_DENIED' | 'INVALID_REQUEST' | 'NOT_FOUND' | 'CONFLICT' | 'DATA_UNAVAILABLE';

export interface ApiErrorEnvelope {
  error: { code: BackendErrorCode; message: string };
}

// ---------- Guild performance (race scores, cumulative donations) ----------
// A round with no entry for a member is "not recorded yet"; that is a fourth state next to these three.
export type ScoreKind = 'SCORE' | 'NO_SCORE' | 'ABSENT';

export interface CompetitionRound {
  roundNo: number;
  date: string;
}
export interface RoundScore {
  roundNo: number;
  kind: ScoreKind;
  score: number | null;
}
/** A cumulative total as reported on recordedOn. Totals from different dates are snapshots and are never added. */
export interface DonationRecord {
  total: number;
  recordedOn: string;
}
export interface MemberPerformance {
  memberId: string;
  gameName: string;
  nickname: string | null;
  scores: RoundScore[];
  donation: DonationRecord | null;
}
export interface PerformanceOverview {
  passThreshold: number;
  rounds: CompetitionRound[];
  scoreRounds: number[];
  members: MemberPerformance[];
}
export interface LeagueRoundsAndPassThreshold {
  passThreshold: number;
  rounds: CompetitionRound[];
}
export interface DonationHistory {
  memberId: string;
  latest: DonationRecord | null;
  updates: DonationRecord[];
}
export type ScoreWrite =
  { memberId: string; kind: 'SCORE'; score: number } | { memberId: string; kind: 'NO_SCORE' | 'ABSENT' | 'CLEAR' };

/**
 * League table of one round, computed by the API so every screen ranks the same way. kind null = not recorded yet.
 * rank is set only for a number (0 included); equal scores share a rank (1, 1, 3). rankChange (positive = up) and
 * scoreChange are set only when this round and the round before are both fully recorded and the member has a number in both.
 */
export interface StandingEntry {
  memberId: string;
  gameName: string;
  nickname: string | null;
  kind: ScoreKind | null;
  score: number | null;
  rank: number | null;
  previousKind: ScoreKind | null;
  previousScore: number | null;
  previousRank: number | null;
  rankChange: number | null;
  scoreChange: number | null;
}
export interface RoundStandings {
  roundNo: number;
  date: string;
  previousRoundNo: number | null;
  previousDate: string | null;
  /** Every active member has an entry (score, no score or absent) for this round. */
  complete: boolean;
  previousComplete: boolean;
  passThreshold: number;
  activeMembers: number;
  recorded: number;
  notRecorded: number;
  passed: number;
  noScore: number;
  absent: number;
  /** Ranked members first (rank, then name), then everyone without a rank. */
  entries: StandingEntry[];
}

// ---------- Score edit history (ADMIN) ----------
export type ScoreChangeAction = 'RECORD' | 'SCORE_CHANGE' | 'STATUS_CHANGE' | 'CLEAR';
/** A stored value in history. null = not recorded; kind null = an old value that could not be read. */
export interface ScoreValue {
  kind: ScoreKind | null;
  score: number | null;
}
export interface ScoreHistoryEntry {
  id: string;
  roundNo: number;
  memberId: string;
  memberName: string;
  actorUid: string;
  actorName: string;
  /** ISO-8601 instant (server time), null only while a write is still settling. */
  changedAt: string | null;
  action: ScoreChangeAction;
  before: ScoreValue | null;
  after: ScoreValue | null;
}
