# Security

This document says what is protected, what is not, and what has been checked. The current test status is in `TESTING.md`. This app has **not** had an independent security audit.

## Encryption library

We use `@getmaapp/signal-wasm` 0.110.0, pinned to an exact version. It compiles Signal's own `libsignal` 0.110.0 to WebAssembly.

| Criterion | Finding (December 2026) |
|---|---|
| Protocol | PQXDH and the Double/Triple Ratchet, from Signal's own code |
| Maintenance | Tracks current libsignal releases |
| Browser and Android WebView | Yes (WebAssembly) |
| Licence | AGPL-3.0. If you distribute the app, you must offer its source code. |
| Main risk | The wrapper is a third-party build by a single maintainer, not published or endorsed by Signal |

Alternatives considered: `@signalapp/libsignal-client` is Signal's own package but only runs in Node, not browsers. `libsignal-protocol` is deprecated. Matrix's crypto package is well maintained but uses Olm, not the Signal Protocol.

**Upgrading:** change the version deliberately, read the diff, and rerun `npm test`.

## A gap we close ourselves

The library does not persist which identity keys it has trusted. Used as documented, it would silently accept a changed key after a page reload. We confirmed this in a test. Our engine stores the first trusted key bundle of each device and loads it back into the library before any other operation, so a changed key is rejected (`tests/unit/signal.test.ts`).

## Trust model

- The partner's **first** device is trusted on first use and shown as "Not verified".
- Every **later** device of either person must be approved by hand before it can send to you or receive from you.
- A changed identity key is always rejected.
- Comparing safety numbers, or scanning the QR code, marks a device as verified. Until you do this, a malicious server could in theory have substituted a key at first contact. **Compare safety numbers in person.**

## Where keys live

- Private keys are created on the device and never uploaded, including in backups.
- Local data is encrypted with a non-extractable AES-256-GCM key held by the browser. This protects stored data from casual inspection. It does not protect against malware or someone using your unlocked device.
- In the Android app, that storage key is instead created natively and wrapped by a key held in Android Keystore. This part has not been tested on a phone yet.

## What Firebase can see

Encryption hides content, not activity. Google and anyone with admin access to the project can see:

- the two email addresses, and sign-in times and IP addresses
- when each event was sent, from which device, and roughly how large it was
- whether an event triggers a notification
- typing, online and read-up-to times (online status and read receipts can be turned off)
- approximate file sizes and upload times
- the names given to devices

They cannot see text, captions, moods, notes, dates, file names, file types or file contents.

## Honest limitations

- **Web delivery.** Whoever controls the GitHub repository or hosting can ship altered code to the website. Protect that GitHub account with two-factor authentication. The APK is stronger here, because its code is fixed when it is installed.
- **Deleting** removes the event from the server and from both apps when they next sync. It cannot remove a screenshot or a saved copy.
- **Scheduled and open-when notes** are delivered immediately and hidden by the app until they open. A technically skilled recipient could read one early.
- **Forward secrecy** covers the network. Messages remain in each device's local history, so an unlocked device exposes that history.
- **Rate limits.** Firebase Authentication limits password guessing. Firestore rules limit sizes and fields, but not write frequency.

- **Lost device.** Removing it stops it from sending and from receiving anything new. On the free plan, nothing on the server ends its login, so change that account's password too.

## Recovery

- Forgotten password: use the reset email. Your keys and history on the device are not affected.
- Lost device: revoke it from another device in Settings, then sign in on the new one. Your partner must approve the new device.
- Lost history: restore an encrypted backup with its recovery code. **Without the code it cannot be recovered by anyone.**
- Backups contain history only. They never contain identity keys, because restoring old ratchet state would weaken the encryption.

## Reporting a problem

Contact the repository owner privately. Do not open a public issue.
