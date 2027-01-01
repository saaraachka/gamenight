// The optional TV screen. It is just another client in the room (role "tv"):
// it never sees a hand, shows the room code + QR in the lobby, and the game's
// big table view during play. Any browser works: smart TV, Fire TV (Silk),
// a laptop on HDMI, or an iPad AirPlaying to the TV.

import '../styles/shell.css';
import '../styles/cards.css';
import '../styles/tv.css';
import { params } from '../core/config.js';
import { createStore, deviceId, normalizeCode, isCode } from '../core/ids.js';
import { loadNet } from '../core/net/index.js';
import { createClient } from '../core/client.js';
import { createSounds } from '../core/sound.js';
import { keepAwake } from '../core/native.js';
import { escapeHtml, setHtml } from '../core/ui/html.js';
import { icon } from '../core/ui/icons.js';
import { createReactor } from '../core/ui/reactions.js';
import { createRemote } from '../core/ui/remote.js';
import { registry } from '../games/registry.js';
import qrcode from '../vendor/qrcode.mjs';
import { ROOT, inviteLink } from '../core/paths.js';
import { registerServiceWorker } from '../core/sw-register.js';
import { standingsHtml } from '../core/ui/standings.js';
import { avatar } from '../core/ui/cats.js';
import { gameArt } from '../core/ui/game-art.js';

const $ = (id) => document.getElementById(id);
const store = createStore();
const sfx = createSounds({ where: 'table', storageKey: 'gn:sound:tv' });
let net = null;
let client = null;
let V = null;
let tableView = null;
let tableViewId = null;
let reactor = null;
let prevPublic = null;
let qrFor = null;

function show(id) {
  for (const s of ['enter', 'wait', 'lobby', 'game']) $(s).hidden = s !== id;
  document.body.classList.toggle('home-bg', id === 'enter' || id === 'wait');
}

async function boot() {
  registerServiceWorker();
  net = await loadNet();
  // A bookmark of /tv/ always opens the code screen (last code filled in).
  // ?room=ABCD still opens a room directly; a reload reconnects to the same one.
  let live = '';
  try { live = sessionStorage.getItem('gn:tvLive') || ''; } catch {}
  const code = normalizeCode(params.get('room') || params.get('code') || live);
  $('enterCode').value = code || store.get('tvRoom', '') || '';
  $('enterCode').addEventListener('input', (e) => (e.target.value = normalizeCode(e.target.value)));
  $('enterForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const c = normalizeCode($('enterCode').value);
    if (!isCode(c)) return ($('enterError').textContent = 'Room codes are 4 letters.');
    connect(c);
  });
  const toEnter = () => {
    clearTimeout(updateTimer);
    updateTimer = null;
    client?.close();
    client = null;
    destroyTable();
    try { sessionStorage.removeItem('gn:tvLive'); } catch {}
    $('roomBtn').hidden = true;
    $('paused').hidden = true;
    show('enter');
    $('enterCode').select();
  };
  $('waitBack').addEventListener('click', toEnter);
  $('roomBtn').addEventListener('click', toEnter);
  if (isCode(code)) connect(code);
  else {
    show('enter');
    $('enterCode').focus();
  }
}

async function connect(code) {
  client?.close();
  destroyTable();
  store.set('tvRoom', code);
  try { sessionStorage.setItem('gn:tvLive', code); } catch {}
  const u = new URL(location.href);
  u.searchParams.delete('room');
  u.searchParams.delete('code');
  history.replaceState(history.state, '', u); // keep the address bookmarkable
  $('roomBtn').hidden = false;
  $('waitTitle').textContent = `Connecting to ${code}…`;
  $('waitText').textContent = '';
  show('wait');
  client = await createClient({ code, role: 'tv', net, me: { dev: deviceId(store), name: 'TV' } });
  client.on('update', onUpdate);
  keepAwake(true);
}

