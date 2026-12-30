import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAt,
  Timestamp,
  type DocumentData,
} from 'firebase/firestore';
import { connectStorageEmulator, deleteObject, getBytes, getStorage, ref, uploadBytesResumable } from 'firebase/storage';
import type { MessageDoc } from '@/types';
import type { Bytes } from '@/utils/bytes';
import { MESSAGES, NOW, type Backend, type Doc } from './backend';

const env = import.meta.env;

const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

export const isConfigured = Boolean(config.apiKey && config.projectId && config.appId);

export const firebaseApp = isConfigured ? initializeApp(config) : null;

/** Firestore keeps retrying quietly while offline. We want to know, so our own outbox can take over. */
const withTimeout = <T>(p: Promise<T>, ms = 20_000) =>
  Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('The connection timed out.')), ms))]);

const out = (d: DocumentData): Doc =>
  Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v instanceof Timestamp ? v.toMillis() : v]));

const into = (d: Doc) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v === NOW ? serverTimestamp() : v]));

export function createBackend(): Backend {
  if (!firebaseApp) throw new Error('Firebase is not configured.');
  const app = firebaseApp;
  if (env.VITE_RECAPTCHA_SITE_KEY) {
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
  }
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  const db = getFirestore(app);
  const storage = getStorage(app);
  if (env.VITE_USE_EMULATORS === 'true') {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
  }

  const messages = (from: number, max?: number) =>
    query(collection(db, MESSAGES), orderBy('createdAt'), startAt(Timestamp.fromMillis(from)), ...(max ? [limit(max)] : []));
  const toMessage = (id: string, d: DocumentData) => ({ id, ...out(d) }) as unknown as MessageDoc;

  return {
    onAuth: (cb) => onAuthStateChanged(auth, (u) => cb(u && { uid: u.uid, email: u.email ?? '' })),
    signIn: async (email, password) => void (await signInWithEmailAndPassword(auth, email, password)),
    signOut: () => signOut(auth),
    resetPassword: (email) => sendPasswordResetEmail(auth, email),

    get: async (path) => {
      const s = await withTimeout(getDoc(doc(db, path)));
      return s.exists() ? out(s.data()) : null;
    },
    set: (path, data, merge = false) => withTimeout(setDoc(doc(db, path), into(data), { merge })),
    remove: (path) => withTimeout(deleteDoc(doc(db, path))),
    list: async (path) => (await withTimeout(getDocs(collection(db, path)))).docs.map((d) => ({ id: d.id, ...out(d.data()) })),
    watch: (path, cb, onError) => onSnapshot(doc(db, path), (s) => cb(s.exists() ? out(s.data()) : null), onError),
    watchList: (path, cb, onError) =>
      onSnapshot(collection(db, path), (s) => cb(s.docs.map((d) => ({ id: d.id, ...out(d.data()) }))), onError),

    fetchMessages: async (from, max) => (await withTimeout(getDocs(messages(from, max)))).docs.map((d) => toMessage(d.id, d.data())),
    watchMessages: (from, cb, onError) =>
      onSnapshot(
        messages(from),
        (s) =>
          cb(
            s
              .docChanges()
              // Our own writes appear before the server confirms them. Wait for the confirmed copy.
              .filter((c) => c.type !== 'removed' && !c.doc.metadata.hasPendingWrites)
              .map((c) => toMessage(c.doc.id, c.doc.data())),
          ),
        onError,
      ),
    claimPreKey: async (uid, dev) => {
      const path = `users/${uid}/publicKeyBundles/${dev}/preKeys`;
      const candidates = await withTimeout(getDocs(query(collection(db, path), limit(5))));
      for (const c of candidates.docs) {
        const claimed = await runTransaction(db, async (tx) => {
          const s = await tx.get(c.ref);
          if (!s.exists()) return null;
          tx.delete(c.ref);
          return { id: Number(c.id), pub: String(s.data().pub) };
        });
        if (claimed) return claimed;
      }
      return null;
    },

    upload: (path, data, t) =>
      new Promise((resolve, reject) => {
        const task = uploadBytesResumable(ref(storage, path), data, { contentType: 'application/octet-stream' });
        t?.signal?.addEventListener('abort', () => task.cancel());
        task.on('state_changed', (s) => t?.onProgress?.(s.bytesTransferred / s.totalBytes), reject, () => resolve());
      }),
    download: async (path, t) => {
      t?.onProgress?.(0);
      const data = new Uint8Array(await getBytes(ref(storage, path), 60 * 1024 * 1024)) as Bytes;
      t?.onProgress?.(1);
      return data;
    },
    removeFile: (path) => deleteObject(ref(storage, path)),
  };
}
