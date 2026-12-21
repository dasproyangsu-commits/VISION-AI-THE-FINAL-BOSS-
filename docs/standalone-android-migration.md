# Standalone Android migration

## Decision

The Android APK must bundle and launch the VISIONAID frontend locally. The current Capacitor configuration sets `server.url` to the Lovable-hosted website, so the installed APK currently displays remote web content. Removing that setting alone is unsafe: this app is a TanStack Start application and several features currently execute on its server.

## Current dependency inventory

| Area | Current implementation | Migration requirement |
|---|---|---|
| Frontend | React + TanStack Start; Capacitor currently points to remote Lovable URL | Bundle a production client app in Android assets; no remote UI navigation |
| Authentication | Supabase client plus TanStack Start auth middleware | Use Supabase Auth directly from the bundled client; configure Android OAuth app/deep-link callback |
| Personal data | `src/lib/personal.functions.ts:getPersonalData` server function queries profiles, known_items, assistant_instructions and signs storage URLs | Replace with authenticated Supabase client queries under verified RLS policies or a separately deployed API |
| AI assistant | `askVisionAid` server function; public Wikipedia lookup plus Lovable AI Gateway for image understanding | Move privileged AI gateway calls to an independently operated HTTPS API; never ship server secrets in APK |
| SOS | `src/lib/sos.functions.ts` server functions use authenticated Supabase context | Use direct Supabase operations protected by RLS or an independently operated authenticated API; verify realtime policy |
| Local vision | Browser-side TensorFlow/COCO, RF-DETR and OCR code | Keep local model assets and inference in bundled app; verify model assets load offline |
| Arduino | Capacitor USB serial plugin with Android native branch | Keep native USB host path; request Android USB permission and test on physical phone |
| Speech/camera | Browser APIs plus native speech plugin | Verify Android permissions and local operation in release build |

## Required migration sequence

1. **Inventory and security review**: enumerate all `createServerFn` calls, auth middleware, environment variables, OAuth redirects, storage buckets, database tables, RLS policies, AI gateway use, and realtime subscriptions.
2. **Local frontend build**: configure a deterministic client build output and Capacitor `webDir`; remove `server.url` only after the local app can render every client route. Add a test that fails if the production APK config points to the Lovable website.
3. **Backend boundary**: move privileged operations to a separately deployable backend with explicit environment variables and documented deployment. Keep all privileged keys server-side. Direct client Supabase access is allowed only for public/publishable keys and tables protected by RLS.
4. **Auth**: preserve email/password; configure Google OAuth redirect/deep links and validate session restoration in the installed APK.
5. **Feature parity**: migrate personal data, signed photo access, AI image understanding, and SOS history/create/realtime. Verify RLS and error states.
6. **Native validation**: test camera, microphone, offline local detection/OCR, USB attach/permission/read/detach, and online features on a physical Android device.
7. **Release**: build signed APK/AAB, document installation and backend configuration, and keep the current hosted web deployment available until acceptance tests pass.

## Cutover safety rules

- Do not remove `server.url` before the local frontend and server-function replacements are ready.
- Do not put Supabase service-role keys, AI provider keys, or other privileged secrets in Vite environment variables or Android assets.
- Do not claim offline support for login, shared SOS, or remote AI; these require connectivity.
- Do not claim the Arduino path is verified until a physical Android USB host test passes.
- Keep the existing hosted site operational during migration and switch the APK only after acceptance tests pass.

## Build acceptance checks

- APK assets contain the app UI and routes; launch works with airplane mode enabled.
- No navigation to `screenshot-to-scene-5474.lovable.app` occurs from the APK.
- Local OCR and on-device object detection load from packaged assets without network access.
- Email/password and Google sign-in return to the APK and restore the session.
- Personal data and SOS actions are authorized by RLS or server-side auth checks.
- AI requests use a documented independent backend and fail safely when offline.
- Arduino USB permission, data reception, detach, and reconnect work on the target phone.
