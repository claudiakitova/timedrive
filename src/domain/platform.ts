// Which install hint to show. Returns null when the app already runs installed
// (Home Screen on iPhone, an installed web app, or the Google Play app).
export type InstallHint = 'ios' | 'android' | 'desktop' | null;

// The App Store app: the same web app inside a native shell (Capacitor). It
// is already installed, has no service worker, and (for now) no Google sign-in,
// because Google refuses its sign-in page inside an app's web view.
export function isNativeApp(): boolean {
  return Boolean((globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
}

export const APP_STORE_URL = 'https://apps.apple.com/app/id6850468966';

// Where the Privacy link goes. In the App Store app a new window opens in
// Safari, which can't reach a page stored inside the app, so it gets the
// public address there.
export function privacyUrl(lang: 'en' | 'ru', base: string): string {
  const page = lang === 'ru' ? 'privacy-ru.html' : 'privacy.html';
  return (isNativeApp() ? 'https://timedrive.nubifere.com/' : base) + page;
}

export function installHint(
  ua: string = navigator.userAgent,
  standalone: boolean = isStandalone(),
  maxTouchPoints: number = navigator.maxTouchPoints ?? 0,
): InstallHint {
  if (standalone || isNativeApp()) return null;
  // iPadOS reports itself as a Mac, so touch points tell them apart.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    document.referrer.startsWith('android-app://')
  );
}
