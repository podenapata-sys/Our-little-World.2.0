# Going live on the free plan

Everything here works on Firebase's free **Spark** plan. No card and nothing to install.

What the free plan includes for this app: chat, love notes, moods, dates, photos, voice messages and backups. Files are limited to 5 MB each and about 1 GB in total. What it leaves out: notifications while the app is closed.

## 1. Firebase

1. **Authentication > Sign-in method:** turn on **Email/Password** only.
2. **Authentication > Users > Add user:** add both people. Use real email addresses, so password reset works.
3. **Authentication > Settings > User actions:** turn off **Enable create (sign-up)**.
4. **Authentication > Settings > Authorized domains:** add `podenapata-sys.github.io`.
5. **Firestore > Create database:** ID `(default)`, a region near you, **production mode**.

## 2. Security rules

Open **Firestore > Rules**, delete what is there, paste all of [`firestore.rules`](firestore.rules) and click **Publish**.

## 3. Say who the two people are

Copy each person's **User UID** from **Authentication > Users**. Then in **Firestore > Data**, choose **Start collection**:

- Collection ID: `privateConfig`
- Document ID: `couple`
- Field `uids`, type **array**, with two **string** values: the two UIDs
- Field `names`, type **map**, with two **string** fields. Each field name is a UID and its value is that person's name.

Check the UIDs carefully. These two accounts, and no others, get access.

## 4. Publish the website

1. **Project settings > Your apps:** add a **Web app** and copy its settings.
2. On GitHub, open **Settings > Secrets and variables > Actions > Variables** and add:

| Name | From `firebaseConfig` |
|---|---|
| `VITE_FIREBASE_API_KEY` | `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `storageBucket` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
| `VITE_FIREBASE_APP_ID` | `appId` |

These identify the project and are not secret. The rules are what protect your data.

3. **Settings > Pages > Source:** choose **GitHub Actions**.
4. **Actions > Website > Run workflow.**

The address will be `https://podenapata-sys.github.io/Our-little-World.2.0/`.

## 5. Check it together

- [ ] Both of you can log in.
- [ ] Messages, a photo and a voice message work both ways.
- [ ] You have compared safety numbers in person (**Profile > Devices and verification**).
- [ ] Each of you has made a backup and written down the recovery code.
- [ ] In Firestore, a message shows only `sender`, `device`, `createdAt`, `notify` and scrambled `env`.
- [ ] A third account, if you add one to test, sees "This world is private". Delete it afterwards.

## Optional: paid extras

These need the **Blaze** plan and a card. Set a budget alert, but note that it does not stop spending.

- **Notifications while the app is closed.** Install the Firebase tools, then run `npm install --prefix functions` and `firebase deploy --only functions`. Create a Web Push certificate under **Project settings > Cloud Messaging**, add it as `VITE_FIREBASE_VAPID_KEY` and publish again. If your database is not in `asia-south1`, put `OLW_REGION=your-region` in `functions/.env` first.
- **Files up to 50 MB.** Create the Storage bucket, run `firebase deploy --only storage`, set `VITE_FILE_STORE` to `storage` and publish again. Files sent earlier stay in Firestore and will not open after the switch, so decide before you start.
- **App Check.** Register the web app with reCAPTCHA Enterprise and add `VITE_RECAPTCHA_SITE_KEY`. Test before you enforce it.

`scripts/provision.mjs` does steps 1.2 and 3 from the command line, if you prefer.
