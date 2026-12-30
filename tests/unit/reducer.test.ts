import { describe, expect, it } from 'vitest';
import { reduce, validBody } from '@/messaging/reducer';
import type { Body, Ev } from '@/types';

const ev = (id: string, author: string, at: number, body: Body): Ev => ({ id, author, at, body });

describe('reducer', () => {
  const log = [
    ev('1', 'a', 1, { type: 'text', text: 'hello' }),
    ev('2', 'a', 2, { type: 'edit', target: '1', text: 'hello you' }),
    ev('3', 'b', 3, { type: 'react', target: '1', emoji: '❤️' }),
  ];
  it('applies edits and reactions whatever order they arrive in', () => {
    const [m] = reduce([...log].reverse()).messages;
    expect(m).toMatchObject({ text: 'hello you', edited: true, reactions: { b: '❤️' } });
  });
  it("ignores edits and deletes of someone else's message", () => {
    const [m] = reduce([...log, ev('4', 'b', 4, { type: 'edit', target: '1', text: 'forged' }), ev('5', 'b', 5, { type: 'delete', target: '1' })]).messages;
    expect(m).toMatchObject({ text: 'hello you', deleted: false });
  });
  it('removes content when the author deletes', () => {
    const [m] = reduce([...log, ev('6', 'a', 6, { type: 'delete', target: '1' })]).messages;
    expect(m).toMatchObject({ text: '', deleted: true, reactions: {} });
  });
  it('only counts a note as opened when the recipient opens it', () => {
    const note = ev('n', 'a', 1, { type: 'note', title: 't', text: 'x' });
    expect(reduce([note, ev('o', 'a', 2, { type: 'noteOpened', target: 'n' })]).notes[0].openedAt).toBeUndefined();
    expect(reduce([note, ev('o', 'b', 2, { type: 'noteOpened', target: 'n' })]).notes[0].openedAt).toBe(2);
  });
  it('rejects malformed content', () => {
    expect(validBody({ type: 'text', text: 'ok' })).toBe(true);
    for (const bad of [null, {}, { type: 'text' }, { type: 'text', text: 5 }, { type: 'gone' }, { type: 'text', text: '', attachment: { path: '../x' } }]) expect(validBody(bad)).toBe(false);
  });
});
