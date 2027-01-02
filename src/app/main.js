// The phone app: home (pick a game or join), the room lobby, the in-game frame
// around a game's phone view, and the menus. Whether this phone hosts the room
// or joined it, the screens are the same; only the host gets the controls.

import '../styles/shell.css';
import '../styles/cards.css';
import { APP_NAME, NET, SLOT, params } from '../core/config.js';
import { createStore, deviceId, randomCode, randomToken, normalizeCode, isCode, cleanName, cleanCat, randomCat } from '../core/ids.js';
import { catImg, catGrid, avatar } from '../core/ui/cats.js';
import { gameArt } from '../core/ui/game-art.js';
import { icon } from '../core/ui/icons.js';
import { createReactor } from '../core/ui/reactions.js';
import { deviceKeys, cryptoAvailable } from '../core/seal.js';
import { loadNet } from '../core/net/index.js';
import { createHost } from '../core/host.js';
import { createClient } from '../core/client.js';
import { createSounds } from '../core/sound.js';
import { haptics, notifications, notifyTurn, shareInvite, copyText, keepAwake, install, isStandalone, isIOS } from '../core/native.js';
import { escapeHtml, setHtml, confirmTwice, plural } from '../core/ui/html.js';
import { standingsHtml, ordinal } from '../core/ui/standings.js';
import { createRemote } from '../core/ui/remote.js';
import { GAME_CONTROLS } from '../core/ui/remote-targets.js';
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
let reactor = null; // cat reactions on this phone's table
let prevMine = null;
let prevPublic = null;

// ------------------------------------------------------------------ helpers

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  document.body.classList.toggle('in-game', id === 'room' && !!V?.room && V.room.phase !== 'lobby');
}

/** The accent colour follows the game on screen (see tokens.css). */
function setGameTheme(gameId) {
  if (gameId) document.body.dataset.game = gameId;
  else delete document.body.dataset.game;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = gameId ? getComputedStyle(document.body).getPropertyValue('--g').trim() || '#FFFAF1' : '#FFFAF1';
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
  history.replaceState(history.state, '', u); // keeps the TV remote's Back entry (core/ui/remote.js)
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
window.addEventListener('keydown', unlockAudio, { capture: true }); // a TV remote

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
  $('catFace').innerHTML = catImg(me.cat, { eager: true });
  $('inviteCat').innerHTML = catImg(me.cat, { eager: true });
  // The home screen's two ways to play: you alone with bots, or you and friends.
  const friends = [7, 13, 4, 15].filter((c) => c !== me.cat).slice(0, 2);
  $('soloCats').innerHTML = catImg(me.cat, { eager: true });
  $('roomCats').innerHTML = [friends[0], me.cat, friends[1]].map((c) => catImg(c, { eager: true })).join('');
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
  if (document.activeElement !== $('nameInput')) $('nameInput').value = me.name;
}

// ------------------------------------------------------------------ home

function setupHome() {
  $('nameInput').value = me.name;
  $('nameInput').addEventListener('input', (e) => { setName(e.target.value); $('homeError').textContent = ''; });
  $('nameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  setupCats();
  $('tvUrl').textContent = tvUrl().replace(/^https?:\/\//, '');

  $('soloBtn').addEventListener('click', () => showHub('solo'));
  $('roomBtn').addEventListener('click', () => {
    if (!requireName()) return;
    createRoom(); // straight into a new room; games are picked inside it
  });
  $('hubBack').addEventListener('click', () => { setUrl({}); showHome(); });
  swipeKinds($('hub'));
  swipeKinds($('lobby'), () => !!$('lobby').querySelector('.kind-tabs'));
  $('hubGrid').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-kind]');
    if (tab) return openKind(tab.dataset.kind);
    const t = e.target.closest('[data-game]');
    if (!t) return;
    if (hubMode === 'solo') return createSolo(t.dataset.game);
    if (!requireName()) return showHome();
    createRoom(t.dataset.game);
  });

  $('codeInput').addEventListener('input', (e) => { e.target.value = normalizeCode(e.target.value); $('homeError').textContent = ''; });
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
  $('msgPick').addEventListener('click', (e) => {
    const b = e.target.closest('[data-seat]');
    if (!b) return;
    session?.claimSeat?.(b.dataset.seat || null);
    b.disabled = true;
  });

  const renderInstall = () => ($('installBtn').hidden = !install.available);
  install.onChange(renderInstall);
  renderInstall();
  $('installBtn').addEventListener('click', () => install.prompt());
  $('iosHint').hidden = !(isIOS() && !isStandalone());
}

