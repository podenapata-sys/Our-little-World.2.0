import type { Ev } from '@/types';
import { fromB64, fromUtf8, randomBytes, toB64, utf8 } from '@/utils/bytes';

const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789'; // 32 symbols, no I, L, O or U
const ITERATIONS = 600_000;

/** 24 symbols of 5 bits: 120 bits of randomness, so guessing is not practical. */
export function newRecoveryCode(): string {
  const s = Array.from(randomBytes(24), (b) => ALPHABET[b & 31]).join('');
  return s.match(/.{4}/g)!.join('-');
}

const normalise = (code: string) =>
  code.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^A-Z0-9]/g, '');

async function deriveKey(code: string, salt: Uint8Array<ArrayBuffer>, iterations: number, use: KeyUsage) {
  const base = await crypto.subtle.importKey('raw', utf8(normalise(code)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
}

/** Contains history only, never identity or session keys. */
export async function sealBackup(events: Ev[], code: string): Promise<string> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveKey(code, salt, ITERATIONS, 'encrypt');
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8(JSON.stringify(events)));
  return JSON.stringify({ app: 'our-little-world', v: 1, iterations: ITERATIONS, salt: toB64(salt), iv: toB64(iv), ct: toB64(new Uint8Array(ct)) });
}

export async function openBackup(file: string, code: string): Promise<Ev[]> {
  let b: { app: string; v: number; iterations: number; salt: string; iv: string; ct: string };
  try {
    b = JSON.parse(file);
  } catch {
    throw new Error('This is not an Our Little World backup.');
  }
  if (b.app !== 'our-little-world' || b.v !== 1 || !(b.iterations <= 5_000_000)) throw new Error('This is not an Our Little World backup.');
  const key = await deriveKey(code, fromB64(b.salt), b.iterations, 'decrypt');
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(b.iv) }, key, fromB64(b.ct));
    return JSON.parse(fromUtf8(new Uint8Array(pt)));
  } catch {
    throw new Error('That recovery code does not open this backup.');
  }
}
