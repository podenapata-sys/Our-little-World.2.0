import { errorCode, peerKey, SignalDevice } from '@/crypto/signal';
import { Vault, type Put } from '@/crypto/vault';
import { decryptFile, encryptFile } from '@/crypto/files';
import { openBackup, sealBackup } from '@/crypto/backup';
import { MESSAGES, NOW, type Backend, type Unsub } from '@/firebase/backend';
import type { Attachment, Body, DeviceDoc, Ev, MessageDoc, Peer, PublicBundle, World } from '@/types';
import { fromUtf8, utf8, type Bytes } from '@/utils/bytes';
import { emptyWorld, mayDelete, reduce, validBody } from './reducer';

export type Status = 'starting' | 'ready' | 'locked' | 'revoked' | 'denied' | 'error';
/** `waiting` means the partner has no approved device yet, so there is nobody to encrypt for. */
export type SendState = 'queued' | 'waiting' | 'failed';

export interface Presence {
  online: boolean;
  typing: boolean;
  lastSeen: number;
}
export interface Upload {
  id: string;
  name: string;
  progress: number;
  error?: string;
}
export interface Snapshot {
  status: Status;
  error?: string;
  uid: string;
  partnerUid: string;
  names: Record<string, string>;
  deviceId: number;
  world: World;
  peers: Peer[];
  devices: DeviceDoc[];
  sending: Record<string, SendState>;
  uploads: Upload[];
  partner: Presence;
  partnerDelivered: number;
  partnerRead: number;
  myRead: number;
  live: boolean;
}
export interface Options {
  /** Separates local storage when tests run several devices in one process. */
  vaultName?: string;
  nativeSecret?: string;
  deviceName?: string;
  platform?: string;
  now?: () => number;
}
export interface PrivacySettings {
  presence: boolean;
  receipts: boolean;
}

interface OutItem {
  id: string;
  at: number;
  notify: boolean;
  doc?: Record<string, unknown>;
}

const OVERLAP = 2 * 60_000;
const PAGE = 200;
const LOW_PREKEYS = 15;
const STALE = 90_000;
const HEARTBEAT = 40_000;
const PAD = 256;
/** Events that should make the partner's phone buzz. */
const NOTIFY = new Set<Body['type']>(['text', 'memory', 'note', 'mood']);

export class Engine {
  private vault!: Vault;
  private device!: SignalDevice;
  private events = new Map<string, Ev>();
  private outbox = new Map<string, OutItem>();
  private seen = new Set<string>();
  private peers = new Map<string, Peer>();
  private deviceDocs: Record<string, DeviceDoc[]> = {};
  private cursor = 0;
  private delivered = 0;
  private listeners = new Set<() => void>();
  private unsubs: Unsub[] = [];
  private stopMessages?: Unsub;
  private chain: Promise<unknown> = Promise.resolve();
  private retryTimer?: ReturnType<typeof setTimeout>;
  private retries = 0;
  private stopped = false;
  private releaseLock?: () => void;
  private aborts = new Map<string, { controller: AbortController; run: () => Promise<void> }>();
  private typingSent = 0;
  private lastPresence?: Presence;
  private privacy: PrivacySettings = { presence: true, receipts: true };
  private snap: Snapshot;
  private now: () => number;

  constructor(
    private backend: Backend,
    private uid: string,
    private opts: Options = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.snap = {
      status: 'starting', uid, partnerUid: '', names: {}, deviceId: 0, world: emptyWorld(), peers: [], devices: [], sending: {}, uploads: [],
      partner: { online: false, typing: false, lastSeen: 0 }, partnerDelivered: 0, partnerRead: 0, myRead: 0, live: false,
    };
  }

