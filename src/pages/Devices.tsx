import jsQR from 'jsqr';
import { ScanLine, ShieldAlert, ShieldCheck, Smartphone } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { AppHeader, ConfirmationDialog, Dialog, useAction, useToast } from '@/components/ui';
import { useWorld } from '@/contexts/AppContext';
import type { Peer } from '@/types';
import { dayOf, formatDay } from '@/utils/dates';

const LABEL = { tofu: 'Not verified yet', verified: 'Verified', pending: 'Waiting for your approval', blocked: 'Removed' };

export function Devices() {
  const { engine, uid, partnerUid, nameOf, peers, devices, deviceId } = useWorld();
  const act = useAction();
  const [checking, setChecking] = useState<Peer | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [approving, setApproving] = useState<Peer | null>(null);
  const theirs = peers.filter((p) => p.uid === partnerUid);
  const status = (p: Peer) => (p.keyChanged ? 'Security key changed. Messages are paused.' : LABEL[p.trust]);
  const actions = (p: Peer) => p.trust === 'pending' ? (
    <button type="button" className="btn" onClick={() => setApproving(p)}>Approve</button>
  ) : p.trust !== 'blocked' && !p.keyChanged ? (
    <button type="button" className="btn-quiet" onClick={() => setChecking(p)}>{p.trust === 'verified' ? 'View' : 'Verify'}</button>
  ) : null;
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-8 sm:py-10">
      <AppHeader title="Devices" />
      <p className="mb-8 text-muted">Each phone or browser has its own encryption key. When you are together, verify each other's devices once. That proves nobody is sitting in between.</p>

      <h2 className="mb-2 text-xl">{nameOf(partnerUid)}'s devices</h2>
      <ul className="panel mb-8 divide-y divide-line">
        {theirs.map((p) => {
          const good = p.trust === 'verified' && !p.keyChanged;
          const Icon = good ? ShieldCheck : ShieldAlert;
          return (
            <li key={p.dev} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <Icon aria-hidden className={good ? 'text-muted' : 'text-strong'} />
              <span className="min-w-40 flex-1"><span className="block font-semibold">{p.name}</span><span className="text-sm text-muted">{status(p)}</span></span>
              {actions(p)}
            </li>
          );
        })}
        {!theirs.length && <li className="p-4 text-muted">{nameOf(partnerUid)} has not signed in yet. Messages you write now will be sent when they do.</li>}
      </ul>
      {theirs.some((p) => p.keyChanged) && <p className="mb-8 rounded-3xl bg-blush p-5">A changed key can mean someone is trying to pose as {nameOf(partnerUid)}. Call them. If they agree, they should remove that device and sign in again.</p>}

      <h2 className="mb-2 text-xl">Your devices</h2>
      <ul className="panel mb-8 divide-y divide-line">
        {[...devices].filter((d) => !d.revokedAt).sort((a, b) => Number(a.id) - Number(b.id)).map((d) => {
          const id = Number(d.id);
          const peer = peers.find((p) => p.uid === uid && p.dev === id);
          return (
            <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <Smartphone aria-hidden className="text-muted" />
              <span className="min-w-40 flex-1"><span className="block font-semibold">{d.name}</span><span className="text-sm text-muted">{id === deviceId ? 'This device' : `Added ${formatDay(dayOf(d.createdAt))}${peer ? `. ${status(peer)}` : ''}`}</span></span>
              {id !== deviceId && <span className="flex gap-2">{peer && actions(peer)}<button type="button" className="min-h-11 px-2 font-semibold text-strong" onClick={() => setRemoving(id)}>Remove</button></span>}
            </li>
          );
        })}
      </ul>

      <h2 className="mb-2 text-xl">Something not decrypting?</h2>
      <p className="mb-3 text-muted">Start fresh encryption sessions. Your history is not affected.</p>
      <button type="button" className="btn-quiet" onClick={() => void act(() => engine.resetSessions(), 'New sessions will start with your next message.')}>Reset sessions</button>

      <Verify peer={checking && (peers.find((p) => p.uid === checking.uid && p.dev === checking.dev) ?? null)} onClose={() => setChecking(null)} />
      <ConfirmationDialog open={!!approving} title="Approve this device?" body={`Only approve "${approving?.name}" if ${approving?.uid === uid ? 'you just signed in on it yourself' : `${nameOf(partnerUid)} told you, by voice or in person, that it is theirs`}.`} action="Approve device" onClose={() => setApproving(null)} onConfirm={() => void act(() => engine.approveDevice(approving!))} />
      <ConfirmationDialog open={removing !== null} title="Remove this device?" body="It will be logged out and its history erased when it next connects. You may be asked to log in again on your other devices." action="Remove device" onClose={() => setRemoving(null)} onConfirm={() => void act(() => engine.revokeDevice(removing!))} />
    </div>
  );
}

