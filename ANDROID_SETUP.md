# Grand Line Android setup

Grand Line remains a React + Vite app. Capacitor packages the built web app inside a native Android shell, while the existing Supabase and Vercel APIs remain the backend.

## Requirements

- Node.js 22.12 or newer (matching this repository)
- Android Studio 2025.2.1 or newer for Capacitor 8
- Android SDK Platform 24 or newer
- An Android phone with USB debugging enabled, or an Android emulator

Android Studio installs the compatible JDK for you. Do not add the Supabase service-role key or other server secrets to the Android app.

## One-time setup

Run these commands from the repository root on branch `android/capacitor-foundation`:

```bash
npm install @capacitor/core@8.6.0 @capacitor/android@8.6.0
npm install --save-dev @capacitor/cli@8.6.0
npx cap add android
```

The install commands update both `package.json` and `package-lock.json`. Commit both files along with the generated `android/` directory.

## Build and open Android

```bash
npm run build
npx cap sync android
npx cap open android
```

Android Studio can then run the app on a connected device or emulator. To create a debug APK, use **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

For subsequent web changes, rebuild and sync before running Android:

```bash
npm run build
npx cap sync android
```

## App identity

- Display name: Grand Line
- Android application ID: `dev.gaurav.grandline`
- Web build directory: `dist`

The application ID becomes part of the installed app identity. Choose it carefully before publishing to Google Play; changing it later creates a different Android app.

## Important integration notes

- The native app loads the local Vite production build; it does not simply open the public website in a browser tab.
- Authentication and account data continue to use the existing server-side APIs and Supabase project. Keep service-role credentials server-side.
- Third-party video embeds may behave differently inside Android WebView. Test playback, fullscreen, orientation changes, and back navigation on a real device before release.
- Android back handling, splash screen, status bar, keyboard behavior, and secure external-link handling will be polished in the next milestone.
- Keep the Android signing keystore and passwords out of Git. Use a private backup and protected release secrets.

## Current status

The Capacitor configuration and setup instructions are committed. The native `android/` project is generated locally by `npx cap add android` after installing the pinned Capacitor packages.