  // ---------- React bindings ----------
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  };
  getSnapshot = () => this.snap;
  private update(patch: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l());
  }
  private rebuild = () => this.update({ world: reduce(this.events.values()) });

  /** Everything that touches encryption state runs one at a time. */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  // ---------- Lifecycle ----------
  async start() {
    try {
      if (!(await this.lock())) return this.update({ status: 'locked' });
      const couple = await this.backend.get('privateConfig/couple').catch((e) => {
        if (errorCode(e) === 'permission-denied') return null;
        throw e;
      });
      const uids = (couple?.uids ?? []) as string[];
      if (!uids.includes(this.uid)) return this.update({ status: 'denied' });
      this.update({ partnerUid: uids.find((u) => u !== this.uid)!, names: (couple?.names ?? {}) as Record<string, string> });

      this.vault = await Vault.open(this.opts.vaultName ?? `olw-${this.uid}`, this.opts.nativeSecret);
      for (const [id, e] of await this.vault.entries<Ev>('ev:')) this.events.set(id, e);
      for (const [id, o] of await this.vault.entries<OutItem>('out:')) this.outbox.set(id, o);
      for (const [id] of await this.vault.entries<1>('seen:')) this.seen.add(id);
      for (const [k, p] of await this.vault.entries<Peer>('peer:')) this.peers.set(k, p);
      this.cursor = (await this.vault.get<number>('cursor')) ?? 0;
      this.privacy = (await this.vault.get<PrivacySettings>('privacy')) ?? this.privacy;
      const myRead = (await this.vault.get<number>('myRead')) ?? 0;

      const loaded = await SignalDevice.load(this.uid, this.vault, [...this.peers.values()]);
      this.device = loaded ?? (await this.register());
      this.update({
        deviceId: this.device.dev,
        myRead,
        peers: [...this.peers.values()],
        sending: Object.fromEntries([...this.outbox.keys()].map((id) => [id, 'queued' as const])),
      });
      this.rebuild();
      this.update({ status: 'ready' });
      this.connect();
    } catch (e) {
      this.update({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  }

  /** Two tabs advancing one encryption session would corrupt it, so only one may run. */
  private lock(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.locks || this.opts.vaultName) return Promise.resolve(true);
    return new Promise((resolve) => {
      void navigator.locks.request(`olw-${this.uid}`, { ifAvailable: true }, (lock) => {
        resolve(!!lock);
        return lock ? new Promise<void>((r) => (this.releaseLock = r)) : undefined;
      });
    });
  }

  private async register(): Promise<SignalDevice> {
    const taken = new Set((await this.backend.list(`users/${this.uid}/devices`)).map((d) => d.id));
    // Numbers are never reused, so a revoked device can never be mistaken for a new one.
    let dev = 1;
    while (taken.has(String(dev))) dev++;
    if (dev > 127) throw new Error('This account has reached its limit of 127 devices.');
    const puts: Put[] = [];
    const device = await SignalDevice.create(this.uid, dev, puts, this.now());
    const preKeys = await device.newPreKeys(puts);
    // Save private keys before publishing public ones.
    await this.vault.commit([...puts, ['unpublished', true]]);
    this.device = device;
    await this.publish(preKeys);
    return device;
  }

  private async publish(preKeys: { id: number; pub: string }[]) {
    const { uid, device } = this;
    const path = `users/${uid}/publicKeyBundles/${device.dev}`;
    await Promise.all(preKeys.map((k) => this.backend.set(`${path}/preKeys/${k.id}`, { pub: k.pub })));
    await this.backend.set(path, { ...device.publicBundle(), updatedAt: NOW });
    // Announce the device last: others fetch its keys as soon as they see it.
    const devicePath = `users/${uid}/devices/${device.dev}`;
    if (!(await this.backend.get(devicePath))) {
      await this.backend.set(devicePath, {
        name: this.opts.deviceName ?? 'This device', platform: this.opts.platform ?? 'web', createdAt: NOW, revokedAt: null,
      });
    }
    await this.vault.commit([['unpublished', undefined]]);
  }

  private connect() {
    const log = (e: Error) => this.onListenError(e);
    for (const uid of [this.uid, this.snap.partnerUid]) {
      this.unsubs.push(
        this.backend.watchList(`users/${uid}/devices`, (docs) => {
          this.deviceDocs[uid] = docs as unknown as DeviceDoc[];
          void this.exclusive(() => this.syncPeers()).then(() => this.flush(), () => this.scheduleRetry());
        }, log),
      );
    }
    const partner = this.snap.partnerUid;
    this.unsubs.push(
      this.backend.watch(`conversations/main/receipts/${partner}`, (d) =>
        this.update({ partnerDelivered: Number(d?.delivered ?? 0), partnerRead: Number(d?.read ?? 0) }), log),
      this.backend.watch(`conversations/main/presence/${partner}`, (d) => {
        this.lastPresence = d ? { online: !!d.online, typing: !!d.typing, lastSeen: Number(d.lastSeen ?? 0) } : undefined;
        this.refreshPresence();
      }, log),
    );
    const beat = setInterval(() => {
      this.refreshPresence();
      void this.beat();
    }, HEARTBEAT);
    const stale = setInterval(this.refreshPresence, 5_000);
    this.unsubs.push(() => clearInterval(beat), () => clearInterval(stale));
    void this.beat();
    void this.exclusive(() => this.maintainKeys()).catch(() => undefined);
    void this.listen();
  }

  private onListenError(e: Error) {
    if (errorCode(e) === 'permission-denied' && !this.stopped) this.update({ live: false });
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.unsubs.forEach((u) => u());
    this.stopMessages?.();
    this.aborts.forEach((a) => a.controller.abort());
    await this.chain;
    this.vault?.close();
    this.releaseLock?.();
  }

  // ---------- Keys and devices ----------
  private async maintainKeys() {
    const path = `users/${this.uid}/publicKeyBundles/${this.device.dev}`;
    const unpublished = await this.vault.get<boolean>('unpublished');
    const left = (await this.backend.list(`${path}/preKeys`)).length;
    const rotate = this.device.needsRotation(this.now());
    if (!unpublished && !rotate && left >= LOW_PREKEYS) return;
    const puts: Put[] = [['unpublished', true]];
    if (rotate) await this.device.rotate(puts, this.now());
    const fresh = left < LOW_PREKEYS ? await this.device.newPreKeys(puts) : [];
    await this.vault.commit(puts);
    await this.publish(fresh);
  }

  private async syncPeers() {
    if (this.stopped) return;
    const own = this.deviceDocs[this.uid]?.find((d) => Number(d.id) === this.device.dev);
    if (own?.revokedAt) return this.wipe('revoked');
    for (const uid of [this.uid, this.snap.partnerUid]) {
      const docs = [...(this.deviceDocs[uid] ?? [])].sort((a, b) => Number(a.id) - Number(b.id));
      for (const d of docs) {
        const dev = Number(d.id);
        if (uid === this.uid && dev === this.device.dev) continue;
        const key = peerKey(uid, dev);
        const known = this.peers.get(key);
        const puts: Put[] = [];
        if (d.revokedAt) {
          if (known && known.trust !== 'blocked') {
            await this.device.endSession(known, puts);
            await this.savePeer({ ...known, trust: 'blocked' }, puts);
          }
          continue;
        }
        const bundle = (await this.backend.get(`users/${uid}/publicKeyBundles/${dev}`)) as unknown as PublicBundle | null;
        if (!bundle) continue;
        if (known) {
          const keyChanged = bundle.identityKey !== known.bundle.identityKey;
          if (keyChanged !== !!known.keyChanged) await this.savePeer({ ...known, keyChanged }, puts);
          continue;
        }
        const first = uid !== this.uid && ![...this.peers.values()].some((p) => p.uid === uid);
        const { registrationId, identityKey, signedPreKey, kyberPreKey } = bundle;
        const peer: Peer = { uid, dev, name: d.name, bundle: { registrationId, identityKey, signedPreKey, kyberPreKey }, trust: first ? 'tofu' : 'pending' };
        await this.device.pin(peer);
        await this.savePeer(peer, puts);
      }
    }
    this.update({ devices: this.deviceDocs[this.uid] ?? [] });
  }

  private async savePeer(p: Peer, puts: Put[] = []) {
    const key = peerKey(p.uid, p.dev);
    await this.vault.commit([...puts, [`peer:${key}`, p]]);
    this.peers.set(key, p);
    this.update({ peers: [...this.peers.values()] });
  }

  private trusted = (p: Peer) => (p.trust === 'tofu' || p.trust === 'verified') && !p.keyChanged;

  async approveDevice(p: Peer) {
    await this.exclusive(async () => {
      const cur = this.peers.get(peerKey(p.uid, p.dev));
      if (!cur || cur.trust !== 'pending') return;
      if (cur.heldFrom) {
        this.cursor = Math.min(this.cursor, cur.heldFrom);
        await this.vault.commit([['cursor', this.cursor]]);
      }
      await this.savePeer({ ...cur, trust: 'tofu', heldFrom: undefined });
    });
    void this.listen();
    this.flush();
  }

  async setVerified(p: Peer, verified: boolean) {
    await this.exclusive(async () => {
      const cur = this.peers.get(peerKey(p.uid, p.dev));
      if (cur && this.trusted(cur)) await this.savePeer({ ...cur, trust: verified ? 'verified' : 'tofu' });
    });
  }

  safetyNumber = (p: Peer) => this.device.safetyNumber(p);

  async scan(p: Peer, qr: string): Promise<boolean> {
    if (!this.device.verifyScan(p, qr)) return false;
    await this.setVerified(p, true);
    return true;
  }

  async revokeDevice(dev: number) {
    await this.backend.set(`users/${this.uid}/devices/${dev}`, { revokedAt: NOW }, true);
  }

  /** Starts a fresh session with every trusted device, for when messages stop decrypting. */
  resetSessions = () =>
    this.exclusive(async () => {
      const puts: Put[] = [];
      for (const p of this.peers.values()) if (this.trusted(p)) await this.device.endSession(p, puts);
      await this.vault.commit(puts);
    });

  private async wipe(status: Status) {
    this.stopped = true;
    this.unsubs.forEach((u) => u());
    this.stopMessages?.();
    await this.vault.destroy();
    this.events.clear();
    this.releaseLock?.();
    this.update({ status, world: emptyWorld(), peers: [], sending: {} });
  }

  /** Signs this device out for good and erases its keys and history. */
  async forgetDevice() {
    await this.revokeDevice(this.device.dev).catch(() => undefined);
    await this.exclusive(() => this.wipe('revoked'));
  }

  // ---------- Sending ----------
  async send(body: Body): Promise<string> {
    const ev: Ev = { id: crypto.randomUUID(), author: this.uid, at: this.now(), body };
    const item: OutItem = { id: ev.id, at: ev.at, notify: NOTIFY.has(body.type) };
    const puts: Put[] = [[`ev:${ev.id}`, ev], [`out:${ev.id}`, item]];
    let cleanup: (() => void) | undefined;
    if (body.type === 'delete') {
      const target = this.events.get(body.target);
      if (!target || !mayDelete(target, this.uid)) throw new Error('You can only delete things you sent.');
      cleanup = this.eraseLocal(target, puts);
      if (this.outbox.delete(target.id)) puts.push([`out:${target.id}`, undefined]);
    }
    await this.vault.commit(puts);
    this.events.set(ev.id, ev);
    this.outbox.set(ev.id, item);
    this.update({ sending: { ...this.snap.sending, [ev.id]: 'queued' } });
    this.rebuild();
    cleanup?.();
    this.flush();
    return ev.id;
  }

  /** Drops the content but keeps a marker, so a late copy cannot bring it back. */
  private eraseLocal(target: Ev, puts: Put[]) {
    const gone: Ev = { ...target, body: target.body.type === 'text' ? { type: 'text', text: '' } : { type: 'gone' } };
    puts.push([`ev:${target.id}`, gone]);
    const file = 'attachment' in target.body ? target.body.attachment : undefined;
    return () => {
      this.events.set(target.id, gone);
      this.rebuild();
      if (target.author !== this.uid) return;
      void this.backend.remove(`${MESSAGES}/${target.id}`).catch(() => undefined);
      if (file) void this.backend.removeFile(file.path).catch(() => undefined);
    };
  }

  flush = () => {
    if (this.stopped || this.snap.status !== 'ready') return;
    void this.exclusive(() => this.flushOutbox()).catch(() => this.scheduleRetry());
  };

  private scheduleRetry() {
    if (this.stopped) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(this.flush, Math.min(60_000, 2_000 * 2 ** this.retries++));
  }

  retry = () => {
    this.retries = 0;
    this.flush();
  };

  private async flushOutbox() {
    const mark = (id: string, s?: SendState) => {
      const sending = { ...this.snap.sending };
      if (s) sending[id] = s;
      else delete sending[id];
      this.update({ sending });
    };
    for (const item of [...this.outbox.values()].sort((a, b) => a.at - b.at)) {
      if (this.stopped) return;
      const ev = this.events.get(item.id);
      if (!ev || !this.outbox.has(item.id)) continue;
      const targets = [...this.peers.values()].filter(this.trusted);
      if (!item.doc && !targets.some((p) => p.uid === this.snap.partnerUid)) {
        mark(item.id, 'waiting');
        continue;
      }
      try {
        if (!item.doc) await this.seal(item, ev, targets);
        await this.deliver(item);
        await this.vault.commit([[`out:${item.id}`, undefined]]);
        this.outbox.delete(item.id);
        this.retries = 0;
        mark(item.id);
      } catch (e) {
        mark(item.id, 'failed');
        throw e;
      }
    }
  }

  private async seal(item: OutItem, ev: Ev, targets: Peer[]) {
    const json = JSON.stringify({ v: 1, id: ev.id, author: ev.author, at: ev.at, body: ev.body });
    const raw = utf8(json);
    // Trailing spaces hide the exact length of short messages.
    const plaintext = new Uint8Array(Math.ceil((raw.length + 1) / PAD) * PAD).fill(32);
    plaintext.set(raw);
    const puts: Put[] = [];
    const env: MessageDoc['env'] = {};
    for (const p of targets) {
      if (!(await this.device.hasSession(p))) {
        const bundle = (await this.backend.get(`users/${p.uid}/publicKeyBundles/${p.dev}`)) as unknown as PublicBundle | null;
        if (!bundle) continue;
        const otk = await this.backend.claimPreKey(p.uid, p.dev);
        try {
          await this.device.startSession(p, bundle, otk, puts);
        } catch (e) {
          if (errorCode(e) !== 'UntrustedIdentity') throw e;
          await this.savePeer({ ...p, keyChanged: true });
          continue;
        }
      }
      env[peerKey(p.uid, p.dev)] = await this.device.encrypt(p, plaintext, puts);
    }
    if (!targets.some((p) => p.uid === this.snap.partnerUid && env[peerKey(p.uid, p.dev)])) {
      await this.vault.commit(puts);
      throw new Error('No trusted device to send to.');
    }
    item.doc = { sender: this.uid, device: this.device.dev, createdAt: NOW, notify: item.notify, env };
    // The advanced session and the ciphertext are saved together, before upload. A retry resends the same bytes.
    await this.vault.commit([...puts, [`out:${item.id}`, item]]);
  }

  private async deliver(item: OutItem) {
    const path = `${MESSAGES}/${item.id}`;
    try {
      await this.backend.set(path, item.doc!);
    } catch (e) {
      // Messages cannot be overwritten. If an earlier attempt got through, this one is refused.
      if (errorCode(e) === 'permission-denied' && (await this.backend.get(path).catch(() => null))) return;
      throw e;
    }
  }

  // ---------- Receiving ----------
  private async listen() {
    if (this.stopped) return;
    this.stopMessages?.();
    this.stopMessages = undefined;
    try {
      for (;;) {
        const from = Math.max(0, this.cursor - OVERLAP);
        const page = await this.backend.fetchMessages(from, PAGE);
        const before = this.cursor;
        await this.exclusive(() => this.receive(page));
        if (page.length < PAGE) break;
        if (this.cursor === before) {
          // A full page inside the overlap: skip ahead rather than loop.
          this.cursor = page[page.length - 1].createdAt + OVERLAP;
        }
      }
      if (this.stopped || this.stopMessages) return;
      this.stopMessages = this.backend.watchMessages(
        Math.max(0, this.cursor - OVERLAP),
        (docs) => {
          this.update({ live: true });
          void this.exclusive(() => this.receive(docs));
        },
        () => {
          this.update({ live: false });
          this.stopMessages = undefined;
          setTimeout(() => void this.listen(), 5_000);
        },
      );
      this.update({ live: true });
    } catch {
      this.update({ live: false });
      setTimeout(() => void this.listen(), 5_000);
    }
  }

  private async receive(docs: MessageDoc[]) {
    if (this.stopped) return;
    let changed = false;
    let newest = this.delivered;
    for (const d of docs) {
      if (!d.createdAt) continue;
      const own = this.events.get(d.id);
      if (own && own.author === d.sender && own.sat !== d.createdAt) {
        const next = { ...own, sat: d.createdAt };
        this.events.set(d.id, next);
        await this.vault.commit([[`ev:${d.id}`, next]]);
        changed = true;
      }
      if (d.sender === this.snap.partnerUid) newest = Math.max(newest, d.createdAt);
      if (!this.seen.has(d.id)) changed = (await this.open(d)) || changed;
      if (d.createdAt > this.cursor) {
        this.cursor = d.createdAt;
        await this.vault.commit([['cursor', this.cursor]]);
      }
    }
    if (changed) this.rebuild();
    if (newest > this.delivered) {
      this.delivered = newest;
      void this.backend.set(`conversations/main/receipts/${this.uid}`, { delivered: newest }, true).catch(() => undefined);
    }
  }

  private async open(d: MessageDoc): Promise<boolean> {
    const seen: Put = [`seen:${d.id}`, 1];
    const finish = async (puts: Put[]) => {
      await this.vault.commit([...puts, seen]);
      this.seen.add(d.id);
    };
    const mine = d.env?.[peerKey(this.uid, this.device.dev)];
    if ((d.sender === this.uid && d.device === this.device.dev) || !mine) {
      await finish([]);
      return false;
    }
    let peer = this.peers.get(peerKey(d.sender, d.device));
    if (!peer) {
      await this.syncPeers();
      peer = this.peers.get(peerKey(d.sender, d.device));
    }
    if (!peer || peer.trust === 'pending') {
      if (peer) await this.savePeer({ ...peer, heldFrom: Math.min(peer.heldFrom ?? d.createdAt, d.createdAt) });
      return false;
    }
    if (peer.trust === 'blocked') {
      await finish([]);
      return false;
    }
    const puts: Put[] = [];
    let ev: Ev;
    try {
      const p = JSON.parse(fromUtf8(await this.device.decrypt(peer, mine, puts)));
      // The encrypted copy must agree with what the server claims about it.
      if (p.id !== d.id || p.author !== d.sender || !validBody(p.body)) throw Object.assign(new Error('Mismatch'), { code: 'Mismatch' });
      const at = Math.abs(p.at - d.createdAt) < 5 * 60_000 || p.at < d.createdAt ? Number(p.at) : d.createdAt;
      ev = { id: d.id, author: d.sender, at, sat: d.createdAt, body: p.body };
    } catch (e) {
      const code = errorCode(e);
      if (code === 'DuplicatedMessage') {
        await finish([]);
        return false;
      }
      if (code === 'UntrustedIdentity') await this.savePeer({ ...peer, keyChanged: true });
      if (!code && !(e instanceof SyntaxError)) throw e; // A local failure, not a bad message. Try again later.
      ev = { id: d.id, author: d.sender, at: d.createdAt, sat: d.createdAt, body: { type: 'undecryptable' } };
    }
    let cleanup: (() => void) | undefined;
    if (ev.body.type === 'delete') {
      const target = this.events.get(ev.body.target);
      if (target && mayDelete(target, ev.author)) cleanup = this.eraseLocal(target, puts);
    }
    await finish([...puts, [`ev:${ev.id}`, ev]]);
    this.events.set(ev.id, ev);
    cleanup?.();
    return true;
  }

  // ---------- Receipts, typing and presence ----------
  async markRead(upTo: number) {
    if (upTo <= this.snap.myRead) return;
    this.update({ myRead: upTo });
    await this.vault.commit([['myRead', upTo]]);
    if (this.privacy.receipts) await this.backend.set(`conversations/main/receipts/${this.uid}`, { read: upTo }, true).catch(() => undefined);
  }

  private refreshPresence = () => {
    const p = this.lastPresence;
    const age = this.now() - (p?.lastSeen ?? 0);
    const partner = { online: !!p?.online && age < STALE, typing: !!p?.typing && age < 12_000, lastSeen: p?.lastSeen ?? 0 };
    const cur = this.snap.partner;
    if (partner.online !== cur.online || partner.typing !== cur.typing || partner.lastSeen !== cur.lastSeen) this.update({ partner });
  };

  private beat = (typing = false) => {
    if (this.stopped || !this.privacy.presence) return Promise.resolve();
    const online = typeof document === 'undefined' || document.visibilityState === 'visible';
    return this.backend.set(`conversations/main/presence/${this.uid}`, { online, typing, lastSeen: NOW }).catch(() => undefined);
  };
  visibilityChanged = () => void this.beat();

  setTyping(on: boolean) {
    const now = this.now();
    if (on && now - this.typingSent < 5_000) return;
    if (!on && !this.typingSent) return;
    this.typingSent = on ? now : 0;
    void this.beat(on);
  }

  getPrivacy = () => this.privacy;
  async setPrivacy(p: PrivacySettings) {
    this.privacy = p;
    await this.vault.commit([['privacy', p]]);
    if (!p.presence) await this.backend.remove(`conversations/main/presence/${this.uid}`).catch(() => undefined);
    else void this.beat();
  }

  // ---------- Files ----------
  /** Encrypts and uploads, then sends the event `make` returns. Shows as an upload until it finishes. */
  async sendFile(data: Bytes, meta: { name: string; mime: string; duration?: number }, make: (a: Attachment) => Body) {
    const id = crypto.randomUUID();
    const patch = (p: Partial<Upload>) => this.update({ uploads: this.snap.uploads.map((u) => (u.id === id ? { ...u, ...p } : u)) });
    this.update({ uploads: [...this.snap.uploads, { id, name: meta.name, progress: 0 }] });
    const { ciphertext, fileKey } = await encryptFile(data);
    const path = `attachments/${this.uid}/${id}`;
    const run = async () => {
      const controller = new AbortController();
      this.aborts.set(id, { controller, run });
      patch({ error: undefined, progress: 0 });
      try {
        await this.backend.upload(path, ciphertext, { signal: controller.signal, onProgress: (progress) => patch({ progress }) });
        this.dropUpload(id);
        await this.send(make({ path, ...fileKey, size: data.length, ...meta }));
      } catch (e) {
        if (controller.signal.aborted) this.dropUpload(id);
        else patch({ error: e instanceof Error ? e.message : 'Upload failed' });
      }
    };
    await run();
  }
  private dropUpload(id: string) {
    this.aborts.delete(id);
    this.update({ uploads: this.snap.uploads.filter((u) => u.id !== id) });
  }
  cancelUpload(id: string) {
    const failed = this.snap.uploads.find((u) => u.id === id)?.error;
    this.aborts.get(id)?.controller.abort();
    if (failed) this.dropUpload(id);
  }
  retryUpload = (id: string) => this.aborts.get(id)?.run();

  loadFile = async (a: Attachment, onProgress?: (f: number) => void) => decryptFile(await this.backend.download(a.path, { onProgress }), a);

  // ---------- Backup ----------
  exportBackup = (code: string) => sealBackup([...this.events.values()], code);

  private backupPath = () => `backups/${this.uid}/latest`;
  async uploadBackup(code: string) {
    await this.backend.upload(this.backupPath(), utf8(await this.exportBackup(code)));
  }
  restoreUploaded = async (code: string) => this.restoreBackup(fromUtf8(await this.backend.download(this.backupPath())), code);

  async savePushToken(token: string | null) {
    const path = `users/${this.uid}/pushTokens/${this.device.dev}`;
    await (token ? this.backend.set(path, { token, platform: this.opts.platform ?? 'web' }) : this.backend.remove(path));
  }

  async restoreBackup(file: string, code: string): Promise<number> {
    const events = await openBackup(file, code);
    const fresh = events.filter((e) => !this.events.has(e.id));
    await this.exclusive(() => this.vault.commit(fresh.map((e) => [`ev:${e.id}`, e] as Put)));
    fresh.forEach((e) => this.events.set(e.id, e));
    this.rebuild();
    return fresh.length;
  }
}
