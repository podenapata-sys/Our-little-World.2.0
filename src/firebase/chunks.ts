import type { Bytes } from '@/utils/bytes';
import type { Backend, Doc, Transfer } from './backend';

/** Firestore documents stop at 1 MiB, so files are split into parts below that. */
export const PART_BYTES = 700 * 1024;

/** `attachments/{uid}/{id}` and `backups/{uid}/latest` become `files/{uid}/items/{id}`. */
const itemPath = (path: string) => {
  const [kind, uid, id] = path.split('/');
  return `files/${uid}/items/${kind === 'backups' ? 'backup' : id}`;
};

/**
 * Stores encrypted files in Firestore, so the app works on Firebase's free plan.
 * The summary is written last. Until then readers see the previous version, or nothing.
 */
export function chunkStore(db: Pick<Backend, 'get' | 'set' | 'remove'>): Pick<Backend, 'upload' | 'download' | 'removeFile'> {
  const partPath = (item: string, gen: string, n: number) => `${item}/parts/${gen}-${n}`;
  const removeParts = async (item: string, gen: string, count: number) => {
    for (let n = 0; n < count; n++) await db.remove(partPath(item, gen, n)).catch(() => undefined);
  };
  return {
    async upload(path: string, data: Bytes, t?: Transfer) {
      const item = itemPath(path);
      const gen = crypto.randomUUID();
      const parts = Math.max(1, Math.ceil(data.length / PART_BYTES));
      const old = await db.get(item);
      let sent = 0;
      try {
        for (; sent < parts; sent++) {
          t?.signal?.throwIfAborted();
          await db.set(partPath(item, gen, sent), { data: data.slice(sent * PART_BYTES, (sent + 1) * PART_BYTES) });
          t?.onProgress?.((sent + 1) / parts);
        }
        t?.signal?.throwIfAborted();
        await db.set(item, { gen, parts, size: data.length });
      } catch (e) {
        void removeParts(item, gen, Math.min(parts, sent + 1));
        throw e;
      }
      if (old) await removeParts(item, String(old.gen), Number(old.parts));
    },
    async download(path: string, t?: Transfer) {
      const item = itemPath(path);
      const meta = await db.get(item);
      if (!meta) throw new Error('This file is no longer available.');
      const count = Number(meta.parts);
      const out = new Uint8Array(Number(meta.size));
      let done = 0;
      const load = async (n: number) => {
        const part: Doc | null = await db.get(partPath(item, String(meta.gen), n));
        if (!part) throw new Error('This file is incomplete.');
        out.set(part.data as Uint8Array, n * PART_BYTES);
        t?.onProgress?.(++done / count);
      };
      await Promise.all(Array.from({ length: count }, (_, n) => load(n)));
      return out;
    },
    async removeFile(path: string) {
      const item = itemPath(path);
      const meta = await db.get(item);
      if (!meta) return;
      await db.remove(item);
      await removeParts(item, String(meta.gen), Number(meta.parts));
    },
  };
}
