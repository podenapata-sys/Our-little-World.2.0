import { describe, expect, it } from 'vitest';
import type { Doc } from '@/firebase/backend';
import { chunkStore, PART_BYTES } from '@/firebase/chunks';

function setup(failAt = Infinity) {
  const docs = new Map<string, Doc>();
  let writes = 0;
  const store = chunkStore({
    get: async (p) => docs.get(p) ?? null,
    set: async (p, d) => {
      if (++writes === failAt) throw new Error('offline');
      docs.set(p, d);
    },
    remove: async (p) => void docs.delete(p),
  });
  return { docs, store };
}
const bytes = (n: number, seed = 0) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) & 255);

describe('files in Firestore', () => {
  it('splits, rejoins and fully deletes a file', async () => {
    const { docs, store } = setup();
    const data = bytes(PART_BYTES * 2 + 5);
    const progress: number[] = [];
    await store.upload('attachments/a/1', data, { onProgress: (p) => progress.push(p) });
    expect(docs.size).toBe(4);
    expect(progress.at(-1)).toBe(1);
    expect(await store.download('attachments/a/1')).toEqual(data);
    await store.removeFile('attachments/a/1');
    expect(docs.size).toBe(0);
  });
  it('replaces a backup without leaving old parts', async () => {
    const { docs, store } = setup();
    await store.upload('backups/a/latest', bytes(PART_BYTES + 1));
    await store.upload('backups/a/latest', bytes(10, 7));
    expect(docs.size).toBe(2);
    expect(await store.download('backups/a/latest')).toEqual(bytes(10, 7));
  });
  it('keeps the old backup if a new one fails part way', async () => {
    const { docs, store } = setup(4);
    await store.upload('backups/a/latest', bytes(10, 1));
    await expect(store.upload('backups/a/latest', bytes(PART_BYTES * 3))).rejects.toThrow('offline');
    await new Promise((r) => setTimeout(r, 5));
    expect(docs.size).toBe(2);
    expect(await store.download('backups/a/latest')).toEqual(bytes(10, 1));
  });
  it('stops and cleans up when cancelled', async () => {
    const { docs, store } = setup();
    const c = new AbortController();
    await expect(store.upload('attachments/a/2', bytes(PART_BYTES * 3), { signal: c.signal, onProgress: () => c.abort() })).rejects.toThrow();
    await new Promise((r) => setTimeout(r, 5));
    expect(docs.size).toBe(0);
  });
});
