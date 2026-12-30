import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { Bytes, deleteDoc, doc, getDoc, getDocs, collection, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { getBytes, ref, uploadBytes } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;
const db = (uid?: string) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const files = (uid?: string) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).storage();
const message = (sender: string, extra = {}) => ({
  sender, device: 1, createdAt: serverTimestamp(), notify: true, env: { saba_1: { t: 3, b: 'AAAA' } }, ...extra,
});
const M = 'conversations/main/messages';
const octet = { contentType: 'application/octet-stream' };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-olw',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore();
    await setDoc(doc(f, 'privateConfig/couple'), { uids: ['arvin', 'saba'] });
    for (const uid of ['arvin', 'saba']) {
      await setDoc(doc(f, `users/${uid}/devices/1`), { name: 'x', platform: 'web', createdAt: new Date(), revokedAt: null });
      await setDoc(doc(f, `users/${uid}/devices/2`), { name: 'old', platform: 'web', createdAt: new Date(), revokedAt: new Date() });
    }
    await setDoc(doc(f, `${M}/seed`), { sender: 'arvin', device: 1, createdAt: new Date(), notify: true, env: { saba_1: { t: 3, b: 'AA' } } });
    await uploadBytes(ref(c.storage(), 'attachments/arvin/seed'), new Uint8Array(4), octet);
  });
});

describe('who gets in', () => {
  it('lets both people read messages and files', async () => {
    for (const uid of ['arvin', 'saba']) {
      await assertSucceeds(getDocs(collection(db(uid), M)));
      await assertSucceeds(getBytes(ref(files(uid), 'attachments/arvin/seed')));
    }
  });
  it('rejects a third account and signed-out visitors everywhere', async () => {
    for (const uid of ['eve', undefined]) {
      await assertFails(getDoc(doc(db(uid), 'privateConfig/couple')));
      await assertFails(getDocs(collection(db(uid), M)));
      await assertFails(getDoc(doc(db(uid), 'users/arvin/devices/1')));
      await assertFails(setDoc(doc(db(uid), `${M}/x`), message('eve')));
      await assertFails(getBytes(ref(files(uid), 'attachments/arvin/seed')));
      await assertFails(uploadBytes(ref(files(uid), 'attachments/eve/x'), new Uint8Array(4), octet));
    }
  });
  it('does not let members change the allowlist or use unknown paths', async () => {
    await assertFails(setDoc(doc(db('arvin'), 'privateConfig/couple'), { uids: ['arvin', 'eve'] }));
    await assertFails(setDoc(doc(db('arvin'), 'other/x'), { a: 1 }));
  });
});

describe('messages', () => {
  it('accepts a proper message', () => assertSucceeds(setDoc(doc(db('arvin'), `${M}/a`), message('arvin'))));
  it('rejects forged senders, extra fields, false times and missing ciphertext', async () => {
    const f = db('arvin');
    await assertFails(setDoc(doc(f, `${M}/a`), message('saba')));
    await assertFails(setDoc(doc(f, `${M}/b`), message('arvin', { text: 'plaintext' })));
    await assertFails(setDoc(doc(f, `${M}/c`), message('arvin', { createdAt: new Date(0) })));
    await assertFails(setDoc(doc(f, `${M}/d`), message('arvin', { env: {} })));
  });
  it('rejects revoked and unknown devices', async () => {
    await assertFails(setDoc(doc(db('arvin'), `${M}/a`), message('arvin', { device: 2 })));
    await assertFails(setDoc(doc(db('arvin'), `${M}/b`), message('arvin', { device: 9 })));
  });
  it('allows deleting only your own, and never overwriting', async () => {
    await assertFails(setDoc(doc(db('arvin'), `${M}/seed`), message('arvin')));
    await assertFails(deleteDoc(doc(db('saba'), `${M}/seed`)));
    await assertSucceeds(deleteDoc(doc(db('arvin'), `${M}/seed`)));
  });
});

