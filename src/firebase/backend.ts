import type { MessageDoc } from '@/types';
import type { Bytes } from '@/utils/bytes';
import type { PublicPreKey } from '@/crypto/signal';

export type Unsub = () => void;
export type Doc = Record<string, unknown>;
export interface User {
  uid: string;
  email: string;
}

/** A top-level field set to NOW is replaced by the server's clock. */
export const NOW = '__server_time__';

export interface Transfer {
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Everything the app needs from the server. Times are returned as milliseconds. */
export interface Backend {
  onAuth(cb: (user: User | null) => void): Unsub;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  resetPassword(email: string): Promise<void>;

  get(path: string): Promise<Doc | null>;
  set(path: string, data: Doc, merge?: boolean): Promise<void>;
  remove(path: string): Promise<void>;
  list(path: string): Promise<(Doc & { id: string })[]>;
  watch(path: string, cb: (doc: Doc | null) => void, onError?: (e: Error) => void): Unsub;
  watchList(path: string, cb: (docs: (Doc & { id: string })[]) => void, onError?: (e: Error) => void): Unsub;

  /** Oldest first, starting at `from` inclusive. */
  fetchMessages(from: number, limit: number): Promise<MessageDoc[]>;
  watchMessages(from: number, cb: (docs: MessageDoc[]) => void, onError?: (e: Error) => void): Unsub;
  /** Atomically takes one unused prekey, or null if none are left. */
  claimPreKey(uid: string, dev: number): Promise<PublicPreKey | null>;

  upload(path: string, data: Bytes, t?: Transfer): Promise<void>;
  download(path: string, t?: Transfer): Promise<Bytes>;
  removeFile(path: string): Promise<void>;
}

export const MESSAGES = 'conversations/main/messages';
