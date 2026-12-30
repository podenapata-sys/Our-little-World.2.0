import { AlertCircle, Check, CheckCheck, Clock, CornerUpLeft, Download, FileText, FileVideo, ImageIcon, Mic, Pencil, Play, Plus, RotateCw, SendHorizontal, ShieldAlert, ShieldCheck, Smile, SmilePlus, Square, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { useFile } from '@/contexts/AppContext';
import { DOC_ACCEPT, formatDuration, formatSize, MEDIA_ACCEPT } from '@/media/files';
import type { SendState, Upload } from '@/messaging/engine';
import type { Attachment, ChatMessage } from '@/types';
import type { Bytes } from '@/utils/bytes';
import { formatTime } from '@/utils/dates';

const EMOJI = '❤️ 🥰 😍 😘 😊 😂 🤣 😅 😉 😌 😇 🤗 🥺 😢 😭 😴 🥱 😮 😳 🙈 😏 🤔 🙄 😤 😠 🤒 🤩 🥳 💕 💖 💞 💌 💋 💍 🌹 🌸 🌷 🌻 🌙 ⭐ ✨ 🔥 🌈 ☔ ☕ 🍰 🍫 🍕 🍜 🎂 🎁 🎉 🎶 👍 👏 🙏 🤝 ✌️ 👀 💪'.split(' ');
export const REACTIONS = ['❤️', '🥰', '😂', '😮', '😢', '👍'];

export function EmojiPicker({ onPick }: { onPick: (e: string) => void }) {
  return (
    <div role="group" aria-label="Emoji" className="grid max-h-52 grid-cols-8 gap-1 overflow-y-auto sm:grid-cols-10">
      {EMOJI.map((e) => (
        <button key={e} type="button" aria-label={e} onClick={() => onPick(e)} className="grid aspect-square min-h-10 place-items-center rounded-xl text-2xl hover:bg-blush">{e}</button>
      ))}
    </div>
  );
}

/** Says only what is known: whether the partner's devices have been checked in person. */
export function EncryptionBadge({ verified, warning }: { verified: boolean; warning: boolean }) {
  const Icon = verified && !warning ? ShieldCheck : ShieldAlert;
  return (
    <Link to="/profile/devices" className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${warning ? 'bg-strong text-on-strong' : verified ? 'text-muted hover:bg-blush' : 'bg-blush text-strong'}`}>
      <Icon aria-hidden size={17} />
      {warning ? 'Check devices' : verified ? 'Verified' : 'Not verified'}
    </Link>
  );
}

function FileView({ a, onView }: { a: Attachment; onView: (url: string) => void }) {
  const kind = a.mime.split('/')[0];
  const { url, error, loading, load } = useFile(a, kind === 'image');
  if (error) {
    return <button type="button" className="flex min-h-11 items-center gap-2 underline" onClick={load}><RotateCw size={16} aria-hidden /> Could not open {a.name}. Try again</button>;
  }
  if (kind === 'image') {
    return url ? (
      <button type="button" onClick={() => onView(url)} aria-label={`Open photo ${a.name}`} className="block"><img src={url} alt={a.name} className="max-h-80 rounded-2xl object-cover" /></button>
    ) : (
      <div role="status" aria-label="Decrypting photo" className="h-48 w-60 max-w-full animate-pulse rounded-2xl bg-lilac" />
    );
  }
  if (url && kind === 'video') return <video src={url} controls playsInline className="max-h-80 max-w-full rounded-2xl" />;
  if (url && kind === 'audio') return <audio src={url} controls autoPlay className="w-64 max-w-full" />;
  const Icon = kind === 'audio' ? Play : kind === 'video' ? FileVideo : FileText;
  const detail = kind === 'audio' && a.duration ? formatDuration(a.duration) : formatSize(a.size);
  const label = kind === 'audio' && a.duration ? 'Voice message' : a.name;
  const body = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-strong">{url ? <Download size={18} aria-hidden /> : <Icon size={18} aria-hidden />}</span>
      <span className="min-w-0"><span className="block truncate font-medium">{label}</span><span className="text-sm opacity-80">{loading ? 'Decrypting…' : url ? 'Save file' : detail}</span></span>
    </>
  );
  const cls = 'flex min-h-14 w-60 max-w-full items-center gap-3 text-left';
  return url ? <a href={url} download={a.name} className={cls}>{body}</a> : <button type="button" className={cls} onClick={load} disabled={loading}>{body}</button>;
}

function Ticks({ m, sending, delivered, read }: { m: ChatMessage; sending?: SendState; delivered: number; read: number }) {
  if (sending === 'failed') return <span className="inline-flex items-center gap-1"><AlertCircle size={13} aria-hidden /> Not sent yet</span>;
  if (sending === 'waiting') return <span className="inline-flex items-center gap-1"><Clock size={13} aria-hidden /> Waiting for their device</span>;
  if (sending || !m.sat) return <Clock size={13} aria-label="Sending" />;
  if (m.sat <= read) return <CheckCheck size={15} aria-label="Read" className="text-strong" />;
  if (m.sat <= delivered) return <CheckCheck size={15} aria-label="Delivered" />;
  return <Check size={15} aria-label="Sent" />;
}

export interface BubbleProps {
  m: ChatMessage;
  mine: boolean;
  quoted?: ChatMessage;
  authorName: (uid: string) => string;
  sending?: SendState;
  delivered: number;
  read: number;
  highlight?: boolean;
  onReply: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onReact: (emoji: string | null) => void;
  onRetry: () => void;
  onView: (url: string) => void;
  onJump: (id: string) => void;
  me: string;
}

export function ChatBubble(p: BubbleProps) {
  const { m, mine } = p;
  const [open, setOpen] = useState(false);
  const reactions = Object.values(m.reactions);
  if (m.deleted || m.broken) {
    return (
      <div id={`m-${m.id}`} className={`flex ${mine ? 'justify-end' : ''}`}>
        <p className="max-w-[80%] rounded-2xl border border-dashed border-line px-4 py-2 text-sm text-muted">
          {m.deleted ? 'Message deleted' : 'This message could not be decrypted. Ask them to send it again.'}
        </p>
      </div>
    );
  }
  const act = (fn: () => void) => () => { setOpen(false); fn(); };
  return (
    <div id={`m-${m.id}`} className={`group flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
      <div className={`flex max-w-[85%] items-center gap-1 sm:max-w-[70%] ${mine ? 'flex-row-reverse' : ''}`}>
        <div className={`min-w-0 rounded-3xl px-4 py-2.5 transition-shadow ${mine ? 'rounded-br-lg bg-blush' : 'rounded-bl-lg border border-line bg-surface'} ${p.highlight ? 'ring-2 ring-primary' : ''}`}>
          {m.replyTo && (
            <button type="button" onClick={() => p.onJump(m.replyTo!)} className="mb-1.5 block max-w-full truncate rounded-xl bg-lilac-soft px-3 py-1.5 text-left text-sm">
              <span className="font-semibold">{p.quoted ? p.authorName(p.quoted.author) : 'Earlier message'}</span>{' '}
              <span className="text-muted">{p.quoted ? preview(p.quoted) : ''}</span>
            </button>
          )}
          {m.attachment && <div className={m.text ? 'mb-2' : ''}><FileView a={m.attachment} onView={p.onView} /></div>}
          {m.text && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</p>}
        </div>
        <button type="button" aria-label="Message options" aria-expanded={open} onClick={() => setOpen(!open)} className="icon-btn opacity-60 focus-visible:opacity-100 group-hover:opacity-100"><SmilePlus size={18} /></button>
      </div>
      {open && (
        <div className="panel mt-1 max-w-full p-2">
          <div className="flex">
            {REACTIONS.map((e) => {
              const on = m.reactions[p.me] === e;
              return <button key={e} type="button" aria-label={`React ${e}`} aria-pressed={on} onClick={act(() => p.onReact(on ? null : e))} className="grid size-11 place-items-center rounded-full text-xl hover:bg-blush aria-pressed:bg-blush">{e}</button>;
            })}
          </div>
          <div className="flex border-t border-line pt-1 text-sm font-semibold">
            <button type="button" onClick={act(p.onReply)} className="flex min-h-11 items-center gap-1.5 rounded-full px-3 hover:bg-blush"><CornerUpLeft size={16} aria-hidden /> Reply</button>
            {mine && m.text && <button type="button" onClick={act(p.onEdit)} className="flex min-h-11 items-center gap-1.5 rounded-full px-3 hover:bg-blush"><Pencil size={16} aria-hidden /> Edit</button>}
            {mine && <button type="button" onClick={act(p.onDelete)} className="flex min-h-11 items-center gap-1.5 rounded-full px-3 hover:bg-blush"><Trash2 size={16} aria-hidden /> Delete</button>}
          </div>
        </div>
      )}
      <div className="mt-1 flex items-center gap-1.5 px-2 text-xs text-muted">
        {reactions.length > 0 && <span className="text-base" aria-label={`Reactions: ${reactions.join(' ')}`}>{reactions.join('')}</span>}
        <time dateTime={new Date(m.at).toISOString()}>{formatTime(m.at)}</time>
        {m.edited && <span>edited</span>}
        {mine && <Ticks m={m} sending={p.sending} delivered={p.delivered} read={p.read} />}
        {p.sending === 'failed' && <button type="button" onClick={p.onRetry} className="min-h-8 px-1 font-semibold text-strong underline">Try now</button>}
      </div>
    </div>
  );
}

export function preview(m: ChatMessage): string {
  if (m.deleted) return 'Message deleted';
  if (m.broken) return 'Message could not be decrypted';
  if (m.text) return m.text;
  const kind = m.attachment?.mime.split('/')[0];
  return kind === 'image' ? 'Photo' : kind === 'video' ? 'Video' : kind === 'audio' ? 'Voice message' : (m.attachment?.name ?? '');
}

export function AttachmentPicker({ onFiles }: { onFiles: (f: File[]) => void }) {
  const [open, setOpen] = useState(false);
  const pick = (accept: string) => {
    setOpen(false);
    const i = Object.assign(document.createElement('input'), { type: 'file', accept, multiple: true });
    i.onchange = () => i.files && onFiles([...i.files]);
    i.click();
  };
  return (
    <div className="relative">
      <button type="button" className="icon-btn" aria-label="Attach a file" aria-expanded={open} onClick={() => setOpen(!open)}><Plus size={22} /></button>
      {open && (
        <div className="panel absolute bottom-13 left-0 z-10 w-52 p-2 shadow-lg">
          <button type="button" onClick={() => pick(MEDIA_ACCEPT)} className="flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 font-medium hover:bg-blush"><ImageIcon size={18} aria-hidden /> Photo or video</button>
          <button type="button" onClick={() => pick(DOC_ACCEPT)} className="flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 font-medium hover:bg-blush"><FileText size={18} aria-hidden /> Document or audio</button>
        </div>
      )}
    </div>
  );
}

export function VoiceRecorder({ onDone, onError }: { onDone: (data: Bytes, mime: string, seconds: number) => void; onError: (m: string) => void }) {
  const [seconds, setSeconds] = useState<number | null>(null);
  const rec = useRef<{ r: MediaRecorder; keep: boolean; t: ReturnType<typeof setInterval> } | null>(null);
  const finish = (keep: boolean) => {
    if (!rec.current) return;
    rec.current.keep = keep;
    rec.current.r.stop();
  };
  useEffect(() => () => { if (rec.current) { rec.current.keep = false; rec.current.r.stop(); } }, []);
  const start = async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return onError('Allow microphone access to record a voice message.');
    }
    const mime = MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : 'audio/webm';
    const r = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32_000 });
    const parts: Blob[] = [];
    const began = Date.now();
    r.ondataavailable = (e) => parts.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const { keep, t } = rec.current!;
      clearInterval(t);
      rec.current = null;
      setSeconds(null);
      const length = (Date.now() - began) / 1000;
      if (keep && length >= 0.5) onDone(new Uint8Array(await new Blob(parts).arrayBuffer()), mime, Math.round(length) || 1);
    };
    r.start();
    setSeconds(0);
    rec.current = {
      r, keep: false,
      t: setInterval(() => {
        const s = (Date.now() - began) / 1000;
        setSeconds(s);
        if (s > 600) finish(true);
      }, 250),
    };
  };
  if (seconds === null) return <button type="button" className="icon-btn" aria-label="Record a voice message" onClick={start}><Mic size={21} /></button>;
  return (
    <div role="group" aria-label="Recording" className="flex items-center gap-1 rounded-full bg-blush pl-4">
      <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-primary" />
      <span className="w-12 text-center font-semibold tabular-nums">{formatDuration(seconds)}</span>
      <button type="button" className="icon-btn" aria-label="Discard recording" onClick={() => finish(false)}><Trash2 size={19} /></button>
      <button type="button" className="icon-btn text-strong" aria-label="Send recording" onClick={() => finish(true)}><Square size={17} className="fill-current" /></button>
    </div>
  );
}

