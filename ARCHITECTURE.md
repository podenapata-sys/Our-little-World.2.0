# Architecture

Our Little World is a private app for exactly two people. The server stores and relays ciphertext. Everything meaningful happens on the two people's devices.

```
 Arvin's device                      Firebase                         Saba's device
┌────────────────────┐      ┌──────────────────────────┐      ┌────────────────────┐
│ React UI           │      │ Auth (email + password)  │      │ React UI           │
│   ▲                │      │ Firestore (ciphertext)   │      │   ▲                │
│ State (reducer)    │      │ Files: split in Firestore│      │ State (reducer)    │
│   ▲                │      │ Functions: optional      │      │   ▲                │
│ Engine ─ libsignal │◄────►│ Rules: two UIDs only     │◄────►│ Engine ─ libsignal │
│   ▲                │      └──────────────────────────┘      │   ▲                │
│ Vault (encrypted)  │                                        │ Vault (encrypted)  │
└────────────────────┘                                        └────────────────────┘
```

## One encrypted event log

Texts, edits, reactions, memories, love notes, moods, special dates and profile changes are all **events**. An event is a small JSON object that is encrypted with the Signal Protocol and written to `conversations/main/messages`. The server cannot tell a love note from a grocery list.

Each device decrypts an event once, stores it in its local vault, and rebuilds the screen state with a pure function (`src/messaging/reducer.ts`). The reducer also enforces authorship: only the author of a message can edit or delete it.

## Layers

| Layer | Folder | Responsibility |
|---|---|---|
| UI | `src/pages`, `src/components` | Screens. Never touches keys or Firebase directly. |
| Context | `src/contexts` | Exposes auth, engine and theme to React. |
| Engine | `src/messaging/engine.ts` | Sync, outbox, retries, device trust, receipts. |
| Crypto | `src/crypto` | libsignal wrapper, local vault, file encryption, backups. |
| Backend | `src/firebase` | The only code that talks to Firebase, behind the `Backend` interface. |

The `Backend` interface exists so that automated tests can run two real clients against a local test server. The test implementation lives in `tests/` and is never part of a production build.

## Multiple devices

Every browser or phone is its own device with its own identity key. A message is encrypted separately for each trusted device of both people. A new device cannot read history sent before it existed; history is moved with an encrypted backup.

## Dates

All "days together" and countdown maths uses calendar dates in `Asia/Dhaka` (`src/utils/dates.ts`), not elapsed hours.

## Hosting

- Web app: GitHub Pages, built by GitHub Actions. Hash-based routes, because Pages has no rewrite rules.
- Login and data: Firebase, on the free Spark plan. `VITE_FILE_STORE=storage` and `functions/` are optional extras that need the paid Blaze plan.
- Android: Capacitor project in `android/`, built by GitHub Actions or Android Studio.

## Known limits

- Local history is loaded into memory at start. This is comfortable for tens of thousands of messages, not millions.
- One browser tab runs the engine at a time. Two tabs advancing the same encryption session would corrupt it, so a second tab asks you to switch.
- On the free plan, files are limited to 5 MB and share 1 GiB of database space. Photos are shrunk to 1600 px first.
