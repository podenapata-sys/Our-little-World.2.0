import type { Attachment, Body, ChatMessage, Ev, LoveNote, Memory, World } from '@/types';

export const emptyWorld = (): World => ({ messages: [], memories: [], notes: [], moods: [], dates: [], profiles: {} });

const str = (v: unknown, max = 20_000): v is string => typeof v === 'string' && v.length <= max;
const day = (v: unknown) => str(v, 10) && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isFile = (a: unknown): a is Attachment => {
  const f = a as Attachment | null;
  return !!f && [f.path, f.key, f.iv, f.sha256, f.mime, f.name].every((s) => str(s, 500)) && /^attachments\/[\w-]+\/[\w-]+$/.test(f.path);
};

/** Decrypted data still comes from another device, so check its shape before using it. */
export function validBody(b: unknown): b is Body {
  if (!b || typeof b !== 'object') return false;
  const x = b as Record<string, unknown>;
  switch (x.type) {
    case 'text':
      return str(x.text) && (x.replyTo === undefined || str(x.replyTo, 64)) && (x.attachment === undefined || isFile(x.attachment));
    case 'edit':
      return str(x.target, 64) && str(x.text);
    case 'delete':
    case 'noteOpened':
      return str(x.target, 64);
    case 'react':
      return str(x.target, 64) && (x.emoji === null || str(x.emoji, 16));
    case 'memory':
      return isFile(x.attachment) && str(x.caption) && day(x.date) && str(x.album, 100);
    case 'favourite':
      return str(x.target, 64) && typeof x.on === 'boolean';
    case 'note':
      return str(x.title, 200) && str(x.text) && (x.openAt === undefined || Number.isFinite(x.openAt)) && (x.openWhen === undefined || str(x.openWhen, 200));
    case 'mood':
      return str(x.emoji, 16) && str(x.label, 60);
    case 'date':
      return str(x.title, 200) && day(x.date) && str(x.kind, 20) && typeof x.yearly === 'boolean' && Number.isFinite(x.remind);
    case 'profile':
      return str(x.name, 60) && (x.avatar === undefined || isFile(x.avatar));
    default:
      return false;
  }
}

/** Shared things either person may remove. Everything else belongs to its author. */
const SHARED = new Set<Body['type']>(['date']);
export const mayDelete = (target: Ev, by: string) => target.author === by || SHARED.has(target.body.type);

/** Rebuilds everything on screen from the event log. The result does not depend on arrival order. */
export function reduce(events: Iterable<Ev>): World {
  const world = emptyWorld();
  const sorted = [...events].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const byId = new Map(sorted.map((e) => [e.id, e]));
  const removed = new Set<string>();
  for (const e of sorted) {
    if (e.body.type !== 'delete') continue;
    const target = byId.get(e.body.target);
    if (target && (target.body.type === 'gone' || mayDelete(target, e.author))) removed.add(target.id);
  }

  const messages = new Map<string, ChatMessage>();
  const memories = new Map<string, Memory>();
  const notes = new Map<string, LoveNote>();
  for (const { id, author, at, sat, body } of sorted) {
    const gone = removed.has(id);
    if (body.type === 'text' || body.type === 'undecryptable') {
      const text = body.type === 'text' && !gone ? body : null;
      messages.set(id, {
        id, author, at, sat,
        text: text?.text ?? '',
        replyTo: text?.replyTo,
        attachment: text?.attachment,
        edited: false,
        deleted: gone,
        broken: body.type === 'undecryptable',
        reactions: {},
      });
    } else if (gone) continue;
    else if (body.type === 'memory') {
      const { attachment, caption, date, album } = body;
      memories.set(id, { id, author, at, attachment, caption, date, album, favourite: false });
    } else if (body.type === 'note') {
      const { title, text, openAt, openWhen } = body;
      notes.set(id, { id, author, at, title, text, openAt, openWhen, favourite: false });
    } else if (body.type === 'mood') world.moods.push({ id, author, at, emoji: body.emoji, label: body.label });
    else if (body.type === 'date') {
      const { title, date, kind, yearly, remind } = body;
      world.dates.push({ id, author, title, date, kind, yearly, remind });
    } else if (body.type === 'profile') world.profiles[author] = { name: body.name, avatar: body.avatar };
  }

  for (const { author, at, body } of sorted) {
    if (body.type === 'edit') {
      const m = messages.get(body.target);
      if (m && m.author === author && !m.deleted) Object.assign(m, { text: body.text, edited: true });
    } else if (body.type === 'react') {
      const m = messages.get(body.target);
      if (!m || m.deleted) continue;
      if (body.emoji) m.reactions[author] = body.emoji;
      else delete m.reactions[author];
    } else if (body.type === 'favourite') {
      const item = memories.get(body.target) ?? notes.get(body.target);
      if (item) item.favourite = body.on;
    } else if (body.type === 'noteOpened') {
      const n = notes.get(body.target);
      if (n && n.author !== author) n.openedAt ??= at;
    }
  }
  world.messages = [...messages.values()];
  world.memories = [...memories.values()].sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1));
  world.notes = [...notes.values()].reverse();
  world.moods.reverse();
  return world;
}
