// Anagrams on the TV: the letters, the clock and the scores ticking up; then
// everybody's best words.
import { letterTile } from '../../core/words/tile.js';
import { LEAD, GRACE } from './engine.js';
import { num, wordList } from './view.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { setHtml, escapeHtml, fmtClock, plural, BOT_ICON } from '../../core/ui/html.js';

export function createTableView(root, ctx) {
  root.classList.add('an', 'an-table');
  root.innerHTML = `
    <header class="arena-head"><div data-r="status" class="status"></div><div data-r="clock" class="clock"></div></header>
    <div data-r="letters" class="an-big"></div>
    <main data-r="main" class="an-main"></main>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  let V = null;
  let meta = {};
  let hidden = true;

  const cat = (p, cls) => catImg(ctx.catOf?.(p.id), { cls, game: 'anagrams', fallback: p.bot ? BOT_ICON : '' });
  const msLeft = () => (meta.clock ? Math.max(0, meta.clock.left - (Date.now() - meta.clock.at)) - GRACE * 1000 : 0);

  function render() {
    if (!V) return;
    const play = V.phase === 'play';
    const over = V.phase === 'over';
    root.classList.toggle('done', !play);
    hidden = play && msLeft() > V.settings.time * 1000;
    setHtml($('letters'), V.letters.map((l) => letterTile(hidden ? '?' : l)).join(''));
    const ranked = V.players.slice().sort((a, b) => b.score - a.score);
    const names = V.champions.map((id) => escapeHtml(V.players.find((p) => p.id === id)?.name));
    setHtml($('status'), over && V.players.length > 1 ? `<em>${names.join(' and ')}</em> ${V.champions.length > 1 ? 'tie!' : 'wins!'}` : `${V.roundsTotal > 1 ? `Round ${V.roundNo} of ${V.roundsTotal} · ` : ''}${play ? 'Find all the words you can' : 'Time’s up'}`);
    $('main').dataset.n = ranked.length > 8 ? 'many' : ranked.length > 4 ? 'some' : 'few';
    if (play) {
      // In seat order, so nobody jumps about while the numbers change.
      return setHtml($('main'), V.players.map((p) => `<section class="an-seat${ctx.isOnline(p.id) ? '' : ' offline'}">${cat(p, 'seat-cat')}<span class="name">${escapeHtml(p.name)}</span><span class="n">${plural(p.count, 'word')}</span><b>${num(p.score)}</b></section>`).join(''));
    }
    const max = ranked.length > 8 ? 3 : ranked.length > 4 ? 5 : 9;
    setHtml($('main'), ranked.map((p) => `<section class="an-seat full">${over && V.champions.includes(p.id) ? moodCat(ctx.catOf?.(p.id), 'delighted', 'anagrams', 'seat-cat') : cat(p, 'seat-cat')}<span class="name">${escapeHtml(p.name)}</span><span class="n">+${num(p.round)}</span><b>${num(p.score)}</b>${wordList(V.found[p.id], max)}</section>`).join('')
      + (V.missed.length && ranked.length <= 8 ? `<section class="an-seat full missed"><span class="name">${V.players.length > 1 ? 'Nobody saw' : 'Missed'}</span>${wordList(V.missed, max)}</section>` : ''));
  }

  function renderClock() {
    const el = $('clock');
    el.hidden = !V || V.phase !== 'play' || !meta.clock;
    if (el.hidden) return;
    const ms = msLeft();
    const time = V.settings.time * 1000;
    el.textContent = ms > time ? `Starts in ${Math.min(LEAD, Math.ceil((ms - time) / 1000))}` : fmtClock(ms);
    el.classList.toggle('low', ms <= 10000);
    if (hidden !== ms > time) render();
  }
  const timer = setInterval(renderClock, 200);

  return {
    update(v, m = {}) { V = v; meta = m; render(); renderClock(); },
    destroy() { clearInterval(timer); root.innerHTML = ''; root.classList.remove('an', 'an-table', 'done'); },
  };
}
