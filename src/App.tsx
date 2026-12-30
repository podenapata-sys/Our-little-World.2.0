import { MotionConfig } from 'framer-motion';
import { CloudOff, Download, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { BottomNavigation, Sidebar } from '@/components/Navigation';
import { Logo, ToastProvider } from '@/components/ui';
import { SessionProvider, useSession, useWorld } from '@/contexts/AppContext';
import { backend, isConfigured } from '@/firebase/instance';
import { localAlert } from '@/notifications/push';
import { useAndroidShell } from '@/hooks/useAndroidShell';
import { Chat } from '@/pages/Chat';
import { Dates } from '@/pages/Dates';
import { Devices } from '@/pages/Devices';
import { Home, Moods } from '@/pages/Home';
import { Login } from '@/pages/Login';
import { Memories } from '@/pages/Memories';
import { Notes } from '@/pages/Notes';
import { Profile } from '@/pages/Profile';

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        {isConfigured ? (
          <SessionProvider><Gate /></SessionProvider>
        ) : (
          <Message title="Almost ready">This copy of the app is not connected to Firebase yet. Follow DEPLOYMENT.md to finish setting it up.</Message>
        )}
      </ToastProvider>
    </MotionConfig>
  );
}

function Message({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <Logo className="mb-6 size-20" />
      <h1 className="text-3xl">{title}</h1>
      <p className="mb-6 mt-3 text-muted">{children}</p>
      {action}
    </main>
  );
}

const Loading = () => (
  <main role="status" aria-label="Loading" className="grid min-h-dvh place-items-center"><LoaderCircle className="animate-spin text-primary" size={32} /></main>
);

function Gate() {
  const { user, engine } = useSession();
  if (user === undefined) return <Loading />;
  if (!user) return <Login />;
  return engine ? <World /> : <Loading />;
}

function World() {
  const { status, error } = useWorld();
  const reload = <button type="button" className="btn" onClick={() => location.reload()}>Try again</button>;
  const out = <button type="button" className="btn" onClick={() => void backend!.signOut()}>Log out</button>;
  if (status === 'starting') return <Loading />;
  if (status === 'locked') return <Message title="Open somewhere else" action={reload}>Our Little World is already open in another tab. Close that one, then try again here.</Message>;
  if (status === 'denied') return <Message title="This world is private" action={out}>Your account is not one of the two that belong here.</Message>;
  if (status === 'revoked') return <Message title="This device was removed" action={out}>Its keys and history have been erased. Log in again to add it as a new device.</Message>;
  if (status === 'error') return <Message title="We could not open your world" action={reload}>{error}</Message>;
  return <HashRouter><Shell /></HashRouter>;
}

interface InstallEvent extends Event {
  prompt(): Promise<void>;
}

function Shell() {
  const { world, partnerUid, myRead } = useWorld();
  const { pathname } = useLocation();
  const [online, setOnline] = useState(navigator.onLine);
  const [install, setInstall] = useState<InstallEvent | null>(null);
  useAndroidShell();
  useEffect(() => {
    const net = () => setOnline(navigator.onLine);
    const offer = (e: Event) => { e.preventDefault(); setInstall(e as InstallEvent); };
    window.addEventListener('online', net);
    window.addEventListener('offline', net);
    window.addEventListener('beforeinstallprompt', offer);
    return () => {
      window.removeEventListener('online', net);
      window.removeEventListener('offline', net);
      window.removeEventListener('beforeinstallprompt', offer);
    };
  }, []);
  useEffect(() => { if (pathname !== '/chat') window.scrollTo(0, 0); }, [pathname]);
  const unread = world.messages.filter((m) => m.author === partnerUid && !m.deleted && (m.sat ?? 0) > myRead).length;
  const before = useRef(unread);
  useEffect(() => {
    if (unread > before.current) void localAlert();
    before.current = unread;
  }, [unread]);
  return (
    <div className="flex min-h-dvh">
      <Sidebar unread={unread} />
      <main className="min-w-0 flex-1 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        {!online && <p role="status" className="flex items-center justify-center gap-2 bg-lilac px-4 py-1.5 text-sm font-semibold"><CloudOff size={16} aria-hidden /> You are offline. Messages will send when you are back.</p>}
        {install && pathname === '/' && (
          <button type="button" onClick={() => { void install.prompt(); setInstall(null); }} className="flex min-h-11 w-full items-center justify-center gap-2 bg-lilac-soft px-4 font-semibold"><Download size={17} aria-hidden /> Install Our Little World on this device</button>
        )}
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/memories" element={<Memories />} />
          <Route path="/notes" element={<Notes />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/profile/devices" element={<Devices />} />
          <Route path="/dates" element={<Dates />} />
          <Route path="/moods" element={<Moods />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <BottomNavigation unread={unread} />
    </div>
  );
}