const hasBots = (g) => g.players.bots !== false;
/** The settings that apply here: some only matter with other people. */
const optionsFor = (P) => P.options.filter((o) => !(solo && o.multi));
const playerCount = (g) => (g.players.min === g.players.max ? `${g.players.min}` : `${g.players.min}–${g.players.max}`);

/** One game card: accent colour, player-count badge, the game's picture, its name. */
function gameCard(g, { note = '', unfit = false, count = playerCount(g) } = {}) {
  return `<button class="game-card${unfit ? ' unfit' : ''}" data-game="${g.id}" aria-label="${escapeHtml(g.name)}, ${count} players">
      <span class="gc-count">${icon('person')}${note ? escapeHtml(note) : count}</span>
      ${gameArt(g.id, 'gc-art')}
      <span class="gc-name"><b>${escapeHtml(g.name)}</b>${g.native ? `<small lang="${g.nativeLang || ''}">${escapeHtml(g.native)}</small>` : ''}</span>
    </button>`;
}

/** Every game, one tab per type. `opts(g)` adjusts a card. */
let kind = store.get('kind') || '';
function gameTabs(opts = () => ({})) {
  const all = registry.sections();
  const open = all.find((s) => s.kind === kind) || all[0];
  return `<div class="kind-tabs" role="tablist" aria-label="Types of games">${all.map((s) => `<button type="button" role="tab" id="tab-${s.kind}" data-kind="${s.kind}" aria-selected="${s === open}" aria-controls="kindPanel">${escapeHtml(s.label)}</button>`).join('')}</div>
  <div id="kindPanel" class="kind-panel" role="tabpanel" aria-labelledby="tab-${open.kind}"><div class="game-grid">${open.games.map((g) => gameCard(g, opts(g))).join('')}</div></div>`;
}
function openKind(k) {
  if (!registry.sections().some((s) => s.kind === k)) return;
  kind = k;
  store.set('kind', k);
  if (!$('hub').hidden) setHtml($('hubGrid'), gameTabs());
  else if (V?.room) renderLobby(V, registry.get(V.room.gameId));
}
/** A sideways swipe anywhere on the list goes to the next tab. */
function swipeKinds(el, listening = () => true) {
  let from = null;
  el.addEventListener('touchstart', (e) => { from = e.touches.length === 1 && listening() ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (!from) return;
    const dx = e.changedTouches[0].clientX - from[0];
    const dy = e.changedTouches[0].clientY - from[1];
    from = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    const all = registry.sections().map((s) => s.kind);
    const next = all[Math.max(0, all.indexOf(kind)) + (dx < 0 ? 1 : -1)];
    if (next) openKind(next);
  });
}

/** The game hub, for a solo game or for opening a room. */
function showHub(mode) {
  hubMode = mode;
  setGameTheme(null);
  $('hubTitle').textContent = mode === 'solo' ? 'Play solo' : 'Start a room';
  $('hubNote').textContent = mode === 'solo'
    ? 'Pick a game. Bots fill the seats where a game needs them; you can add more before you start.'
    : 'Pick a game to open the room with. Once everyone\'s in, you can switch to any game that fits the group.';
  setHtml($('hubGrid'), gameTabs());
  $('hub').querySelector('.home-scroll').scrollTop = 0;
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
  setGameTheme(null);
  renderMyCat();
  const last = store.get('lastRoom');
  if (last && Date.now() - last.at < 6 * 3600e3) {
    $('resume').hidden = false;
    $('resume').innerHTML = `<button class="btn" data-code="${last.code}" data-role="${last.role}"><span>Back to room <b class="code-inline">${last.code}</b></span>${icon('next')}</button>`;
    $('resume').onclick = (e) => {
      const b = e.target.closest('button');
      if (b) enterRoom(b.dataset.code, b.dataset.role);
    };
  } else $('resume').hidden = true;
  show('home');
}

