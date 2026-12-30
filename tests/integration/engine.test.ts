import { afterEach, describe, expect, it, vi } from 'vitest';
import { Engine } from '@/messaging/engine';
import { MESSAGES } from '@/firebase/backend';
import { fromUtf8, utf8 } from '@/utils/bytes';
import { MemoryServer } from '../support/memoryServer';

let n = 0;
const running: Engine[] = [];
afterEach(async () => void (await Promise.all(running.splice(0).map((e) => e.stop()))));

async function open(server: MemoryServer, uid: string, vaultName = `eng-${n++}`) {
  const e = new Engine(server.client(uid), uid, { vaultName });
  running.push(e);
  await e.start();
  return Object.assign(e, { vaultName });
}
const texts = (e: Engine) => e.getSnapshot().world.messages.map((m) => m.text);
const until = (f: () => void) => vi.waitFor(f, { timeout: 8000, interval: 15 });

async function couple() {
  const server = new MemoryServer(['arvin', 'saba']);
  const arvin = await open(server, 'arvin');
  const saba = await open(server, 'saba');
  await until(() => {
    expect(arvin.getSnapshot().peers).toHaveLength(1);
    expect(saba.getSnapshot().peers).toHaveLength(1);
  });
  return { server, arvin, saba };
}

describe('two people chatting', () => {
  it('delivers both ways and stores only ciphertext', async () => {
    const { server, arvin, saba } = await couple();
    await arvin.send({ type: 'text', text: 'good morning Saba' });
    await until(() => expect(texts(saba)).toEqual(['good morning Saba']));
    await saba.send({ type: 'text', text: 'good morning Arvin' });
    await until(() => expect(texts(arvin)).toEqual(['good morning Saba', 'good morning Arvin']));
    const stored = JSON.stringify([...server.docs]);
    expect(stored).not.toContain('good morning');
    expect(stored).not.toContain(btoa('good morning Saba').slice(0, 16));
  });

  it('handles both people writing first at the same moment', async () => {
    const { arvin, saba } = await couple();
    await Promise.all([arvin.send({ type: 'text', text: 'A' }), saba.send({ type: 'text', text: 'S' })]);
    for (const e of [arvin, saba]) await until(() => expect(texts(e).sort()).toEqual(['A', 'S']));
    await arvin.send({ type: 'text', text: 'A2' });
    await saba.send({ type: 'text', text: 'S2' });
    for (const e of [arvin, saba]) await until(() => expect(texts(e).sort()).toEqual(['A', 'A2', 'S', 'S2']));
  });

  it('holds messages until the partner has a device', async () => {
    const server = new MemoryServer(['arvin', 'saba']);
    const arvin = await open(server, 'arvin');
    const id = await arvin.send({ type: 'text', text: 'first!' });
    await until(() => expect(arvin.getSnapshot().sending[id]).toBe('waiting'));
    const saba = await open(server, 'saba');
    await until(() => expect(texts(saba)).toEqual(['first!']));
  });

  it('queues offline, sends in order later, and survives a restart', async () => {
    const { server, arvin, saba } = await couple();
    server.offline.add('arvin');
    await arvin.send({ type: 'text', text: 'one' });
    const id = await arvin.send({ type: 'text', text: 'two' });
    await until(() => expect(Object.values(arvin.getSnapshot().sending)).toContain('failed'));
    await arvin.stop();
    server.offline.clear();
    const again = await open(server, 'arvin', arvin.vaultName);
    expect(texts(again)).toEqual(['one', 'two']);
    again.retry();
    await until(() => expect(texts(saba)).toEqual(['one', 'two']));
    await until(() => expect(again.getSnapshot().sending[id]).toBeUndefined());
  });

  it('does not send twice when the server saved a message but the reply was lost', async () => {
    const { server, arvin, saba } = await couple();
    const real = server.client('arvin').set;
    let drop = true;
    const spy = vi.spyOn((arvin as unknown as { backend: { set: typeof real } }).backend, 'set').mockImplementation(async (p, d, m) => {
      await real(p, d, m);
      if (p.startsWith(MESSAGES) && drop) {
        drop = false;
        throw new Error('timeout');
      }
    });
    await arvin.send({ type: 'text', text: 'once' });
    await until(() => expect(Object.values(arvin.getSnapshot().sending)).toEqual(['failed']));
    arvin.retry();
    await until(() => expect(arvin.getSnapshot().sending).toEqual({}));
    await until(() => expect(texts(saba)).toEqual(['once']));
    spy.mockRestore();
  });

  it('ignores a replayed copy and flags a tampered message', async () => {
    const { server, arvin, saba } = await couple();
    const id = await arvin.send({ type: 'text', text: 'real' });
    await until(() => expect(texts(saba)).toEqual(['real']));
    const original = structuredClone(server.docs.get(`${MESSAGES}/${id}`)!);
    server.docs.set(`${MESSAGES}/replay`, { ...original, createdAt: server.tick() });
    const env = structuredClone(original.env) as Record<string, { t: number; b: string }>;
    for (const k in env) env[k].b = 'AAAA' + env[k].b.slice(4);
    server.docs.set(`${MESSAGES}/tampered`, { ...original, env, createdAt: server.tick() });
    server.changed();
    await until(() => expect(saba.getSnapshot().world.messages.some((m) => m.id === 'tampered' && m.broken)).toBe(true));
    expect(texts(saba).filter((t) => t === 'real')).toHaveLength(1);
    await arvin.send({ type: 'text', text: 'still works' });
    await until(() => expect(texts(saba)).toContain('still works'));
  });

  it('edits, reacts, deletes and reports receipts', async () => {
    const { server, arvin, saba } = await couple();
    const id = await arvin.send({ type: 'text', text: 'helo' });
    await until(() => expect(texts(saba)).toEqual(['helo']));
    await arvin.send({ type: 'edit', target: id, text: 'hello' });
    await saba.send({ type: 'react', target: id, emoji: '🥰' });
    await until(() => expect(arvin.getSnapshot().world.messages[0].reactions).toEqual({ saba: '🥰' }));
    await until(() => expect(texts(saba)).toEqual(['hello']));
    const sat = saba.getSnapshot().world.messages[0].sat!;
    await saba.markRead(sat);
    await until(() => expect(arvin.getSnapshot().partnerRead).toBe(sat));
    expect(arvin.getSnapshot().partnerDelivered).toBeGreaterThanOrEqual(sat);
    await expect(saba.send({ type: 'delete', target: id })).rejects.toThrow('only delete');
    await arvin.send({ type: 'delete', target: id });
    await until(() => expect(saba.getSnapshot().world.messages[0]).toMatchObject({ deleted: true, text: '' }));
    await until(() => expect(server.docs.has(`${MESSAGES}/${id}`)).toBe(false));
  });

  it('shares encrypted files and deletes them', async () => {
    const { server, arvin, saba } = await couple();
    await arvin.sendFile(utf8('voice of arvin'), { name: 'v.webm', mime: 'audio/webm', duration: 3 }, (attachment) => ({ type: 'text', text: '', attachment }));
    await until(() => expect(saba.getSnapshot().world.messages).toHaveLength(1));
    const m = saba.getSnapshot().world.messages[0];
    expect(fromUtf8(await saba.loadFile(m.attachment!))).toBe('voice of arvin');
    const stored = [...server.docs].filter(([k]) => k.startsWith('files/'));
    expect(stored).toHaveLength(2);
    expect(stored.map(([, d]) => (d.data ? fromUtf8(d.data as Uint8Array) : '')).join()).not.toContain('voice of');
    await arvin.send({ type: 'delete', target: m.id });
    await until(() => expect([...server.docs.keys()].filter((k) => k.startsWith('files/'))).toEqual([]));
  });

  it('catches up on more than one page of messages', async () => {
    const { server, arvin, saba } = await couple();
    await saba.stop();
    for (let i = 0; i < 230; i++) await arvin.send({ type: 'text', text: `m${i}` });
    await until(() => expect(arvin.getSnapshot().sending).toEqual({}));
    const back = await open(server, 'saba', saba.vaultName);
    await until(() => expect(texts(back)).toHaveLength(230));
    expect(texts(back).at(-1)).toBe('m229');
  }, 40_000);
});

