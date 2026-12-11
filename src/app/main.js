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
let net = null;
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
  if (saved && (!joinCode || joinCode === saved.code)) return enterRoom(saved.code, saved.role);
  if (isCode(joinCode)) {
    if (store.get(`host:${joinCode}`)?.token) return enterRoom(joinCode, 'host');
    if (params.get('name')) setName(params.get('name'));
    if (me.name && params.has('autojoin')) return enterRoom(joinCode, 'player');
    return showInvite(joinCode);
  }
  showHome();
}

// ------------------------------------------------------------------ cats

function renderMyCat() {
  for (const id of ['catBtn', 'inviteCat']) $(id).innerHTML = catImg(me.cat);
}

function setCat(n) {
  const c = cleanCat(n);
  if (!c || c === me.cat) return;
  me.cat = c;
  store.set('cat', c);
  renderMyCat();
  $('catGrid').innerHTML = catGrid(me.cat);
  session?.setCat?.(c); // in a room: the host updates the seat
}

function openCatPicker() {
  $('catGrid').innerHTML = catGrid(me.cat);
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
  $('catRandom').addEventListener('click', () => {
    const taken = (V?.room?.players || []).filter((p) => p.dev !== me.dev).map((p) => p.cat);
    setCat(randomCat([...taken, me.cat]));
  });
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

  const tiles = registry.list().map((g) => `
    <button class="game-tile" data-game="${g.id}" style="--tile-felt:${g.theme.felt}">
      <span class="gt-players">${g.players.min}–${g.players.max}</span>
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
  $('gameGrid').innerHTML = tiles.join('') + soon.join('');
  $('gameGrid').addEventListener('click', (e) => {
    const t = e.target.closest('[data-game]');
    if (!t) return;
    if (!requireName()) return;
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
      const r = await net.db.createRoom({ code: c, game: gameId, token, hostKey: keys.publicJwk, hostName: me.name });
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

async function enterRoom(code, role, gameId) {
  closeSession();
  message({ title: `Joining ${code}…` });
  store.set('session', { code, role });
  store.set('lastRoom', { code, role, at: Date.now() });
  setUrl({ room: code });
  try {
    if (role === 'host') {
      const token = store.get(`host:${code}`)?.token;
      if (!token) return enterRoom(code, 'player');
      session = await createHost({ code, token, registry, net, store, me, keys, gameId });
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
    if (NET === 'local' && Number(params.get('botspeed')) > 0) session.setBotSpeed(Number(params.get('botspeed')));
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
}

function leaveToHome() {
  closeSession();
  store.del('session');
  setUrl({});
  showHome();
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
  $('barGame').textContent = P ? P.name : '';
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
    const icon = avatar(p, online(p), { editable: p.id === v.you });
    const tags = [p.dev === room.hostDev ? 'host' : '', p.id === v.you ? 'you' : ''].filter(Boolean).join(', ');
    const tally = room.game && P.tally ? P.tally(room.game, p.id) : ''; // e.g. "durak ×2" from the last game
    const kick = host && p.dev !== room.hostDev ? `<button class="kick" data-kick="${p.id}" aria-label="Remove ${escapeHtml(p.name)}">✕</button>` : '';
    return `<li class="${p.id === v.you ? 'me' : ''}">${icon}<span class="pname">${escapeHtml(p.name)}</span>${tags ? `<small>(${tags})</small>` : ''}<span class="right">${escapeHtml(tally)}</span>${kick}</li>`;
  });
  const fill = !!P.players.fillWithBots; // e.g. Mahjong: empty seats get bots at Start
  for (let i = n; i < P.players.min; i++) rows.push(`<li class="empty">${fill ? 'Empty seat · a bot will sit here' : 'Waiting for players…'}</li>`);

  const games = registry.list();
  const gameSwitch = host && games.length > 1
    ? `<div class="panel"><h3>Game</h3><div class="game-switch">${games.map((g) => `<button class="chip" data-game="${g.id}" aria-checked="${g.id === room.gameId}">${escapeHtml(g.name)}</button>`).join('')}</div></div>`
    : '';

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
      <p class="lobby-note">${fill && short > 0 ? `${P.name} is for ${P.players.min}. Bots take any empty seats when you start.` : n < P.players.min ? `${P.name} needs ${P.players.min} to ${P.players.max} players. Short on people? Add a bot.` : n > P.players.max ? `Too many players for ${P.name} (max ${P.players.max}).` : 'Everyone in? Start when ready.'}</p>
    </div>`;
  } else {
    actions = `<p class="lobby-note">Waiting for ${escapeHtml(room.hostName || 'the host')} to start…</p>`;
  }

  const html = `<div class="lobby-inner">
    <div class="lobby-hero">
      <div class="lh-game">${escapeHtml(P.name)} · room code</div>
      <div class="big-code">${[...v.code].map((c) => `<span>${c}</span>`).join('')}</div>
      <div class="invite-row">
        <button class="btn primary" data-do="share">Invite friends</button>
        <button class="btn ghost" data-do="qr">Show QR</button>
      </div>
    </div>
    <div class="panel"><h3><span>Players</span><span>${n}/${P.players.max}</span></h3><ul class="players">${rows.join('')}</ul></div>
    ${gameSwitch}
    <div class="panel"><h3><span>Rules</span>${P.howTo ? '<button class="link-btn" data-do="how">How to play</button>' : ''}</h3>${opts}</div>
    ${actions}
    <p class="tv-hint">Optional TV: open <b>${escapeHtml(tvUrl().replace(/^https?:\/\//, ''))}</b> and enter <b>${v.code}</b>.${v.tvCount ? ` <span class="dot on"></span> TV connected` : ''}</p>
    ${host && v.dbMissing ? '<p class="tv-hint">Heads-up: the database isn\'t set up yet, so rooms aren\'t saved online. Play works; run <b>supabase/schema.sql</b> to enable refresh recovery.</p>' : ''}
    <button class="btn ghost" data-do="leave">${host ? 'Close room' : 'Leave room'}</button>
  </div>`;
  setHtml($('lobby'), html);
}

$('lobby').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !V) return;
  const P = registry.get(V.room.gameId);
  if (b.dataset.kick) return session.removePlayer?.(b.dataset.kick);
  if (b.dataset.game) return session.setGame?.(b.dataset.game);
  if (b.dataset.opt) {
    if (!V.isHost) return;
    const o = P.options.find((x) => x.key === b.dataset.opt);
    return session.setOption(o.key, o.choices[Number(b.dataset.i)][0]);
  }
  switch (b.dataset.do) {
    case 'bot': return session.addBot();
    case 'cat': return openCatPicker();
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
      ? `<button class="btn primary" data-do="next">${escapeHtml(I.label)}</button><button class="btn ghost" data-do="lobby">Back to lobby</button>`
      : `<div class="waiting">Waiting for ${escapeHtml(v.room.hostName || 'the host')} ${escapeHtml(I.waiting || 'to carry on')}…</div>`);
  }
  if (!over) return;
  // Games where every hand stands alone (Mahjong) can call it "Next hand".
  const A = registry.get(v.room.gameId)?.again || { label: 'Deal again', waiting: 'to deal again' };
  setHtml(bar, v.isHost
    ? `<button class="btn primary" data-do="again">${escapeHtml(A.label)}</button><button class="btn ghost" data-do="lobby">Back to lobby</button>`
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
  parts.push(`<div class="menu-group"><h4>Room ${V.code}</h4>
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
      <button class="menu-item danger" data-m="lobby">Back to lobby (ends this game)<span class="state">›</span></button>
    </div>`);
  }
  parts.push(`<div class="menu-group">${host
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
