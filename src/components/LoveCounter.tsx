import { motion } from 'framer-motion';
import { START_DATE } from '@/config';
import type { Attachment } from '@/types';
import { daysBetween, daysTogether, formatDay, nextAnniversary } from '@/utils/dates';
import { Avatar } from './ui';

interface Person {
  name: string;
  file?: Attachment;
}

/** Two people on one orbit. They travel round it once a year, and an anniversary completes the lap. */
export function LoveCounter({ now, people }: { now: number; people: [Person, Person] }) {
  const days = daysTogether(now);
  const next = nextAnniversary(now);
  const before = days < 0;
  const count = Math.abs(days);
  const yearLength = before ? 30 : daysBetween(`${Number(next.date.slice(0, 4)) - 1}${next.date.slice(4)}`, next.date);
  const progress = before ? 0 : next.days === 0 ? 1 : 1 - next.days / yearLength;
  const place = (turn: number) => {
    const a = (turn * 360 - 90) * (Math.PI / 180);
    return { left: `${50 + 44 * Math.cos(a)}%`, top: `${50 + 44 * Math.sin(a)}%` };
  };
  return (
    <section aria-label="Days together" className="flex flex-col items-center gap-6 rounded-[2rem] bg-lilac-soft px-6 py-8 sm:flex-row sm:justify-center sm:gap-12">
      <div className="relative aspect-square w-60 shrink-0">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r="44" fill="none" stroke="var(--lilac)" strokeWidth="1.2" />
          <motion.circle cx="50" cy="50" r="44" fill="none" stroke="var(--primary)" strokeWidth="2.4" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: progress }} transition={{ duration: 1.2, ease: 'easeOut' }} />
        </svg>
        {people.map((p, i) => (
          <span key={i} className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-lilac-soft" style={place(progress + i * 0.5)}>
            <Avatar name={p.name} file={p.file} className="size-11 text-lg" />
          </span>
        ))}
        <p className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-6xl font-semibold tabular-nums leading-none text-strong" data-testid="day-count">{count}</span>
          <span className="mt-1 font-medium">{before ? (count === 1 ? 'day to go' : 'days to go') : count === 1 ? 'day together' : 'days together'}</span>
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-x-8 gap-y-4 text-center sm:grid-cols-1 sm:text-left">
        <div>
          <dt className="text-sm text-muted">Together since</dt>
          <dd className="font-display text-xl">{formatDay(START_DATE)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">{next.years > 0 ? `Anniversary ${next.years}` : 'Our first day'}</dt>
          <dd className="font-display text-xl">{next.days === 0 ? 'Today!' : `${next.days} ${next.days === 1 ? 'day' : 'days'} away`}</dd>
        </div>
      </dl>
    </section>
  );
}
