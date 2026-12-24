# Building Stillwater for Android

## Get the APK from GitHub (no setup needed)

1. Open the repository on GitHub and click the **Actions** tab.
2. Open the latest **Android** run (every push builds one; you can also start one with **Run workflow**).
3. Scroll to **Artifacts** and download **stillwater-debug-apk**.
4. Unzip it and copy `app-debug.apk` to your phone. Allow "install unknown apps" when asked, then open the file.

This is a debug build, fine for testing. It is not signed for the Play Store.

## Build locally with Android Studio

You need Node 24 or newer, and Android Studio (it brings its own JDK 21 and the Android SDK).

1. `npm ci`
2. `npm run android:sync` (builds the web app and copies it into the Android project)
3. `npm run android:open` (opens the project in Android Studio)
4. Let Gradle sync, then press Run on a device or emulator. Or from a terminal: `cd android && ./gradlew assembleDebug`. The APK ends up in `android/app/build/outputs/apk/debug/`.

Run `npm run android:sync` again whenever the web code changes.

## iOS

iOS builds need a Mac with Xcode. On that Mac run `npx cap add ios`, then `npm run build && npx cap sync ios` and `npx cap open ios`.

## Make a release

1. Raise the version in `package.json`, and `versionCode` and `versionName` in `android/app/build.gradle`.
2. Write the notes in `docs/releases/v<version>.md` and push.
3. The **Release** workflow builds the APK and the web version, opens the APK on an Android emulator, and leaves a draft on the Releases page.
4. Look at the `check-*.png` pictures, delete them and publish. That creates the tag.

The APK is signed with a test key that changes with each build, so Android will not install one release over another. Set up your own signing key before the Play Store, or before a second release.