describe('device trust', () => {
  it('turns away a third account', async () => {
    const { server } = await couple();
    const eve = await open(server, 'eve');
    expect(eve.getSnapshot().status).toBe('denied');
  });

  it('needs approval for a second device, then delivers what it held back', async () => {
    const { server, arvin, saba } = await couple();
    const phone = await open(server, 'saba');
    const pending = () => arvin.getSnapshot().peers.find((p) => p.dev === 2);
    await until(() => expect(pending()?.trust).toBe('pending'));
    await arvin.send({ type: 'text', text: 'only the first device' });
    await until(() => expect(texts(saba)).toEqual(['only the first device']));
    await phone.send({ type: 'text', text: 'from my phone' });
    await until(() => expect(pending()?.heldFrom).toBeTruthy());
    expect(texts(arvin)).not.toContain('from my phone');
    expect(texts(phone)).toEqual(['from my phone']);
    await arvin.approveDevice(pending()!);
    await until(() => expect(texts(arvin)).toContain('from my phone'));
    await arvin.send({ type: 'text', text: 'both now' });
    await until(() => expect(texts(phone)).toContain('both now'));
  });

  it('flags a swapped identity key and stops sending to it', async () => {
    const { server, arvin } = await couple();
    const evil = new MemoryServer(['arvin', 'saba']);
    await open(evil, 'saba');
    server.docs.set('users/saba/publicKeyBundles/1', evil.docs.get('users/saba/publicKeyBundles/1')!);
    server.docs.set('users/saba/devices/1', { ...server.docs.get('users/saba/devices/1'), name: 'renamed' });
    server.changed();
    await until(() => expect(arvin.getSnapshot().peers[0].keyChanged).toBe(true));
    const id = await arvin.send({ type: 'text', text: 'secret' });
    await until(() => expect(arvin.getSnapshot().sending[id]).toBe('waiting'));
    expect(server.messages(0)).toHaveLength(0);
  });

  it('wipes a revoked device and stops encrypting for it', async () => {
    const { server, arvin, saba } = await couple();
    const phone = await open(server, 'saba');
    await until(() => expect(arvin.getSnapshot().peers).toHaveLength(2));
    await arvin.approveDevice(arvin.getSnapshot().peers.find((p) => p.dev === 2)!);
    await saba.revokeDevice(2);
    await until(() => expect(phone.getSnapshot().status).toBe('revoked'));
    await until(() => expect(arvin.getSnapshot().peers.find((p) => p.dev === 2)?.trust).toBe('blocked'));
    const id = await arvin.send({ type: 'text', text: 'hi' });
    await until(() => expect(texts(saba)).toEqual(['hi']));
    expect(Object.keys(server.docs.get(`${MESSAGES}/${id}`)!.env as object)).toEqual(['saba_1']);
  });

  it('restores history on a new device from a backup', async () => {
    const { server, arvin, saba } = await couple();
    await arvin.send({ type: 'text', text: 'remember this' });
    await until(() => expect(texts(saba)).toHaveLength(1));
    const file = await saba.exportBackup('ABCD-EFGH');
    const fresh = await open(server, 'saba');
    expect(texts(fresh)).toEqual([]);
    expect(await fresh.restoreBackup(file, 'abcd efgh')).toBe(1);
    expect(texts(fresh)).toEqual(['remember this']);
  });
});
