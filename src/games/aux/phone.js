// Pass the Aux on a phone. The search box lives outside the redrawn parts, so
// other people finishing never interrupts someone typing.
import { catImg, moodCat } from '../../core/ui/cats.js';
import { setHtml, escapeHtml, fmtClock, plural } from '../../core/ui/html.js';
import { mustAct } from './cues.js';
import { search, bigArt } from './songs.js';
import { createClip } from './clip.js';

const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5h4.5v15H6zM13.5 4.5H18v15h-4.5z" fill="currentColor"/></svg>';
export const cover = (song, big = false) => (song.art ? `<img class="ax-art" src="${escapeHtml(big ? bigArt(song.art) : song.art)}" alt="" draggable="false">` : '<span class="ax-art none"></span>');

export function createPhoneView(root, ctx) {
  root.classList.add('ax', 'ax-phone');
  root.innerHTML = `
    <div class="ax-body" data-scroll>
      <header><b data-r="title"></b><span data-r="clock" class="ax-clock" hidden></span></header>
      <p data-r="q" class="ax-q"></p>
      <form data-r="form" hidden>
        <input data-r="text" type="search" maxlength="80" placeholder="Song or artist" aria-label="Song or artist" autocomplete="off" autocorrect="off" enterkeyhint="search">
        <button class="btn" type="submit">Search</button>
      </form>
      <p data-r="msg" class="ax-msg" aria-live="polite"></p>
      <div data-r="main"></div>
    </div>
    <footer data-r="foot" class="ax-foot"></footer>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  let V = null; let meta = {}; let step = ''; let sentAt = 0; let msgTimer = null;
  let found = null; // null: nothing searched yet
  let searching = 0;
  let sel = null; // a result's id, or a song's place in the vote
  let changing = false; // picking a different song after locking one in
  let playedKey = '';
  const clip = createClip(() => V && render());

  // Who plays the music: the TV. Without one, the host's phone. Any phone can
  // switch it on for itself, for people playing from somewhere else.
  const wanted = ctx.store?.get('aux:here', null);
  let here = typeof wanted === 'boolean' ? wanted : null;
  const playsHere = () => here ?? (!!meta.host && !meta.tv);

  const nameOf = (pid) => (pid === V.you ? 'You' : V.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const names = (ids) => ids.map((p) => escapeHtml(nameOf(p))).join(', ');
  const busy = () => sentAt && Date.now() - sentAt < 3000;

  function say(t) {
    $('msg').textContent = t;
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => ($('msg').textContent = ''), 5000);
  }
  async function send(a) {
    if (busy()) return;
    sentAt = Date.now();
    ctx.cue({ sound: 'snap', haptic: 'tick' });
    const ok = await ctx.send({ ...a, no: V.no, phase: V.phase });
    if (!ok) { sentAt = 0; say('Not connected right now. Try again in a moment.'); }
  }

  const playBtn = (song, where) => {
    const on = clip.song?.id === song.id && (clip.state === 'playing' || clip.state === 'loading');
    return `<button type="button" class="ax-play" data-play="${where}" aria-label="${on ? 'Pause' : 'Play'} ${escapeHtml(song.title)}">${on ? PAUSE : PLAY}</button>`;
  };
  const label = (song, extra = '') => `<span class="ax-name"><b>${escapeHtml(song.title)}</b><small>${escapeHtml(song.artist)}</small>${extra}</span>`;
  /** One song: tap the row to choose it, the round button to hear it. */
  const row = (song, i, { value, on = false, off = false, extra = '', cls = '' }) => `<div class="ax-song${on ? ' sel' : ''}${off ? ' off' : ''}${cls}">
    ${value == null ? `<div class="ax-tap">${cover(song)}${label(song, extra)}</div>` : `<button type="button" class="ax-tap" data-sel="${escapeHtml(String(value))}" aria-pressed="${on}" ${off ? 'disabled' : ''}>${cover(song)}${label(song, extra)}</button>`}
    ${playBtn(song, i)}</div>`;
  const scores = () => `<ol class="ax-scores">${V.players.slice().sort((a, b) => b.score - a.score).map((p) => `<li class="${p.id === V.you ? 'me' : ''}">${catImg(ctx.catOf?.(p.id), { cls: 'ax-cat', game: 'aux', fallback: '' })}<span>${escapeHtml(nameOf(p.id))}</span>${p.gain ? `<small>+${p.gain}</small>` : ''}<b>${p.score}</b></li>`).join('')}</ol>`;
  const hereSwitch = () => `<button type="button" class="ax-here" role="switch" aria-checked="${playsHere()}" data-do="here"><span>Play here<small>${meta.tv ? 'Also play the music on this phone' : 'Play the music on this phone'}</small></span><span class="toggle" aria-checked="${playsHere()}"></span></button>`;

  /** The songs the play buttons on screen point at. */
  const songAt = (k) => (k === 'mine' ? V.pick : V.phase === 'pick' ? found?.[k] : V.songs[k]);

  function pickHtml() {
    const open = V.pick == null || changing;
    if (!open) return `<p class="ax-note">You’re in with</p>${row(V.pick, 'mine', { cls: ' mine' })}<button class="btn quiet" data-do="change">Pick a different song</button>`;
    const list = searching ? '<p class="ax-note">Searching…</p>'
      : found && !found.length ? '<p class="ax-note">Nothing found. Try just the title, or the artist.</p>'
      : found ? `<div class="ax-list">${found.map((x, i) => row(x, i, { value: x.id, on: sel === x.id })).join('')}</div>` : '';
    return list + (changing ? '<button class="btn quiet" data-do="keep">Keep the one I had</button>' : '');
  }
  function listenHtml() {
    const x = V.songs[V.at];
    const note = clip.song?.id === x.id ? { blocked: 'Tap play to hear it.', error: 'This clip won’t play here.' }[clip.state] : '';
    return `<div class="ax-now">${cover(x, true)}<h2>${escapeHtml(x.title)}</h2><p>${escapeHtml(x.artist)}</p>${playBtn(x, V.at)}
      <p class="ax-note">${note || `Song ${V.at + 1} of ${V.count}${V.own === V.at ? ' · yours. Act natural.' : ''}`}</p></div>${hereSwitch()}`;
  }
  function voteHtml() {
    return `<p class="ax-note">${V.vote != null ? 'Your vote is in.' : 'Which one wins?'}</p><div class="ax-list">${V.songs.map((x, i) => row(x, i, { value: i, on: sel === String(i) || V.vote === i, off: V.own === i || V.vote != null, extra: V.own === i ? '<small class="ax-yours">Your song</small>' : '' })).join('')}</div>`;
  }
  function revealHtml() {
    const mine = V.players.find((p) => p.id === V.you);
    if (!V.songs.length) return `<p class="ax-note"><b>Nobody picked a song this time.</b></p>${scores()}`;
    const order = V.songs.map((x, i) => [x, i]).sort(([a], [b]) => b.votes.length - a.votes.length);
    return `<p class="ax-note"><b>${mine?.gain ? `+${plural(mine.gain, 'point')} for you` : 'Nothing for you this time'}</b></p><div class="ax-list">${order.map(([x, i]) => row(x, i, {
      cls: x.best ? ' best' : '',
      extra: `<small>Picked by ${names(x.by).replace(/^You$/, 'you')}</small><small>${x.votes.length ? `${plural(x.votes.length, 'vote')}: ${names(x.votes)}` : 'No votes'}</small>`,
    })).join('')}</div>${scores()}`;
  }

  function render() {
    const now = `${V.gameNo}-${V.no}-${V.phase}`;
    if (now !== step) {
      step = now; sel = null; found = null; searching = 0; changing = false; $('text').value = ''; $('msg').textContent = '';
      root.querySelector('.ax-body').scrollTop = 0;
      if (V.phase !== 'pick') $('text').blur();
      if (V.phase !== 'listen') { playedKey = ''; clip.stop(); }
    }
    // A new song (or the round's winner) starts by itself where music plays.
    const play = V.phase === 'listen' ? V.songs[V.at] : V.phase === 'reveal' ? V.songs.find((x) => x.best) : null;
    const key = play ? `${now}-${V.at}` : '';
    if (key && key !== playedKey) {
      playedKey = key;
      if (playsHere()) clip.play(play);
      else clip.stop();
    }
    const over = V.phase === 'over';
    $('title').textContent = over ? 'Final scores' : `Round ${V.no} of ${V.total}${V.double ? ' · double points' : ''}`;
    $('q').hidden = over;
    $('q').textContent = V.prompt;
    $('form').hidden = !(V.phase === 'pick' && (V.pick == null || changing));
    let main = { pick: pickHtml, listen: listenHtml, vote: voteHtml, reveal: revealHtml }[V.phase]?.() ?? '';
    if (over) {
      const won = V.champions.includes(V.you);
      main = `<div class="ax-end">${moodCat(ctx.catOf?.(V.you), won ? 'delighted' : 'disappointed', 'aux')}<h2>${won && V.champions.length === 1 ? 'You win the aux!' : `${names(V.champions)} ${V.champions.length > 1 ? 'share the aux!' : 'wins the aux!'}`}</h2></div>${scores()}`;
    }
    setHtml($('main'), main);

    let foot = '';
    const choosing = V.phase === 'pick' && (V.pick == null || changing);
    if (choosing && sel != null) foot = '<button class="btn primary" data-do="confirm">Lock it in</button>';
    else if (V.phase === 'vote' && V.vote == null && V.songs.some((_, i) => i !== V.own)) foot = `<button class="btn primary" data-do="confirm" ${sel == null ? 'disabled' : ''}>${sel == null ? 'Tap your favorite' : 'Vote for this one'}</button>`;
    else if (V.waiting.length && !mustAct(V)) foot = `<p>Waiting for ${names(V.waiting.slice(0, 4))}${V.waiting.length > 4 ? ` and ${V.waiting.length - 4} more` : ''}</p>${V.canMoveOn ? '<button class="btn" data-do="moveOn">Move on without them</button>' : ''}`;
    setHtml($('foot'), foot);
    $('foot').hidden = !foot;
  }
  function renderClock() {
    const el = $('clock'); const c = meta.clock;
    if (!V || !c || !V.waiting.length) return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false; el.textContent = fmtClock(left); el.classList.toggle('low', left <= 10000);
  }
  const clockInterval = setInterval(renderClock, 250);

  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('text').value.trim();
    if (!text) return say('Type a song or an artist first.');
    $('text').blur(); // put the keyboard away so the results show
    const mine = ++searchNo; const at = step;
    searching = mine; sel = null; clip.stop();
    render();
    let list = null;
    try { list = await search(text); } catch {}
    if (mine !== searchNo || at !== step || !V) return;
    searching = 0;
    if (list) found = list;
    else say('The song search isn’t answering. Give it a few seconds and try again.');
    render();
  });
  let searchNo = 0;

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled || !V) return;
    if (b.dataset.play != null) { const x = songAt(b.dataset.play); return x && clip.toggle(x); }
    if (b.dataset.sel != null) { sel = b.dataset.sel; ctx.cue({ sound: 'pickup', haptic: 'tick' }); return render(); }
    switch (b.dataset.do) {
      case 'confirm': {
        if (sel == null) return;
        if (V.phase === 'vote') return send({ type: 'vote', choice: Number(sel) });
        const song = found?.find((x) => x.id === sel);
        if (!song) return;
        clip.stop(); changing = false; sel = null; found = null; $('text').value = '';
        return send({ type: 'pick', song });
      }
      case 'change': changing = true; clip.stop(); render(); return $('text').focus();
      case 'keep': changing = false; sel = null; found = null; clip.stop(); return render();
      case 'moveOn': return send({ type: 'moveOn' });
      case 'here': {
        here = !playsHere();
        ctx.store?.set('aux:here', here);
        if (here && V.phase === 'listen') clip.play(V.songs[V.at]);
        else clip.stop();
        return render();
      }
    }
  });

  return {
    update(v, m = {}) { V = v; meta = m; if (!m.sending) sentAt = 0; render(); renderClock(); },
    error(msg) { sentAt = 0; say(msg); },
    destroy() { clearInterval(clockInterval); clearTimeout(msgTimer); V = null; clip.destroy(); root.innerHTML = ''; root.classList.remove('ax', 'ax-phone'); },
  };
}
