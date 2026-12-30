import type { Backend } from '@/firebase/backend';
import { MemoryServer } from './memoryServer';

const server = new MemoryServer(['arvin', 'saba']);
const clients = new Map<string, Backend>();

export async function call(uid: string, method: string, args: unknown[]) {
  if (!clients.has(uid)) clients.set(uid, server.client(uid));
  const c = clients.get(uid)!;
  if (method === 'upload') return c.upload(args[0] as string, new Uint8Array(Buffer.from(args[1] as string, 'base64')));
  if (method === 'download') return Buffer.from(await c.download(args[0] as string)).toString('base64');
  return (c[method as 'get'] as (...a: unknown[]) => Promise<unknown>)(...args);
}
