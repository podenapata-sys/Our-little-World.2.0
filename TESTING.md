# Testing

What has actually been checked, as of 31 December 2026. Nothing below is marked done unless it ran.

## Passing

| Area | How |
|---|---|
| Both people can encrypt and decrypt; wrong recipient, tampered and replayed messages fail | `tests/unit/crypto.test.ts` |
| Changed identity keys are rejected, including after a reload | unit and integration |
| Safety numbers match on both sides; an impostor's QR code fails | unit and browser |
| Key rotation, file encryption, encrypted local storage, backups | unit |
| Days together, anniversaries, leap days, Dhaka midnight | `tests/unit/dates.test.ts` |
| Offline queue, lost replies, simultaneous first messages, catch-up over several pages | `tests/integration` |
| Third account refused, device approval, revocation and wipe | `tests/integration` (test server) |
| Chat, reply, react, edit, delete, search, photos, voice, typing, receipts | two real Chrome windows, `tests/e2e` |
| Memories, notes, scheduled and open-when notes, moods, dates, backup and restore | `tests/e2e` |
| No sideways scrolling at 340 px wide; second tab blocked | `tests/e2e` |
| Files split across Firestore documents, cancelled and failed uploads cleaned up | `tests/unit/chunks.test.ts`, `tests/e2e` |
| Production build caches itself and opens offline | `tests/e2e` |

These use a small stand-in server, not Firebase.

## Not verified yet

| Area | Why | What to do |
|---|---|---|
| Firebase login, password reset, Firestore | No Firebase project yet | DEPLOYMENT.md, step 5 |
| Security rules | Emulator could not be downloaded where this was built | See the **Security rules** job in GitHub Actions |
| Cloud Functions, push notifications, Firebase Storage | Optional, need the Blaze plan | DEPLOYMENT.md, last section |
| Android build, Keystore, camera, microphone, back button | No Android SDK where this was built | ANDROID_BUILD.md |
| Scanning a QR code with a real camera | Needs two phones | Compare numbers meanwhile |
| Safari, Firefox and iPhone | Only Chrome was tested | Try them |
| Screen reader use | Labels and roles are in place, but nobody has listened to it | Try TalkBack |
| Independent security review | None | Worth having before you rely on it for anything dangerous |

The app does not call itself end-to-end encrypted on screen. That should wait until the security rules job passes and step 5 of DEPLOYMENT.md is complete.

## Known gaps

- File uploads resume only while the app is open. Text waits safely in the offline queue.
- On the free plan there are no notifications when the app is closed.
- Special date reminders appear on Home. They are not push notifications, because the server cannot read the dates.
- Write frequency is not limited by the rules.
- A person's own devices do not share history automatically. Use a backup.
