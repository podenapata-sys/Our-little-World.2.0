import { Capacitor } from '@capacitor/core';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { nativeSecret } from '@/crypto/native';
import type { User } from '@/firebase/backend';
import { backend } from '@/firebase/instance';
import { Engine, type Snapshot } from '@/messaging/engine';
import type { Attachment } from '@/types';

interface Session {
  user: User | null | undefined;
  engine: Engine | null;
}
const SessionContext = createContext<Session>({ user: undefined, engine: null });
export const useSession = () => useContext(SessionContext);

function deviceName() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Linux';
  if (Capacitor.isNativePlatform()) return `${os} app`;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : 'Safari';
  return `${browser} on ${os}`;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>();
  const [engine, setEngine] = useState<Engine | null>(null);
  const closing = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => backend!.onAuth(setUser), []);
  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return;
    let current: Engine | null = null;
    let cancelled = false;
    void closing.current
      .then(nativeSecret)
      .then((secret) => {
        if (cancelled) return;
        current = new Engine(backend!, uid, { nativeSecret: secret, deviceName: deviceName(), platform: Capacitor.getPlatform() === 'android' ? 'android' : 'web' });
        setEngine(current);
        return current.start();
      });
    const wake = () => current?.retry();
    const visible = () => current?.visibilityChanged();
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', visible);
    return () => {
      cancelled = true;
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', visible);
      setEngine(null);
      if (current) closing.current = current.stop();
    };
  }, [uid]);
  const value = useMemo(() => ({ user, engine }), [user, engine]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useWorld(): Snapshot & { engine: Engine; nameOf: (uid: string) => string } {
  const engine = useSession().engine!;
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  const { profiles } = snap.world;
  const nameOf = useCallback((uid: string) => profiles[uid]?.name || snap.names[uid] || 'My love', [profiles, snap.names]);
  return { ...snap, engine, nameOf };
}

/** Decrypted files live only in memory, never in a browser cache. */
const urls = new Map<string, Promise<string>>();
export function useFile(a: Attachment | undefined, auto = true) {
  const { engine } = useSession();
  const [state, set] = useState<{ url?: string; error?: boolean; loading?: boolean }>({});
  const load = useCallback(async () => {
    if (!a || !engine) return;
    set({ loading: true });
    let p = urls.get(a.path);
    if (!p) {
      p = engine.loadFile(a).then((d) => URL.createObjectURL(new Blob([d], { type: a.mime })));
      urls.set(a.path, p);
      p.catch(() => urls.delete(a.path));
    }
    try {
      set({ url: await p });
    } catch {
      set({ error: true });
    }
  }, [a, engine]);
  useEffect(() => {
    if (auto) void load();
  }, [auto, load]);
  return { ...state, load };
}
export function forgetFiles() {
  for (const p of urls.values()) void p.then(URL.revokeObjectURL, () => undefined);
  urls.clear();
}

export function useNow(every = 60_000) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}
