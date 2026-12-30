# Building the Android app

Application ID: `com.ourlittleworld.app`. The native project is in `android/`.

## With GitHub Actions

Run **Actions > Android app > Run workflow**, then download `our-little-world-apk` from the finished run. Without the secrets below you get a **debug** APK, which is fine for a first try.

### Signed release

Create a signing key once, on your own computer:

```bash
keytool -genkeypair -v -keystore olw.keystore -alias olw -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 olw.keystore       # macOS: base64 -i olw.keystore
```

Add these under **Settings > Secrets and variables > Actions > Secrets**:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | The base64 text |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | `olw` |
| `ANDROID_KEY_PASSWORD` | Key password |
| `GOOGLE_SERVICES_BASE64` | Optional. Base64 of `google-services.json` (see below) |

**Keep `olw.keystore` and its passwords safe, outside this repository.** If you lose them, updates will not install over the old app, and uninstalling it erases that phone's history.

A debug APK and a release APK have different signatures, so you cannot update from one to the other. Make a backup before you switch.

### Notifications (needs the Blaze plan)

In Firebase, add an **Android app** with the ID `com.ourlittleworld.app` and download `google-services.json`. Without it the app works, but has no notifications.

## With Android Studio

```bash
npm install
npm run android:sync
npx cap open android
```

Put `google-services.json` in `android/app/`, and set `VITE_ANDROID_PUSH=true` in `.env.local`. For a signed build use **Build > Generate Signed App Bundle or APK**.

## Check on a real phone

- [ ] Installs, and shows the icon and splash screen
- [ ] Log in, close and reopen: history is still there
- [ ] Messages and photos both ways
- [ ] Voice recording asks for the microphone; scanning a code asks for the camera
- [ ] The keyboard does not cover the message box
- [ ] Back closes dialogs first, then goes back, then leaves the app
- [ ] (Blaze plan only) A notification arrives with the app closed and shows only the generic text
