# Going live

Allow about an hour. You need a Google account and a payment card for Firebase.

## 1. Create the Firebase project

1. At [console.firebase.google.com](https://console.firebase.google.com), create a project. Google Analytics is not needed.
2. Upgrade it to the **Blaze** plan. Storage and Functions require it. Set a **budget alert** as well. An alert warns you, but it does not stop spending.
3. **Authentication > Sign-in method:** turn on **Email/Password** only.
4. **Authentication > Settings > User actions:** turn off **Enable create (sign-up)**.
5. **Firestore Database:** create it in production mode. Pick a region near you, such as `asia-south1` (Mumbai). It cannot be changed later.
6. **Storage:** create the default bucket.
7. **Project settings > Your apps:** add a **Web app** and keep the settings it shows you.
8. **Project settings > Cloud Messaging > Web Push certificates:** generate a key pair.
9. **Authentication > Settings > Authorized domains:** add `podenapata-sys.github.io`.

## 2. Deploy the rules and functions

On your computer, with Node 22 installed, in this folder:

```bash
npm install -g firebase-tools
firebase login
firebase use --add            # choose your project
npm install --prefix functions
firebase deploy --only firestore,storage,functions
```

If asked, allow Storage rules to read Firestore. File access depends on it. If you chose a region other than `asia-south1`, put `OLW_REGION=your-region` in `functions/.env` first.

## 3. Create the two accounts

In **Project settings > Service accounts**, generate a private key. **Never put this file in the repository or share it.** Then:

```bash
npm install --no-save firebase-admin
GOOGLE_APPLICATION_CREDENTIALS=/full/path/to/key.json \
  node scripts/provision.mjs arvin@example.com saba@example.com
```

On Windows PowerShell, set the variable first: `$env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\key.json"`.

Delete the key file afterwards. Each person chooses a password with **Forgot password** on the login screen.

## 4. Publish the website

1. **Settings > Secrets and variables > Actions > Variables:** add each `VITE_...` name from `.env.example`, using the values from steps 1.7 and 1.8. These identify the project and are not secret. Leave out `VITE_RECAPTCHA_SITE_KEY` and `VITE_USE_EMULATORS` for now.
2. **Settings > Pages > Source:** choose **GitHub Actions**. On GitHub's free plan the repository must be public.
3. **Actions > Website > Run workflow.**

The address will be `https://podenapata-sys.github.io/Our-little-World.2.0/`.

## 5. Check it together

- [ ] Both of you can log in.
- [ ] Messages, a photo and a voice message work both ways.
- [ ] You have compared safety numbers in person (**Profile > Devices and verification**).
- [ ] Notifications arrive with the app closed.
- [ ] Each of you has made a backup and written down the recovery code.
- [ ] In the Firestore console, a message shows only `sender`, `device`, `createdAt`, `notify` and scrambled `env`.

## 6. Turn on App Check (optional)

Register the web app with reCAPTCHA Enterprise under **App Check**, add the site key as `VITE_RECAPTCHA_SITE_KEY` and republish. Watch the metrics for a few days before you choose **Enforce**. Test the Android app before enforcing: it runs from `localhost`, so that domain must be allowed for the key.

## Environment variables

| Name | Where | Secret? |
|---|---|---|
| `VITE_FIREBASE_*`, `VITE_RECAPTCHA_SITE_KEY` | GitHub Actions variables | No |
| `ANDROID_*`, `GOOGLE_SERVICES_BASE64` | GitHub Actions secrets | Yes |
| `GOOGLE_APPLICATION_CREDENTIALS` | Your computer only | Yes |
