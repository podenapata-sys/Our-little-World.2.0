import { CalendarHeart, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AppHeader, ConfirmationDialog, Dialog, Switch, useAction } from '@/components/ui';
import { START_DATE } from '@/config';
import { useNow, useWorld } from '@/contexts/AppContext';
import type { DateKind, SpecialDate } from '@/types';
import { countdownLabel, dayOf, daysBetween, formatDay, nextAnniversary, nextOccurrence } from '@/utils/dates';

const KINDS: Record<DateKind, string> = { birthday: 'Birthday', meeting: 'First meeting', anniversary: 'Anniversary', custom: 'Something else' };

/** Future occurrences, soonest first. The relationship anniversary is always included. */
export function upcoming(dates: SpecialDate[], today: string) {
  const anniversary = nextAnniversary(Date.parse(`${today}T12:00:00+06:00`));
  return [
    { id: 'start', title: anniversary.years > 0 ? 'Our anniversary' : 'Our first day', date: START_DATE, next: anniversary.date, days: anniversary.days, remind: 7, fixed: true },
    ...dates
      .filter((d) => d.yearly || d.date >= today)
      .map((d) => {
        const next = d.yearly ? nextOccurrence(d.date, today) : d.date;
        return { id: d.id, title: d.title, date: d.date, next, days: daysBetween(today, next), remind: d.remind, fixed: false };
      }),
  ].sort((a, b) => a.days - b.days);
}

export function DateCountdown({ title, next, days, onDelete }: { title: string; next: string; days: number; onDelete?: () => void }) {
  return (
    <li className="flex items-center gap-4 p-4">
      <span className="grid size-16 shrink-0 place-content-center rounded-2xl bg-lilac-soft text-center">
        <span className="font-display text-2xl font-semibold leading-none tabular-nums">{Math.abs(days)}</span>
        <span className="text-xs">{Math.abs(days) === 1 ? 'day' : 'days'}</span>
      </span>
      <span className="min-w-0 flex-1"><span className="block truncate text-lg font-semibold">{title}</span><span className="text-muted">{formatDay(next)}, {countdownLabel(days).toLowerCase()}</span></span>
      {onDelete && <button type="button" className="icon-btn" aria-label={`Delete ${title}`} onClick={onDelete}><Trash2 size={18} /></button>}
    </li>
  );
}

export function Dates() {
  const { world, engine } = useWorld();
  const today = dayOf(useNow());
  const act = useAction();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; title: string } | null>(null);
  const [yearly, setYearly] = useState(true);
  const past = world.dates.filter((d) => !d.yearly && d.date < today);
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setAdding(false);
    void act(() => engine.send({ type: 'date', title: String(f.get('title')).trim(), date: String(f.get('date')), kind: String(f.get('kind')) as DateKind, yearly, remind: Number(f.get('remind')) }));
  };
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-8 sm:py-10">
      <AppHeader title="Special dates"><button type="button" className="btn" onClick={() => setAdding(true)}><CalendarHeart size={18} aria-hidden /> Add a date</button></AppHeader>
      <ul className="panel divide-y divide-line">
        {upcoming(world.dates, today).map((d) => <DateCountdown key={d.id} {...d} onDelete={d.fixed ? undefined : () => setRemoving(d)} />)}
      </ul>
      {past.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-xl">Looking back</h2>
          <ul className="panel divide-y divide-line">{past.map((d) => <DateCountdown key={d.id} title={d.title} next={d.date} days={daysBetween(today, d.date)} onDelete={() => setRemoving(d)} />)}</ul>
        </>
      )}
      <Dialog open={adding} onClose={() => setAdding(false)} title="Add a date">
        <form onSubmit={add} className="space-y-4">
          <div><label className="label" htmlFor="d-title">What is it?</label><input id="d-title" name="title" className="field" required maxLength={100} placeholder="Saba's birthday" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="d-date">Date</label><input id="d-date" name="date" type="date" className="field" required /></div>
            <div><label className="label" htmlFor="d-kind">Kind</label><select id="d-kind" name="kind" className="field">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          </div>
          <Switch label="Every year" checked={yearly} onChange={setYearly} />
          <div><label className="label" htmlFor="d-remind">Show a reminder on Home</label><select id="d-remind" name="remind" className="field" defaultValue="7"><option value="-1">Never</option><option value="0">On the day</option><option value="1">1 day before</option><option value="7">1 week before</option><option value="30">1 month before</option></select></div>
          <button className="btn w-full">Save date</button>
        </form>
      </Dialog>
      <ConfirmationDialog open={!!removing} title="Delete this date?" body={`"${removing?.title}" will be removed for both of you.`} action="Delete date" onClose={() => setRemoving(null)} onConfirm={() => void act(() => engine.send({ type: 'delete', target: removing!.id }))} />
    </div>
  );
}
