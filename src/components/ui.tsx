import { AnimatePresence, motion } from 'framer-motion';
import { X, type LucideIcon } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useFile } from '@/contexts/AppContext';
import type { Attachment } from '@/types';

export function Logo({ className = 'size-16' }: { className?: string }) {
  return <img src="./icons/icon.svg" alt="" className={className} />;
}

export function Avatar({ name, file, className = 'size-10 text-base' }: { name: string; file?: Attachment; className?: string }) {
  const { url } = useFile(file);
  return url ? (
    <img src={url} alt={name} className={`shrink-0 rounded-full object-cover ${className}`} />
  ) : (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-lilac font-display font-semibold text-text ${className}`}>
      {name.slice(0, 1)}
    </span>
  );
}

export function AppHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-6 flex min-h-11 flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl">{title}</h1>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-6 py-16 text-center">
      <span className="mb-4 grid size-16 place-items-center rounded-full bg-blush text-strong">
        <Icon aria-hidden size={26} />
      </span>
      <h2 className="text-xl">{title}</h2>
      <div className="mt-2 text-muted">{children}</div>
    </div>
  );
}

export const LoadingSkeleton = ({ className = 'h-24' }: { className?: string }) => (
  <div role="status" aria-label="Loading" className={`animate-pulse rounded-3xl bg-blush ${className}`} />
);

/** A native dialog: focus trapping and Escape come from the browser. */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto max-h-[90dvh] w-[min(30rem,calc(100vw-2rem))] overflow-y-auto rounded-3xl bg-surface p-0 text-text"
    >
      {open && (
        <div className="p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 className="pt-1.5 text-2xl">{title}</h2>
            <button type="button" className="icon-btn -mr-2" aria-label="Close" onClick={onClose}>
              <X size={20} />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function ConfirmationDialog(p: { open: boolean; title: string; body: string; action: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Dialog open={p.open} onClose={p.onClose} title={p.title}>
      <p className="text-muted">{p.body}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={p.onClose}>Cancel</button>
        <button type="button" className="btn" onClick={() => { p.onConfirm(); p.onClose(); }}>{p.action}</button>
      </div>
    </Dialog>
  );
}

const ToastContext = createContext<(text: string) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, set] = useState<{ id: number; text: string } | null>(null);
  const show = useCallback((text: string) => set({ id: Date.now(), text }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => set(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <ToastContext value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-36 z-50 flex justify-center md:bottom-24">
        <AnimatePresence>
          {toast && (
            <motion.p key={toast.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="max-w-md rounded-2xl bg-text px-5 py-3 text-bg shadow-lg">
              {toast.text}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </ToastContext>
  );
}

/** Runs an action and shows any failure instead of swallowing it. */
export function useAction() {
  const toast = useToast();
  return useCallback(
    async (fn: () => unknown, done?: string) => {
      try {
        await fn();
        if (done) toast(done);
        return true;
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
        return false;
      }
    },
    [toast],
  );
}

export function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-6 py-2">
      <span>
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="relative h-7 w-12 shrink-0 rounded-full bg-muted/50 transition-colors peer-checked:bg-strong peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-strong after:absolute after:left-1 after:top-1 after:size-5 after:rounded-full after:bg-surface after:transition-transform peer-checked:after:translate-x-5" />
    </label>
  );
}
