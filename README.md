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

## Voice assistant and saved objects

- Start the global Voice assistant and say **“VISION AI ACTIVATE”**, followed by a command or a question. Speech recognition may transcribe “AI” as “I” or “eye”; those common variants are accepted too.
- On Live Guidance, a spoken question is answered about the current camera view. On the Assistant page, general questions are answered through the signed-in assistant service.
- Add object photos in **Known objects & people**. With Live Guidance active, after movement is sensed the app compares live camera frames with up to four recent saved object photos. You can also use **Check saved objects** to request a comparison manually.
- Saved-object comparison sends a temporary combined image (live camera plus selected saved references) to the existing signed-in vision service. An internet connection is required. Results are possible matches, not guaranteed identification; similar objects, camera angle, lighting, and image quality can cause errors.
- People can be detected and described, but the app does not identify people by name from their faces. Do not rely on camera or AI output as a navigation or emergency safety system.
