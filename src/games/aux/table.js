// Pass the Aux on the TV: the prompt big, then each song with its cover while
// its clip plays, the vote, and who picked what.
import { catImg } from '../../core/ui/cats.js';
import { setHtml, escapeHtml, fmtClock, plural } from '../../core/ui/html.js';
import { cover } from './phone.js';
import { createClip } from './clip.js';

export function createTableView(root, ctx) {
  root.classList.add('ax', 'ax-table');
  root.innerHTML = '<header><b data-r="title"></b><span data-r="clock" class="ax-clock" hidden></span><span data-r="no"></span></header><p data-r="q" class="ax-q"></p><div data-r="main" class="ax-main"></div><div data-r="seats" class="ax-seats"></div>';
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  let V = null; let meta = {}; let playedKey = '';
  const clip = createClip(() => V && render());
  const P = (pid) => V.players.find((p) => p.id === pid);
  const who = (ids) => ids.map((p) => escapeHtml(P(p)?.name ?? 'Someone')).join(', ');

  function render() {
    const over = V.phase === 'over'; const shown = V.phase === 'reveal';
    const play = V.phase === 'listen' ? V.songs[V.at] : shown ? V.songs.find((x) => x.best) : null;
    const key = play ? `${V.gameNo}-${V.no}-${V.phase}-${V.at}` : '';
    if (key !== playedKey) {
      playedKey = key;
      if (play) clip.play(play); else clip.stop();
    }
    root.dataset.phase = V.phase;
    $('title').textContent = { pick: 'Find a song on your phone', listen: `Song ${V.at + 1} of ${V.count}`, vote: 'Vote on your phone', reveal: V.songs.length ? 'And the aux goes to…' : 'Nobody picked a song', over: `${V.champions.map((p) => P(p)?.name).join(' and ')} ${V.champions.length > 1 ? 'share the aux!' : 'wins the aux!'}` }[V.phase];
    $('no').textContent = over ? '' : `Round ${V.no} of ${V.total}${V.double ? ' · double points' : ''}`;
    $('q').hidden = over;
    $('q').textContent = V.prompt;
    let main = '';
    if (V.phase === 'listen') {
      const note = { blocked: '<button class="btn primary" data-do="play">Press OK to play the music</button>', error: '<p class="ax-oops">This clip won’t play. The host can tap Next.</p>' }[clip.state] || '<div class="ax-bar"><i data-r="bar"></i></div>';
      main = `<div class="ax-now">${cover(play, true)}<div><h2>${escapeHtml(play.title)}</h2><p>${escapeHtml(play.artist)}</p>${note}</div></div>`;
    } else if (V.phase === 'vote' || shown) {
      const list = shown ? V.songs.slice().sort((a, b) => b.votes.length - a.votes.length) : V.songs;
      main = `<div class="ax-list${list.length > 9 ? " many" : list.length < 7 ? " few" : ""}" style="--cols:${list.length > 8 ? 3 : 2}">${list.map((x) => `<div class="ax-song${x.best ? ' best' : ''}">${cover(x)}<span class="ax-name"><b>${escapeHtml(x.title)}</b><small>${escapeHtml(x.artist)}${shown ? ` · <em>${who(x.by)}</em>` : ''}</small></span>${shown ? `<strong>${plural(x.votes.length, 'vote')}</strong>` : ''}</div>`).join('')}</div>`;
    }
    setHtml($('main'), main);
    const order = over || shown ? V.players.slice().sort((a, b) => b.score - a.score) : V.players;
    setHtml($('seats'), order.map((p) => `<div class="ax-seat${p.in ? ' in' : ''}${V.champions.includes(p.id) ? ' champ' : ''}${p.gone || !ctx.isOnline(p.id) ? ' off' : ''}">${catImg(ctx.catOf?.(p.id), { cls: 'ax-cat', game: 'aux', fallback: '' })}<span>${escapeHtml(p.name)}</span>${p.in ? '<i>✓</i>' : ''}${p.gain && shown ? `<small>+${p.gain}</small>` : ''}<b>${p.score}</b></div>`).join(''));
  }
  function tick() {
    clip.mute(!!ctx.muted?.());
    const bar = $('bar');
    if (bar) bar.style.transform = `scaleX(${clip.progress})`;
    const el = $('clock'); const c = meta.clock;
    if (!V || !c || !V.waiting.length) return (el.hidden = true);
    const left = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false; el.textContent = fmtClock(left); el.classList.toggle('low', left <= 10000);
  }
  const t = setInterval(tick, 250);
  // Any press gets blocked music going: a TV's first press may land anywhere.
  const wake = () => { if (clip.state === 'blocked') clip.resume(); };
  for (const e of ['pointerup', 'keyup']) window.addEventListener(e, wake);
  return {
    update(v, m = {}) { V = v; meta = m; render(); tick(); },
    destroy() {
      clearInterval(t); V = null; clip.destroy();
      for (const e of ['pointerup', 'keyup']) window.removeEventListener(e, wake);
      root.innerHTML = ''; root.classList.remove('ax', 'ax-table'); delete root.dataset.phase;
    },
  };
}
