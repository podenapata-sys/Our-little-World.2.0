import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeAll } from 'vitest';
import { loadSignal } from '@/crypto/signal';

beforeAll(async () => {
  await loadSignal(readFileSync('node_modules/@getmaapp/signal-wasm/signal_wasm_bg.wasm') as unknown as BufferSource);
});
