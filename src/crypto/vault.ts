import { fromB64, fromUtf8, utf8, type Bytes } from '@/utils/bytes';

export type Put = [key: string, value: unknown];

interface Sealed {
  iv: Bytes;
  ct: ArrayBuffer;
}

const wrap = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
  });

/**
 * Encrypted key-value store on this device. Values are sealed with AES-256-GCM and bound to their
 * key name, so records cannot be swapped around. Writes passed to one commit() succeed or fail together.
 */
export class Vault {
  private constructor(
    private db: IDBDatabase,
    private key: CryptoKey,
  ) {}

  /** `nativeSecret` is the Android Keystore-wrapped key. Browsers hold a non-extractable key instead. */
  static async open(name: string, nativeSecret?: string): Promise<Vault> {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('kv');
      req.result.createObjectStore('key');
    };
    const db = await wrap(req);
    let key: CryptoKey | undefined;
    if (nativeSecret) {
      key = await crypto.subtle.importKey('raw', fromB64(nativeSecret), 'AES-GCM', false, ['encrypt', 'decrypt']);
    } else {
      key = await wrap<CryptoKey | undefined>(db.transaction('key').objectStore('key').get('k'));
      if (!key) {
        key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        const tx = db.transaction('key', 'readwrite');
        tx.objectStore('key').put(key, 'k');
        await done(tx);
      }
    }
    return new Vault(db, key);
  }

  private async seal(name: string, value: unknown): Promise<Sealed> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(name) }, this.key, utf8(JSON.stringify(value)));
    return { iv, ct };
  }

  private async unseal<T>(name: string, s: Sealed): Promise<T> {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.iv, additionalData: utf8(name) }, this.key, s.ct);
    return JSON.parse(fromUtf8(new Uint8Array(pt)));
  }

  async get<T>(name: string): Promise<T | undefined> {
    const s = await wrap<Sealed | undefined>(this.db.transaction('kv').objectStore('kv').get(name));
    return s && this.unseal<T>(name, s);
  }

  async entries<T>(prefix: string): Promise<[string, T][]> {
    const store = this.db.transaction('kv').objectStore('kv');
    const range = IDBKeyRange.bound(prefix, prefix + '\uffff');
    const [keys, values] = await Promise.all([wrap(store.getAllKeys(range)), wrap<Sealed[]>(store.getAll(range))]);
    return Promise.all(keys.map(async (k, i) => [String(k).slice(prefix.length), await this.unseal<T>(String(k), values[i])] as [string, T]));
  }

  /** Atomic write. An `undefined` value deletes the key. */
  async commit(puts: Put[]): Promise<void> {
    if (!puts.length) return;
    const sealed = await Promise.all(puts.map(async ([k, v]) => [k, v === undefined ? undefined : await this.seal(k, v)] as const));
    const tx = this.db.transaction('kv', 'readwrite', { durability: 'strict' });
    const store = tx.objectStore('kv');
    for (const [k, v] of sealed) {
      if (v) store.put(v, k);
      else store.delete(k);
    }
    await done(tx);
  }

  close() {
    this.db.close();
  }

  async destroy(): Promise<void> {
    const name = this.db.name;
    this.db.close();
    await wrap(indexedDB.deleteDatabase(name));
  }
}
