import { Bell, CalendarHeart, Camera, ChevronRight, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { AppHeader, Avatar, ConfirmationDialog, Dialog, Switch, useAction } from '@/components/ui';
import { forgetFiles, useSession, useWorld } from '@/contexts/AppContext';
import { newRecoveryCode } from '@/crypto/backup';
import { utf8 } from '@/utils/bytes';
import { backend } from '@/firebase/instance';
import { squareImage } from '@/media/files';
import { enableLocalAlerts, enablePush, hasLocalAlerts, hasPush } from '@/notifications/push';
import { getTheme, setTheme, type Theme } from '@/utils/theme';

const row = 'flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left font-medium transition-colors hover:bg-blush';

export function Profile() {
  const { engine, uid, nameOf, world } = useWorld();
  const { user } = useSession();
  const act = useAction();
  const [name, setName] = useState(nameOf(uid));
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const [privacy, setPrivacy] = useState(engine.getPrivacy);
  const [backup, setBackup] = useState(false);
  const [leaving, setLeaving] = useState<'out' | 'erase' | null>(null);
  const avatar = world.profiles[uid]?.avatar;
  const changePrivacy = (p: typeof privacy) => { setPrivacy(p); void act(() => engine.setPrivacy(p)); };
  const pickPhoto = () => {
    const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.jpg,.jpeg,.png,.webp' });
    i.onchange = () => i.files?.[0] && void act(async () => {
      const { data, ...meta } = await squareImage(i.files![0]);
      await engine.sendFile(data, meta, (a) => ({ type: 'profile', name: nameOf(uid), avatar: a }));
    });
    i.click();
  };
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-8 sm:py-10">
      <AppHeader title="Profile" />
      <section className="mb-8 flex items-center gap-5">
        <button type="button" onClick={pickPhoto} aria-label="Change your photo" className="relative rounded-full">
          <Avatar name={nameOf(uid)} file={avatar} className="size-24 text-4xl" />
          <span className="absolute -bottom-1 -right-1 grid size-9 place-items-center rounded-full border-2 border-bg bg-strong text-on-strong"><Camera size={16} aria-hidden /></span>
        </button>
        <form className="min-w-0 flex-1" onSubmit={(e) => { e.preventDefault(); void act(() => engine.send({ type: 'profile', name: name.trim(), avatar }), 'Name saved.'); }}>
          <label className="label" htmlFor="p-name">Your name</label>
          <div className="flex gap-2"><input id="p-name" className="field min-w-0" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn" disabled={!name.trim() || name.trim() === nameOf(uid)}>Save</button></div>
          <p className="mt-2 truncate text-sm text-muted">{user?.email}</p>
        </form>
      </section>

      <div className="panel mb-8 divide-y divide-line overflow-hidden">
        <Link to="/profile/devices" className={row}><ShieldCheck size={20} aria-hidden className="text-strong" /><span className="flex-1">Devices and verification</span><ChevronRight size={18} aria-hidden /></Link>
        <Link to="/dates" className={row}><CalendarHeart size={20} aria-hidden className="text-strong" /><span className="flex-1">Special dates</span><ChevronRight size={18} aria-hidden /></Link>
        <button type="button" className={row} onClick={() => setBackup(true)}><KeyRound size={20} aria-hidden className="text-strong" /><span className="flex-1">Backup and recovery</span><ChevronRight size={18} aria-hidden /></button>
        {(hasPush || hasLocalAlerts) && (
          <button type="button" className={row} onClick={() => void act(async () => (hasPush ? engine.savePushToken(await enablePush()) : enableLocalAlerts()), 'Notifications are on for this device.')}>
            <Bell size={20} aria-hidden className="text-strong" />
            <span className="flex-1">Turn on notifications<span className="block text-sm font-normal text-muted">{hasPush ? 'They never show what a message says.' : 'They work while the app is open in the background, and never show what a message says.'}</span></span>
          </button>
        )}
      </div>

      <h2 className="mb-2 text-xl">Look</h2>
      <div role="group" aria-label="Theme" className="mb-8 grid grid-cols-3 gap-2">
        {(['system', 'light', 'dark'] as const).map((t) => <button key={t} type="button" aria-pressed={theme === t} onClick={() => { setTheme(t); setThemeState(t); }} className="min-h-12 rounded-2xl border border-line bg-surface font-semibold capitalize aria-pressed:border-transparent aria-pressed:bg-lilac">{t === 'system' ? 'Automatic' : t}</button>)}
      </div>

      <h2 className="mb-2 text-xl">Privacy</h2>
      <div className="panel mb-8 divide-y divide-line px-4">
        <Switch label="Show when I am online or typing" checked={privacy.presence} onChange={(presence) => changePrivacy({ ...privacy, presence })} />
        <Switch label="Send read receipts" hint="Delivery ticks still appear." checked={privacy.receipts} onChange={(receipts) => changePrivacy({ ...privacy, receipts })} />
      </div>

      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-quiet" onClick={() => setLeaving('out')}><LogOut size={18} aria-hidden /> Log out</button>
        <button type="button" className="min-h-11 px-3 font-semibold text-strong" onClick={() => setLeaving('erase')}>Log out and erase this device</button>
      </div>

      <BackupDialog open={backup} onClose={() => setBackup(false)} />
      <ConfirmationDialog open={leaving === 'out'} title="Log out?" body="Your encrypted history stays on this device for next time. If someone else uses it, choose erase instead." action="Log out" onClose={() => setLeaving(null)} onConfirm={() => { forgetFiles(); void act(() => backend!.signOut()); }} />
      <ConfirmationDialog open={leaving === 'erase'} title="Erase this device?" body="This removes your keys and all history from this device. Without a backup, history that exists only here is lost for good." action="Erase and log out" onClose={() => setLeaving(null)} onConfirm={() => { forgetFiles(); void act(async () => { await engine.forgetDevice(); await backend!.signOut(); }); }} />
    </div>
  );
}

function BackupDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { engine } = useWorld();
  const act = useAction();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => { setCode(''); onClose(); };
  const run = async (fn: () => unknown, done?: string) => { setBusy(true); const ok = await act(fn, done); setBusy(false); return ok; };
  const create = () => run(async () => {
    const c = newRecoveryCode();
    await engine.uploadBackup(c);
    setCode(c);
  });
  const download = () => run(async () => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([utf8(await engine.exportBackup(code))])), download: 'our-little-world-backup.json' });
    a.click();
    URL.revokeObjectURL(a.href);
  });
  const restore = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const file = f.get('file') as File;
    const typed = String(f.get('code'));
    void run(async () => {
      const n = file.size ? await engine.restoreBackup(await file.text(), typed) : await engine.restoreUploaded(typed);
      if (!n) throw new Error('Everything in that backup is already here.');
    }, 'Your history is back.').then((ok) => ok && close());
  };
  return (
    <Dialog open={open} onClose={close} title="Backup and recovery">
      {code ? (
        <div>
          <p>Your encrypted backup is saved. Write this code down and keep it somewhere safe. It is shown only once, and nobody can recover it for you.</p>
          <p className="my-5 select-all rounded-2xl bg-lilac-soft p-4 text-center font-mono text-lg font-semibold tracking-wide">{code}</p>
          <div className="flex flex-wrap gap-2"><button type="button" className="btn" onClick={close}>I have written it down</button><button type="button" className="btn-quiet" disabled={busy} onClick={download}>Download a copy</button></div>
        </div>
      ) : (
        <>
          <p className="text-muted">A backup holds your messages, notes and memories, locked with a recovery code. Making a new one replaces the last.</p>
          <button type="button" className="btn mt-4" disabled={busy} onClick={create}>{busy ? 'Working…' : 'Create a backup'}</button>
          <form onSubmit={restore} className="mt-8 space-y-4 border-t border-line pt-6">
            <h3 className="text-xl">Restore</h3>
            <div><label className="label" htmlFor="b-code">Recovery code</label><input id="b-code" name="code" required autoComplete="off" className="field font-mono" /></div>
            <div><label className="label" htmlFor="b-file">Backup file (leave empty to use the saved one)</label><input id="b-file" name="file" type="file" accept=".json" className="field" /></div>
            <button className="btn-quiet" disabled={busy}>Restore history</button>
          </form>
        </>
      )}
    </Dialog>
  );
}
