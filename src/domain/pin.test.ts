import { describe, expect, it } from 'vitest';
import { checkPin, isValidPin, lockoutMs, makePin, resetDue, waitLeftMs } from './pin';

describe('PIN', () => {
  it('accepts the right PIN and rejects others', async () => {
    const rec = await makePin('0427', 1000);
    expect(await checkPin('0427', rec)).toBe(true);
    expect(await checkPin('0428', rec)).toBe(false);
    expect(await checkPin('427', rec)).toBe(false);
  });

  it('never stores the PIN itself, and salts each one', async () => {
    const a = await makePin('1234', 1000);
    const b = await makePin('1234', 1000);
    expect(JSON.stringify(a)).not.toContain('1234');
    expect(a.hash).not.toBe(b.hash);
  });

  it('only takes exactly 4 digits', async () => {
    expect(isValidPin('0000')).toBe(true);
    expect(isValidPin('12a4')).toBe(false);
    expect(isValidPin('12345')).toBe(false);
    await expect(makePin('12')).rejects.toThrow();
  });

  it('makes you wait after many wrong tries', () => {
    expect(lockoutMs(4)).toBe(0);
    expect(lockoutMs(5)).toBe(30_000);
    expect(lockoutMs(10)).toBe(300_000);
    expect(waitLeftMs({ count: 5, lastAt: 1000 }, 11_000)).toBe(20_000);
    expect(waitLeftMs({ count: 5, lastAt: 1000 }, 40_000)).toBe(0);
    expect(waitLeftMs(null, 5)).toBe(0);
  });

  it('removes a forgotten PIN only once its time has come', () => {
    const rec = { salt: '', hash: '', iterations: 1, resetAt: 100 };
    expect(resetDue(rec, 99)).toBe(false);
    expect(resetDue(rec, 100)).toBe(true);
    expect(resetDue({ ...rec, resetAt: undefined }, 1e15)).toBe(false);
  });
});
