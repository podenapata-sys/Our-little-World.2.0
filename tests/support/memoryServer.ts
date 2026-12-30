import { MESSAGES, NOW, type Backend, type Doc } from '@/firebase/backend';
import type { MessageDoc } from '@/types';

type Row = Doc & { id: string };
const denied = () => Object.assign(new Error('denied'), { code: 'permission-denied' });

/** A tiny stand-in for Firestore and Storage, for tests only. It enforces a few of the same refusals. */
export class MemoryServer {
  docs = new Map<string, Doc>();
  files = new Map<string, Uint8Array<ArrayBuffer>>();
  private watchers = new Set<() => void>();
  private clock = 0;
  offline = new Set<string>();

  constructor(uids: string[]) {
    this.docs.set('privateConfig/couple', { uids, names: { arvin: 'Arvin', saba: 'Saba' } });
  }
  tick() {
    this.clock = Math.max(this.clock + 1, Date.now());
    return this.clock;
  }
  changed() {
    this.watchers.forEach((w) => queueMicrotask(w));
  }
  children(path: string): Row[] {
    const depth = path.split('/').length + 1;
    return [...this.docs].filter(([k]) => k.startsWith(path + '/') && k.split('/').length === depth).map(([k, d]) => ({ id: k.slice(path.length + 1), ...structuredClone(d) }));
  }
  messages(from: number): MessageDoc[] {
    return (this.children(MESSAGES) as unknown as MessageDoc[]).filter((m) => m.createdAt >= from).sort((a, b) => a.createdAt - b.createdAt);
  }

  client(uid: string): Backend {
    const net = async () => {
      await Promise.resolve();
      if (this.offline.has(uid)) throw new Error('offline');
      if (!(this.docs.get('privateConfig/couple')!.uids as string[]).includes(uid)) throw denied();
    };
    const poll = <T>(read: () => T, cb: (v: T) => void) => {
      let last = '';
      const run = () => {
        if (this.offline.has(uid)) return;
        const v = read();
        const s = JSON.stringify(v);
        if (s !== last) {
          last = s;
          cb(v);
        }
      };
      this.watchers.add(run);
      queueMicrotask(run);
      return () => void this.watchers.delete(run);
    };
    return {
      onAuth: () => () => undefined,
      signIn: async () => undefined,
      signOut: async () => undefined,
      resetPassword: async () => undefined,
      get: async (p) => {
        await net();
        return structuredClone(this.docs.get(p) ?? null);
      },
      set: async (p, data, merge) => {
        await net();
        if (p.startsWith(MESSAGES)) {
          if (this.docs.has(p) || data.sender !== uid) throw denied();
          if (this.docs.get(`users/${uid}/devices/${data.device}`)?.revokedAt) throw denied();
        }
        const now = this.tick();
        const d = Object.fromEntries(Object.entries(structuredClone(data)).map(([k, v]) => [k, v === NOW ? now : v]));
        this.docs.set(p, merge ? { ...this.docs.get(p), ...d } : d);
        this.changed();
      },
      remove: async (p) => {
        await net();
        this.docs.delete(p);
        this.changed();
      },
      list: async (p) => {
        await net();
        return this.children(p);
      },
      watch: (p, cb) => poll(() => structuredClone(this.docs.get(p) ?? null), cb),
      watchList: (p, cb) => poll(() => this.children(p), cb),
      fetchMessages: async (from, limit) => {
        await net();
        return this.messages(from).slice(0, limit);
      },
      watchMessages: (from, cb) => poll(() => this.messages(from), cb),
      claimPreKey: async (u, dev) => {
        await net();
        const path = `users/${u}/publicKeyBundles/${dev}/preKeys`;
        const k = this.children(path)[0];
        if (!k) return null;
        this.docs.delete(`${path}/${k.id}`);
        return { id: Number(k.id), pub: String(k.pub) };
      },
      upload: async (p, data, t) => {
        await net();
        if (t?.signal?.aborted) throw new Error('cancelled');
        this.files.set(p, data);
        t?.onProgress?.(1);
      },
      download: async (p) => {
        await net();
        const f = this.files.get(p);
        if (!f) throw new Error('not found');
        return f.slice();
      },
      removeFile: async (p) => {
        await net();
        this.files.delete(p);
      },
    };
  }
}