function showInvite(code) {
  setGameTheme(null);
  $('inviteCode').textContent = code;
  $('inviteName').value = me.name;
  $('inviteError').textContent = '';
  show('invite');
  if (!me.name) $('inviteName').focus();
}

function message({ title, text = '', icon = 'spin', retry = null, retryLabel = 'Try again', pick = '' }) {
  $('msgTitle').textContent = title;
  $('msgText').textContent = text;
  $('msgIcon').className = `spinner ${icon === 'bad' ? 'bad' : icon === 'done' ? 'done' : ''}`;
  $('msgRetry').hidden = !retry;
  $('msgRetry').textContent = retryLabel;
  setHtml($('msgPick'), pick);
  $('msgPick').hidden = !pick;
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
    session.on('back', (name) => toast(`${name} is back`));
    session.on('held', (name) => toast(`${name} is waiting to get in. They can join at the lobby.`));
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
    const removed = /removed you/.test(v.reason);
    return message({
      title: removed ? 'You’re out of the room' : "Couldn't join",
      text: removed ? 'The host removed you. If that was a mistake, you can go straight back in.' : v.reason,
      icon: 'bad',
      retry: () => enterRoom(v.code, 'player'),
      retryLabel: removed ? 'Rejoin' : 'Try again',
    });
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
    if (v.hold && v.hostOnline) {
      const { seats, fresh, reason } = v.hold;
      const pick = seats.length
        ? seats.map((p) => `<button class="btn" data-seat="${escapeHtml(p.id)}">${catImg(p.cat)}<span>I’m ${escapeHtml(p.name)}</span></button>`).join('')
          + (fresh ? '<button class="btn quiet" data-seat="">I’m new here</button>' : '')
        : '';
      return message({ title: seats.length ? 'Welcome back?' : 'Almost in', text: reason, pick });
    }
    return message({ title: `Joining ${v.code}…`, text: v.hostOnline ? 'Asking the host for a seat…' : `Waiting for ${v.room.hostName || 'the host'} to come back…` });
  }

  const P = registry.get(v.room.gameId);
  setGameTheme(solo || v.room.chosen ? v.room.gameId : null);
  show('room');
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
  $('barGame').textContent = v.room && !v.room.chosen && !solo ? 'Room' : P ? P.name : '';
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

