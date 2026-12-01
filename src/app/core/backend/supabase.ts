/**
 * Supabase connection, for content, photos and analytics.
 *
 * Not connected yet: while `url` is empty the site keeps content edits and
 * statistics in the visitor's own browser (see the local repositories). To
 * connect:
 *
 * 1. Create a Supabase project and run `docs/supabase.sql` in its SQL editor.
 * 2. Put the project URL and its *anon* (public) key below. The anon key is
 *    meant to be public; the row-level security policies in the SQL file
 *    decide what it may do.
 * 3. Create the team's admin users in Supabase → Authentication.
 *
 * Only the REST endpoints are used, so there is no extra library to install.
 */
export const SUPABASE = {
  url: '',
  anonKey: '',
  /** The storage bucket for uploaded photos (public read). */
  photoBucket: 'site-photos',
};

export const supabaseEnabled = (): boolean => !!SUPABASE.url && !!SUPABASE.anonKey;

const SESSION_KEY = 'sip-admin-session';

interface Session {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user: { email: string };
}

/** The signed-in admin, if any. Kept in sessionStorage: closing the tab signs out. */
export function adminSession(): Session | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as Session | null;
    return s && s.expires_at * 1000 > Date.now() ? s : null;
  } catch {
    return null;
  }
}

export async function signIn(email: string, password: string): Promise<Session> {
  const res = await fetch(`${SUPABASE.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE.anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error('The email or password is not right.');
  const session = (await res.json()) as Session;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export function signOut(): void {
  sessionStorage.removeItem(SESSION_KEY);
}

/** Calls the Supabase REST API, as the signed-in admin when there is one. */
export async function rest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = adminSession()?.access_token ?? SUPABASE.anonKey;
  const res = await fetch(`${SUPABASE.url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SUPABASE.anonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Uploads a photo to the storage bucket and returns its public address. */
export async function uploadPhoto(file: File): Promise<string> {
  const token = adminSession()?.access_token;
  if (!token) throw new Error('Sign in to upload photos.');
  const name = `${Date.now()}-${file.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-')}`;
  const res = await fetch(`${SUPABASE.url}/storage/v1/object/${SUPABASE.photoBucket}/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE.anonKey, Authorization: `Bearer ${token}`, 'Content-Type': file.type },
    body: file,
  });
  if (!res.ok) throw new Error('The upload did not go through.');
  return `${SUPABASE.url}/storage/v1/object/public/${SUPABASE.photoBucket}/${name}`;
}
