import type { CapacitorConfig } from '@capacitor/cli';
declare const process: { env: Record<string, string | undefined> };

/**
 * Capacitor shell for iOS, iPadOS and Android. It hosts the same web build as
 * the browser app (../web/dist); the user chooses their Scape server at sign-in.
 */
const config: CapacitorConfig = {
  appId: 'stream.scape.app',
  appName: 'Scape',
  webDir: process.env.SCAPE_CAP_WEB_DIR ?? '../web/dist',
  backgroundColor: '#0D0C0A',
  loggingBehavior: 'debug',
  server: {
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#0D0C0A',
    allowsLinkPreview: false,
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: '#0D0C0A',
    allowMixedContent: false,
    captureInput: true,
  },
  plugins: {
    CapacitorHttp: { enabled: false },
    // Edge-to-edge on Android: the web app pads itself with env(safe-area-inset-*).
    SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover' },
  },
};

export default config;