/** One lobby option: a toggle for on/off choices, a segmented control otherwise. */
function optionHtml(o, cur, host) {
  const bool = o.choices.length === 2 && o.choices.every(([val]) => typeof val === 'boolean');
  const label = `<span>${escapeHtml(o.label)}${o.help ? `<span class="opt-help">${escapeHtml(o.help)}</span>` : ''}</span>`;
  if (bool) {
    const i = o.choices.findIndex(([val]) => val === cur);
    const other = o.choices.findIndex(([val]) => val !== cur);
    const on = cur === true;
    return `<div class="opt inline"><div class="opt-head">${label}</div>`
      + `<button class="toggle ${host ? '' : 'readonly'}" role="switch" aria-checked="${on}" aria-label="${escapeHtml(o.label)}: ${escapeHtml(o.choices[i]?.[1] || '')}" data-opt="${o.key}" data-i="${other}"></button></div>`;
  }
  return `<div class="opt"><div class="opt-head">${label}</div>`
    + `<div class="seg ${o.choices.length > 4 ? 'many ' : ''}${host ? '' : 'readonly'}" role="radiogroup" aria-label="${escapeHtml(o.label)}">${o.choices.map(([val, lbl], i) => `<button role="radio" data-opt="${o.key}" data-i="${i}" aria-checked="${val === cur}">${escapeHtml(lbl)}</button>`).join('')}</div></div>`;
}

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
    const icon_ = avatar(p, online(p), { editable: p.id === v.you, game: solo || room.chosen ? room.gameId : null });
    const tags = [p.id === v.you && p.name !== 'You' ? 'You' : '', p.dev === room.hostDev && !solo ? 'Host' : '', p.bot ? 'Bot' : ''].filter(Boolean).join(' · ');
    const tally = room.game && P.tally ? P.tally(room.game, p.id) : ''; // e.g. "durak ×2" from the last game
    const kick = host && p.dev !== room.hostDev ? `<button class="kick" data-kick="${p.id}" aria-label="Remove ${escapeHtml(p.name)}">${icon('close')}</button>` : '';
    return `<li class="${p.id === v.you ? 'me' : ''}">${icon_}<span class="pname">${escapeHtml(p.name)}</span>${tags ? `<small>${tags}</small>` : ''}${tally ? `<span class="right">${escapeHtml(tally)}</span>` : ''}${kick}</li>`;
  });
  const fill = !!P.players.fillWithBots; // e.g. Mahjong: empty seats get bots at Start
  // Empty seats only mean something once a game is picked.
  if (solo || room.chosen) for (let i = n; i < P.players.min; i++) rows.push(`<li class="empty">${fill ? 'Empty seat. A bot sits here.' : 'Waiting for a player…'}</li>`);

  const opts = optionsFor(P).map((o) => optionHtml(o, room.settings[o.key], host)).join('');

  let actions = '';
  if (host) {
    const canStart = (fill ? n >= 1 : n >= P.players.min) && n <= P.players.max;
    const short = P.players.min - n;
    actions = `<div class="lobby-actions">
      ${hasBots(P) ? `<button class="btn" data-do="bot" ${n >= P.players.max ? 'disabled' : ''}>${icon('plus')}Bot</button>` : ''}
      <button class="btn primary" data-do="start" ${canStart ? '' : 'disabled'}>Start ${escapeHtml(P.name)}</button>
      <p class="lobby-note">${fill && short > 0 ? `${P.name} is for ${P.players.min}. ${short === 1 ? 'A bot takes the empty seat' : `${short} bots take the empty seats`} when you start.` : n < P.players.min ? `${P.name} needs ${P.players.min} to ${P.players.max} players. ${solo ? 'Add a bot.' : 'Short on people? Add a bot.'}` : n > P.players.max ? `Too many players for ${P.name} (max ${P.players.max}). Remove someone or pick another game.` : solo ? 'Ready when you are.' : 'Everyone in? Start when ready.'}</p>
    </div>`;
  } else {
    actions = `<p class="lobby-note">Waiting for ${escapeHtml(room.hostName || 'the host')} to start…</p>`;
  }

  // Bots leave when a game without them is picked, so only people count there.
  const people = room.players.filter((p) => !p.bot).length;
  const fits = (g) => (hasBots(g) ? n : people) <= g.players.max && (n >= g.players.min || !!g.players.fillWithBots);
  const fitNote = (g) => (fits(g) ? '' : n > g.players.max ? `Max ${g.players.max}` : `Needs ${g.players.min}`);
  const playersPanel = `<section class="section"><div class="section-head"><h2>Players</h2><span class="count">${n}${room.chosen || solo ? ` of ${P.players.max}` : ''}</span></div><ul class="players tiles">${rows.join('')}</ul></section>`;
  const night = solo ? null : room.night;
  const nightPanel = night ? `<section class="section"><div class="section-head"><h2>Tonight</h2><span class="count">${plural(night.games, 'game')}</span></div>${standingsHtml(night, { me: room.players.find((p) => p.id === v.you)?.dev })}</section>` : '';
  const leaveBtn = `<button class="btn quiet" data-do="${solo ? 'solo-back' : 'leave'}">${solo ? 'Quit to games' : host ? 'Close room' : 'Leave room'}</button>`;

  let html;
  if (!solo && !room.chosen) {
    if (host && roomPage === 'pick') {
      // The room's game list: tap one to open its page.
      html = `<div class="lobby-inner">
    <div><button class="btn back-btn" data-do="room-home">${icon('back')}Room</button></div>
    <h1 class="page-title">Choose a game</h1>
    <p class="muted page-note">${n} in the room. Dimmed games need a different number of players; you can still add bots once you're in.</p>
    <div class="game-sections">${gameTabs((g) => ({ note: fitNote(g), unfit: !fits(g) }))}</div>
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
        <button class="btn small" data-do="share">${icon('share')}Send invite link</button>
      </div>
    </div>
    ${playersPanel}
    ${nightPanel}
    ${host
      ? `<button class="btn primary big" data-do="choose">Choose a game${icon('next')}</button>`
      : `<p class="lobby-note">${escapeHtml(room.hostName || 'The host')} is choosing a game…</p>`}
    <p class="tv-hint">Got a TV? Open <b>${escapeHtml(tvUrl().replace(/^https?:\/\//, ''))}</b> and enter <b>${v.code}</b>.${v.tvCount ? ' <span class="dot on"></span> TV connected' : ''}</p>
    ${host && v.dbMissing ? '<p class="tv-hint">Heads-up: the database isn\'t set up yet, so rooms aren\'t saved online. Play works; run <b>supabase/schema.sql</b> to enable refresh recovery.</p>' : ''}
    ${leaveBtn}
  </div>`;
    }
  } else {
    // One game's page: only this game. Back goes to the game list (or, solo, the hub).
    const back = solo ? `<button class="btn back-btn" data-do="solo-back">${icon('back')}Games</button>`
      : host ? `<button class="btn back-btn" data-do="unchoose">${icon('back')}Games</button>` : '';
    const how = P.howTo ? `<section class="section how-panel"><div class="section-head"><h2>How to play</h2></div><div class="how-body inline">${P.howTo(room.settings)}</div></section>` : '';
    html = `<div class="lobby-inner">
    <div class="game-hero${back ? ' has-back' : ''}">
      ${back}
      <div class="gh-text">
        <h2>${escapeHtml(P.name)}${P.native ? `<span class="gh-native">${escapeHtml(P.native)}</span>` : ''}</h2>
        <div class="gh-meta"><span class="tag">${icon('person')}${playerCount(P)} players</span>${solo ? '' : `<span class="tag">Room ${v.code}</span>`}${v.tvCount ? `<span class="tag">${icon('tv')}TV on</span>` : ''}</div>
      </div>
      ${gameArt(P.id, 'gh-art')}
    </div>
    <p class="lobby-blurb">${escapeHtml(P.blurb)}</p>
    ${solo && !hasBots(P) ? '' : playersPanel}
    <section class="section"><div class="section-head"><h2>Settings</h2>${host ? '' : '<small>Set by the host</small>'}</div>${opts ? `<div class="settings">${opts}</div>` : '<p class="muted">No settings for this game.</p>'}</section>
    ${how}
    ${solo ? '' : leaveBtn}
    ${actions}
  </div>`;
  }
  setHtml($('lobby'), html);
}

