import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://www.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: https://*.googleapis.com https://*.firebaseio.com https://*.firebasestorage.app https://www.google.com http://127.0.0.1:* ws://127.0.0.1:*",
  'frame-src https://www.google.com https://www.recaptcha.net',
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/** Adds the content policy to the built page and generates the service worker with its file list. */
const shell = (): Plugin => ({
  name: 'olw-shell',
  apply: 'build',
  enforce: 'post',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  generateBundle(_, bundle) {
    const files = ['./', './index.html', './manifest.webmanifest', ...readdirSync('public/icons').map((f) => `./icons/${f}`)];
    const hash = createHash('sha256');
    for (const [name, f] of Object.entries(bundle)) {
      hash.update(name).update(f.type === 'chunk' ? f.code : f.source);
      if (name !== 'index.html' && !name.endsWith('.map')) files.push(`./${name}`);
    }
    const source = readFileSync('src/sw.js', 'utf8')
      .replace('self.__FILES__', JSON.stringify(files))
      .replace('self.__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12)));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
});

/** Browser tests run two real clients against an in-memory server. Used only with `--mode e2e`. */
const testServer = (): Plugin => ({
  name: 'olw-test-server',
  configureServer(server) {
    let ready: Promise<{ call(uid: string, method: string, args: unknown[]): Promise<unknown> }> | undefined;
    server.middlewares.use('/__test', (req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', async () => {
        ready ??= server.ssrLoadModule('/tests/support/httpServer.ts') as never;
        const { uid, method, args } = JSON.parse(body);
        const reply = await (await ready!).call(uid, method, args).then((value) => ({ value }), (e) => ({ error: e.message, code: e.code }));
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(reply));
      });
    });
  },
});

export default defineConfig(({ mode }) => {
  const e2e = mode === 'e2e';
  const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
  return {
    base: process.env.VITE_BASE ?? './',
    plugins: [react(), tailwind(), shell(), ...(e2e ? [testServer()] : [])],
    resolve: {
      alias: [...(e2e ? [{ find: '@/firebase/instance', replacement: at('./tests/support/e2eBackend.ts') }] : []), { find: '@', replacement: at('./src') }],
    },
    build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  };
});
