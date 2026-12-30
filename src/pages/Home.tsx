import { ChevronRight, ShieldAlert, SmilePlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { preview } from '@/components/chat';
import { LoveCounter } from '@/components/LoveCounter';
import { MoodSelector } from '@/components/moods';
import { Avatar, Dialog, useAction } from '@/components/ui';
import { APP_NAME } from '@/config';
import { useFile, useNow, useWorld } from '@/contexts/AppContext';
import type { Memory } from '@/types';
import { dailyLine } from '@/utils/daily';
import { countdownLabel, dayLabel, dayOf, daysBetween, formatDay, formatTime } from '@/utils/dates';
import { upcoming } from './Dates';

export function Home() {
  const { world, uid, partnerUid, nameOf, engine, peers } = useWorld();
  const now = useNow();
  const today = dayOf(now);
  const act = useAction();
  const [picking, setPicking] = useState(false);
  const last = world.messages.findLast((m) => !m.deleted);
  const memory = world.memories.length ? world.memories.reduce((a, b) => (b.at > a.at ? b : a)) : undefined;
  const dates = useMemo(() => upcoming(world.dates, today).slice(0, 3), [world.dates, today]);
  const due = dates.filter((d) => d.days <= d.remind);
  const waiting = peers.some((p) => p.trust === 'pending' || p.keyChanged);
  const person = (id: string) => ({ name: nameOf(id), file: world.profiles[id]?.avatar });

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-10">
      <h1 className="text-3xl leading-tight sm:text-4xl">Hey {nameOf(uid)}, welcome to {APP_NAME} ❤️</h1>
      <p className="mb-8 mt-3 text-lg text-muted">{dailyLine(today)}</p>

      {waiting && (
        <Link to="/profile/devices" className="mb-6 flex min-h-14 items-center gap-3 rounded-3xl bg-strong px-5 py-3 font-semibold text-on-strong">
          <ShieldAlert aria-hidden /> <span className="flex-1">A new or changed device needs your attention.</span> <ChevronRight aria-hidden />
        </Link>
      )}
      {due.map((d) => (
        <p key={d.id} className="mb-6 rounded-3xl bg-blush px-5 py-4 font-semibold">{d.title}: {countdownLabel(d.days).toLowerCase()} 💝</p>
      ))}

      <LoveCounter now={now} people={[person(uid), person(partnerUid)]} />

      <div className="mt-8 grid gap-8 md:grid-cols-2">
        <section aria-labelledby="h-chat">
          <h2 id="h-chat" className="mb-3 text-xl">Latest message</h2>
          <Link to="/chat" className="panel flex min-h-20 items-center gap-4 p-4 transition-colors hover:bg-blush">
            <Avatar {...person(last?.author ?? partnerUid)} className="size-12 text-lg" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{last ? nameOf(last.author) : `Say hello to ${nameOf(partnerUid)}`}</span>
              <span className="block truncate text-muted">{last ? preview(last) : 'Your first message is waiting to be written.'}</span>
            </span>
            {last && <time className="self-start text-sm text-muted">{dayOf(last.at) === today ? formatTime(last.at) : dayLabel(dayOf(last.at), today)}</time>}
          </Link>
        </section>

        <section aria-labelledby="h-mood">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="h-mood" className="text-xl">Today's mood</h2>
            {world.moods.length > 0 && <Link to="/moods" className="font-semibold text-strong">History</Link>}
          </div>
          <div className="panel grid grid-cols-2 divide-x divide-line">
            {[uid, partnerUid].map((id) => {
              const mood = world.moods.find((m) => m.author === id && dayOf(m.at) === today);
              const body = (
                <>
                  <span aria-hidden className="text-3xl">{mood?.emoji ?? <SmilePlus size={28} className="text-muted" />}</span>
                  <span className="min-w-0"><span className="block text-sm text-muted">{nameOf(id)}</span><span className="block truncate font-semibold">{mood?.label ?? (id === uid ? 'How are you?' : 'Not shared yet')}</span></span>
                </>
              );
              return id === uid ? (
                <button key={id} type="button" onClick={() => setPicking(true)} className="flex min-h-20 items-center gap-3 rounded-l-3xl p-4 text-left transition-colors hover:bg-blush">{body}</button>
              ) : (
                <div key={id} className="flex min-h-20 items-center gap-3 p-4">{body}</div>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="h-memory">
          <h2 id="h-memory" className="mb-3 text-xl">Latest memory</h2>
          {memory ? <LatestMemory m={memory} /> : <Link to="/memories" className="panel flex min-h-20 items-center p-4 text-muted hover:bg-blush">Add the first photo you want to keep.</Link>}
        </section>

        <section aria-labelledby="h-dates">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="h-dates" className="text-xl">Coming up</h2>
            <Link to="/dates" className="font-semibold text-strong">All dates</Link>
          </div>
          <ul className="panel divide-y divide-line">
            {dates.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-4 p-4">
                <span className="min-w-0"><span className="block truncate font-semibold">{d.title}</span><span className="text-sm text-muted">{formatDay(d.next)}</span></span>
                <span className="shrink-0 font-semibold text-strong">{countdownLabel(d.days)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <Dialog open={picking} onClose={() => setPicking(false)} title="How are you feeling?">
        <MoodSelector onPick={(emoji, label) => { setPicking(false); void act(() => engine.send({ type: 'mood', emoji, label })); }} />
      </Dialog>
    </div>
  );
}

function LatestMemory({ m }: { m: Memory }) {
  const { url } = useFile(m.attachment);
  return (
    <Link to="/memories" className="panel block overflow-hidden">
      {url ? <img src={url} alt={m.caption || 'Shared memory'} className="aspect-[3/2] w-full object-cover" /> : <div className="aspect-[3/2] w-full animate-pulse bg-blush" />}
      <p className="flex justify-between gap-4 p-4"><span className="truncate font-semibold">{m.caption || 'A moment of ours'}</span><span className="shrink-0 text-muted">{formatDay(m.date, { year: undefined })}</span></p>
    </Link>
  );
}

export function Moods() {
  const { world, nameOf, uid } = useWorld();
  const today = dayOf(useNow());
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-8 sm:py-10">
      <h1 className="mb-6 text-3xl">Moods</h1>
      <ul className="panel divide-y divide-line">
        {world.moods.slice(0, 200).map((m) => {
          const day = dayOf(m.at);
          return (
            <li key={m.id} className="flex items-center gap-4 p-4">
              <span aria-hidden className="text-3xl">{m.emoji}</span>
              <span className="flex-1"><span className="block font-semibold">{m.label}</span><span className="text-sm text-muted">{m.author === uid ? 'You' : nameOf(m.author)}</span></span>
              <span className="text-sm text-muted">{daysBetween(day, today) < 7 ? `${dayLabel(day, today)}, ` : `${formatDay(day)}, `}{formatTime(m.at)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