$('lobby').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !V) return;
  const P = registry.get(V.room.gameId);
  if (b.dataset.kick) return session.removePlayer?.(b.dataset.kick);
  if (b.dataset.kind) return openKind(b.dataset.kind);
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
      if (P.ready && !P.ready()) { // still loading (the word games' dictionary)
        const s = session;
        b.disabled = true;
        b.textContent = 'Loading words…';
        return P.prepare().then(() => {
          if (session !== s || V?.room?.phase !== 'lobby') return;
          const err = session.start();
          if (err) toast(err, 'bad');
        }, () => {
          toast('Couldn’t load the word list. Check your connection and try again.', 'bad');
          $('lobby')._html = null;
          if (V?.room?.phase === 'lobby') renderLobby(V, registry.get(V.room.gameId));
        });
      }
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
      return leaveRoom();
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
  reactor?.destroy();
  reactor = null;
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
      catOf: (pid) => V.room.players.find((x) => x.id === pid)?.cat || null,
      isOnline: (pid) => {
        const p = V.room.players.find((x) => x.id === pid);
        if (!p) return false;
        if (p.bot || (p.standIn && hasBots(P))) return true;
        if (p.dev === V.room.hostDev) return V.isHost || V.hostOnline;
        return V.online.has(p.dev);
      },
    });
    gameViewId = v.room.gameId;
    reactor = createReactor(root, (pid) => V?.room?.players.find((x) => x.id === pid)?.cat || null);
  }
  gameView.update(v.mine, { clock: v.clock, sending: v.sending, tv: v.tvCount > 0, host: v.isHost });
  reactor?.update(prevPublic, v.room.game);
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
  const row = solo ? null : v.room.night?.rows.find((r) => r.dev === v.room.players.find((p) => p.id === v.you)?.dev);
  const nightLine = row && v.room.night.last === v.room.gameId ? `<button class="night-line" data-do="standings">Tonight: ${row.gain ? `+${row.gain}, ` : ''}you’re ${ordinal(row.place)} with ${row.points}</button>` : '';
  // Games where every hand stands alone (Mahjong) can call it "Next hand".
  const A = registry.get(v.room.gameId)?.again || { label: 'Deal again', waiting: 'to deal again' };
  setHtml(bar, nightLine + (v.isHost
    ? `<button class="btn primary" data-do="again">${escapeHtml(A.label)}</button><button class="btn ghost" data-do="lobby">Game setup</button>`
    : `<div class="waiting">Waiting for ${escapeHtml(v.room.hostName || 'the host')} ${escapeHtml(A.waiting)}…</div>`));
}
$('overBar').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-do]');
  if (b?.dataset.do === 'standings') {
    renderMenu();
    $('sheet').hidden = false;
    return $('menuNight')?.scrollIntoView({ block: 'start' });
  }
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
  $('pausedLeave').hidden = !v.paused || v.isHost || solo;
}

