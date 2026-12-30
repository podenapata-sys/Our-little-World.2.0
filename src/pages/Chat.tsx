import { ArrowDown, ArrowLeft, MessageCircleHeart, Search, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ChatBubble, EncryptionBadge, MessageComposer, UploadRow } from '@/components/chat';
import { Avatar, ConfirmationDialog, EmptyState, useAction, useToast } from '@/components/ui';
import { MESSAGE_PAGE } from '@/config';
import { useNow, useWorld } from '@/contexts/AppContext';
import { readFile } from '@/media/files';
import type { ChatMessage } from '@/types';
import { dayLabel, dayOf, formatTime } from '@/utils/dates';
import { Lightbox } from './Memories';

export function Chat() {
  const w = useWorld();
  const { world, uid, partnerUid, nameOf, engine, partner, peers } = w;
  const today = dayOf(useNow());
  const act = useAction();
  const toast = useToast();
  const [shown, setShown] = useState(MESSAGE_PAGE);
  const [query, setQuery] = useState<string | null>(null);
  const [mode, setMode] = useState<{ kind: 'reply' | 'edit'; m: ChatMessage } | null>(null);
  const [removing, setRemoving] = useState<ChatMessage | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [atEnd, setAtEnd] = useState(true);
  const [jump, setJump] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const keep = useRef<number | null>(null);
  const all = world.messages;
  const byId = useMemo(() => new Map(all.map((m) => [m.id, m])), [all]);
  const term = query?.trim().toLowerCase() ?? '';
  const found = useMemo(() => (term ? all.filter((m) => `${m.text} ${m.attachment?.name ?? ''}`.toLowerCase().includes(term)) : null), [all, term]);
  const rows = found ? found.slice(-200) : all.slice(-shown);
  const trusted = peers.filter((p) => p.uid === partnerUid && p.trust !== 'blocked');
  const warning = peers.some((p) => p.trust === 'pending' || p.keyChanged);

  const toEnd = useCallback((smooth = false) => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }), []);
  const lastId = all.at(-1)?.id;
  const lastMine = all.at(-1)?.author === uid;
  useLayoutEffect(() => {
    if (atEnd || lastMine) toEnd();
    // Only when a message arrives, not on every scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, toEnd]);
  useLayoutEffect(() => {
    if (keep.current === null || !list.current) return;
    list.current.scrollTop = list.current.scrollHeight - keep.current;
    keep.current = null;
  }, [shown]);

  const older = () => {
    if (found || shown >= all.length || keep.current !== null || !list.current) return;
    keep.current = list.current.scrollHeight - list.current.scrollTop;
    setShown((n) => n + MESSAGE_PAGE);
  };
  const onScroll = () => {
    const l = list.current!;
    setAtEnd(l.scrollHeight - l.scrollTop - l.clientHeight < 80);
    if (l.scrollTop < 120) older();
  };

  const newest = all.reduce((n, m) => (m.author === partnerUid && m.sat ? Math.max(n, m.sat) : n), 0);
  useEffect(() => {
    const read = () => { if (document.visibilityState === 'visible' && atEnd && newest) void engine.markRead(newest); };
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [newest, atEnd, engine]);

  const jumpTo = (id: string) => {
    const i = all.findIndex((m) => m.id === id);
    if (i < 0) return toast('That message is not on this device.');
    setQuery(null);
    setShown((n) => Math.max(n, all.length - i + 5));
    setJump(id);
  };
  useEffect(() => {
    if (!jump) return;
    document.getElementById(`m-${jump}`)?.scrollIntoView({ block: 'center' });
    const t = setTimeout(() => setJump(null), 1800);
    return () => clearTimeout(t);
  }, [jump, shown]);

  const send = (text: string) => {
    const m = mode;
    setMode(null);
    void act(() => engine.send(m?.kind === 'edit' ? { type: 'edit', target: m.m.id, text } : { type: 'text', text, ...(m && { replyTo: m.m.id }) }));
  };
  const sendFiles = (files: File[]) =>
    files.forEach((f) => void act(async () => {
      const { data, ...meta } = await readFile(f);
      await engine.sendFile(data, meta, (attachment) => ({ type: 'text', text: '', attachment }));
    }));

  const status = partner.typing ? 'typing…' : partner.online ? 'Online' : partner.lastSeen ? `Last here ${dayOf(partner.lastSeen) === today ? '' : `${dayLabel(dayOf(partner.lastSeen), today)}, `}${formatTime(partner.lastSeen)}` : '';
  let day = '';
  return (
    <div className="flex h-[calc(100dvh-4rem-env(safe-area-inset-bottom))] flex-col md:h-dvh">
      <header className="flex items-center gap-2 border-b border-line bg-surface px-2 py-2 sm:px-4">
        <Link to="/" className="icon-btn md:hidden" aria-label="Back to Home"><ArrowLeft size={21} /></Link>
        {query === null ? (
          <>
            <Avatar name={nameOf(partnerUid)} file={world.profiles[partnerUid]?.avatar} className="size-11 text-lg" />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl leading-tight">{nameOf(partnerUid)}</h1>
              <p className="truncate text-sm text-muted" aria-live="polite">{status}</p>
            </div>
            {trusted.length > 0 && <EncryptionBadge verified={trusted.every((p) => p.trust === 'verified')} warning={warning} />}
            <button type="button" className="icon-btn" aria-label="Search messages" onClick={() => setQuery('')}><Search size={20} /></button>
          </>
        ) : (
          <>
            <input autoFocus type="search" className="field" aria-label="Search messages" placeholder="Search your messages" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button type="button" className="icon-btn" aria-label="Close search" onClick={() => setQuery(null)}><X size={20} /></button>
          </>
        )}
      </header>

      <div className="relative min-h-0 flex-1">
        <div ref={list} onScroll={onScroll} role="log" aria-label="Messages" tabIndex={0} className="h-full overflow-y-auto px-3 py-4 sm:px-6">
          {!found && shown < all.length && <button type="button" onClick={older} className="mx-auto mb-4 block min-h-11 font-semibold text-strong">Show earlier messages</button>}
          {found && <p className="mb-4 text-center text-sm text-muted">{found.length === 0 ? `Nothing found for "${query!.trim()}".` : `${found.length} ${found.length === 1 ? 'message' : 'messages'} found`}</p>}
          {!rows.length && !found && <EmptyState icon={MessageCircleHeart} title="Your conversation starts here">Only you and {nameOf(partnerUid)} can read what you write.</EmptyState>}
          <div className="space-y-2">
            {rows.map((m) => {
              const d = dayOf(m.at);
              const first = d !== day;
              day = d;
              return (
                <div key={m.id}>
                  {first && <p className="my-4 text-center text-sm font-semibold text-muted">{dayLabel(d, today)}</p>}
                  <ChatBubble
                    m={m} me={uid} mine={m.author === uid} quoted={m.replyTo ? byId.get(m.replyTo) : undefined} authorName={(id) => (id === uid ? 'You' : nameOf(id))}
                    sending={w.sending[m.id]} delivered={w.partnerDelivered} read={w.partnerRead} highlight={jump === m.id}
                    onReply={() => setMode({ kind: 'reply', m })} onEdit={() => setMode({ kind: 'edit', m })} onDelete={() => setRemoving(m)}
                    onReact={(emoji) => void act(() => engine.send({ type: 'react', target: m.id, emoji }))} onRetry={engine.retry} onView={setView} onJump={jumpTo}
                  />
                </div>
              );
            })}
          </div>
          {partner.typing && !found && <p className="mt-3 text-sm text-muted">{nameOf(partnerUid)} is typing…</p>}
        </div>
        {!atEnd && !found && <button type="button" aria-label="Go to latest message" onClick={() => toEnd(true)} className="absolute bottom-4 right-4 grid size-12 place-items-center rounded-full border border-line bg-surface text-strong shadow-md"><ArrowDown size={20} /></button>}
      </div>

      {w.uploads.length > 0 && <div className="space-y-2 px-3 py-2">{w.uploads.map((u) => <UploadRow key={u.id} u={u} onCancel={() => engine.cancelUpload(u.id)} onRetry={() => void engine.retryUpload(u.id)} />)}</div>}
      <MessageComposer
        mode={mode && { ...mode, who: mode.m.author === uid ? 'yourself' : nameOf(mode.m.author) }} onCancelMode={() => setMode(null)} onSend={send} onTyping={(on) => engine.setTyping(on)} onFiles={sendFiles} onError={toast}
        onVoice={(data, mime, duration) => void act(() => engine.sendFile(data, { name: `voice.${mime.endsWith('mp4') ? 'm4a' : 'webm'}`, mime, duration }, (attachment) => ({ type: 'text', text: '', attachment })))}
      />
      <Lightbox url={view} label="Photo" onClose={() => setView(null)} />
      <ConfirmationDialog open={!!removing} title="Delete this message?" body="It disappears for both of you. If it has already been read, they may remember it." action="Delete message" onClose={() => setRemoving(null)} onConfirm={() => void act(() => engine.send({ type: 'delete', target: removing!.id }))} />
    </div>
  );
}
