// The phone app: home (pick a game or join), the room lobby, the in-game frame
// around a game's phone view, and the menus. Whether this phone hosts the room
// or joined it, the screens are the same; only the host gets the controls.

import '../styles/shell.css';
import '../styles/cards.css';
import { APP_NAME, NET, SLOT, params } from '../core/config.js';
import { createStore, deviceId, randomCode, randomToken, normalizeCode, isCode, cleanName, cleanCat, randomCat } from '../core/ids.js';
import { catImg, catGrid, avatar } from '../core/ui/cats.js';
import { deviceKeys, cryptoAvailable } from '../core/seal.js';
import { loadNet } from '../core/net/index.js';
import { createHost } from '../core/host.js';
import { createClient } from '../core/client.js';
import { createSounds } from '../core/sound.js';
import { haptics, notifications, notifyTurn, shareInvite, copyText, keepAwake, install, isStandalone, isIOS } from '../core/native.js';
import { escapeHtml, setHtml, confirmTwice } from '../core/ui/html.js';
import { registry, COMING_SOON } from '../games/registry.js';
import { registerServiceWorker } from '../core/sw-register.js';
import qrcode from '../vendor/qrcode.mjs';
import { appLink, inviteLink, tvLink } from '../core/paths.js';

const $ = (id) => document.getElementById(id);
const store = createStore();
const sfx = createSounds({ storageKey: 'gn:sound' });

let me = null; // {dev, name, cat}
let keys = null;
let net = null; // Supabase (rooms with friends)
let soloNet = null; // in-browser bus (solo games: no network needed)
let solo = false; // the current session is a solo game
let hubMode = 'solo'; // which button opened the game hub
let roomPage = 'home'; // host, before a game is picked: 'home' (code + players) or 'pick' (game list)
let qrSvgFor = null;
let qrSvg = '';
let session = null; // host or client api
let V = null; // latest view model
let gameView = null; // the game's phone view
let gameViewId = null;
let prevMine = null;
let prevPublic = null;

// ------------------------------------------------------------------ helpers

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  document.body.classList.toggle('in-game', id === 'room');
}