/** A player leaves: tell the host if it's there. Home keeps a Back to room button, in case it was a slip. */
async function leaveRoom() {
  try { await session?.leave?.(); } catch {}
  leaveToHome();
}
$('pausedLeave').addEventListener('click', (e) => {
  if (!confirmTwice(e.currentTarget, 'Tap again to leave')) return;
  leaveRoom();
});

// ------------------------------------------------------------------ menu

function renderMenu() {
  if (!V?.room) return;
  const P = registry.get(V.room.gameId);
  const host = V.isHost;
  const inGame = V.room.phase !== 'lobby';
  const sw = (on, label) => `<span class="toggle" role="switch" aria-checked="${on}" aria-label="${label}"></span>`;
  const go = (text = '') => `<span class="state">${text}${icon('next')}</span>`;
  const parts = [];
  parts.push(`<div class="menu-group"><h4>This phone</h4>
    <button class="menu-item" data-m="sound">Sound${sw(!sfx.muted, 'Sound')}</button>
    <button class="menu-item" data-m="haptics">Vibration${sw(haptics.enabled, 'Vibration')}</button>
    <button class="menu-item" data-m="notify"><span>Notify me on my turn${notifications.wanted && notifications.state === 'denied' ? ' <small class="muted">(blocked)</small>' : ''}</span>${sw(notifications.wanted && notifications.state !== 'denied', 'Notify me on my turn')}</button>
  </div>`);
  parts.push(solo
    ? (P.howTo ? `<div class="menu-group"><h4>${escapeHtml(P.name)}</h4>
    <button class="menu-item" data-m="how">How to play${go()}</button>
  </div>` : '')
    : `<div class="menu-group"><h4>Room ${V.code}</h4>
    <button class="menu-item" data-m="invite">Invite friends${go()}</button>
    <button class="menu-item" data-m="qr">Show QR code${go()}</button>
    ${P.howTo ? `<button class="menu-item" data-m="how">How to play ${escapeHtml(P.name)}${go()}</button>` : ''}
  </div>`);
  if (!solo && V.room.night) parts.push(`<div class="menu-group" id="menuNight"><h4>Tonight · ${plural(V.room.night.games, 'game')}</h4>${standingsHtml(V.room.night, { me: V.room.players.find((p) => p.id === V.you)?.dev })}</div>`);
  if (host && inGame) {
    const live = optionsFor(P).filter((o) => o.live);
    const liveHtml = live.map((o) => optionHtml(o, V.room.settings[o.key], true)).join('');
    const away = !hasBots(P) ? [] : V.room.players.filter((p) => !p.bot && p.dev !== V.room.hostDev && (p.standIn || !V.online.has(p.dev)));
    const awayHtml = away.map((p) => `<button class="menu-item" data-standin="${p.id}" data-on="${p.standIn ? '' : '1'}">Bot plays for ${escapeHtml(p.name)}${sw(!!p.standIn, `Bot plays for ${escapeHtml(p.name)}`)}</button>`).join('');
    parts.push(`<div class="menu-group"><h4>Host</h4>${liveHtml}${awayHtml}
      <button class="menu-item danger" data-m="lobby">Back to game setup (ends this game)${go()}</button>
    </div>`);
  }
  parts.push(`<div class="menu-group">${solo
    ? `<button class="menu-item danger" data-m="quit">Quit to games${go()}</button>`
    : host
    ? `<button class="menu-item danger" data-m="end">Close the room for everyone${go()}</button>`
    : `<button class="menu-item danger" data-m="leave">Leave room${go()}</button>`}</div>`);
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
      return leaveRoom();
  }
  renderMenu();
});

