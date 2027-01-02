// Anagrams on a phone: your letters at the bottom, the word you're making above
// them, and everything you've found so far. Words are checked right here, so
// there's no waiting; the host checks them again.
import { loadWords, wordsReady, isWord } from '../../core/words/index.js';
import { letterTile } from '../../core/words/tile.js';
import { pointsFor, LEAD, GRACE } from './engine.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { icon } from '../../core/ui/icons.js';
import { setHtml, escapeHtml, fmtClock, plural, BOT_ICON } from '../../core/ui/html.js';
import { num, wordList } from './view.js';

export function createPhoneView(root, ctx) {
  root.classList.add('an', 'an-phone');
  root.innerHTML = `
    <div class="an-play">
      <header class="an-top"><div class="turn"><b data-r="score"></b><span data-r="sub" class="muted"></span></div><span data-r="timer" class="an-timer"></span></header>
      <div data-r="found" class="an-found" data-scroll aria-live="polite"></div>
      <div data-r="info" class="info" role="status"></div>
      <section class="an-tray">
        <div data-r="word" class="an-word"></div>
        <div data-r="letters" class="an-letters"></div>
      </section>
      <footer class="actions">
        <button class="btn" data-do="shuffle" type="button" aria-label="Shuffle">${icon('shuffle')}</button>
        <button class="btn" data-do="clear" type="button">Clear</button>
        <button class="btn primary" data-do="enter" type="button">Enter</button>
      </footer>
      <div data-r="ready" class="an-ready" hidden><span>Get ready</span><b></b></div>
    </div>
    <div class="an-result" data-scroll hidden></div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const playEl = root.querySelector('.an-play');
  const resultEl = root.querySelector('.an-result');

  let S = null;
  let meta = {};
  let round = null;
  let order = []; // letter positions as they lie in the tray
  let word = []; // positions, in order
  let found = [];
  let message = null;
  let messageTimer = null;
  let sync = null;

  loadWords().then(() => S && render(), () => say('Couldn’t load the word list. Check your connection.', 'err', 60000));

  const spelled = () => word.map((i) => S.letters[i]).join('');
  const score = () => found.reduce((n, w) => n + pointsFor(w), 0);
  const msLeft = () => (meta.clock ? Math.max(0, meta.clock.left - (Date.now() - meta.clock.at)) - GRACE * 1000 : 0);
  const secs = () => S.settings.time * 1000;
  const live = () => S?.phase === 'play' && msLeft() > 0 && msLeft() <= secs();
  const roundKey = (v) => `${v.gameNo}-${v.roundNo}-${v.letters.join('')}`;
  const pid = () => S.players.find((p) => p.id === S.you);

  function say(text, tone = 'err', ms = 1600) {
    message = { text, tone };
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => { message = null; renderInfo(); }, ms);
    renderInfo();
  }
  /** Everything found so far, every time: a lost message costs nothing. */
  async function share() {
    clearTimeout(sync);
    const sent = found.length;
    const ok = await ctx.send({ type: 'words', round: S.roundNo, words: found });
    if (!ok && S?.phase === 'play') sync = setTimeout(() => found.length >= sent && share(), 1000);
  }

  function enter() {
    if (!live()) return;
    const w = spelled().toLowerCase();
    if (!w) return;
    const no = (text) => { ctx.cue({ sound: 'invalid', haptic: 'double' }); say(text); shake(); word = []; render(); };
    if (!wordsReady()) return say('Still loading the word list…', 'note');
    if (w.length < 3) return no('Three letters or more');
    if (found.includes(w)) return no(`You already have ${w.toUpperCase()}`);
    if (!isWord(w)) return no(`${w.toUpperCase()} isn’t in the word list`);
    found = [w, ...found];
    word = [];
    ctx.cue({ sound: w.length >= 5 ? 'drew' : 'snap', haptic: w.length >= 5 ? 'double' : 'tick' });
    say(`${w.toUpperCase()} +${num(pointsFor(w))}`, 'yes');
    render();
    share();
  }
  function shake() {
    const el = $('word');
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  // ---------------------------------------------------------------- render

  function render() {
    if (!S) return;
    const playing = S.phase === 'play';
    playEl.hidden = !playing;
    resultEl.hidden = playing;
    if (!playing) return renderResult();
    const me = pid();
    $('score').textContent = num((me?.score || 0) - (me?.round || 0) + score());
    $('sub').textContent = `${plural(found.length, 'word')}${S.roundsTotal > 1 ? ` · round ${S.roundNo} of ${S.roundsTotal}` : ''}`;
    const n = S.letters.length;
    root.style.setProperty('--n', n);
    const on = live();
    setHtml($('word'), Array.from({ length: n }, (_, i) => (word[i] === undefined ? '<span class="an-gap"></span>' : letterTile(S.letters[word[i]], { tag: 'button', cls: i === word.length - 1 ? 'fresh' : '', id: `w${i}` }))).join(''));
    setHtml($('letters'), order.map((i) => (word.includes(i) ? '<span class="an-gap used"></span>' : letterTile(on ? S.letters[i] : '?', { tag: 'button', id: i }))).join(''));
    setHtml($('found'), found.length ? found.map((w) => `<span class="an-chip"><b>${w.toUpperCase()}</b>${num(pointsFor(w))}</span>`).join('') : '<p class="muted">Your words go here</p>');
    renderInfo();
    renderClock();
  }
  function renderInfo() {
    setHtml($('info'), message ? `<span class="${message.tone}">${escapeHtml(message.text)}</span>` : '');
  }

  let wasLive = false;
  function renderClock() {
    if (!S || S.phase !== 'play') return;
    const ms = msLeft();
    const waiting = ms > secs();
    $('ready').hidden = !waiting;
    if (waiting) $('ready').querySelector('b').textContent = Math.min(LEAD, Math.ceil((ms - secs()) / 1000));
    const shown = Math.max(0, Math.min(ms, secs()));
    $('timer').textContent = meta.clock ? fmtClock(shown) : '';
    $('timer').classList.toggle('low', shown <= 10000);
    for (const b of playEl.querySelectorAll('.actions .btn')) b.disabled = !live();
    if (live() !== wasLive) { wasLive = live(); if (!wasLive) word = []; render(); }
  }
  const clock = setInterval(renderClock, 200);

  function renderResult() {
    const over = S.phase === 'over';
    const solo = S.players.length === 1;
    const ranked = S.players.slice().sort((a, b) => b.score - a.score);
    const me = pid();
    const won = S.champions.includes(S.you);
    const head = over && !solo
      ? `<div class="over-icon">${moodCat(ctx.catOf?.(S.you), won ? 'delighted' : 'disappointed', 'anagrams')}</div><h2>${S.champions.length > 1 ? (won ? 'You tied for first!' : 'It’s a tie') : won ? 'You win!' : `${escapeHtml(S.players.find((p) => p.id === S.champions[0])?.name)} wins`}</h2>`
      : over && solo ? `<div class="over-icon">${moodCat(ctx.catOf?.(S.you), 'delighted', 'anagrams')}</div><h2>${num(me?.score || 0)} points</h2>`
      : `<h2>${num(me?.round || 0)} points</h2><p class="muted">Round ${S.roundNo} of ${S.roundsTotal}</p>`;
    const table = solo ? '' : `<ul class="over-list">${ranked.map((p) => `<li class="${p.id === S.you ? 'me' : ''}">${catImg(ctx.catOf?.(p.id), { cls: 'opp-cat', game: 'anagrams', fallback: p.bot ? BOT_ICON : '' })}<span class="nm">${p.id === S.you ? 'You' : escapeHtml(p.name)}</span><span class="an-gain">+${num(p.round)}</span><b>${num(p.score)}</b></li>`).join('')}</ul>`;
    const order_ = [me, ...ranked.filter((p) => p !== me)].filter(Boolean);
    const lists = order_.map((p) => `<section class="an-box"><h3>${p.id === S.you ? 'Your words' : escapeHtml(p.name)}<small>${plural(p.count, 'word')}</small></h3>${wordList(S.found[p.id])}</section>`).join('');
    const missed = S.missed.length ? `<section class="an-box missed"><h3>${solo ? 'You missed' : 'Nobody saw'}</h3>${wordList(S.missed)}</section>` : '';
    setHtml(resultEl, `<div class="an-sheet over-card">${head}<div class="an-was">${S.letters.map((l) => letterTile(l)).join('')}</div>${table}${missed}${lists}</div>`);
  }

  // ---------------------------------------------------------------- input

  // On touch-down, not on click: this is a race.
  root.addEventListener('pointerdown', (e) => {
    const t = e.target.closest('.an-tray [data-tile]');
    if (t) { e.preventDefault(); tapTile(t.dataset.tile); }
  });
  root.addEventListener('click', (e) => {
    const t = e.target.closest('.an-tray [data-tile]');
    if (t && e.detail === 0) return tapTile(t.dataset.tile); // a TV remote or keyboard
    switch (e.target.closest('[data-do]')?.dataset.do) {
      case 'enter': return enter();
      case 'clear': word = []; return render();
      case 'shuffle':
        order = order.map((i) => [Math.random(), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
        ctx.cue({ sound: 'pickup', haptic: 'tick' });
        return render();
    }
  });
  function tapTile(id) {
    if (!live()) return;
    if (id[0] === 'w') word.splice(Number(id.slice(1)), 1);
    else if (!word.includes(Number(id))) word.push(Number(id));
    ctx.cue({ sound: 'pickup', haptic: 'tick' });
    render();
  }

  return {
    update(v, m = {}) {
      S = v;
      meta = m;
      if (v.letters && round !== roundKey(v)) {
        round = roundKey(v);
        order = v.letters.map((_, i) => i);
        word = [];
        found = (v.mine || []).slice().reverse(); // a refresh in the middle
        message = null;
        resultEl.scrollTop = 0;
        wasLive = false;
      }
      render();
    },
    error(msg) { if (S?.phase === 'play') say(msg); },
    destroy() {
      clearInterval(clock);
      clearTimeout(messageTimer);
      clearTimeout(sync);
      root.innerHTML = '';
      root.classList.remove('an', 'an-phone');
    },
  };
}
