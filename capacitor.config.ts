// Capacitor config for the Android app. The app is a thin native shell that loads the hosted web app,
// because sign-in, SOS and AI features run as server functions that cannot be bundled into an APK.
// Set APP_URL (https) to your deployed site before building.
const appUrl = process.env.APP_URL;
if (!appUrl || !appUrl.startsWith("https://")) {
  throw new Error("APP_URL must be set to the https:// URL of the deployed web app.");
}

const config = {
  appId: "com.visionaid.app",
  appName: "VISIONAID-AI",
  webDir: "android-www",
  server: { url: appUrl, cleartext: false },
  android: { allowMixedContent: false },
};

export default config;