let toastTimer = null;
function toast(text, tone = '') {
  const el = $('toast');
  el.textContent = text;
  el.className = `toast show ${tone}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = `toast ${tone}`), 2600);
}

const inviteUrl = (code) => inviteLink(code);
const tvUrl = () => tvLink();

function setUrl(extra) {
  const u = appLink(extra);
  if (SLOT) u.searchParams.set('slot', SLOT);
  if (params.get('botspeed')) u.searchParams.set('botspeed', params.get('botspeed'));
  history.replaceState(null, '', u);
}

function cue(c) {
  if (!c) return;
  sfx.cue(c);
  if (c.haptic) haptics.fire(c.haptic);
  if (c.flash) {
    flashTurn(c.flash);
    notifyTurn(`${c.flash} · ${registry.get(V?.room?.gameId)?.name || APP_NAME}`);
  }
}

let flashTimer = null;
function flashTurn(text) {
  const f = $('turnFlash');
  f.querySelector('.turn-flash-banner').textContent = text;
  f.hidden = false;
  f.classList.remove('go');
  void f.offsetWidth;
  f.classList.add('go');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => (f.hidden = true), 1700);
}

const unlockAudio = () => sfx.unlock();
window.addEventListener('pointerdown', unlockAudio, { capture: true });

// ------------------------------------------------------------------ boot

async function boot() {
  registerServiceWorker();
  if (!cryptoAvailable()) {
    $('boot').hidden = true;
    return message({ title: 'Needs a secure connection', text: 'Open Game Night over https (or localhost) so it can keep your cards private.', icon: 'bad' });
  }
  keys = await deviceKeys(store);
  me = { dev: deviceId(store), name: store.get('name', ''), cat: cleanCat(store.get('cat')) };
  if (!me.cat) store.set('cat', (me.cat = randomCat())); // a random cat to start; tap it to pick another
  net = await loadNet();
  $('boot').hidden = true;
  setupHome();

  const joinCode = normalizeCode(params.get('join') || params.get('room'));
  const saved = store.get('session');

  if (params.get('host') && registry.get(params.get('host'))) {
    // Dev bench / deep link: ?host=durak&name=Sam[&code=ABCD]
    if (params.get('name')) setName(params.get('name'));
    return createRoom(params.get('host'), normalizeCode(params.get('code')));
  }
  if (saved && (!joinCode || joinCode === saved.code)) return enterRoom(saved.code, saved.role, undefined, { solo: !!saved.solo });
  if (isCode(joinCode)) {
    if (store.get(`host:${joinCode}`)?.token) return enterRoom(joinCode, 'host');
    if (params.get('name')) setName(params.get('name'));
    if (me.name && params.has('autojoin')) return enterRoom(joinCode, 'player');
    return showInvite(joinCode);
  }
  showHome();
}

// ------------------------------------------------------------------ cats

let catPending = 0; // when we last asked the host for a new cat

function renderMyCat() {
  for (const id of ['catBtn', 'inviteCat']) $(id).innerHTML = catImg(me.cat);
}

/** cat -> name for every cat someone else in this room has. */
function takenCats() {
  const taken = new Map();
  for (const p of V?.room?.players || []) if (p.cat && p.dev !== me.dev) taken.set(p.cat, p.name);
  return taken;
}

function renderCatGrid() {
  $('catGrid').innerHTML = catGrid(me.cat, takenCats());
}

function setCat(n) {
  const c = cleanCat(n);
  if (!c || c === me.cat) return;
  if (takenCats().has(c)) return toast(`${takenCats().get(c)} has that cat`, 'bad');
  me.cat = c;
  store.set('cat', c);
  renderMyCat();
  renderCatGrid();
  if (session?.setCat) {
    catPending = Date.now();
    session.setCat(c); // the host has the final say: cats are unique per room
  }
}

/** The host decides our cat (it may have been taken when we joined). Follow it,
 *  unless we've just asked for a different one and the answer isn't back yet. */
function syncMyCat(prev, v) {
  const seat = v.room?.players?.find((p) => p.dev === me.dev);
  if (!seat?.cat || seat.cat === me.cat) {
    if (seat?.cat === me.cat) catPending = 0;
    return;
  }
  if (catPending && Date.now() - catPending < 3000) return;
  const wasSeated = prev?.room?.players?.some((p) => p.dev === me.dev);
  if (!wasSeated && me.cat) toast('Someone already had your cat, so you got this one. Tap it to change.');
  me.cat = seat.cat;
  store.set('cat', me.cat);
  catPending = 0;
  renderMyCat();
}

function openCatPicker() {
  renderCatGrid();
  $('catSheet').hidden = false;
  $('catGrid').querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' });
}

function setupCats() {
  renderMyCat();
  $('catBtn').addEventListener('click', openCatPicker);
  $('inviteCat').addEventListener('click', openCatPicker);
  $('catGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (b) setCat(b.dataset.cat);
  });
  $('catRandom').addEventListener('click', () => setCat(randomCat([...takenCats().keys(), me.cat])));
  $('catClose').addEventListener('click', () => ($('catSheet').hidden = true));
  $('catSheet').addEventListener('click', (e) => { if (e.target.id === 'catSheet') $('catSheet').hidden = true; });
}

function setName(n) {
  me.name = cleanName(n, '');
  store.set('name', me.name);
  $('nameInput').value = me.name;
}

// ------------------------------------------------------------------ home

function setupHome() {
  $('nameInput').value = me.name;
  $('nameInput').addEventListener('input', (e) => setName(e.target.value));
  setupCats();
  $('tvUrl').textContent = tvUrl().replace(/^https?:\/\//, '');

  $('soloBtn').addEventListener('click', () => showHub('solo'));
  $('roomBtn').addEventListener('click', () => {
    if (!requireName()) return;
    createRoom(); // straight into a new room; games are picked inside it
  });
  $('hubBack').addEventListener('click', () => { setUrl({}); showHome(); });
  $('hubGrid').addEventListener('click', (e) => {
    const t = e.target.closest('[data-game]');
    if (!t) return;
    if (hubMode === 'solo') return createSolo(t.dataset.game);
    if (!requireName()) return showHome();
    createRoom(t.dataset.game);
  });

  $('codeInput').addEventListener('input', (e) => (e.target.value = normalizeCode(e.target.value)));
  $('joinForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = normalizeCode($('codeInput').value);
    if (!isCode(code)) return ($('homeError').textContent = 'Room codes are 4 letters.');
    if (!requireName()) return;
    enterRoom(code, store.get(`host:${code}`)?.token ? 'host' : 'player');
  });

  $('inviteForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const n = cleanName($('inviteName').value, '');
    if (!n) return ($('inviteError').textContent = 'Enter your name.');
    setName(n);
    enterRoom($('inviteCode').textContent, 'player');
  });
  $('inviteHome').addEventListener('click', () => { setUrl({}); showHome(); });
  $('msgHome').addEventListener('click', () => leaveToHome());

  const renderInstall = () => ($('installBtn').hidden = !install.available);
  install.onChange(renderInstall);
  renderInstall();
  $('installBtn').addEventListener('click', () => install.prompt());
  $('iosHint').hidden = !(isIOS() && !isStandalone());
}

function gameTiles() {
  const tiles = registry.list().map((g) => `
    <button class="game-tile" data-game="${g.id}" style="--tile-felt:${g.theme.felt}">
      <span class="gt-players">${hubMode === 'solo' ? `${Math.max(0, g.players.min - 1)}+ bot${g.players.min - 1 === 1 ? '' : 's'}` : `${g.players.min}–${g.players.max}`}</span>
      <span class="gt-icon">${g.theme.icon}</span>
      <span class="gt-name">${escapeHtml(g.name)}${g.native ? `<span class="gt-native">${escapeHtml(g.native)}</span>` : ''}</span>
      <span class="gt-blurb">${escapeHtml(g.blurb)}</span>
    </button>`);
  const soon = COMING_SOON.map((g) => `
    <div class="game-tile soon" style="--tile-felt:${g.felt}" aria-disabled="true">
      <span class="gt-players">Soon</span>
      <span class="gt-icon">${g.icon}</span>
      <span class="gt-name">${escapeHtml(g.name)}${g.native ? `<span class="gt-native">${escapeHtml(g.native)}</span>` : ''}</span>
      <span class="gt-blurb">${escapeHtml(g.blurb)}</span>
    </div>`);
  return tiles.join('') + soon.join('');
}

/** The game hub, for a solo game or for opening a room. */
function showHub(mode) {
  hubMode = mode;
  $('hubTitle').textContent = mode === 'solo' ? 'Play solo' : 'Start a room';
  $('hubNote').textContent = mode === 'solo'
    ? 'Pick a game. Bots fill the seats you need; add more before you start.'
    : 'Pick a game to open the room with. Once everyone\'s in, you can switch to any game that fits the group.';
  $('hubGrid').innerHTML = gameTiles();
  show('hub');
}

function requireName() {
  if (me.name) return true;
  $('homeError').textContent = 'Enter your name first.';
  $('nameInput').focus();
  return false;
}

function showHome() {
  $('homeError').textContent = '';
  const last = store.get('lastRoom');
  if (last && Date.now() - last.at < 6 * 3600e3) {
    $('resume').hidden = false;
    $('resume').innerHTML = `<button class="btn" data-code="${last.code}" data-role="${last.role}"><span>Back to room <b class="code-inline">${last.code}</b></span><span>›</span></button>`;
    $('resume').onclick = (e) => {
      const b = e.target.closest('button');
      if (b) enterRoom(b.dataset.code, b.dataset.role);
    };
  } else $('resume').hidden = true;
  show('home');
}

function showInvite(code) {
  $('inviteCode').textContent = code;
  $('inviteName').value = me.name;
  $('inviteError').textContent = '';
  show('invite');
  if (!me.name) $('inviteName').focus();
}

function message({ title, text = '', icon = 'spin', retry = null }) {
  $('msgTitle').textContent = title;
  $('msgText').textContent = text;
  $('msgIcon').className = `spinner ${icon === 'bad' ? 'bad' : icon === 'done' ? 'done' : ''}`;
  $('msgRetry').hidden = !retry;
  $('msgRetry').onclick = retry;
  show('message');
}

// ------------------------------------------------------------------ rooms

async function createRoom(gameId, wantedCode = '') {
  message({ title: 'Opening a room…' });
  unlockAudio();
  let code = null;
  const token = randomToken(24);
  try {
    for (let i = 0; i < 8 && !code; i++) {
      const c = (i === 0 && isCode(wantedCode)) ? wantedCode : randomCode();
      const r = await net.db.createRoom({ code: c, game: gameId || registry.list()[0].id, token, hostKey: keys.publicJwk, hostName: me.name });
      if (r === 'ok') code = c;
    }
  } catch (e) {
    console.error(e);
    return message({ title: "Couldn't open a room", text: 'Check your internet connection and try again.', icon: 'bad', retry: () => createRoom(gameId) });
  }
  if (!code) return message({ title: "Couldn't find a free room code", icon: 'bad', retry: () => createRoom(gameId) });
  store.set(`host:${code}`, { token });
  enterRoom(code, 'host', gameId);
}

/** A game on this phone only: the phone hosts over an in-browser bus, with
 *  enough bots to play. Nothing goes over the network. */
async function createSolo(gameId) {
  message({ title: 'Setting up…' });
  unlockAudio();
  soloNet ||= await loadNet('local');
  const code = randomCode();
  const token = randomToken(24);
  await soloNet.db.createRoom({ code, game: gameId, token, hostKey: keys.publicJwk, hostName: me.name || 'You' });
  store.set(`host:${code}`, { token });
  await enterRoom(code, 'host', gameId, { solo: true });
  const P = registry.get(gameId);
  if (session && P) while (session.view().room.players.length < P.players.min) session.addBot();
}

async function enterRoom(code, role, gameId, opts = {}) {
  closeSession();
  roomPage = 'home';
  solo = !!opts.solo;
  document.body.classList.toggle('solo', solo);
  message({ title: solo ? 'Setting up…' : `Joining ${code}…` });
  store.set('session', { code, role, solo });
  if (!solo) store.set('lastRoom', { code, role, at: Date.now() });
  setUrl(solo ? {} : { room: code });
  const useNet = solo ? (soloNet ||= await loadNet('local')) : net;
  const meHere = solo && !me.name ? { ...me, name: 'You' } : me;
  try {
    if (role === 'host') {
      const token = store.get(`host:${code}`)?.token;
      if (!token) return solo ? leaveToHome() : enterRoom(code, 'player');
      session = await createHost({ code, token, registry, net: useNet, store, me: meHere, keys, gameId });
    } else {
      session = await createClient({ code, role: 'player', net, me, keys });
      session.on('error', (msg) => {
        gameView?.error?.(msg);
        cue({ sound: 'commitError', haptic: 'double' });
      });
    }
  } catch (e) {
    console.error(e);
    return message({ title: "Couldn't reach the room", text: 'Check your internet connection.', icon: 'bad', retry: () => enterRoom(code, role, gameId) });
  }
  session.on('update', onUpdate);
  if (role === 'host') {
    session.on('joined', (name) => toast(`${name} joined`));
    // Test bench only: ?botspeed=0.1 makes bots move ten times faster.
    if ((NET === 'local' || solo) && Number(params.get('botspeed')) > 0) session.setBotSpeed(Number(params.get('botspeed')));
  }
  keepAwake(true);
  onUpdate(session.view());
}

function closeSession() {
  session?.close();
  session = null;
  V = null;
  destroyGameView();
  keepAwake(false);
  $('catSheet').hidden = true;
}

function leaveToHome() {
  const wasSolo = solo;
  closeSession();
  solo = false;
  document.body.classList.remove('solo');
  store.del('session');
  setUrl({});
  if (wasSolo) showHub('solo');
  else showHome();
}

/** Solo: close the game and go back to the game hub. */
async function quitSolo() {
  await session?.endRoom?.();
  leaveToHome();
}

// Back in the foreground: make sure we're current.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') session?.resync?.();
});

// ------------------------------------------------------------------ view model -> screens

function onUpdate(v) {
  const prev = V;
  V = v;
  if (v.status === 'rejected') {
    store.del('session');
    closeSession();
    return message({ title: "Couldn't join", text: v.reason, icon: 'bad' });
  }
  if (v.status === 'not-found') {
    store.del('session');
    store.del('lastRoom');
    closeSession();
    return message({ title: `No room ${v.code}`, text: 'Check the code with whoever invited you.', icon: 'bad' });
  }
  if (v.status === 'closed') {
    store.del('session');
    store.del('lastRoom');
    closeSession();
    return message({ title: 'The room has closed', text: 'Thanks for playing!', icon: 'done' });
  }
  if (!v.room) {
    return message({ title: `Joining ${v.code}…`, text: v.net === 'connected' ? 'Waiting for the host…' : 'Connecting…' });
  }
  if (!v.isHost && v.status === 'waiting') {
    return message({ title: `Joining ${v.code}…`, text: v.hostOnline ? 'Asking the host for a seat…' : `Waiting for ${v.room.hostName || 'the host'} to come back…` });
  }

  show('room');
  const P = registry.get(v.room.gameId);
  document.documentElement.style.setProperty('--felt', P?.theme.felt || '#0f3b3a');
  renderBar(v, P);
  const inLobby = v.room.phase === 'lobby';
  $('lobby').hidden = !inLobby;
  $('stage').hidden = inLobby;
  syncMyCat(prev, v);
  if (!$('catSheet').hidden) renderCatGrid();
  if (inLobby) {
    destroyGameView();
    renderLobby(v, P);
    lobbyCues(prev, v);
  } else {
    renderStage(v, P);
  }
  renderOverBar(v);
  renderPaused(v);
  if (!$('sheet').hidden) renderMenu();
}

function renderBar(v, P) {
  $('barCode').textContent = v.code;
  $('barGame').textContent = v.room && !v.room.chosen ? 'Room' : P ? P.name : '';
  const ok = v.net === 'connected';
  $('netDot').className = `dot ${ok ? 'on' : 'wait'}`;
  const banner = $('netBanner');
  if (!ok) {
    banner.hidden = false;
    banner.className = 'net-banner';
    banner.textContent = v.isHost ? 'Reconnecting… the game continues when you\'re back online.' : 'Reconnecting… your cards are safe.';
  } else if (v.isHost && v.dbError) {
    banner.hidden = false;
    banner.className = 'net-banner note';
    banner.textContent = v.dbError;
  } else banner.hidden = true;
}

// ------------------------------------------------------------------ lobby

function renderLobby(v, P) {
  const room = v.room;
  const host = v.isHost;
  const n = room.players.length;
  const online = (p) => {
    if (p.bot) return true;
    if (p.dev === room.hostDev) return host || v.hostOnline;
    return v.online.has(p.dev);
  };
  const rows = room.players.map((p) => {
    // Once a game is picked, everyone's cat dresses for it (Durak: ushankas…).
    const icon = avatar(p, online(p), { editable: p.id === v.you, game: solo || room.chosen ? room.gameId : null });
    const tags = [p.dev === room.hostDev && !solo ? 'host' : '', p.id === v.you ? 'you' : ''].filter(Boolean).join(', ');
    const tally = room.game && P.tally ? P.tally(room.game, p.id) : ''; // e.g. "durak ×2" from the last game
    const kick = host && p.dev !== room.hostDev ? `<button class="kick" data-kick="${p.id}" aria-label="Remove ${escapeHtml(p.name)}">✕</button>` : '';
    return `<li class="${p.id === v.you ? 'me' : ''}">${icon}<span class="pname">${escapeHtml(p.name)}</span>${tags ? `<small>(${tags})</small>` : ''}<span class="right">${escapeHtml(tally)}</span>${kick}</li>`;
  });
  const fill = !!P.players.fillWithBots; // e.g. Mahjong: empty seats get bots at Start
  // Empty seats only mean something once a game is picked.
  if (solo || room.chosen) for (let i = n; i < P.players.min; i++) rows.push(`<li class="empty">${fill ? 'Empty seat · a bot will sit here' : 'Waiting for players…'}</li>`);

  const games = registry.list();
  const opts = P.options.map((o) => {
    const cur = room.settings[o.key];
    return `<div class="opt"><div class="opt-head"><span>${escapeHtml(o.label)}</span></div>`
      + (o.help ? `<div class="opt-help">${escapeHtml(o.help)}</div>` : '')
      + `<div class="seg ${host ? '' : 'readonly'}" role="radiogroup" aria-label="${escapeHtml(o.label)}">${o.choices.map(([val, label], i) => `<button role="radio" data-opt="${o.key}" data-i="${i}" aria-checked="${val === cur}">${escapeHtml(label)}</button>`).join('')}</div></div>`;
  }).join('');

  let actions = '';
  if (host) {
    const canStart = (fill ? n >= 1 : n >= P.players.min) && n <= P.players.max;
    const short = P.players.min - n;
    actions = `<div class="lobby-actions">
      <button class="btn ghost" data-do="bot" ${n >= P.players.max ? 'disabled' : ''}>＋ Add a bot</button>
      <button class="btn primary big" data-do="start" ${canStart ? '' : 'disabled'}>Start ${escapeHtml(P.name)}${fill && short > 0 ? ` · ${short} bot${short === 1 ? '' : 's'} fill in` : ''}</button>
      <p class="lobby-note">${fill && short > 0 ? `${P.name} is for ${P.players.min}. Bots take any empty seats when you start.` : n < P.players.min ? `${P.name} needs ${P.players.min} to ${P.players.max} players. ${solo ? 'Add a bot.' : 'Short on people? Add a bot.'}` : n > P.players.max ? `Too many players for ${P.name} (max ${P.players.max}). Remove someone or pick another game.` : solo ? 'Ready when you are.' : 'Everyone in? Start when ready.'}</p>
    </div>`;
  } else {
    actions = `<p class="lobby-note">Waiting for ${escapeHtml(room.hostName || 'the host')} to start…</p>`;
  }

  const fits = (g) => n <= g.players.max && (n >= g.players.min || !!g.players.fillWithBots);
  const fitNote = (g) => (fits(g) ? `${g.players.min}–${g.players.max} players` : n > g.players.max ? `Max ${g.players.max} players` : `Needs ${g.players.min}${g.players.fillWithBots ? '' : '+'}`);
  const playersPanel = `<div class="panel"><h3><span>Players</span><span>${n}${room.chosen ? `/${P.players.max}` : ''}</span></h3><ul class="players">${rows.join('')}</ul></div>`;
  const leaveBtn = `<button class="btn ghost" data-do="${solo ? 'solo-back' : 'leave'}">${solo ? 'Quit to games' : host ? 'Close room' : 'Leave room'}</button>`;

  let html;
  if (!solo && !room.chosen) {
    if (host && roomPage === 'pick') {
      // The room's game list: tap one to open its page.
      html = `<div class="lobby-inner">
    <button class="btn ghost back-btn" data-do="room-home">‹ Room</button>
    <h2 class="page-title">Choose a game</h2>
    <p class="muted page-note">${n} in the room. Dimmed games need a different number of players; you can still add bots once you're in.</p>
    <div class="game-grid">${games.map((g) => `
      <button class="game-tile ${fits(g) ? '' : 'unfit'}" data-game="${g.id}" style="--tile-felt:${g.theme.felt}">
        <span class="gt-players">${escapeHtml(fitNote(g))}</span>
        <span class="gt-icon">${g.theme.icon}</span>
        <span class="gt-name">${escapeHtml(g.name)}${g.native ? `<span class="gt-native">${escapeHtml(g.native)}</span>` : ''}</span>
        <span class="gt-blurb">${escapeHtml(g.blurb)}</span>
      </button>`).join('')}</div>
  </div>`;
    } else {
      // The room itself: code and QR first, then who's here.
      const url = inviteUrl(v.code);
      if (qrSvgFor !== url) {
        const q = qrcode(0, 'M');
        q.addData(url);
        q.make();
        qrSvg = q.createSvgTag({ cellSize: 4, margin: 4, scalable: true, alt: `Join link ${url}` });
        qrSvgFor = url;
      }
      html = `<div class="lobby-inner">
    <div class="lobby-hero">
      <div class="lh-game">Room code · hosted by ${escapeHtml(room.hostName || 'the host')}</div>
      <div class="big-code">${[...v.code].map((c) => `<span>${c}</span>`).join('')}</div>
      <div class="room-qr">${qrSvg}</div>
      <div class="invite-row">
        <button class="btn ghost" data-do="share">Send invite link</button>
      </div>
    </div>
    ${playersPanel}
    ${host
      ? '<button class="btn primary big" data-do="choose">Choose a game ›</button>'
      : `<p class="lobby-note">${escapeHtml(room.hostName || 'The host')} is choosing a game…</p>`}
    <p class="tv-hint">Got a TV? Open <b>${escapeHtml(tvUrl().replace(/^https?:\/\//, ''))}</b> and enter <b>${v.code}</b>.${v.tvCount ? ` <span class="dot on"></span> TV connected` : ''}</p>
    ${host && v.dbMissing ? '<p class="tv-hint">Heads-up: the database isn\'t set up yet, so rooms aren\'t saved online. Play works; run <b>supabase/schema.sql</b> to enable refresh recovery.</p>' : ''}
    ${leaveBtn}
  </div>`;
    }
  } else {
    // One game's page: only this game. Back goes to the game list (or, solo, the hub).
    const back = solo ? '<button class="btn ghost back-btn" data-do="solo-back">‹ Games</button>'
      : host ? '<button class="btn ghost back-btn" data-do="unchoose">‹ Games</button>' : '';
    const how = P.howTo ? `<div class="panel how-panel"><h3><span>How to play</span></h3><div class="how-body inline">${P.howTo(room.settings)}</div></div>` : '';
    html = `<div class="lobby-inner">
    ${back}
    <div class="game-head" style="--tile-felt:${P.theme.felt}">
      <span class="gt-icon">${P.theme.icon}</span>
      <div><h2>${escapeHtml(P.name)}${P.native ? ` <span class="gt-native">${escapeHtml(P.native)}</span>` : ''}</h2>
      <p class="muted">${escapeHtml(P.blurb)} · ${P.players.min}–${P.players.max} players</p></div>
    </div>
    ${playersPanel}
    <div class="panel"><h3><span>Settings</span>${host ? '' : '<small class="muted">set by the host</small>'}</h3>${opts || '<p class="muted">No settings for this game.</p>'}</div>
    ${actions}
    ${how}
    ${solo ? '' : `<p class="tv-hint">Room <b>${v.code}</b>${v.tvCount ? ' · <span class="dot on"></span> TV connected' : ''}</p>`}
  </div>`;
  }
  setHtml($('lobby'), html);
}

$('lobby').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !V) return;
  const P = registry.get(V.room.gameId);
  if (b.dataset.kick) return session.removePlayer?.(b.dataset.kick);
  if (b.dataset.game) {
    session.setGame?.(b.dataset.game);
    return $('lobby').scrollTo?.(0, 0);
  }
  if (b.dataset.opt) {
    if (!V.isHost) return;
    const o = P.options.find((x) => x.key === b.dataset.opt);
    return session.setOption(o.key, o.choices[Number(b.dataset.i)][0]);
  }
  switch (b.dataset.do) {
    case 'bot': return session.addBot();
    case 'cat': return openCatPicker();
    case 'solo-back': return quitSolo();
    case 'choose': roomPage = 'pick'; renderLobby(V, P); return $('lobby').scrollTo?.(0, 0);
    case 'room-home': roomPage = 'home'; return renderLobby(V, P);
    case 'unchoose': roomPage = 'pick'; return session.unchooseGame?.();
    case 'start': {
      unlockAudio();
      const err = session.start();
      if (err) toast(err, 'bad');
      return;
    }
    case 'share': return invite();
    case 'qr': return showQr();
    case 'how': return showHowTo();
    case 'leave':
      if (V.isHost) {
        if (!confirmTwice(b, 'Tap again to close the room')) return;
        return session.endRoom().then(leaveToHome);
      }
      return session.leave().then(leaveToHome);
  }
});

function lobbyCues(prev, v) {
  if (prev?.room?.phase === 'lobby' && v.room.players.length > prev.room.players.length) {
    sfx.cue({ sound: 'playerJoin' });
    haptics.fire('tick');
  }
}

async function invite() {
  const P = registry.get(V?.room?.gameId);
  const r = await shareInvite({ title: 'Game Night', text: `Join my ${P?.name || ''} game on Game Night! Room ${V.code}`, url: inviteUrl(V.code) });
  if (r === 'copied') toast('Invite link copied');
  else if (r === 'failed') showQr();
}
$('shareBtn').addEventListener('click', invite);
$('codeChip').addEventListener('click', showQr);

function showHowTo() {
  const P = registry.get(V?.room?.gameId);
  if (!P?.howTo) return;
  $('howTitle').textContent = `How to play ${P.name}`;
  setHtml($('howBody'), P.howTo(V.room.settings));
  $('howBody').scrollTop = 0;
  $('howSheet').hidden = false;
}
$('howClose').addEventListener('click', () => ($('howSheet').hidden = true));

function showQr() {
  if (!V) return;
  const url = inviteUrl(V.code);
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  $('qrBox').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true, alt: `Join link ${url}` });
  $('qrCode').textContent = V.code;
  $('qrUrl').textContent = url;
  $('qrSheet').hidden = false;
}
$('qrClose').addEventListener('click', () => ($('qrSheet').hidden = true));
$('qrSheet').addEventListener('click', (e) => e.target.id === 'qrSheet' && ($('qrSheet').hidden = true));

// ------------------------------------------------------------------ game

function destroyGameView() {
  gameView?.destroy();
  gameView = null;
  gameViewId = null;
  prevMine = null;
  prevPublic = null;
  $('stage').innerHTML = '';
}

function renderStage(v, P) {
  if (!v.mine) return;
  if (gameViewId !== v.room.gameId) {
    destroyGameView();
    const root = document.createElement('div');
    root.className = 'game-root';
    $('stage').append(root);
    gameView = P.createPhoneView(root, {
      send: (a) => send(a),
      cue,
      store,
      isOnline: (pid) => {
        const p = V.room.players.find((x) => x.id === pid);
        if (!p) return false;
        if (p.bot || p.standIn) return true;
        if (p.dev === V.room.hostDev) return V.isHost || V.hostOnline;
        return V.online.has(p.dev);
      },
    });
    gameViewId = v.room.gameId;
  }
  gameView.update(v.mine, { clock: v.clock, sending: v.sending });
  // Sounds: this phone's own cues; the table's too when no TV is in the room.
  for (const c of P.cues.phone(prevMine, v.mine)) cue(c);
  if (!v.tvCount) for (const c of P.cues.table(prevPublic, v.room.game)) sfx.cue(c);
  prevMine = v.mine;
  prevPublic = v.room.game;
}

async function send(action) {
  if (!session) return false;
  if (V.isHost) {
    const err = session.act(action);
    if (err) {
      gameView?.error?.(err);
      cue({ sound: 'commitError', haptic: 'double' });
    }
    return true;
  }
  return session.act(action);
}

function renderOverBar(v) {
  const bar = $('overBar');
  const over = v.room.phase === 'over';
  // Between rounds of a longer match (a Scopa hand): the host moves things on.
  const I = registry.get(v.room.gameId)?.interlude;
  const between = !over && v.room.phase === 'playing' && !!v.room.game && !!I?.is(v.room.game);
  bar.hidden = !over && !between;
  if (between) {
    return setHtml(bar, v.isHost
      ? `<button class="btn primary" data-do="next">${escapeHtml(I.label)}</button><button class="btn ghost" data-do="lobby">Game setup</button>`
      : `<div class="waiting">Waiting for ${escapeHtml(v.room.hostName || 'the host')} ${escapeHtml(I.waiting || 'to carry on')}…</div>`);
  }
  if (!over) return;
  // Games where every hand stands alone (Mahjong) can call it "Next hand".
  const A = registry.get(v.room.gameId)?.again || { label: 'Deal again', waiting: 'to deal again' };
  setHtml(bar, v.isHost
    ? `<button class="btn primary" data-do="again">${escapeHtml(A.label)}</button><button class="btn ghost" data-do="lobby">Game setup</button>`
    : `<div class="waiting">Waiting for ${escapeHtml(v.room.hostName || 'the host')} ${escapeHtml(A.waiting)}…</div>`);
}
$('overBar').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-do]');
  if (!b || !V?.isHost) return;
  if (b.dataset.do === 'again' || b.dataset.do === 'next') {
    const err = b.dataset.do === 'next' ? session.nextRound() : session.dealAgain();
    if (err) toast(err, 'bad');
  } else if (V.room.phase === 'over' || confirmTwice(b, 'Tap again to end the match')) session.toLobby();
});

function renderPaused(v) {
  const el = $('paused');
  el.hidden = !v.paused;
  if (v.paused) $('pausedText').textContent = `Waiting for ${v.room.hostName || 'the host'} to come back. Their phone runs the game; it carries on as soon as they reopen Game Night.`;
}

// ------------------------------------------------------------------ menu

function renderMenu() {
  if (!V?.room) return;
  const P = registry.get(V.room.gameId);
  const host = V.isHost;
  const inGame = V.room.phase !== 'lobby';
  const parts = [];
  parts.push(`<div class="menu-group"><h4>This phone</h4>
    <button class="menu-item ${sfx.muted ? '' : 'on'}" data-m="sound">Sound<span class="state">${sfx.muted ? 'Off' : 'On'}</span></button>
    <button class="menu-item ${haptics.enabled ? 'on' : ''}" data-m="haptics">Vibration<span class="state">${haptics.enabled ? 'On' : 'Off'}</span></button>
    <button class="menu-item ${notifications.wanted ? 'on' : ''}" data-m="notify">Notify me when it's my turn<span class="state">${notifications.wanted ? (notifications.state === 'denied' ? 'Blocked' : 'On') : 'Off'}</span></button>
  </div>`);
  parts.push(solo
    ? `<div class="menu-group"><h4>${escapeHtml(P.name)}</h4>
    ${P.howTo ? `<button class="menu-item" data-m="how">How to play ${escapeHtml(P.name)}<span class="state">›</span></button>` : ''}
  </div>`
    : `<div class="menu-group"><h4>Room ${V.code}</h4>
    <button class="menu-item" data-m="invite">Invite friends<span class="state">›</span></button>
    <button class="menu-item" data-m="qr">Show QR code<span class="state">›</span></button>
    ${P.howTo ? `<button class="menu-item" data-m="how">How to play ${escapeHtml(P.name)}<span class="state">›</span></button>` : ''}
  </div>`);
  if (host && inGame) {
    const live = P.options.filter((o) => o.live);
    const liveHtml = live.map((o) => `<div class="opt"><div class="opt-head"><span>${escapeHtml(o.label)}</span></div><div class="seg">${o.choices.map(([val, label], i) => `<button role="radio" data-opt="${o.key}" data-i="${i}" aria-checked="${val === V.room.settings[o.key]}">${escapeHtml(label)}</button>`).join('')}</div></div>`).join('');
    const away = V.room.players.filter((p) => !p.bot && p.dev !== V.room.hostDev && (p.standIn || !V.online.has(p.dev)));
    const awayHtml = away.map((p) => `<button class="menu-item ${p.standIn ? 'on' : ''}" data-standin="${p.id}" data-on="${p.standIn ? '' : '1'}">Bot plays for ${escapeHtml(p.name)}<span class="state">${p.standIn ? 'On' : 'Off'}</span></button>`).join('');
    parts.push(`<div class="menu-group"><h4>Host</h4>${liveHtml}${awayHtml}
      <button class="menu-item danger" data-m="lobby">Back to game setup (ends this game)<span class="state">›</span></button>
    </div>`);
  }
  parts.push(`<div class="menu-group">${solo
    ? '<button class="menu-item danger" data-m="quit">Quit to games<span class="state">›</span></button>'
    : host
    ? '<button class="menu-item danger" data-m="end">Close the room for everyone<span class="state">›</span></button>'
    : '<button class="menu-item danger" data-m="leave">Leave room<span class="state">›</span></button>'}</div>`);
  setHtml($('sheetBody'), parts.join(''));
}

$('menuBtn').addEventListener('click', () => {
  renderMenu();
  $('sheet').hidden = false;
});
$('sheetClose').addEventListener('click', () => ($('sheet').hidden = true));
$('sheet').addEventListener('click', async (e) => {
  if (e.target.id === 'sheet') return ($('sheet').hidden = true);
  const b = e.target.closest('button');
  if (!b || !V) return;
  if (b.dataset.opt && V.isHost) {
    const o = registry.get(V.room.gameId).options.find((x) => x.key === b.dataset.opt);
    session.setOption(o.key, o.choices[Number(b.dataset.i)][0]);
    return;
  }
  if (b.dataset.standin) return session.setStandIn(b.dataset.standin, !!b.dataset.on);
  switch (b.dataset.m) {
    case 'sound':
      sfx.setMuted(!sfx.muted);
      unlockAudio();
      if (!sfx.muted) sfx.cue({ sound: 'snap' });
      break;
    case 'haptics':
      haptics.setEnabled(!haptics.enabled);
      haptics.fire('tick');
      break;
    case 'notify':
      if (notifications.wanted) notifications.disable();
      else if (!(await notifications.enable())) toast(isIOS() && !isStandalone() ? 'On iPhone, add Game Night to your Home Screen first' : 'Notifications are blocked for this site', 'bad');
      break;
    case 'invite':
      $('sheet').hidden = true;
      return invite();
    case 'qr':
      $('sheet').hidden = true;
      return showQr();
    case 'how':
      $('sheet').hidden = true;
      return showHowTo();
    case 'lobby':
      if (!confirmTwice(b, 'Tap again to end this game')) return;
      $('sheet').hidden = true;
      return session.toLobby();
    case 'quit':
      if (V.room.phase !== 'lobby' && !confirmTwice(b, 'Tap again to quit this game')) return;
      $('sheet').hidden = true;
      return quitSolo();
    case 'end':
      if (!confirmTwice(b, 'Tap again: close for everyone')) return;
      $('sheet').hidden = true;
      return session.endRoom().then(leaveToHome);
    case 'leave':
      if (!confirmTwice(b, 'Tap again to leave')) return;
      $('sheet').hidden = true;
      return session.leave().then(leaveToHome);
  }
  renderMenu();
});

boot().catch((e) => {
  console.error(e);
  $('boot').hidden = true;
  message({ title: 'Something went wrong', text: String(e?.message || e), icon: 'bad', retry: () => location.reload() });
});

window.__gn = { get view() { return V; }, get session() { return session; } };
