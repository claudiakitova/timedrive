// Which install hint to show. Returns null when the app already runs installed
// (Home Screen on iPhone, an installed web app, or the Google Play app).
export type InstallHint = 'ios' | 'android' | 'desktop' | null;

export function installHint(
  ua: string = navigator.userAgent,
  standalone: boolean = isStandalone(),
  maxTouchPoints: number = navigator.maxTouchPoints ?? 0,
): InstallHint {
  if (standalone) return null;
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