function Verify({ peer, onClose }: { peer: Peer | null; onClose: () => void }) {
  const { engine, nameOf } = useWorld();
  const toast = useToast();
  const [qr, setQr] = useState('');
  const [scanning, setScanning] = useState(false);
  const number = peer ? engine.safetyNumber(peer) : null;
  const payload = number?.qr;
  useEffect(() => {
    if (payload) void QRCode.toDataURL(payload, { margin: 1, width: 480, color: { dark: '#352B32', light: '#FFFFFF' } }).then(setQr);
  }, [payload]);
  const close = () => { setScanning(false); onClose(); };
  if (!peer || !number) return <Dialog open={false} onClose={onClose} title="">{null}</Dialog>;
  return (
    <Dialog open onClose={close} title={`Verify ${peer.name}`}>
      {scanning ? (
        <Scanner onCancel={() => setScanning(false)} onCode={async (text) => {
          setScanning(false);
          if (await engine.scan(peer, text)) { toast('Verified. You are talking to the right device.'); close(); }
          else toast('That code does not match. Do not verify until you know why.');
        }} />
      ) : (
        <>
          <p className="text-muted">Open this same screen on {nameOf(peer.uid)}'s device. Scan its code, or check that the numbers are identical.</p>
          {qr && <img src={qr} alt="Verification QR code" className="mx-auto my-4 w-52 rounded-2xl" />}
          <p data-testid="safety-number" aria-label="Safety number" className="mx-auto grid max-w-xs grid-cols-4 gap-x-3 gap-y-1 text-center font-mono text-lg tabular-nums">{number.digits.match(/.{5}/g)!.map((d, i) => <span key={i}>{d}</span>)}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-quiet" onClick={() => setScanning(true)}><ScanLine size={18} aria-hidden /> Scan code</button>
            {peer.trust === 'verified' ? <button type="button" className="btn-quiet" onClick={() => void engine.setVerified(peer, false)}>Clear verification</button> : <button type="button" className="btn" onClick={() => { void engine.setVerified(peer, true); close(); }}>The numbers match</button>}
          </div>
        </>
      )}
    </Dialog>
  );
}

function Scanner({ onCode, onCancel }: { onCode: (t: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const done = useRef(onCode);
  useEffect(() => { done.current = onCode; });
  useEffect(() => {
    let stream: MediaStream | undefined;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const tick = () => {
      const v = video.current;
      if (stopped || !v) return;
      if (v.videoWidth) {
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        ctx.drawImage(v, 0, 0);
        const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        if (hit?.data) { stopped = true; return done.current(hit.data); }
      }
      setTimeout(tick, 150);
    };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(
      (s) => { stream = s; if (stopped) return s.getTracks().forEach((t) => t.stop()); if (video.current) { video.current.srcObject = s; tick(); } },
      () => setError('Allow camera access to scan, or compare the numbers instead.'),
    );
    return () => { stopped = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <div>
      {error ? <p>{error}</p> : <video ref={video} autoPlay muted playsInline className="aspect-square w-full rounded-2xl bg-text object-cover" />}
      <button type="button" className="btn-quiet mt-4 w-full" onClick={onCancel}>Back</button>
    </div>
  );
}
