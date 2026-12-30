# Our Little World

*A little place made for two hearts.*

A private messenger for exactly two people: chat, photos, voice messages, love notes, moods and special dates. Content is encrypted on the device with Signal's protocol before it is sent.

> **Status: built, not yet live.** It has not been run against a real Firebase project or on a real phone. See [TESTING.md](TESTING.md) for what has and has not been checked.

## Start here

1. [DEPLOYMENT.md](DEPLOYMENT.md): connect Firebase, create the two accounts, publish the website.
2. [ANDROID_BUILD.md](ANDROID_BUILD.md): build the APK.
3. [SECURITY.md](SECURITY.md): what is protected, and what is not.

Also: [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md).

## Develop

```bash
npm install
cp .env.example .env.local   # fill in your Firebase settings
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Encryption, sync and date tests |
| `npm run test:e2e` | Two browsers using the app together (needs Google Chrome) |
| `npm run test:rules` | Security rules in the Firebase emulator (needs Java 21) |
| `npm run build` | Production build |

## Licence

AGPL-3.0, because the encryption library requires it.
