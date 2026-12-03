// The optional 4-digit PIN. It stays on this device only (it is not in
// backups or Google Drive), and only a salted PBKDF2 hash of it is kept.
// It hides the planner from someone holding the phone; it doesn't encrypt
// the data, which the browser stores as before.

export const PIN_LENGTH = 4;
export const RESET_DELAY_MS = 24 * 3_600_000;
export const RELOCK_AFTER_MS = 60_000;
const ITERATIONS = 100_000;
const PIN_KEY = 'timedrive.pin';
const FAILS_KEY = 'timedrive.pinFails';

export interface PinRecord {
  salt: string; // base64
  hash: string; // base64
  iterations: number;
  resetAt?: number; // ms timestamp when a forgotten PIN gets removed
}

export interface Fails {
  count: number;
  lastAt: number;
}

const toB64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const isValidPin = (pin: string) => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
  return toB64(bits);
}

export async function makePin(pin: string, iterations = ITERATIONS): Promise<PinRecord> {
  if (!isValidPin(pin)) throw new Error('A PIN is 4 digits');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toB64(salt), hash: await derive(pin, salt, iterations), iterations };
}

export async function checkPin(pin: string, rec: PinRecord): Promise<boolean> {
  if (!isValidPin(pin)) return false;
  return (await derive(pin, fromB64(rec.salt), rec.iterations)) === rec.hash;
}

// How long to wait after this many wrong tries in a row.
export function lockoutMs(fails: number): number {
  if (fails < 5) return 0;
  if (fails < 10) return 30_000;
  return 5 * 60_000;
}

export function waitLeftMs(f: Fails | null, now: number): number {
  if (!f) return 0;
  return Math.max(0, f.lastAt + lockoutMs(f.count) - now);
}

export const resetDue = (rec: PinRecord, now: number) => rec.resetAt !== undefined && now >= rec.resetAt;

// ---- Storage: localStorage, so the PIN never travels with the data ----

function store(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(store()?.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

export const loadPin = () => read<PinRecord>(PIN_KEY);
export const savePin = (rec: PinRecord) => store()?.setItem(PIN_KEY, JSON.stringify(rec));
export function clearPin() {
  store()?.removeItem(PIN_KEY);
  store()?.removeItem(FAILS_KEY);
}
export const loadFails = () => read<Fails>(FAILS_KEY);
export const saveFails = (f: Fails) => store()?.setItem(FAILS_KEY, JSON.stringify(f));
export const clearFails = () => store()?.removeItem(FAILS_KEY);