function onUpdate(v) {
  V = v;
  if (v.status === 'not-found') {
    $('waitTitle').textContent = `No room ${v.code}`;
    $('waitText').textContent = 'Check the code on the host\'s phone.';
    return show('wait');
  }
  if (v.status === 'closed') {
    $('waitTitle').textContent = 'The room has closed';
    $('waitText').textContent = 'Thanks for playing!';
    store.del('tvRoom');
    try { sessionStorage.removeItem('gn:tvLive'); } catch {}
    return show('wait');
  }
  if (!v.room) {
    $('waitTitle').textContent = `Connecting to ${v.code}…`;
    $('waitText').textContent = v.net === 'connected' ? 'Waiting for the host…' : '';
    return show('wait');
  }
  const P = registry.get(v.room.gameId);
  const needed = v.room.chosen || v.room.phase !== 'lobby'; // not while "Choosing a game…"
  if (!P && needed) return updatePage();
  clearTimeout(updateTimer);
  updateTimer = null;
  if (needed) document.body.dataset.game = v.room.gameId;
  else delete document.body.dataset.game;
  document.body.classList.toggle('in-game', v.room.phase !== 'lobby');
  if (v.room.phase === 'lobby') {
    destroyTable();
    renderLobby(v, P);
    show('lobby');
    showNight(v);
  } else {
    if ($('game').hidden) document.activeElement?.blur(); // the buttons hide during play
    renderGame(v, P);
    show('game');
    showNight(v);
  }
  $('paused').hidden = !v.hostAway;
  $('pausedText').textContent = `Waiting for ${v.room.hostName || 'the host'} to come back. The game continues as soon as they reopen Game Night.`;
}

// A TV page can stay open for days, so the room may pick a game that was added
// since it loaded. Reload to get it (the reload comes back to this room), at
// once and then every so often in case the new version isn't out everywhere.
const UPDATE_RETRY_MS = 30000;
let updateTimer = null;
function updatePage() {
  destroyTable();
  $('paused').hidden = true;
  $('waitTitle').textContent = 'Updating this screen…';
  $('waitText').textContent = 'This game is newer than the page on this TV. If nothing happens, refresh the page.';
  show('wait');
  if (updateTimer) return;
  try {
    const wait = Number(sessionStorage.getItem('gn:tvUpdate') || 0) + UPDATE_RETRY_MS - Date.now();
    updateTimer = setTimeout(() => {
      sessionStorage.setItem('gn:tvUpdate', String(Date.now()));
      location.reload();
    }, Math.max(0, wait));
  } catch {} // no storage: can't tell a first try from a loop, so leave it to them
}

// After a game the TV shows its result, then tonight's standings, then the
// result again until the host carries on.
const RESULT_MS = 9000;
const STANDINGS_MS = 14000;
let nightTimer = null;
let nightFor = null;
function showNight(v) {
  const over = v.room.phase === 'over' && v.room.night && v.room.night.last === v.room.gameId;
  const key = over ? `${v.code}-${v.room.night.games}` : null;
  if (!over) $('night').hidden = true;
  else setHtml($('nightBody'), standingsHtml(v.room.night));
  if (key === nightFor) return;
  nightFor = key;
  clearTimeout(nightTimer);
  $('night').hidden = true;
  if (!over) return;
  $('nightTitle').textContent = v.room.night.games === 1 ? 'Tonight so far' : `Tonight after ${v.room.night.games} games`;
  nightTimer = setTimeout(() => {
    $('night').hidden = false;
    nightTimer = setTimeout(() => ($('night').hidden = true), STANDINGS_MS);
  }, RESULT_MS);
}

