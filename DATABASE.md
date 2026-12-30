# Database

Access is limited to the two UIDs in `privateConfig/couple`. The rules are in `firestore.rules` and `storage.rules`.

## Firestore

| Path | Contents | Who can write |
|---|---|---|
| `privateConfig/couple` | `uids`, `names` | Admin script only |
| `users/{uid}/devices/{1-127}` | `name`, `platform`, `createdAt`, `revokedAt` | Owner. Only revoking is allowed afterwards. |
| `users/{uid}/publicKeyBundles/{dev}` | Public keys | Owner. The identity key can never change. |
| `.../preKeys/{id}` | One-time public key | Owner adds, either person takes |
| `users/{uid}/pushTokens/{dev}` | Notification address | Owner. The partner cannot read it. |
| `conversations/main/messages/{id}` | See below | Sender creates or deletes. No edits. |
| `conversations/main/receipts/{uid}` | `delivered`, `read` times | Owner |
| `conversations/main/presence/{uid}` | `online`, `typing`, `lastSeen` | Owner |

### A message

```json
{
  "sender": "<uid>",
  "device": 1,
  "createdAt": "<server time>",
  "notify": true,
  "env": { "<uid>_1": { "t": 2, "b": "<Signal ciphertext>" } }
}
```

`env` holds one encrypted copy per receiving device. Memories, notes, moods, dates, edits and reactions all look exactly like this.

## Storage

| Path | Contents |
|---|---|
| `attachments/{uid}/{random id}` | Encrypted file, up to 50 MB |
| `backups/{uid}/latest` | Encrypted backup |

## Differences from the original specification

- `encryptedAttachments/{id}` is not used. File details and keys travel inside the encrypted message, so the server learns less.
- `conversations/main/sessions` is not used. Session state is private and stays on the device.
- `encryptedBackups` is in Storage, because backups can exceed Firestore's 1 MB limit.

## Queries

Messages are read in `createdAt` order, 200 at a time, followed by one live listener. The default indexes are enough. Indexing is turned off for `env`, because ciphertext is never searched.
