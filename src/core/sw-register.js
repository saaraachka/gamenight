// Registers the service worker (public/sw.js) in production builds only, so
// development always serves fresh files.
import { ROOT } from './paths.js';

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || import.meta.env?.DEV) return;
  navigator.serviceWorker.register(new URL('sw.js', ROOT), { scope: ROOT.pathname }).catch((e) => console.warn('SW registration failed', e));
}
