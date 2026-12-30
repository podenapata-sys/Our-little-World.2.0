import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';

initializeApp();
const region = process.env.OLW_REGION ?? 'asia-south1';
const TITLE = 'Our Little World';
const BODY = 'Someone sent you a message ❤️';

/** Sends a fixed, generic notification. The server cannot read messages, so it has nothing else to say. */
export const notifyPartner = onDocumentCreated({ document: 'conversations/main/messages/{id}', region, maxInstances: 2 }, async (event) => {
  const message = event.data?.data();
  if (!message?.notify) return;
  const db = getFirestore();
  const uids = (await db.doc('privateConfig/couple').get()).data()?.uids ?? [];
  const partner = uids.find((u) => u !== message.sender);
  if (!partner) return;
  const tokens = await db.collection(`users/${partner}/pushTokens`).get();
  await Promise.all(
    tokens.docs.map(async (t) => {
      const device = await db.doc(`users/${partner}/devices/${t.id}`).get();
      if (!device.exists || device.data().revokedAt) return t.ref.delete();
      try {
        await getMessaging().send({
          token: t.data().token,
          data: { kind: 'message' },
          android: { priority: 'high', notification: { title: TITLE, body: BODY, tag: 'message' } },
          webpush: { headers: { Urgency: 'high', TTL: '86400' } },
        });
      } catch (e) {
        if (['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(e.code)) await t.ref.delete();
        else console.error('Push failed', e.code);
      }
    }),
  );
});

/** Revoking a device also ends that account's sign-ins, so a lost phone cannot quietly stay logged in. */
export const onDeviceRevoked = onDocumentUpdated({ document: 'users/{uid}/devices/{dev}', region, maxInstances: 2 }, async (event) => {
  const { uid, dev } = event.params;
  if (event.data.before.data().revokedAt || !event.data.after.data().revokedAt) return;
  await getFirestore().doc(`users/${uid}/pushTokens/${dev}`).delete();
  await getAuth().revokeRefreshTokens(uid);
});
