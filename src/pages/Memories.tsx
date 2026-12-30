import { Heart, ImagePlus, Images, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { UploadRow } from '@/components/chat';
import { AppHeader, ConfirmationDialog, Dialog, EmptyState, useAction } from '@/components/ui';
import { useFile, useNow, useWorld } from '@/contexts/AppContext';
import { IMAGE_ACCEPT, readFile } from '@/media/files';
import type { Memory } from '@/types';
import { dayOf, formatDay } from '@/utils/dates';

export function Lightbox({ url, label, onClose, children }: { url: string | null; label: string; onClose: () => void; children?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (url) ref.current?.showModal();
    else ref.current?.close();
  }, [url]);
  return (
    <dialog ref={ref} aria-label={label} onClose={onClose} className="m-0 h-dvh max-h-none w-screen max-w-none bg-[#1f181d] p-0 text-white">
      {url && (
        <div className="flex h-full flex-col">
          <button type="button" aria-label="Close" onClick={onClose} className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] grid size-12 place-items-center rounded-full bg-black/50"><X /></button>
          <img src={url} alt={label} className="min-h-0 flex-1 object-contain" />
          {children}
        </div>
      )}
    </dialog>
  );
}

export function MemoryCard({ m, onOpen }: { m: Memory; onOpen: (url: string) => void }) {
  const { url, error, load } = useFile(m.attachment);
  return (
    <button type="button" onClick={() => (url ? onOpen(url) : error && load())} aria-label={`${m.caption || 'Memory'}, ${formatDay(m.date)}`} className="group relative block aspect-square w-full overflow-hidden rounded-2xl bg-blush">
      {url ? <img src={url} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" /> : <span className={`grid size-full place-items-center p-4 text-sm text-muted ${error ? '' : 'animate-pulse'}`}>{error && 'Could not open. Tap to try again.'}</span>}
      {m.favourite && <Heart role="img" aria-label="Favourite" size={20} className="absolute right-2.5 top-2.5 fill-white text-white drop-shadow" />}
    </button>
  );
}

export function Memories() {
  const { world, engine, uid, nameOf, uploads } = useWorld();
  const today = dayOf(useNow());
  const act = useAction();
  const [file, setFile] = useState<File | null>(null);
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState<{ id: string; url: string } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const albums = [...new Set(world.memories.map((m) => m.album).filter(Boolean))].sort();
  const list = world.memories.filter((m) => filter === 'all' || (filter === 'fav' ? m.favourite : m.album === filter.slice(2)));
  const current = world.memories.find((m) => m.id === open?.id);
  const choose = () => {
    const i = Object.assign(document.createElement('input'), { type: 'file', accept: IMAGE_ACCEPT });
    i.onchange = () => i.files?.[0] && setFile(i.files[0]);
    i.click();
  };
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const chosen = file!;
    setFile(null);
    void act(async () => {
      const { data, ...meta } = await readFile(chosen, 'image');
      await engine.sendFile(data, meta, (attachment) => ({ type: 'memory', attachment, caption: String(f.get('caption')).trim(), date: String(f.get('date')), album: String(f.get('album')).trim() }));
    });
  };
  const chips = [['all', 'All'], ['fav', 'Favourites'], ...albums.map((a) => [`a:${a}`, a])];
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10">
      <AppHeader title="Memories"><button type="button" className="btn" onClick={choose}><ImagePlus size={18} aria-hidden /> Add a photo</button></AppHeader>
      <div className="mb-4 space-y-2 empty:hidden">{uploads.map((u) => <UploadRow key={u.id} u={u} onCancel={() => engine.cancelUpload(u.id)} onRetry={() => void engine.retryUpload(u.id)} />)}</div>
      {world.memories.length > 0 && (
        <div role="group" aria-label="Albums" className="mb-6 flex flex-wrap gap-2">
          {chips.map(([k, label]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className="min-h-11 rounded-full border border-line bg-surface px-4 font-semibold aria-pressed:border-transparent aria-pressed:bg-lilac">{label}</button>)}
        </div>
      )}
      {list.length ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">{list.map((m) => <MemoryCard key={m.id} m={m} onOpen={(url) => setOpen({ id: m.id, url })} />)}</div>
      ) : world.memories.length ? (
        <EmptyState icon={Heart} title="Nothing here yet">Open a photo and tap the heart to keep it in favourites.</EmptyState>
      ) : (
        <EmptyState icon={Images} title="Keep the moments you love">Photos you add here are shared only between the two of you.</EmptyState>
      )}

      <Dialog open={!!file} onClose={() => setFile(null)} title="Add this photo">
        <form onSubmit={save} className="space-y-4">
          {file && <Preview file={file} />}
          <div><label className="label" htmlFor="m-caption">Caption</label><input id="m-caption" name="caption" className="field" maxLength={300} placeholder="What do you want to remember?" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="m-date">Date</label><input id="m-date" name="date" type="date" required defaultValue={today} max={today} className="field" /></div>
            <div><label className="label" htmlFor="m-album">Album (optional)</label><input id="m-album" name="album" list="albums" className="field" maxLength={60} /><datalist id="albums">{albums.map((a) => <option key={a} value={a} />)}</datalist></div>
          </div>
          <button className="btn w-full">Save memory</button>
        </form>
      </Dialog>

      <Lightbox url={current ? open!.url : null} label={current?.caption || 'Memory'} onClose={() => setOpen(null)}>
        {current && (
          <div className="flex items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8">
            <div className="min-w-0 flex-1"><p className="font-display text-xl [overflow-wrap:anywhere]">{current.caption}</p><p className="text-sm text-white/75">{formatDay(current.date)}, added by {current.author === uid ? 'you' : nameOf(current.author)}</p></div>
            <button type="button" aria-label="Favourite" aria-pressed={current.favourite} onClick={() => void act(() => engine.send({ type: 'favourite', target: current.id, on: !current.favourite }))} className="grid size-12 place-items-center rounded-full bg-white/15"><Heart className={current.favourite ? 'fill-primary text-primary' : ''} /></button>
            {current.author === uid && <button type="button" aria-label="Delete photo" onClick={() => { setRemoving(current.id); setOpen(null); }} className="grid size-12 place-items-center rounded-full bg-white/15"><Trash2 size={21} /></button>}
          </div>
        )}
      </Lightbox>
      <ConfirmationDialog open={!!removing} title="Delete this photo?" body="It will be removed from the server and from both of your galleries." action="Delete photo" onClose={() => setRemoving(null)} onConfirm={() => void act(() => engine.send({ type: 'delete', target: removing! }))} />
    </div>
  );
}

function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url ? <img src={url} alt="Selected" className="max-h-64 w-full rounded-2xl object-cover" /> : null;
}
