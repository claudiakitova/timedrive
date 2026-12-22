import { describe, expect, it } from 'vitest';
import { installHint, privacyUrl } from './platform';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 12; M2006C3MG) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';

describe('installHint', () => {
  it('picks the hint for the device', () => {
    expect(installHint(IPHONE, false, 5)).toBe('ios');
    expect(installHint(ANDROID, false, 5)).toBe('android');
    expect(installHint(MAC, false, 0)).toBe('desktop');
    expect(installHint(MAC, false, 5)).toBe('ios'); // iPad
  });
  it('shows nothing when the app is already installed', () => {
    expect(installHint(IPHONE, true, 5)).toBeNull();
    expect(installHint(ANDROID, true, 5)).toBeNull();
  });
});

describe('the App Store app', () => {
  it('shows no install hint inside the native shell', () => {
    (globalThis as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    expect(installHint('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', false, 5)).toBeNull();
    delete (globalThis as { Capacitor?: unknown }).Capacitor;
    expect(installHint('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', false, 5)).toBe('ios');
  });
});

describe('the Privacy link', () => {
  it('stays on the site in a browser', () => {
    expect(privacyUrl('en', '/')).toBe('/privacy.html');
    expect(privacyUrl('ru', '/')).toBe('/privacy-ru.html');
  });
  it('uses the public address in the App Store app', () => {
    (globalThis as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    try {
      expect(privacyUrl('en', '/')).toBe('https://timedrive.nubifere.com/privacy.html');
      expect(privacyUrl('ru', '/')).toBe('https://timedrive.nubifere.com/privacy-ru.html');
    } finally {
      delete (globalThis as { Capacitor?: unknown }).Capacitor;
    }
  });
});
