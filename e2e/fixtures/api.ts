import { ADMIN, API, AUTH, EMAIL_DOMAIN } from './env';

/** Signs in against the Auth emulator and returns an ID token. */
export async function idToken(user: string, pass: string): Promise<string> {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${user}@${EMAIL_DOMAIN}`, password: pass, returnSecureToken: true }),
  });
  const body = await r.json();
  if (!r.ok) throw new Error(`sign-in ${user}: ${r.status} ${JSON.stringify(body)}`);
  return body.idToken as string;
}

/** Calls the API with a token; throws on a non-2xx status so test setup fails loudly. */
export async function api<T = any>(method: string, path: string, token: string, body?: unknown): Promise<T> {
  const r = await fetch(API + path, {
    method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${text}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

export const adminToken = () => idToken(ADMIN.user, ADMIN.pass);

/** A short unique suffix so data created by one run never collides with another. */
export const unique = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
