import '@fontsource-variable/figtree';
import '@fontsource-variable/petrona';
import './styles/index.css';
import wasmUrl from '@getmaapp/signal-wasm/signal_wasm_bg.wasm?url';
import { Capacitor } from '@capacitor/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadSignal } from './crypto/signal';
import { applyTheme, watchTheme } from './utils/theme';

applyTheme();
watchTheme();

if (import.meta.env.PROD && 'serviceWorker' in navigator && !Capacitor.isNativePlatform()) {
  void navigator.serviceWorker.register('./sw.js');
}

const root = createRoot(document.getElementById('root')!);
loadSignal(wasmUrl).then(
  () => root.render(<StrictMode><App /></StrictMode>),
  () => root.render(<p style={{ padding: 24 }}>The app could not start its encryption. Please update your browser and reload.</p>),
);
