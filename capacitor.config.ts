import type { CapacitorConfig } from '@capacitor/cli';

// The iPhone app: the same web app, its files inside the app (not loaded from
// the website), so it works offline and keeps its data on the phone.
const config: CapacitorConfig = {
  appId: 'io.github.claudiakitova.timedrive',
  appName: 'timedrive',
  webDir: 'dist',
  ios: {
    // The app paints its own top bar; no blurred status bar over it.
    contentInset: 'never',
    backgroundColor: '#1c1c1e',
  },
};

export default config;
