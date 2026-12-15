import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.visionaid.accessibility',
  appName: 'VISIONAID',
  webDir: 'public',
  server: {
    // TanStack Start uses the deployed server for authentication and AI features.
    // The APK keeps the same hosted UI and requires an internet connection.
    url: 'https://screenshot-to-scene-5474.lovable.app',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;

