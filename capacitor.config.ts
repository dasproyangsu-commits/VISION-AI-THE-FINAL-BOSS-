import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.visionaid.accessibility',
  appName: 'VISIONAID',
  // Bundle the built client into the APK. Do not load the Lovable-hosted UI:
  // guest-mode camera, on-device detection, native TTS and USB serial must run
  // from the installed app without a sign-in redirect or remote UI dependency.
  webDir: '.output/public',
  android: {
    allowMixedContent: false,
    appendUserAgent: 'VISIONAID_ANDROID_APP',
  },
};

export default config;
