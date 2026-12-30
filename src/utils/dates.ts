import { TIMEZONE, START_DATE } from '@/config';

/** Calendar date (YYYY-MM-DD) in the couple's timezone. */
export function dayOf(ms: number, tz = TIMEZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ms);
}

const toUtc = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Whole calendar days from one date to another. Negative if `to` is earlier. */
export const daysBetween = (from: string, to: string) =>
  Math.round((toUtc(to) - toUtc(from)) / 86_400_000);

export const daysTogether = (now: number) => daysBetween(START_DATE, dayOf(now));

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** The next time this month and day comes round, today included. 29 Feb falls back to 28 Feb. */
export function nextOccurrence(date: string, today: string): string {
  const [y0, m, d] = date.split('-');
  const firstYear = Number(y0);
  let year = Number(today.slice(0, 4));
  if (year < firstYear) year = firstYear;
  for (; ; year++) {
    const day = m === '02' && d === '29' && !isLeap(year) ? '28' : d;
    const candidate = `${year}-${m}-${day}`;
    if (candidate >= today && candidate >= date) return candidate;
  }
}

/** The next anniversary: on the start date itself, that is one year on. */
export function nextAnniversary(now: number) {
  const today = dayOf(now);
  let date = nextOccurrence(START_DATE, today);
  if (date === START_DATE && today >= START_DATE) {
    date = `${Number(START_DATE.slice(0, 4)) + 1}${START_DATE.slice(4)}`;
  }
  const years = Number(date.slice(0, 4)) - Number(START_DATE.slice(0, 4));
  return { date, years, days: daysBetween(today, date) };
}

export const formatDay = (day: string, opts: Intl.DateTimeFormatOptions = {}) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...opts,
  }).format(toUtc(day));

export const formatTime = (ms: number) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, hour: 'numeric', minute: '2-digit', hour12: true }).format(ms);

export function dayLabel(day: string, today: string): string {
  const diff = daysBetween(day, today);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff > 1 && diff < 7) return formatDay(day, { weekday: 'long', day: undefined, month: undefined, year: undefined });
  return formatDay(day);
}

export function countdownLabel(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}
