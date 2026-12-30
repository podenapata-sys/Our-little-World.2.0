import type { Backend, Doc, Unsub, User } from '@/firebase/backend';
import type { MessageDoc } from '@/types';
import { fromB64, toB64 } from '@/utils/bytes';

export const isConfigured = true;
const PASSWORD = 'testing123';
let user: User | null = JSON.parse(localStorage.getItem('e2e-user') ?? 'null');
const authListeners = new Set<(u: User | null) => void>();
const setUser = (u: User | null) => {
  user = u;
  localStorage.setItem('e2e-user', JSON.stringify(u));
  authListeners.forEach((l) => l(u));
};

async function rpc<T>(method: string, ...args: unknown[]): Promise<T> {
  const r = await fetch('/__test', { method: 'POST', body: JSON.stringify({ uid: user?.uid, method, args }) });
  const { value, error, code } = await r.json();
  if (error) throw Object.assign(new Error(error), { code });
  return value as T;
}
function poll<T>(read: () => Promise<T>, cb: (v: T) => void): Unsub {
  let last = '';
  let stop = false;
  const run = async () => {
    if (stop) return;
    try {
      const v = await read();
      const s = JSON.stringify(v);
      if (s !== last && !stop) {
        last = s;
        cb(v);
      }
    } catch {
      /* offline */
    }
    setTimeout(run, 200);
  };
  void run();
  return () => void (stop = true);
}

export const backend: Backend = {
  onAuth: (cb) => {
    authListeners.add(cb);
    queueMicrotask(() => cb(user));
    return () => void authListeners.delete(cb);
  },
  signIn: async (email, password) => {
    if (password !== PASSWORD) throw Object.assign(new Error('bad'), { code: 'auth/invalid-credential' });
    setUser({ uid: email.split('@')[0], email });
  },
  signOut: async () => setUser(null),
  resetPassword: async () => undefined,
  get: (p) => rpc('get', p),
  set: (p, d, m) => rpc('set', p, d, m),
  remove: (p) => rpc('remove', p),
  list: (p) => rpc('list', p),
  watch: (p, cb) => poll(() => rpc<Doc | null>('get', p), cb),
  watchList: (p, cb) => poll(() => rpc<(Doc & { id: string })[]>('list', p), cb),
  fetchMessages: (f, l) => rpc('fetchMessages', f, l),
  watchMessages: (f, cb) => poll(() => rpc<MessageDoc[]>('fetchMessages', f, 1000), cb),
  claimPreKey: (u, d) => rpc('claimPreKey', u, d),
  upload: async (p, data, t) => {
    t?.onProgress?.(0.5);
    await rpc('upload', p, toB64(data));
    t?.onProgress?.(1);
  },
  download: async (p) => fromB64(await rpc('download', p)),
  removeFile: (p) => rpc('removeFile', p),
};
