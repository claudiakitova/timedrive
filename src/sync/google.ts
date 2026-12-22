// Signing in with Google and keeping one file in the person's Google Drive.
//
// There is no server: the browser gets a short-lived access token straight
// from Google by a full-page redirect (popups don't work in iPhone Home
// Screen apps). The token only allows the drive.file scope, which reaches
// files this app created and nothing else in the Drive.

import { isNativeApp } from '../domain/platform';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN_KEY = 'timedrive.google';
const STATE_KEY = 'timedrive.oauthState';
const FILE_NAME = 'timedrive data.json';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export const googleConfigured = Boolean(CLIENT_ID) && !isNativeApp();

interface Token {
  accessToken: string;
  expiresAt: number;
}

export class AuthNeeded extends Error {}

function storage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function currentToken(): string | null {
  const raw = storage()?.getItem(TOKEN_KEY);
  if (!raw) return null;
  try {
    const t = JSON.parse(raw) as Token;
    // A minute of margin so a request doesn't start with a token about to die.
    return t.expiresAt - 60_000 > Date.now() ? t.accessToken : null;
  } catch {
    return null;
  }
}

export function forgetToken() {
  storage()?.removeItem(TOKEN_KEY);
}

function redirectUri() {
  return location.origin + import.meta.env.BASE_URL;
}

// Leaves the page for Google's sign-in. `silent` asks Google not to show
// anything if the person is already signed in and has agreed before.
export function startSignIn({ silent = false, email }: { silent?: boolean; email?: string } = {}) {
  if (!CLIENT_ID) throw new Error('Google sign-in is not set up in this build.');
  const state = crypto.randomUUID();
  sessionStorage.setItem(STATE_KEY, JSON.stringify({ state, hash: location.hash || '#/more' }));
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: SCOPE,
    include_granted_scopes: 'true',
    state,
    prompt: silent ? 'none' : 'select_account',
  });
  if (email) params.set('login_hint', email);
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}

export type SignInReturn = { ok: true } | { ok: false; error: string } | null;

// Called once at startup, before the app reads the address bar: picks up the
// token Google put after the #, then puts the address back the way it was.
export function finishSignIn(): SignInReturn {
  const hash = location.hash.slice(1);
  if (!hash.includes('access_token=') && !hash.includes('error=')) return null;
  const p = new URLSearchParams(hash);
  let saved: { state: string; hash: string } | null = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(STATE_KEY) ?? 'null');
  } catch {
    /* ignore */
  }
  sessionStorage.removeItem(STATE_KEY);
  history.replaceState(null, '', location.pathname + location.search + (saved?.hash ?? '#/more'));
  if (!saved || p.get('state') !== saved.state) return { ok: false, error: 'state' };
  const error = p.get('error');
  if (error) return { ok: false, error };
  const accessToken = p.get('access_token');
  const expiresIn = Number(p.get('expires_in') ?? 3600);
  if (!accessToken) return { ok: false, error: 'no_token' };
  storage()?.setItem(TOKEN_KEY, JSON.stringify({ accessToken, expiresAt: Date.now() + expiresIn * 1000 }));
  return { ok: true };
}

export async function signOut() {
  const token = currentToken();
  forgetToken();
  if (token) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' }).catch(() => {});
  }
}

async function call(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    forgetToken();
    throw new AuthNeeded('Google sign-in expired');
  }
  if (!res.ok) throw new Error(`Google Drive answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

export async function whoAmI(token: string): Promise<string | undefined> {
  const res = await call(token, `${DRIVE}/about?fields=user(emailAddress)`);
  return ((await res.json()) as { user?: { emailAddress?: string } }).user?.emailAddress;
}

// The data file is found by a tag the app puts on it, so renaming or moving
// it in Drive doesn't lose it.
export async function findDataFile(token: string): Promise<string | undefined> {
  const q = "appProperties has { key='timedrive' and value='data' } and trashed=false";
  const res = await call(token, `${DRIVE}/files?q=${encodeURIComponent(q)}&spaces=drive&orderBy=modifiedTime desc&fields=files(id)`);
  return ((await res.json()) as { files: { id: string }[] }).files[0]?.id;
}

export async function readDataFile(token: string, id: string): Promise<string> {
  return (await call(token, `${DRIVE}/files/${id}?alt=media`)).text();
}

export async function writeDataFile(token: string, id: string | undefined, json: string): Promise<string> {
  if (id) {
    await call(token, `${UPLOAD}/files/${id}?uploadType=media`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: json,
    });
    return id;
  }
  const boundary = `timedrive${crypto.randomUUID()}`;
  const meta = {
    name: FILE_NAME,
    mimeType: 'application/json',
    description: 'Data of the timedrive planner (timedrive.nubifere.com). The app keeps it up to date.',
    appProperties: { timedrive: 'data' },
  };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${json}\r\n--${boundary}--`;
  const res = await call(token, `${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  return ((await res.json()) as { id: string }).id;
}
