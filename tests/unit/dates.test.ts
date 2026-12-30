import { describe, expect, it } from 'vitest';
import { countdownLabel, dayOf, daysBetween, daysTogether, nextAnniversary, nextOccurrence } from '@/utils/dates';

const at = (iso: string) => Date.parse(iso);

describe('dates in Asia/Dhaka', () => {
  it('is 0 on the start date and 16 on 31 December 2026', () => {
    expect(daysTogether(at('2026-12-15T12:00:00+06:00'))).toBe(0);
    expect(daysTogether(at('2026-12-31T00:00:00+06:00'))).toBe(16);
    expect(daysTogether(at('2026-12-31T23:59:59+06:00'))).toBe(16);
  });
  it('changes at midnight in Dhaka, not UTC', () => {
    expect(dayOf(at('2026-12-30T17:59:59Z'))).toBe('2026-12-30');
    expect(dayOf(at('2026-12-30T18:00:00Z'))).toBe('2026-12-31');
  });
  it('is negative before the start date', () => {
    expect(daysTogether(at('2026-12-10T12:00:00+06:00'))).toBe(-5);
  });
  it('counts to the next anniversary', () => {
    expect(nextAnniversary(at('2026-12-31T12:00:00+06:00'))).toEqual({ date: '2027-12-15', years: 1, days: 349 });
    expect(nextAnniversary(at('2026-12-15T12:00:00+06:00'))).toMatchObject({ date: '2027-12-15', years: 1 });
    expect(nextAnniversary(at('2027-12-15T12:00:00+06:00'))).toMatchObject({ years: 1, days: 0 });
    expect(nextAnniversary(at('2026-12-10T12:00:00+06:00'))).toMatchObject({ years: 0, days: 5 });
  });
  it('handles leap-day birthdays', () => {
    expect(nextOccurrence('2004-02-29', '2027-01-01')).toBe('2027-02-28');
    expect(nextOccurrence('2004-02-29', '2028-01-01')).toBe('2028-02-29');
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
  });
  it('labels countdowns', () => {
    expect([0, 1, 5, -3].map(countdownLabel)).toEqual(['Today', 'Tomorrow', 'In 5 days', '3 days ago']);
  });
});
