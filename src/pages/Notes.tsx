import { motion } from 'framer-motion';
import { Heart, Lock, Mail, MailOpen, PenLine, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AppHeader, ConfirmationDialog, Dialog, EmptyState, useAction } from '@/components/ui';
import { useNow, useWorld } from '@/contexts/AppContext';
import type { LoveNote } from '@/types';
import { dayLabel, dayOf, formatDay, formatTime } from '@/utils/dates';

const OPEN_WHEN = ['you miss me', 'you had a hard day', 'you cannot sleep', 'we have argued', 'you need to smile'];
const heading = (n: LoveNote) => (n.openWhen ? `Open when ${n.openWhen}` : n.title);

export function LoveNoteCard({ n, mine, now, from, onOpen }: { n: LoveNote; mine: boolean; now: number; from: string; onOpen: () => void }) {
  const locked = !mine && !!n.openAt && n.openAt > now;
  const unread = !mine && !n.openedAt && !locked;
  const Icon = locked ? Lock : unread ? Mail : MailOpen;
  const when = n.openAt && n.openAt > now ? `Opens ${formatDay(dayOf(n.openAt))}, ${formatTime(n.openAt)}` : dayLabel(dayOf(n.at), dayOf(now));
  return (
    <button type="button" disabled={locked} onClick={onOpen} className={`flex min-h-36 w-full flex-col rounded-3xl border p-5 text-left transition-colors ${unread ? 'border-transparent bg-blush' : 'border-line bg-surface enabled:hover:bg-blush'}`}>
      <span className="flex w-full items-center justify-between text-strong"><Icon size={22} aria-hidden />{n.favourite && <Heart role="img" size={18} aria-label="Favourite" className="fill-current" />}</span>
      <span className="mt-4 font-display text-xl font-semibold leading-snug [overflow-wrap:anywhere]">{locked && !n.openWhen ? 'Something is waiting for you' : heading(n)}</span>
      <span className="mt-auto pt-3 text-sm text-muted">{from}. {when}{mine ? (n.openedAt ? '. Opened' : '. Not opened yet') : unread ? '. New' : ''}</span>
    </button>
  );
}

export function Notes() {
  const { world, engine, uid, partnerUid, nameOf } = useWorld();
  const now = useNow(20_000);
  const act = useAction();
  const [tab, setTab] = useState<'in' | 'out' | 'fav'>('in');
  const [writing, setWriting] = useState(false);
  const [kind, setKind] = useState<'now' | 'later' | 'when'>('now');
  const [openId, setOpenId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const list = world.notes.filter((n) => (tab === 'fav' ? n.favourite : (n.author === uid) === (tab === 'out')));
  const note = world.notes.find((n) => n.id === openId);
  const open = (n: LoveNote) => {
    setOpenId(n.id);
    if (n.author !== uid && !n.openedAt) void act(() => engine.send({ type: 'noteOpened', target: n.id }));
  };
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = String(f.get('text')).trim();
    const openAt = kind === 'later' ? Date.parse(`${f.get('at')}:00+06:00`) : undefined;
    const openWhen = kind === 'when' ? String(f.get('when')).trim() : undefined;
    void act(async () => {
      if (openAt && openAt <= Date.now()) throw new Error('Choose a time in the future.');
      setWriting(false);
      await engine.send({ type: 'note', title: String(f.get('title') ?? '').trim() || 'For you', text, ...(openAt && { openAt }), ...(openWhen && { openWhen }) });
      setTab('out');
    });
  };
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-10">
      <AppHeader title="Love Notes"><button type="button" className="btn" onClick={() => setWriting(true)}><PenLine size={18} aria-hidden /> Write a note</button></AppHeader>
      <div role="group" aria-label="Show" className="mb-6 flex gap-2">
        {([['in', 'For me'], ['out', 'From me'], ['fav', 'Favourites']] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className="min-h-11 rounded-full border border-line bg-surface px-4 font-semibold aria-pressed:border-transparent aria-pressed:bg-lilac">{label}</button>)}
      </div>
      {list.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((n) => <LoveNoteCard key={n.id} n={n} now={now} mine={n.author === uid} from={n.author === uid ? `To ${nameOf(partnerUid)}` : `From ${nameOf(partnerUid)}`} onOpen={() => open(n)} />)}</div>
      ) : (
        <EmptyState icon={Mail} title={tab === 'in' ? 'No letters yet' : tab === 'out' ? 'Write the first one' : 'No favourites yet'}>
          {tab === 'fav' ? 'Open a note and tap the heart to keep it here.' : 'A few honest lines are enough.'}
        </EmptyState>
      )}

      <Dialog open={writing} onClose={() => setWriting(false)} title={`Dear ${nameOf(partnerUid)},`}>
        <form onSubmit={save} className="space-y-4">
          <div><label className="label" htmlFor="n-text">Your note</label><textarea id="n-text" name="text" required maxLength={10000} rows={7} className="field font-display text-lg leading-relaxed" /></div>
          <div><label className="label" htmlFor="n-kind">When can it be opened?</label><select id="n-kind" className="field" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="now">Straight away</option><option value="later">On a day I choose</option><option value="when">Open when…</option></select></div>
          {kind === 'later' && <div><label className="label" htmlFor="n-at">Date and time (Dhaka)</label><input id="n-at" name="at" type="datetime-local" required className="field" /></div>}
          {kind === 'when' && <div><label className="label" htmlFor="n-when">Open when</label><input id="n-when" name="when" list="whens" required maxLength={80} className="field" placeholder={OPEN_WHEN[0]} /><datalist id="whens">{OPEN_WHEN.map((o) => <option key={o} value={o} />)}</datalist></div>}
          {kind !== 'when' && <div><label className="label" htmlFor="n-title">Title (optional)</label><input id="n-title" name="title" maxLength={100} className="field" /></div>}
          <button className="btn w-full">Send note</button>
        </form>
      </Dialog>

      <Dialog open={!!note} onClose={() => setOpenId(null)} title={note ? heading(note) : ''}>
        {note && (
          <>
            <motion.div initial={{ opacity: 0, rotateX: -70, y: -12 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }} style={{ transformPerspective: 900, transformOrigin: 'top' }} className="rounded-2xl bg-bg p-5">
              <p className="whitespace-pre-wrap font-display text-lg leading-relaxed [overflow-wrap:anywhere]">{note.text}</p>
              <p className="mt-6 text-right font-display text-lg">{nameOf(note.author)}</p>
            </motion.div>
            <div className="mt-4 flex justify-end gap-1">
              <button type="button" className="icon-btn" aria-label="Favourite" aria-pressed={note.favourite} onClick={() => void act(() => engine.send({ type: 'favourite', target: note.id, on: !note.favourite }))}><Heart className={note.favourite ? 'fill-primary text-primary' : ''} /></button>
              {note.author === uid && <button type="button" className="icon-btn" aria-label="Delete note" onClick={() => { setRemoving(note.id); setOpenId(null); }}><Trash2 size={20} /></button>}
            </div>
          </>
        )}
      </Dialog>
      <ConfirmationDialog open={!!removing} title="Delete this note?" body="It will be removed for both of you." action="Delete note" onClose={() => setRemoving(null)} onConfirm={() => void act(() => engine.send({ type: 'delete', target: removing! }))} />
    </div>
  );
}
