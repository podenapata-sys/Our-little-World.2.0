import * as S from '@getmaapp/signal-wasm';
import type { Envelope, Peer, PublicBundle } from '@/types';
import { fromB64, toB64 } from '@/utils/bytes';
import type { Put, Vault } from './vault';

/** Loads the WebAssembly module. Tests pass the bytes; the app passes a URL. */
export const loadSignal = (module: S.InitInput) => S.default({ module_or_path: module });

const PREKEY_BATCH = 50;
const ROTATE_AFTER = 7 * 86_400_000;
const KEEP_GENERATIONS = 4;

interface Identity {
  pair: string;
  registrationId: number;
  dev: number;
  nextPreKey: number;
  signed: { id: number; at: number; pub: string; sig: string };
  kyber: { id: number; at: number; pub: string; sig: string };
}

export interface PublicPreKey {
  id: number;
  pub: string;
}

export const peerKey = (uid: string, dev: number) => `${uid}_${dev}`;
export const errorCode = (e: unknown) => (e as { code?: unknown } | null)?.code as string | undefined;

/**
 * This device's side of the Signal Protocol. All algorithms belong to libsignal; this class only
 * manages keys on disk.
 *
 * Methods that change state add to `puts`. The caller must commit them before any resulting
 * ciphertext leaves the device, otherwise a crash could reuse a message key.
 */
export class SignalDevice {
  private sessions = new S.WasmInMemSessionStore();
  private preKeys = new S.WasmInMemPreKeyStore();
  private signedPreKeys = new S.WasmInMemSignedPreKeyStore();
  private kyberPreKeys = new S.WasmInMemKyberPreKeyStore();
  private identityStore: S.WasmInMemIdentityKeyStore;

  private constructor(
    readonly uid: string,
    private me: Identity,
  ) {
    this.identityStore = new S.WasmInMemIdentityKeyStore(this.pair(), me.registrationId);
  }

  get dev() {
    return this.me.dev;
  }

  private pair = () => S.WasmIdentityKeyPair.deserialize(fromB64(this.me.pair));
  private self = () => new S.WasmProtocolAddress(this.uid, this.me.dev);

  static async create(uid: string, dev: number, puts: Put[], now = Date.now()): Promise<SignalDevice> {
    const priv = S.WasmPrivateKey.generate();
    const pub = priv.getPublicKey();
    const pair = new S.WasmIdentityKeyPair(pub, priv);
    const blank = { id: 0, at: 0, pub: '', sig: '' };
    const d = new SignalDevice(uid, {
      pair: toB64(pair.serialize()),
      registrationId: S.generateRegistrationId(),
      dev,
      nextPreKey: 1,
      signed: blank,
      kyber: blank,
    });
    await d.rotate(puts, now);
    return d;
  }

  static async load(uid: string, vault: Vault, peers: Peer[]): Promise<SignalDevice | null> {
    const me = await vault.get<Identity>('identity');
    if (!me) return null;
    const d = new SignalDevice(uid, me);
    for (const [id, rec] of await vault.entries<string>('pk:')) await d.preKeys.import_pre_key(Number(id), fromB64(rec));
    for (const [id, rec] of await vault.entries<string>('spk:')) await d.signedPreKeys.import_signed_pre_key(Number(id), fromB64(rec));
    for (const [id, rec] of await vault.entries<string>('kpk:')) await d.kyberPreKeys.import_kyber_pre_key(Number(id), fromB64(rec));
    const usage = await vault.get<string>('kyberUsage');
    if (usage) d.kyberPreKeys.import_kyber_usage(fromB64(usage));
    // The library forgets which identities it trusts, so pin them all before anything else runs.
    for (const p of peers) await d.pin(p);
    for (const [key, rec] of await vault.entries<string>('session:')) {
      const i = key.lastIndexOf('_');
      await d.sessions.import_session(new S.WasmProtocolAddress(key.slice(0, i), Number(key.slice(i + 1))), fromB64(rec));
    }
    return d;
  }

  private processBundle(uid: string, dev: number, b: PublicBundle, sessions: S.WasmInMemSessionStore, otk?: PublicPreKey | null) {
    return S.processPreKeyBundle(
      new S.WasmProtocolAddress(uid, dev),
      this.self(),
      b.registrationId,
      S.WasmPublicKey.deserialize(fromB64(b.identityKey)),
      b.signedPreKey.id,
      S.WasmPublicKey.deserialize(fromB64(b.signedPreKey.pub)),
      fromB64(b.signedPreKey.sig),
      otk?.id,
      otk ? fromB64(otk.pub) : undefined,
      b.kyberPreKey.id,
      fromB64(b.kyberPreKey.pub),
      fromB64(b.kyberPreKey.sig),
      sessions,
      this.identityStore,
    );
  }

  /** Makes the library remember this identity key. A throwaway session store keeps real sessions untouched. */
  async pin(p: Pick<Peer, 'uid' | 'dev' | 'bundle'>) {
    await this.processBundle(p.uid, p.dev, p.bundle, new S.WasmInMemSessionStore());
  }

  async hasSession(p: Pick<Peer, 'uid' | 'dev'>) {
    return this.sessions.has_session(new S.WasmProtocolAddress(p.uid, p.dev));
  }