// ------------------------------------------------------------------ TV remote

const SHEETS = ['howSheet', 'qrSheet', 'catSheet', 'sheet']; // topmost first
const openSheet = () => SHEETS.map($).find((el) => !el.hidden) || null;
const screenId = () => document.querySelector('.screen:not([hidden])')?.id || '';

/** What's on screen, by name: when it changes the remote's focus starts over. */
function screenName() {
  const sheet = openSheet();
  if (sheet) return sheet.id;
  const id = screenId();
  if (id !== 'room' || !V?.room) return id;
  if (!$('pausedLeave').hidden) return 'paused';
  if (V.room.phase === 'lobby') return `lobby:${solo || V.room.chosen ? V.room.gameId : roomPage}`;
  return `game:${V.room.gameId}:${$('overBar').hidden ? 'play' : 'over'}`;
}

/** Where the focus starts on each screen, best first. */
function screenDefaults() {
  const name = screenName();
  switch (name.split(':')[0]) {
    case 'howSheet': return ['#howClose'];
    case 'qrSheet': return ['#qrClose'];
    case 'catSheet': return ['.cat-pick[aria-checked="true"]', '#catClose'];
    case 'sheet': return ['.menu-item'];
    case 'home': return me?.name ? ['#resume .btn', '#soloBtn'] : ['#nameInput'];
    case 'hub': return ['.game-card'];
    case 'invite': return me?.name ? ['#inviteForm .btn'] : ['#inviteName'];
    case 'message': return ['#msgRetry', '#msgHome'];
    case 'paused': return ['#pausedLeave'];
    case 'lobby': return ['[data-do="start"]', '[data-do="bot"]', '[data-do="choose"]', '.game-card:not(.unfit)', '.game-card', '[data-do="cat"]', '#menuBtn'];
    default: return name.endsWith(':over') ? ['#overBar .btn', '#menuBtn'] : ['.must-act .hand .can', '.bl-hits [data-tile]', '.bl-hits button', '.hand [data-card], .hand [data-tile]', '.rack [data-id]', '.actions .btn', '#menuBtn'];
  }
}

/** Back on the remote. Nothing here ends a game or closes a room by itself:
 *  from inside a room it opens the menu, where those need a second press. */
function goBack() {
  const sheet = openSheet();
  if (sheet) return void (sheet.hidden = true);
  switch (screenId()) {
    case 'hub': return $('hubBack').click();
    case 'invite': return $('inviteHome').click();
    case 'message': return $('msgHome').click();
    case 'room': {
      const up = V?.room?.phase === 'lobby' && $('lobby').querySelector('.back-btn');
      return up ? up.click() : $('menuBtn').click();
    }
  }
}

createRemote({
  scope: () => openSheet() || (!$('pausedLeave').hidden && screenId() === 'room' ? $('paused') : $(screenId())),
  page: screenName,
  defaults: screenDefaults,
  extras: GAME_CONTROLS,
  canBack: () => !!openSheet() || !['', 'home'].includes(screenId()),
  back: goBack,
});

boot().catch((e) => {
  console.error(e);
  $('boot').hidden = true;
  message({ title: 'Something went wrong', text: String(e?.message || e), icon: 'bad', retry: () => location.reload() });
});

window.__gn = { get view() { return V; }, get session() { return session; } };
