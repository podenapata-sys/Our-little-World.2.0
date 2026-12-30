import { useState } from 'react';

export const MOODS: [emoji: string, label: string][] = [
  ['😊', 'Happy'], ['😢', 'Sad'], ['😴', 'Sleepy'], ['🥺', 'Missing you'], ['🤩', 'Excited'], ['😍', 'Romantic'], ['😮‍💨', 'Stressed'], ['😠', 'Angry'], ['🤗', 'Need a hug'],
];

export function MoodSelector({ onPick }: { onPick: (emoji: string, label: string) => void }) {
  const [custom, setCustom] = useState('');
  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        {MOODS.map(([emoji, label]) => (
          <button key={label} type="button" onClick={() => onPick(emoji, label)} className="flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border border-line text-sm font-medium transition-colors hover:bg-blush">
            <span aria-hidden className="text-2xl">{emoji}</span>{label}
          </button>
        ))}
      </div>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) onPick('💭', custom.trim()); }}>
        <input className="field" aria-label="Your own mood" placeholder="Or say it your way" maxLength={40} value={custom} onChange={(e) => setCustom(e.target.value)} />
        <button className="btn" disabled={!custom.trim()}>Share</button>
      </form>
    </div>
  );
}
