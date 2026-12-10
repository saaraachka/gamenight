// Platform hooks in one place. Everything is feature-detected and never
// throws. When the app is wrapped with Capacitor, window.Capacitor is present
// and the matching plugin is used instead of the web API:
//   haptics       -> @capacitor/haptics
//   notifyTurn    -> @capacitor/local-notifications
//   shareInvite   -> @capacitor/share
//   keepAwake     -> @capacitor-community/keep-awake
// (Install those plugins in the native project; this file already calls them.)

import { createHaptics } from './haptics.js';
import { createStore } from './ids.js';

const store = createStore();
const cap = () => globalThis.Capacitor?.isNativePlatform?.() ? globalThis.Capacitor : null;
const plugin = (name) => cap()?.Plugins?.[name] || null;

// ---------------------------------------------------------------- haptics

const web = createHaptics({ storageKey: 'gn:haptics' });
const IMPACT = { tick: 'LIGHT', double: 'MEDIUM', triple: 'HEAVY', turn: 'HEAVY' };

export const haptics = {
  get enabled() { return web.enabled; },
  setEnabled: (on) => web.setEnabled(on),
  fire(pattern) {
    if (!web.enabled) return false;
    const H = plugin('Haptics');
    if (H) {
      const style = IMPACT[pattern] || 'LIGHT';
      H.impact({ style }).catch(() => {});
      if (pattern === 'double' || pattern === 'turn') setTimeout(() => H.impact({ style }).catch(() => {}), 160);
      return true;
    }
    return web.fire(pattern);
  },
};

// ---------------------------------------------------------------- "your turn" notification

export const notifications = {
  /** web: 'granted' | 'denied' | 'default' | 'unsupported'; native: 'native' */
  get state() {
    if (plugin('LocalNotifications')) return 'native';
    return 'Notification' in globalThis ? Notification.permission : 'unsupported';
  },
  get wanted() { return store.get('notify', false); },
  async enable() {
    store.set('notify', true);
    const LN = plugin('LocalNotifications');
    if (LN) {
      try { await LN.requestPermissions(); } catch {}
      return true;
    }
    if (!('Notification' in globalThis)) return false;
    try {
      const p = await Notification.requestPermission();
      return p === 'granted';
    } catch {
      return false;
    }
  },
  disable() { store.set('notify', false); },
};

/**
 * Tell the player it's their turn when the app isn't on screen. Only works
 * while the page is alive (background tab, app switched away); a locked phone
 * suspends the page. Real push while locked needs a server and is a native-app
 * feature for later.
 */
export function notifyTurn(text, { tag = 'gn-turn' } = {}) {
  if (!notifications.wanted) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') return;
  const LN = plugin('LocalNotifications');
  if (LN) {
    LN.schedule({ notifications: [{ id: Date.now() % 2147483647, title: 'Game Night', body: text }] }).catch(() => {});
    return;
  }
  try {
    if (globalThis.Notification?.permission !== 'granted') return;
    const show = (reg) => (reg ? reg.showNotification('Game Night', { body: text, tag, renotify: true, icon: 'icons/icon-192.png' }) : new Notification('Game Night', { body: text, tag }));
    if (navigator.serviceWorker?.controller) navigator.serviceWorker.ready.then(show).catch(() => show(null));
    else show(null);
  } catch {}
}

// ---------------------------------------------------------------- share sheet

/** Opens the share sheet; falls back to copying the link. Returns 'shared' | 'copied' | 'failed'. */
export async function shareInvite({ title, text, url }) {
  const S = plugin('Share');
  try {
    if (S) {
      await S.share({ title, text, url, dialogTitle: title });
      return 'shared';
    }
    if (navigator.share) {
      await navigator.share({ title, text, url });
      return 'shared';
    }
  } catch (e) {
    if (e?.name === 'AbortError') return 'cancelled';
  }
  return (await copyText(url)) ? 'copied' : 'failed';
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

// ---------------------------------------------------------------- keep the screen on

let wakeLock = null;
let wanted = false;
export async function keepAwake(on = true) {
  wanted = on;
  const KA = plugin('KeepAwake');
  if (KA) return (on ? KA.keepAwake() : KA.allowSleep()).catch(() => {});
  try {
    if (!on) {
      await wakeLock?.release();
      wakeLock = null;
      return;
    }
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    }
  } catch {}
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wanted) keepAwake(true);
  });
}

// ---------------------------------------------------------------- install

export const isStandalone = () => !!(globalThis.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone || cap());
export const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let deferredPrompt = null;
const installListeners = new Set();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installListeners.forEach((f) => f(true));
  });
}
export const install = {
  get available() { return !!deferredPrompt; },
  onChange(f) { installListeners.add(f); },
  async prompt() {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    const r = await deferredPrompt.userChoice.catch(() => null);
    deferredPrompt = null;
    installListeners.forEach((f) => f(false));
    return r?.outcome === 'accepted';
  },
};
