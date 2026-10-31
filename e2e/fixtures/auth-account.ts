import { api, adminToken, unique } from './api';

export interface TempAccount { user: string; pass: string; uid: string; memberId: string; role: 'MEMBER' | 'ADMIN'; }

/** Creates a private member + login account through the admin API (never touches the shared seed accounts). */
export async function createTempAccount(role: 'MEMBER' | 'ADMIN' = 'MEMBER'): Promise<TempAccount> {
  const token = await adminToken();
  const user = unique('e2e-auth-');
  const pass = 'E2e-Pass-1';
  const member = await api<{ memberId: string }>('POST', '/admin/members', token, { gameName: `${user}-member`, nickname: null });
  const profile = await api<{ uid: string }>('POST', '/admin/accounts', token, {
    username: user, temporaryPassword: pass, role, memberId: member.memberId,
  });
  return { user, pass, uid: profile.uid, memberId: member.memberId, role };
}

/** PATCHes one of our own temp accounts (active / role). */
export async function patchAccount(uid: string, body: Record<string, unknown>): Promise<void> {
  await api('PATCH', `/admin/accounts/${encodeURIComponent(uid)}`, await adminToken(), body);
}
