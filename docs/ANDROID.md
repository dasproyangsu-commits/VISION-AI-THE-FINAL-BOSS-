# Android APK

The APK is a Capacitor shell that loads the deployed web app (login, SOS and AI run on the server).

1. Deploy the web app and copy its https URL.
2. In GitHub: Settings > Secrets and variables > Actions > Variables, add `APP_URL`.
3. Run the "Build Android APK" workflow (Actions tab). Download `VISIONAID-AI-debug-apk` and install `app-debug.apk`.

It needs internet. The camera, microphone and location permissions are requested on first use.
For Play Store release, build a signed release bundle with your own keystore.
