/**
 * Creates the two accounts and the allowlist. Run once, on your own computer:
 *
 *   npm install --no-save firebase-admin
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccount.json \
 *     node scripts/provision.mjs arvin@example.com saba@example.com
 *
 * Each person sets their own password from "Forgot password" on the login screen.
 */
import { randomBytes } from 'node:crypto';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const emails = process.argv.slice(2);
if (emails.length !== 2 || emails[0] === emails[1]) {
  console.error('Usage: node scripts/provision.mjs <arvin-email> <saba-email>');
  process.exit(1);
}
initializeApp({ credential: applicationDefault() });
const ref = getFirestore().doc('privateConfig/couple');
const uids = [];
for (const email of emails) {
  const user = await getAuth()
    .getUserByEmail(email)
    .catch((e) => {
      if (e.code !== 'auth/user-not-found') throw e;
      return getAuth().createUser({ email, password: randomBytes(24).toString('base64url') });
    });
  uids.push(user.uid);
  console.log(`${email} is ready`);
}
const current = (await ref.get()).data()?.uids;
if (current && [...current].sort().join() !== [...uids].sort().join()) {
  console.error('This project already belongs to two other accounts. Nothing was changed.');
  process.exit(1);
}
await ref.set({ uids, names: { [uids[0]]: 'Arvin', [uids[1]]: 'Saba' } });
console.log('Allowlist saved. Next: use "Forgot password" in the app to choose passwords.');