export function UploadRow({ u, onCancel, onRetry }: { u: Upload; onCancel: () => void; onRetry: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-lilac-soft px-4 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{u.name}</p>
        {u.error ? <p className="text-strong">Upload stopped. {u.error}</p> : <progress aria-label={`Uploading ${u.name}`} value={u.progress} max={1} className="h-1.5 w-full accent-[var(--primary)]" />}
      </div>
      {u.error && <button type="button" className="icon-btn" aria-label="Try upload again" onClick={onRetry}><RotateCw size={18} /></button>}
      <button type="button" className="icon-btn" aria-label="Cancel upload" onClick={onCancel}><X size={18} /></button>
    </div>
  );
}

export function MessageComposer(p: {
  mode: { kind: 'reply' | 'edit'; m: ChatMessage; who: string } | null;
  onCancelMode: () => void;
  onSend: (text: string) => void;
  onTyping: (on: boolean) => void;
  onFiles: (f: File[]) => void;
  onVoice: (data: Bytes, mime: string, seconds: number) => void;
  onError: (m: string) => void;
}) {
  const [text, setText] = useState('');
  const [emoji, setEmoji] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const editing = p.mode?.kind === 'edit' ? p.mode.m : null;
  const modeKey = p.mode && `${p.mode.kind}:${p.mode.m.id}`;
  useEffect(() => {
    if (editing) setText(editing.text);
    if (modeKey) box.current?.focus({ preventScroll: true });
    // Only when editing starts. A redraw must not overwrite what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeKey]);
  useEffect(() => {
    const b = box.current;
    if (!b) return;
    b.style.height = 'auto';
    b.style.height = `${Math.min(b.scrollHeight, 160)}px`;
  }, [text]);
  const submit = () => {
    if (!text.trim()) return;
    p.onSend(text.trim());
    p.onTyping(false);
    setText('');
    setEmoji(false);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && p.mode) { p.onCancelMode(); setText(''); }
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (e.key === 'Enter' && !e.shiftKey && !touch && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  };
  return (
    <div className="border-t border-line bg-surface px-2 py-2 sm:px-4">
      {p.mode && (
        <div className="mb-2 flex items-center gap-2 rounded-2xl bg-lilac-soft py-1 pl-4 text-sm">
          <p className="min-w-0 flex-1 truncate"><span className="font-semibold">{p.mode.kind === 'edit' ? 'Editing' : `Replying to ${p.mode.who}`}</span> <span className="text-muted">{preview(p.mode.m)}</span></p>
          <button type="button" className="icon-btn" aria-label="Cancel" onClick={() => { p.onCancelMode(); if (editing) setText(''); }}><X size={18} /></button>
        </div>
      )}
      {emoji && <div className="mb-2"><EmojiPicker onPick={(e) => { setText((t) => t + e); box.current?.focus(); }} /></div>}
      <form className="flex items-end gap-1" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <AttachmentPicker onFiles={p.onFiles} />
        <button type="button" className="icon-btn" aria-label="Emoji" aria-expanded={emoji} onClick={() => setEmoji(!emoji)}><Smile size={22} /></button>
        <textarea ref={box} rows={1} aria-label="Message" placeholder="Write something sweet" maxLength={10000} value={text} onKeyDown={key} onChange={(e) => { setText(e.target.value); p.onTyping(!!e.target.value); }} className="field min-w-0 flex-1 resize-none" />
        {text.trim() ? (
          <button className="grid size-12 shrink-0 place-items-center rounded-full bg-strong text-on-strong" aria-label={editing ? 'Save edit' : 'Send'}><SendHorizontal size={20} /></button>
        ) : (
          <VoiceRecorder onDone={p.onVoice} onError={p.onError} />
        )}
      </form>
    </div>
  );
}
