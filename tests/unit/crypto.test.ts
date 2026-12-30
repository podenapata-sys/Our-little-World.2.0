import { describe, expect, it } from 'vitest';
import { newRecoveryCode, openBackup, sealBackup } from '@/crypto/backup';
import { decryptFile, encryptFile } from '@/crypto/files';
import { SignalDevice } from '@/crypto/signal';
import { Vault, type Put } from '@/crypto/vault';
import type { Ev, Peer } from '@/types';
import { fromUtf8, utf8 } from '@/utils/bytes';

let n = 0;
async function device(uid: string, dev = 1) {
  const vault = await Vault.open(`sig-${n++}`);
  const puts: Put[] = [];
  const d = await SignalDevice.create(uid, dev, puts);
  const keys = await d.newPreKeys(puts);
  await vault.commit(puts);
  return { vault, d, keys, peer: (): Peer => ({ uid, dev, name: '', bundle: d.publicBundle(), trust: 'tofu' }) };
}

describe('signal device', () => {
  it('talks both ways, survives a reload, and rejects replays, tampering and the wrong recipient', async () => {
    const a = await device('arvin');
    const b = await device('saba');
    const eve = await device('eve');
    const puts: Put[] = [];
    await a.d.startSession(b.peer(), b.d.publicBundle(), b.keys[0], puts);
    const m1 = await a.d.encrypt(b.peer(), utf8('hi'), puts);
    await a.vault.commit(puts);
    expect(m1.b).not.toContain(btoa('hi'));

    const bp: Put[] = [];
    await b.d.pin(a.peer());
    expect(fromUtf8(await b.d.decrypt(a.peer(), m1, bp))).toBe('hi');
    await b.vault.commit(bp);
    await expect(b.d.decrypt(a.peer(), m1, [])).rejects.toMatchObject({ code: 'DuplicatedMessage' });
    await eve.d.pin(a.peer());
    await expect(eve.d.decrypt(a.peer(), m1, [])).rejects.toThrow();

    const a2 = (await SignalDevice.load('arvin', a.vault, [b.peer()]))!;
    const b2 = (await SignalDevice.load('saba', b.vault, [a.peer()]))!;
    const reply = await b2.encrypt(a.peer(), utf8('yo'), []);
    expect(fromUtf8(await a2.decrypt(b.peer(), reply, []))).toBe('yo');

    const m2 = await a2.encrypt(b.peer(), utf8('two'), []);
    const bad = { ...m2, b: m2.b.slice(0, -14) + (m2.b.at(-14) === 'A' ? 'B' : 'A') + m2.b.slice(-13) };
    await expect(b2.decrypt(a.peer(), bad, [])).rejects.toThrow();
    expect(fromUtf8(await b2.decrypt(a.peer(), m2, []))).toBe('two');
  });

  it('refuses a changed identity key, even straight after a reload', async () => {
    const a = await device('arvin');
    const b = await device('saba');
    const impostor = await device('saba');
    const a2 = (await SignalDevice.load('arvin', a.vault, [b.peer()]))!;
    await expect(a2.startSession(b.peer(), impostor.d.publicBundle(), null, [])).rejects.toMatchObject({ code: 'UntrustedIdentity' });
    const evil: Put[] = [];
    await impostor.d.startSession(a.peer(), a.d.publicBundle(), a.keys[0], evil);
    const msg = await impostor.d.encrypt(a.peer(), utf8('evil'), evil);
    await expect(a2.decrypt(b.peer(), msg, [])).rejects.toMatchObject({ code: 'UntrustedIdentity' });
  });

  it('still opens messages made for the previous signed prekey after rotation', async () => {
    const a = await device('arvin');
    const b = await device('saba');
    const old = b.d.publicBundle();
    await b.d.rotate([]);
    expect(b.d.publicBundle().signedPreKey.id).toBe(2);
    await a.d.startSession(b.peer(), old, null, []);
    const m = await a.d.encrypt(b.peer(), utf8('late'), []);
    await b.d.pin(a.peer());
    expect(fromUtf8(await b.d.decrypt(a.peer(), m, []))).toBe('late');
  });

  it('gives both sides the same safety number and verifies a scan', async () => {
    const a = await device('arvin');
    const b = await device('saba');
    const impostor = await device('saba');
    const mine = a.d.safetyNumber(b.peer());
    const theirs = b.d.safetyNumber(a.peer());
    expect(mine.digits).toBe(theirs.digits);
    expect(mine.digits).toMatch(/^\d{60}$/);
    expect(a.d.verifyScan(b.peer(), theirs.qr)).toBe(true);
    expect(a.d.verifyScan(b.peer(), impostor.d.safetyNumber(a.peer()).qr)).toBe(false);
    expect(a.d.verifyScan(b.peer(), 'nonsense')).toBe(false);
  });
});

describe('files, vault and backups', () => {
  it('encrypts files with a fresh key and detects changes', async () => {
    const data = utf8('photo bytes');
    const one = await encryptFile(data);
    const two = await encryptFile(data);
    expect(one.fileKey.key).not.toBe(two.fileKey.key);
    expect(await decryptFile(one.ciphertext, one.fileKey)).toEqual(data);
    one.ciphertext[0] ^= 1;
    await expect(decryptFile(one.ciphertext, one.fileKey)).rejects.toThrow('changed or damaged');
  });

  it('never writes readable text to disk', async () => {
    const v = await Vault.open('plain-check');
    await v.commit([['ev:1', { secret: 'I love you' }], ['ev:2', 2], ['other', 3]]);
    expect(await v.entries('ev:')).toHaveLength(2);
    const raw = await new Promise<{ ct: ArrayBuffer }>((r) => {
      const open = indexedDB.open('plain-check');
      open.onsuccess = () => {
        const q = open.result.transaction('kv').objectStore('kv').get('ev:1');
        q.onsuccess = () => r(q.result);
      };
    });
    expect(fromUtf8(new Uint8Array(raw.ct))).not.toContain('love');
  });

  it('restores a backup only with the right code', async () => {
    const events: Ev[] = [{ id: '1', author: 'a', at: 1, body: { type: 'text', text: 'keep me' } }];
    const code = newRecoveryCode();
    expect(code).toMatch(/^([A-Z0-9]{4}-){5}[A-Z0-9]{4}$/);
    const file = await sealBackup(events, code);
    expect(file).not.toContain('keep me');
    expect(await openBackup(file, code.toLowerCase().replace(/-/g, ' '))).toEqual(events);
    await expect(openBackup(file, newRecoveryCode())).rejects.toThrow('does not open');
  });
});
