import { motion } from 'framer-motion';
import { Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Logo } from '@/components/ui';
import { APP_NAME, TAGLINE } from '@/config';
import { errorCode } from '@/crypto/signal';
import { backend } from '@/firebase/instance';

const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password do not match.',
  'auth/invalid-email': 'That does not look like an email address.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes, or reset your password.',
  'auth/network-request-failed': 'You seem to be offline. Check your connection and try again.',
  'auth/user-disabled': 'This account has been turned off.',
};
const explain = (e: unknown) => MESSAGES[errorCode(e) ?? ''] ?? 'Something went wrong. Please try again.';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      await fn();
    } catch (e) {
      setError(explain(e));
    }
    setBusy(false);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => backend!.signIn(email.trim(), password));
  };
  const reset = () => {
    if (!email.trim()) return setError('Type your email first, then choose "Forgot password".');
    void run(async () => {
      await backend!.resetPassword(email.trim());
      setNote('If that email belongs here, a reset link is on its way.');
    });
  };

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden place-items-center overflow-hidden bg-lilac-soft lg:grid" aria-hidden>
        <Orbits />
      </div>
      <div className="flex flex-col justify-center px-6 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Logo className="mb-8 size-20 lg:hidden" />
          <h1 className="text-4xl sm:text-5xl">{APP_NAME}</h1>
          <p className="mb-10 mt-3 text-lg text-muted">{TAGLINE}</p>
          <form onSubmit={submit} className="space-y-5">
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" className="field" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <div className="relative">
                <input id="password" className="field pr-13" type={show ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" className="icon-btn absolute right-0.5 top-0.5" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff size={19} /> : <Eye size={19} />}</button>
              </div>
            </div>
            <div aria-live="polite">
              {error && <p role="alert" className="font-medium text-strong">{error}</p>}
              {note && <p className="font-medium">{note}</p>}
            </div>
            <button className="btn w-full" disabled={busy}>{busy && <LoaderCircle aria-hidden size={18} className="animate-spin" />}{busy ? 'One moment' : 'Log in'}</button>
            <button type="button" className="min-h-11 w-full font-semibold text-strong" onClick={reset} disabled={busy}>Forgot password</button>
          </form>
        </div>
      </div>
    </main>
  );
}

function Orbits() {
  return (
    <div className="relative grid size-[32rem] place-items-center">
      {[100, 70].map((size, i) => (
        <motion.div key={size} className="absolute rounded-full border-2 border-lilac" style={{ width: `${size}%`, height: `${size}%` }} animate={{ rotate: i ? -360 : 360 }} transition={{ duration: 60 + i * 20, repeat: Infinity, ease: 'linear' }}>
          <span className={`absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 rounded-full ${i ? 'size-8 bg-primary' : 'size-12 bg-lilac'}`} />
        </motion.div>
      ))}
      <Logo className="size-32" />
    </div>
  );
}