  /** Starts a session. Throws `UntrustedIdentity` if the key differs from the pinned one. */
  async startSession(p: Pick<Peer, 'uid' | 'dev'>, bundle: PublicBundle, otk: PublicPreKey | null, puts: Put[]) {
    await this.processBundle(p.uid, p.dev, bundle, this.sessions, otk);
    await this.saveSession(p, puts);
  }

  private async saveSession(p: Pick<Peer, 'uid' | 'dev'>, puts: Put[]) {
    const rec = await this.sessions.export_session(new S.WasmProtocolAddress(p.uid, p.dev));
    puts.push([`session:${peerKey(p.uid, p.dev)}`, rec && toB64(rec)]);
  }

  async endSession(p: Pick<Peer, 'uid' | 'dev'>, puts: Put[]) {
    await this.sessions.delete_session(new S.WasmProtocolAddress(p.uid, p.dev));
    puts.push([`session:${peerKey(p.uid, p.dev)}`, undefined]);
  }

  async encrypt(p: Pick<Peer, 'uid' | 'dev'>, plaintext: Uint8Array, puts: Put[]): Promise<Envelope> {
    const c = await S.encryptMessage(plaintext, new S.WasmProtocolAddress(p.uid, p.dev), this.self(), this.sessions, this.identityStore);
    await this.saveSession(p, puts);
    return { t: c.message_type, b: toB64(c.body) };
  }

  async decrypt(p: Pick<Peer, 'uid' | 'dev'>, env: Envelope, puts: Put[]): Promise<Uint8Array> {
    const r = await S.decryptMessage(
      fromB64(env.b),
      env.t,
      new S.WasmProtocolAddress(p.uid, p.dev),
      this.self(),
      this.sessions,
      this.identityStore,
      this.preKeys,
      this.signedPreKeys,
      this.kyberPreKeys,
    );
    await this.saveSession(p, puts);
    if (r.oneTimePreKeyId !== undefined) puts.push([`pk:${r.oneTimePreKeyId}`, undefined]);
    if (r.kyberPreKeyId !== undefined) puts.push(['kyberUsage', toB64(this.kyberPreKeys.export_kyber_usage())]);
    return r.plaintext;
  }

  needsRotation = (now = Date.now()) => now - this.me.signed.at > ROTATE_AFTER;

  /** New signed and post-quantum prekeys. A few old generations stay usable for messages in flight. */
  async rotate(puts: Put[], now = Date.now()) {
    const id = this.me.signed.id + 1;
    const s = await S.generateSignedPreKey(id, this.pair(), this.signedPreKeys);
    const k = await S.generateKyberPreKey(id, this.pair(), this.kyberPreKeys);
    puts.push([`spk:${id}`, toB64(s.record)], [`kpk:${id}`, toB64(k.record)]);
    if (id > KEEP_GENERATIONS) {
      puts.push([`spk:${id - KEEP_GENERATIONS}`, undefined], [`kpk:${id - KEEP_GENERATIONS}`, undefined]);
      this.kyberPreKeys.remove_kyber_pre_key(id - KEEP_GENERATIONS);
    }
    this.me = {
      ...this.me,
      signed: { id, at: now, pub: toB64(s.public_key), sig: toB64(s.signature) },
      kyber: { id, at: now, pub: toB64(k.public_key), sig: toB64(k.signature) },
    };
    puts.push(['identity', this.me]);
  }

  async newPreKeys(puts: Put[]): Promise<PublicPreKey[]> {
    const keys = await S.generatePreKeys(this.me.nextPreKey, PREKEY_BATCH, this.preKeys);
    const out = keys.map((k) => {
      puts.push([`pk:${k.id}`, toB64(k.record)]);
      return { id: k.id, pub: toB64(k.public_key) };
    });
    this.me = { ...this.me, nextPreKey: this.me.nextPreKey + PREKEY_BATCH };
    puts.push(['identity', this.me]);
    return out;
  }

  publicBundle(): PublicBundle {
    const { signed, kyber } = this.me;
    return {
      registrationId: this.me.registrationId,
      identityKey: toB64(this.pair().public_key.serialize()),
      signedPreKey: { id: signed.id, pub: signed.pub, sig: signed.sig },
      kyberPreKey: { id: kyber.id, pub: kyber.pub, sig: kyber.sig },
    };
  }

  safetyNumber(p: Peer): { digits: string; qr: string } {
    const n = S.generateSafetyNumber(
      peerKey(this.uid, this.dev),
      this.pair().public_key,
      peerKey(p.uid, p.dev),
      S.WasmPublicKey.deserialize(fromB64(p.bundle.identityKey)),
    );
    return { digits: n.displayable, qr: toB64(n.scannable) };
  }

  /** Checks a QR code scanned from the other device. */
  verifyScan(p: Peer, qr: string): boolean {
    try {
      return S.verifyScannableFingerprint(
        fromB64(qr),
        peerKey(this.uid, this.dev),
        this.pair().public_key,
        peerKey(p.uid, p.dev),
        S.WasmPublicKey.deserialize(fromB64(p.bundle.identityKey)),
      );
    } catch {
      return false;
    }
  }
}
