# Screenshot To Scene

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/549b06af-ec87-4544-8743-65610d173e98).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Android APK

The Android app keeps the hosted web interface and uses Android's USB serial driver for the Arduino. The app needs an internet connection for the hosted interface, sign-in, and online assistant features; sensor data is read directly from the USB connection.

After the Android APK workflow completes successfully on GitHub:

1. Open the repository's **Actions** tab.
2. Open the latest successful **Build Android APK** run.
3. Under **Artifacts**, download `visionaid-android-debug-apk` and unzip it.
4. Install `app-debug.apk` on the phone. If Android prompts you, allow your browser or Files app to install this APK.

This debug APK is for direct testing and is not a Play Store release. Connect the Arduino with a data-capable USB OTG adapter, then allow the app's USB permission prompt.