function renderLobby(v, P) {
  const room = v.room;
  const picked = !!room.chosen;
  const game = picked ? room.gameId : null; // cats dress for the picked game
  if (qrFor !== v.code) {
    const url = inviteLink(v.code);
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    $('qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 6, scalable: true, alt: `Join link ${url}` });
    $('joinUrl').textContent = ROOT.host + ROOT.pathname;
    $('bigCode').innerHTML = [...v.code].map((c) => `<span>${c}</span>`).join('');
    qrFor = v.code;
  }
  const hostSeat = room.players.find((p) => p.dev === room.hostDev);
  setHtml($('hostLine'), `${hostSeat ? avatar(hostSeat, v.hostOnline, { game }) : ''}<span>Hosted by <b>${escapeHtml(room.hostName || 'the host')}</b></span>`);
  setHtml($('lobbyGame'), !picked ? '<span class="tv-choosing">Choosing a game…</span>' : P ? `<span>${escapeHtml(P.name)}${P.native ? `<small>${escapeHtml(P.native)}</small>` : ''}</span>${gameArt(P.id, 'tv-art')}` : '');
  // With points on the board, the list is tonight's table: best first.
  const night = room.night;
  const mine = (p) => (p.dev && night?.rows.find((r) => r.dev === p.dev)) || null;
  const seats = night ? room.players.slice().sort((a, b) => (mine(b)?.points || 0) - (mine(a)?.points || 0)) : room.players;
  $('lobby').classList.toggle('crowd', room.players.length > 8);
  $('playersTitle').textContent = night ? 'Tonight' : 'Players';
  $('playerCount').textContent = picked && P ? `${room.players.length}/${P.players.max}` : `${room.players.length}`;
  const online = (p) => p.bot || (p.dev === room.hostDev ? v.hostOnline : v.online.has(p.dev));
  setHtml($('players'), seats.map((p) => `<li${mine(p)?.place === 1 ? ' class="first"' : ''}>${avatar(p, online(p), { game })}<span>${escapeHtml(p.name)}</span>${night ? (p.bot ? '' : `<span class="right pts">${mine(p)?.points || 0}</span>`) : p.dev === room.hostDev ? '<span class="right">host</span>' : room.game && P?.tally ? `<span class="right">${escapeHtml(P.tally(room.game, p.id))}</span>` : ''}</li>`).join(''));
  $('rules').textContent = picked && P ? P.options.map((o) => `${o.label}: ${o.choices.find(([val]) => val === room.settings[o.key])?.[1] ?? ''}`).join(' · ') : '';
  $('lobbyNote').textContent = `${room.hostName || 'The host'} picks the game and starts it from their phone.`;
}

function destroyTable() {
  clearTimeout(nightTimer);
  nightFor = null;
  $('night').hidden = true;
  tableView?.destroy();
  tableView = null;
  reactor?.destroy();
  reactor = null;
  tableViewId = null;
  prevPublic = null;
  $('table').innerHTML = '';
}

function renderGame(v, P) {
  if (!v.room.game) return;
  if (tableViewId !== v.room.gameId) {
    destroyTable();
    tableView = P.createTableView($('table'), {
      muted: () => sfx.muted,
      catOf: (pid) => V.room.players.find((x) => x.id === pid)?.cat || null,
      isOnline: (pid) => {
        const p = V.room.players.find((x) => x.id === pid);
        if (!p) return false;
        if (p.bot || (p.standIn && P.players.bots !== false)) return true;
        return p.dev === V.room.hostDev ? V.hostOnline : V.online.has(p.dev);
      },
    });
    tableViewId = v.room.gameId;
    reactor = createReactor($('table'), (pid) => V?.room?.players.find((x) => x.id === pid)?.cat || null);
  }
  tableView.update(v.room.game, { clock: v.clock });
  reactor?.update(prevPublic, v.room.game);
  for (const c of P.cues.table(prevPublic, v.room.game)) sfx.cue(c);
  prevPublic = v.room.game;
  $('cornerGame').textContent = P.name;
  $('cornerCode').textContent = v.code;
  $('cornerHost').textContent = v.room.hostName || '';
}

// TVs and browsers keep audio locked until someone presses a button.
function renderSoundBtn() {
  const b = $('soundBtn');
  b.innerHTML = !sfx.unlocked ? `${icon('mute')}Tap to enable sound` : sfx.muted ? `${icon('mute')}Sound off` : `${icon('sound')}Sound on`;
  b.classList.toggle('armed', !sfx.unlocked);
}
$('soundBtn').addEventListener('click', async () => {
  if (!sfx.unlocked) {
    await sfx.unlock();
    sfx.setMuted(false);
  } else sfx.setMuted(!sfx.muted);
  renderSoundBtn();
  sfx.cue({ sound: 'place' });
});
window.addEventListener('pointerdown', () => sfx.unlock().then(renderSoundBtn), { once: true, capture: true });
window.addEventListener('keydown', () => { if (!sfx.unlocked) sfx.unlock().then(renderSoundBtn); }, { capture: true }); // a remote
renderSoundBtn();

$('fsBtn').addEventListener('click', () => {
  const el = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen?.();
  else (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
});
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && client?.resync());

// ------------------------------------------------------------------ remote

const section = () => ['enter', 'wait', 'lobby', 'game'].find((s) => !$(s).hidden) || '';
let idleTimer = null;
createRemote({
  scope: () => document.body,
  page: section,
  defaults: () => ({
    enter: isCode($('enterCode').value) ? ['#enterForm .btn'] : ['#enterCode'],
    wait: ['#waitBack'],
    lobby: ['#soundBtn.armed', '#roomBtn'],
  }[section()] || []), // in a game nothing is focused until a button is pressed
  canBack: () => ['wait', 'lobby', 'game'].includes(section()),
  // During play the first Back only brings up "Change room"; the next one goes.
  back: () => (section() === 'game' && document.activeElement !== $('roomBtn') ? $('roomBtn').focus() : $('roomBtn').click()),
});
// Hide the buttons again when the remote is put down.
window.addEventListener('keydown', () => {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => section() === 'game' && document.activeElement?.blur(), 6000);
}, { capture: true });

boot();
window.__gn = { get view() { return V; } };
