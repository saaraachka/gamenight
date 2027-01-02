// Three Rows on a phone: three rows to fill and your hand below them. Tap
// cards to pick them up, tap a row to put them there. Then everyone's rows
// side by side, one row at a time, so a TV is optional.

import { sortByRank, sortBySuit, inOrder, describe, orderProblem, ROWS, SIZE, ROW_NAME } from './poker.js';
import { bestRows } from './bot.js';
import { cardHtml, slotHtml, backHtml, pointsHtml, signed, names, createReveal } from './view.js';
import { mustAct } from './cues.js';
import { catImg, moodCat } from '../../core/ui/cats.js';
import { icon } from '../../core/ui/icons.js';
import { setHtml, escapeHtml, fmtClock, plural, BOT_ICON } from '../../core/ui/html.js';

const empty = () => ({ front: [], middle: [], back: [] });

export function createPhoneView(root, ctx) {
  root.classList.add('tr', 'tr-phone');
  root.innerHTML = `
    <div class="tr-play">
      <header class="tr-top">
        <div class="turn"><b data-r="turn"></b><span data-r="sub" class="muted"></span></div>
        <span data-r="timer" class="tr-timer" hidden></span>
      </header>
      <div data-r="others" class="others"></div>
      <main class="table-area"><div data-r="rows" class="tr-rows"></div></main>
      <div data-r="info" class="info" aria-live="polite"></div>
      <section class="hand-area">
        <div class="hand-tools">
          <button data-r="sort" class="chip" type="button"></button>
          <button data-r="suggest" class="chip hint-chip" type="button">${icon('bulb')}Suggest</button>
          <button data-r="clear" class="chip" type="button">Start over</button>
        </div>
        <div data-r="hand" class="hand"></div>
      </section>
      <footer data-r="actions" class="actions"></footer>
    </div>
    <div class="tr-reveal" data-scroll hidden></div>
    <div class="tr-over" data-scroll hidden>
      <div class="over-card">
        <div data-r="overIcon" class="over-icon"></div>
        <h2 data-r="overTitle"></h2>
        <p data-r="overText" class="muted"></p>
        <ul data-r="overList" class="over-list"></ul>
      </div>
    </div>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  const screens = { arrange: root.querySelector('.tr-play'), reveal: root.querySelector('.tr-reveal'), over: root.querySelector('.tr-over') };

  let S = null;
  let meta = {};
  let rows = empty(); // my rows so far; only sent when I lock in
  let sel = [];
  let sortMode = ctx.store?.get('threerows:sort') || 'rank';
  let message = null;
  let messageTimer = null;
  let sentAt = 0;
  const reveal = createReveal(() => render());

  const nameOf = (pid) => (pid === S?.you ? 'You' : S?.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const busy = () => sentAt && Date.now() - sentAt < 3000;
  const mine = () => mustAct(S) && !busy();
  const placed = () => ROWS.flatMap((r) => rows[r]);
  const left = () => S.hand.filter((c) => !placed().includes(c));
  const rowOf = (c) => ROWS.find((r) => rows[r].includes(c)) || null;

  // A refresh keeps the rows you'd laid out.
  const draftKey = () => `${S.handNo}:${S.hand.join()}`;
  const keepDraft = () => ctx.store?.set('threerows:draft', { key: draftKey(), rows });
  function loadDraft() {
    const d = ctx.store?.get('threerows:draft');
    rows = d?.key === draftKey() ? { ...empty(), ...d.rows } : empty();
    sel = [];
  }

  function say(text, tone = 'err', ms = 5000) {
    message = { text, tone };
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => { message = null; renderInfo(); }, ms);
    renderInfo();
  }
  function changed() {
    message = null;
    keepDraft();
    render();
  }

  // ---------------------------------------------------------------- moving cards

  function take(cards) { for (const r of ROWS) rows[r] = rows[r].filter((c) => !cards.includes(c)); }

  function putIn(row) {
    const moving = sel.filter((c) => rowOf(c) !== row);
    const room = SIZE[row] - rows[row].length;
    if (!moving.length) { sel = []; return render(); }
    if (moving.length > room) {
      const name = ROW_NAME[row].toLowerCase();
      return say(room ? `The ${name} row only has room for ${room} more.` : moving.length === 1 ? `The ${name} row is full. Tap the card you want to swap with.` : `The ${name} row is full.`);
    }
    take(moving);
    rows[row] = inOrder([...rows[row], ...moving]);
    sel = [];
    ctx.cue({ sound: 'place', haptic: 'tick' });
    changed();
  }

  function swap(a, b) {
    const [ra, rb] = [rowOf(a), rowOf(b)];
    take([a, b]);
    if (ra) rows[ra] = inOrder([...rows[ra], b]);
    if (rb) rows[rb] = inOrder([...rows[rb], a]);
    sel = [];
    ctx.cue({ sound: 'place', haptic: 'tick' });
    changed();
  }

  function tapCard(c) {
    const row = rowOf(c);
    if (sel.includes(c)) sel = sel.filter((x) => x !== c);
    else if (row && sel.length && sel.some((x) => rowOf(x) !== row)) {
      // Holding cards from elsewhere: this is a tap on the row, or a swap when it's full.
      return sel.length === 1 && rows[row].length === SIZE[row] ? swap(sel[0], c) : putIn(row);
    } else sel = [...sel, c];
    ctx.cue({ sound: 'pickup', haptic: 'tick' });
    render();
  }

  async function send(action) {
    if (busy()) return;
    sentAt = Date.now();
    ctx.cue({ sound: 'snap', haptic: 'tick' });
    render();
    if (!(await ctx.send(action))) {
      sentAt = 0;
      say('Not connected right now. Try again in a moment.');
      render();
    }
    setTimeout(() => { if (sentAt && Date.now() - sentAt >= 2900) { sentAt = 0; render(); } }, 3000);
  }

  // ---------------------------------------------------------------- render

  function render() {
    if (!S) return;
    for (const [k, el] of Object.entries(screens)) el.hidden = k !== S.phase;
    if (S.phase === 'over') return renderOver();
    if (S.phase === 'reveal') return renderReveal();
    const waiting = S.waiting.filter((p) => p !== S.you).map(nameOf);
    screens.arrange.classList.toggle('must-act', mustAct(S));
    $('turn').textContent = S.set ? 'You’re locked in' : 'Arrange your cards';
    $('sub').textContent = `Hand ${S.handNo} of ${S.handsTotal}${S.set ? '' : ` · ${hint()}`}`;
    renderOthers();
    renderRows();
    renderHand();
    renderInfo();
    const all = placed().length === 13;
    setHtml($('actions'), S.set
      ? `<button class="btn" data-do="unset" ${busy() ? 'disabled' : ''}>Change my rows</button><div class="waiting">Waiting for ${names(waiting)}…</div>`
      : `${sel.some(rowOf) ? '<button class="btn" data-do="take">Take back</button>' : ''}<button class="btn primary" data-do="set" ${all && !busy() ? '' : 'disabled'}>${busy() ? 'Sending…' : 'Lock in'}</button>`);
    renderTimer();
    sizeRows();
  }

  function renderOthers() {
    setHtml($('others'), S.players.filter((p) => p.id !== S.you).map((p) => {
      const off = !p.bot && !ctx.isOnline(p.id) ? ' offline' : '';
      return `<div class="opp${off}">${catImg(ctx.catOf?.(p.id), { cls: 'opp-cat', game: 'threerows', fallback: p.bot ? BOT_ICON : '' })}${escapeHtml(p.name)} <span class="pts">${signed(p.score, '')}</span><span class="tag ${p.ready ? 'done' : ''}">${p.ready ? 'ready' : 'arranging'}</span></div>`;
    }).join(''));
  }

  function renderRows() {
    const shown = S.set || rows;
    setHtml($('rows'), ROWS.map((r) => {
      const cards = shown[r];
      const full = cards.length === SIZE[r];
      const open = !S.set && sel.some((c) => rowOf(c) !== r) && !full;
      const note = full ? describe(cards).split(',')[0] : open ? 'Put here' : `${cards.length} of ${SIZE[r]}`;
      return `<div class="tr-row${open ? ' open' : ''}" data-row="${r}">
        <button class="tr-lbl" data-row="${r}" type="button" ${S.set ? 'disabled' : ''}><b>${ROW_NAME[r]}</b><small>${escapeHtml(note)}</small></button>
        <div class="tr-cards">${cards.map((c) => cardHtml(c, sel.includes(c) ? 'sel' : '')).join('')}${slotHtml().repeat(SIZE[r] - cards.length)}</div></div>`;
    }).join(''));
  }

  const hint = () => (sel.length ? 'now tap the row they go in'
    : placed().length === 13 ? 'tap two cards to swap them' : placed().length ? 'tap cards, then a row' : 'weakest in front, strongest at the back');

  // Messages sit over the table, or in the empty hand once every card is placed.
  function renderInfo() {
    if (!S || S.phase !== 'arrange') return;
    const inHand = !S.set && !left().length;
    const html = message ? `<span class="${message.tone}">${escapeHtml(message.text)}</span>` : '';
    setHtml($('info'), inHand ? '' : html);
    if (inHand) setHtml($('hand'), `<div class="tr-none info">${html || '<span class="note">All your cards are down. Lock in when you’re happy.</span>'}</div>`);
  }

  /** As big as the three rows can be in the space there is, whichever way it's tight. */
  function sizeRows() {
    if (S.set || document.body.classList.contains('tv-fit')) return;
    const area = root.querySelector('.table-area');
    const byHeight = (area.clientHeight - 30) / (3 * 1.42);
    const byWidth = (Math.min(root.clientWidth, 560) - 132) / 5;
    $('rows').style.setProperty('--cw', `${Math.max(30, Math.min(62, Math.floor(Math.min(byHeight, byWidth))))}px`);
  }

  function renderHand() {
    const cards = S.set ? [] : left();
    root.querySelector('.hand-area').hidden = !!S.set;
    const wide = root.clientWidth || window.innerWidth;
    const tv = document.body.classList.contains('tv-fit'); // a TV's browser: one row
    const perRow = tv ? 13 : 7;
    const space = (tv ? wide - 310 : Math.min(wide, 560) - 24) - perRow * 5;
    $('hand').style.setProperty('--cw', `${Math.max(36, Math.min(62, Math.floor(space / perRow)))}px`);
    if (cards.length) setHtml($('hand'), (sortMode === 'suit' ? sortBySuit : sortByRank)(cards).map((c) => cardHtml(c, sel.includes(c) ? 'sel' : '')).join(''));
    $('sort').textContent = sortMode === 'suit' ? 'Sort by rank' : 'Sort by suit';
    $('sort').hidden = !cards.length;
    $('clear').hidden = !placed().length;
  }

  /** Row by row, everyone's cards together: that's how they're compared. */
  function renderReveal() {
    const step = reveal.step;
    const done = step >= 4;
    const pts = S.result.points;
    const me = pts[S.you];
    const head = done
      ? `<h2>${me.total > 0 ? 'You won' : me.total < 0 ? 'You lost' : 'You broke even:'} ${plural(Math.abs(me.total), 'point')}</h2>`
      : '<h2>Cards on the table</h2>';
    const totals = S.players.slice().sort((a, b) => (done ? b.score - a.score : 0)).map((p) => `<li class="${p.id === S.you ? 'me' : ''}">${catImg(ctx.catOf?.(p.id), { cls: 'opp-cat', game: 'threerows', fallback: p.bot ? BOT_ICON : '' })}<span class="nm">${escapeHtml(nameOf(p.id))}</span>${done ? pointsHtml(pts[p.id].total) : ''}<b>${signed(done ? p.score : p.score - pts[p.id].total, '')}</b></li>`).join('');
    const order = [S.players.find((p) => p.id === S.you), ...S.players.filter((p) => p.id !== S.you)];
    const blocks = ROWS.map((r, i) => `<section class="tr-cmp"><h3>${ROW_NAME[r]}</h3>${order.map((p) => {
      const cards = S.sets[p.id][r];
      const up = step > i;
      return `<div class="tr-line"><div class="who">${escapeHtml(nameOf(p.id))}<small>${up ? escapeHtml(describe(cards)) : ''}</small></div><div class="tr-cards">${cards.map((c) => (up ? cardHtml(c, done ? '' : 'fresh') : backHtml())).join('')}</div>${up ? pointsHtml(pts[p.id][r]) : '<span class="tr-pts"></span>'}</div>`;
    }).join('')}</section>`).join('');
    const sweeps = done && S.result.sweeps.length
      ? `<p class="tr-sweep">${S.result.sweeps.map((w) => `<b>${escapeHtml(nameOf(w.by))}</b> won all three rows against ${w.over === S.you ? 'you' : escapeHtml(nameOf(w.over))}: 3 extra.`).join('<br>')}</p>` : '';
    setHtml(screens.reveal, `<div class="tr-sheet"><p class="muted">Hand ${S.handNo} of ${S.handsTotal}</p>${head}<ul class="tr-totals">${totals}</ul>${sweeps}${blocks}</div>`);
  }

  function renderOver() {
    const won = S.champions.includes(S.you);
    setHtml($('overIcon'), moodCat(ctx.catOf?.(S.you), won ? 'delighted' : 'disappointed', 'threerows'));
    $('overTitle').textContent = S.champions.length > 1 ? (won ? 'You tied for first!' : 'It’s a tie') : won ? 'You win!' : `${nameOf(S.champions[0])} wins`;
    $('overText').textContent = `After ${plural(S.handsTotal, 'hand')}.`;
    setHtml($('overList'), S.players.slice().sort((a, b) => b.score - a.score)
      .map((p) => `<li class="${p.id === S.you ? 'me' : ''}">${catImg(ctx.catOf?.(p.id), { cls: 'opp-cat', game: 'threerows', fallback: p.bot ? BOT_ICON : '' })}${escapeHtml(nameOf(p.id))}<span class="right">${signed(p.score, '')} ${Math.abs(p.score) === 1 ? 'point' : 'points'}${p.wins ? ` · ${plural(p.wins, 'win')}` : ''}</span></li>`).join(''));
  }

  function renderTimer() {
    const el = $('timer');
    const c = meta.clock;
    if (!S || S.phase !== 'arrange' || !c) return (el.hidden = true);
    const ms = Math.max(0, c.left - (Date.now() - c.at));
    el.hidden = false;
    el.textContent = fmtClock(ms);
    el.classList.toggle('low', ms <= 10000 && mustAct(S));
  }
  const timerInterval = setInterval(renderTimer, 250);

  // ---------------------------------------------------------------- input

  $('hand').addEventListener('click', (e) => {
    const el = e.target.closest('.card[data-card]');
    if (el && mine()) tapCard(el.dataset.card);
  });
  $('rows').addEventListener('click', (e) => {
    if (!mine()) return;
    const card = e.target.closest('.card[data-card]');
    if (card) return tapCard(card.dataset.card);
    const row = e.target.closest('[data-row]')?.dataset.row;
    if (!row) return;
    if (sel.length) putIn(row);
    else say('Pick up some cards first, then tap the row.', 'note');
  });
  $('actions').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-do]');
    if (!b || !S || busy()) return;
    if (b.dataset.do === 'unset') return send({ type: 'unset' });
    if (b.dataset.do === 'take') { take(sel); sel = []; ctx.cue({ sound: 'pickup', haptic: 'tick' }); return changed(); }
    const why = orderProblem(rows);
    if (why) { ctx.cue({ sound: 'invalid', haptic: 'double' }); return say(why, 'err', 9000); }
    send({ type: 'set', ...rows });
  });
  $('suggest').addEventListener('click', () => {
    if (!mine()) return;
    rows = bestRows(S.hand, S.settings);
    sel = [];
    ctx.cue({ sound: 'place', haptic: 'tick' });
    changed();
    say('One good way to split them. Change anything you like.', 'note');
  });
  $('clear').addEventListener('click', () => { if (mine()) { rows = empty(); sel = []; changed(); } });
  $('sort').addEventListener('click', () => {
    sortMode = sortMode === 'suit' ? 'rank' : 'suit';
    ctx.store?.set('threerows:sort', sortMode);
    render();
  });
  screens.reveal.addEventListener('click', () => { if (reveal.step < 4) reveal.skip(); });
  const onResize = () => render();
  window.addEventListener('resize', onResize);

  return {
    update(v, m = {}) {
      const prev = S;
      S = v;
      meta = m;
      if (!m.sending) sentAt = 0;
      if (v.phase === 'arrange' && v.hand && (!prev || prev.hand?.join() !== v.hand.join())) { loadDraft(); message = null; }
      if (v.set) { rows = structuredClone(v.set); sel = []; }
      reveal.sync(prev, v);
      if (prev?.phase !== v.phase) screens.reveal.scrollTop = 0;
      render();
    },
    error(msg) {
      sentAt = 0;
      say(msg);
      render();
    },
    destroy() {
      clearInterval(timerInterval);
      clearTimeout(messageTimer);
      reveal.stop();
      window.removeEventListener('resize', onResize);
      root.innerHTML = '';
      root.classList.remove('tr', 'tr-phone');
    },
  };
}
