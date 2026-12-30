/** An encrypted file in Storage. The key only ever travels inside an encrypted event. */
export interface Attachment {
  path: string;
  key: string;
  iv: string;
  sha256: string;
  size: number;
  mime: string;
  name: string;
  duration?: number;
}

export type DateKind = 'anniversary' | 'birthday' | 'meeting' | 'custom';

export type Body =
  | { type: 'text'; text: string; replyTo?: string; attachment?: Attachment }
  | { type: 'edit'; target: string; text: string }
  | { type: 'delete'; target: string }
  | { type: 'react'; target: string; emoji: string | null }
  | { type: 'memory'; attachment: Attachment; caption: string; date: string; album: string }
  | { type: 'favourite'; target: string; on: boolean }
  | { type: 'note'; title: string; text: string; openAt?: number; openWhen?: string }
  | { type: 'noteOpened'; target: string }
  | { type: 'mood'; emoji: string; label: string }
  | { type: 'date'; title: string; date: string; kind: DateKind; yearly: boolean; remind: number }
  | { type: 'profile'; name: string; avatar?: Attachment }
  | { type: 'gone' }
  | { type: 'undecryptable' };

export interface Ev {
  id: string;
  author: string;
  /** When it was written (ms). */
  at: number;
  /** Server time once the server has accepted it. */
  sat?: number;
  body: Body;
}

export interface ChatMessage {
  id: string;
  author: string;
  at: number;
  sat?: number;
  text: string;
  edited: boolean;
  deleted: boolean;
  broken: boolean;
  replyTo?: string;
  attachment?: Attachment;
  reactions: Record<string, string>;
}

export interface Memory {
  id: string;
  author: string;
  at: number;
  attachment: Attachment;
  caption: string;
  date: string;
  album: string;
  favourite: boolean;
}

export interface LoveNote {
  id: string;
  author: string;
  at: number;
  title: string;
  text: string;
  openAt?: number;
  openWhen?: string;
  openedAt?: number;
  favourite: boolean;
}

export interface Mood {
  id: string;
  author: string;
  at: number;
  emoji: string;
  label: string;
}

export interface SpecialDate {
  id: string;
  author: string;
  title: string;
  date: string;
  kind: DateKind;
  yearly: boolean;
  remind: number;
}

export interface Profile {
  name: string;
  avatar?: Attachment;
}

export interface World {
  messages: ChatMessage[];
  memories: Memory[];
  notes: LoveNote[];
  moods: Mood[];
  dates: SpecialDate[];
  profiles: Record<string, Profile>;
}

export type Trust = 'tofu' | 'verified' | 'pending' | 'blocked';

export interface PublicBundle {
  registrationId: number;
  identityKey: string;
  signedPreKey: { id: number; pub: string; sig: string };
  kyberPreKey: { id: number; pub: string; sig: string };
}

export interface Peer {
  uid: string;
  dev: number;
  name: string;
  bundle: PublicBundle;
  trust: Trust;
  /** The server offered a different identity key than the one we pinned. */
  keyChanged?: boolean;
  /** Earliest message held back while this device waited for approval. */
  heldFrom?: number;
}

export interface Envelope {
  t: number;
  b: string;
}

export interface MessageDoc {
  id: string;
  sender: string;
  device: number;
  createdAt: number;
  notify: boolean;
  env: Record<string, Envelope>;
}

export interface DeviceDoc {
  id: string;
  name: string;
  platform: string;
  createdAt: number;
  revokedAt: number | null;
}