describe('devices and keys', () => {
  const key = { id: 1, pub: 'AAAA', sig: 'AAAA' };
  const bundle = (identityKey: string) => ({ registrationId: 5, identityKey, signedPreKey: key, kyberPreKey: key, updatedAt: serverTimestamp() });
  const path = 'users/arvin/publicKeyBundles/1';
  it('protects identity keys', async () => {
    await assertSucceeds(setDoc(doc(db('arvin'), path), bundle('ONE')));
    await assertSucceeds(setDoc(doc(db('arvin'), path), bundle('ONE')));
    await assertFails(setDoc(doc(db('arvin'), path), bundle('TWO')));
    await assertFails(setDoc(doc(db('saba'), path), bundle('ONE')));
  });
  it('lets the partner take a one-time key but not add one', async () => {
    await assertSucceeds(setDoc(doc(db('arvin'), `${path}/preKeys/1`), { pub: 'AAAA' }));
    await assertFails(setDoc(doc(db('saba'), `${path}/preKeys/2`), { pub: 'AAAA' }));
    await assertSucceeds(deleteDoc(doc(db('saba'), `${path}/preKeys/1`)));
  });
  it('makes revoking permanent and personal', async () => {
    await assertFails(updateDoc(doc(db('saba'), 'users/arvin/devices/1'), { revokedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db('arvin'), 'users/arvin/devices/2'), { revokedAt: null }));
    await assertSucceeds(updateDoc(doc(db('arvin'), 'users/arvin/devices/1'), { revokedAt: serverTimestamp() }));
  });
  it('keeps push tokens and backups private to their owner', async () => {
    await assertSucceeds(setDoc(doc(db('arvin'), 'users/arvin/pushTokens/1'), { token: 't', platform: 'web' }));
    await assertFails(getDoc(doc(db('saba'), 'users/arvin/pushTokens/1')));
    await assertSucceeds(uploadBytes(ref(files('arvin'), 'backups/arvin/latest'), new Uint8Array(4), octet));
    await assertFails(getBytes(ref(files('saba'), 'backups/arvin/latest')));
  });
  it('protects files kept in the database', async () => {
    const part = { data: Bytes.fromUint8Array(new Uint8Array(10)) };
    const item = { gen: 'g', parts: 1, size: 10 };
    const arvin = db('arvin');
    for (const id of ['photo', 'backup']) {
      await assertSucceeds(setDoc(doc(arvin, `files/arvin/items/${id}/parts/g-0`), part));
      await assertSucceeds(setDoc(doc(arvin, `files/arvin/items/${id}`), item));
    }
    await assertSucceeds(getDoc(doc(db('saba'), 'files/arvin/items/photo/parts/g-0')));
    await assertFails(getDoc(doc(db('saba'), 'files/arvin/items/backup')));
    await assertFails(getDoc(doc(db('saba'), 'files/arvin/items/backup/parts/g-0')));
    await assertFails(getDoc(doc(db('eve'), 'files/arvin/items/photo')));
    await assertFails(setDoc(doc(db('saba'), 'files/arvin/items/x'), item));
    await assertFails(setDoc(doc(arvin, 'files/arvin/items/photo'), item));
    await assertFails(setDoc(doc(arvin, 'files/arvin/items/y/parts/g-0'), { data: Bytes.fromUint8Array(new Uint8Array(900 * 1024)) }));
    await assertFails(deleteDoc(doc(db('saba'), 'files/arvin/items/photo')));
  });
  it('only accepts your own opaque uploads', async () => {
    await assertFails(uploadBytes(ref(files('saba'), 'attachments/arvin/x'), new Uint8Array(4), octet));
    await assertFails(uploadBytes(ref(files('saba'), 'attachments/saba/x'), new Uint8Array(4), { contentType: 'image/png' }));
    await assertSucceeds(uploadBytes(ref(files('saba'), 'attachments/saba/x'), new Uint8Array(4), octet));
  });
});
