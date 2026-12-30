import { equalBytes, fromB64, randomBytes, toB64, type Bytes } from '@/utils/bytes';

export interface FileKey {
  key: string;
  iv: string;
  sha256: string;
}

const digest = async (b: BufferSource) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));

/** Encrypts with a fresh random key. The key must only be shared inside an encrypted event. */
export async function encryptFile(data: Bytes): Promise<{ ciphertext: Bytes; fileKey: FileKey }> {
  const raw = randomBytes(32);
  const iv = randomBytes(12);
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  return { ciphertext, fileKey: { key: toB64(raw), iv: toB64(iv), sha256: toB64(await digest(ciphertext)) } };
}

export async function decryptFile(ciphertext: Bytes, f: FileKey): Promise<Bytes> {
  if (!equalBytes(await digest(ciphertext), fromB64(f.sha256))) throw new Error('This file was changed or damaged.');
  const key = await crypto.subtle.importKey('raw', fromB64(f.key), 'AES-GCM', false, ['decrypt']);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(f.iv) }, key, ciphertext));
}
