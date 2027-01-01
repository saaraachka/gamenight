// Tall Tails on a phone. The text box lives outside the redrawn parts, so
// other people finishing never interrupts someone typing.
import { catImg, moodCat } from '../../core/ui/cats.js';
import { setHtml, escapeHtml, fmtClock, plural } from '../../core/ui/html.js';
import { MAX_TEXT } from './engine.js';
import { mustAct } from './cues.js';

/** The question with its gap drawn, or filled in. */
export const questionHtml = (q, fill = null) => escapeHtml(q).replace('____', fill == null ? '<span class="gap"></span>' : `<mark>${escapeHtml(fill)}</mark>`);

export function createPhoneView(root, ctx) {
  root.classList.add('tt', 'tt-phone');
  root.innerHTML = `
    <div class="tt-body" data-scroll>
      <header><b data-r="title"></b><span data-r="clock" class="tt-clock" hidden></span></header>
      <p data-r="q" class="tt-q"></p>
      <form data-r="form" hidden>
        <input data-r="text" type="text" maxlength="${MAX_TEXT}" placeholder="Your made-up ending" aria-label="Your made-up ending" autocomplete="off" autocapitalize="off" enterkeyhint="send">
        <button class="btn primary" type="submit">Send it in</button>
      </form>
      <p data-r="msg" class="tt-msg" aria-live="polite"></p>
      <div data-r="main"></div>
    </div>
    <footer data-r="foot" class="tt-foot"></footer>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  let V = null; let meta = {}; let sel = null; let step = ''; let sentAt = 0; let msgTimer = null;
  const nameOf = (pid) => (pid === V.you ? 'You' : V.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const names = (ids) => ids.map((p) => escapeHtml(nameOf(p))).join(', ');
  const busy = () => sentAt && Date.now() - sentAt < 3000;

  function say(t) {
    $('msg').textContent = t;
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => ($('msg').textContent = ''), 4000);
  }
  async function send(a) {
    if (busy()) return;
    sentAt = Date.now();
    ctx.cue({ sound: 'snap', haptic: 'tick' });
    const ok = await ctx.send({ ...a, no: V.no, phase: V.phase });
    if (!ok) { sentAt = 0; say('Not connected right now. Try again in a moment.'); }
  }

  const choice = (c, i) => {
    if (V.phase === 'pick') return `<button type="button" class="tt-choice${sel === i || V.pick === i ? ' sel' : ''}" data-choice="${i}" aria-pressed="${sel === i}" ${V.own === i || V.pick != null ? 'disabled' : ''}>${escapeHtml(c.text)}${V.own === i ? '<small>Your bluff</small>' : ''}</button>`;
    const who = c.truth ? 'The truth' : c.by.length ? `${names(c.by)}’s bluff`.replace('You’s', 'Your') : 'House bluff';
    return `<div class="tt-choice${c.truth ? ' truth' : ''}">${escapeHtml(c.text)}<small>${who}${c.picked.length ? ` · ${c.truth ? 'found by' : 'fooled'} ${names(c.picked)}` : ''}</small></div>`;
  };
  const scores = () => `<ol class="tt-scores">${V.players.slice().sort((a, b) => b.score - a.score).map((p) => `<li class="${p.id === V.you ? 'me' : ''}">${catImg(ctx.catOf?.(p.id), { cls: 'tt-cat', game: 'talltails', fallback: '' })}<span>${escapeHtml(nameOf(p.id))}</span>${p.gain ? `<small>+${p.gain}</small>` : ''}<b>${p.score}</b></li>`).join('')}</ol>`;

  function render() {
    const now = `${V.gameNo}-${V.no}-${V.phase}`;
    if (now !== step) {
      step = now; sel = null; $('text').value = ''; $('msg').textContent = '';
      root.querySelector('.tt-body').scrollTop = 0;
      if (V.phase !== 'write') $('text').blur();
    }
    const truth = V.choices.find((c) => c.truth);
    const over = V.phase === 'over';
    $('title').textContent = over ? 'Final scores' : `Question ${V.no} of ${V.total}${V.double ? ' · double points' : ''}`;
    $('q').hidden = over;
    setHtml($('q'), questionHtml(V.question, truth ? truth.text : null));
    $('form').hidden = !(V.phase === 'write' && V.lie == null);
    let main = '';
    if (V.phase === 'write' && V.lie != null) main = `<p class="tt-note">Your bluff: <b>${escapeHtml(V.lie)}</b></p>`;
    if (V.phase === 'pick') main = `<p class="tt-note">${V.pick != null ? 'You’re in.' : 'Which one is true?'}</p><div class="tt-list">${V.choices.map(choice).join('')}</div>`;
    if (V.phase === 'reveal') {
      const me = V.players.find((p) => p.id === V.you);
      main = `<p class="tt-note"><b>${me?.gain ? `+${plural(me.gain, 'point')} for you` : 'Nothing for you this time'}</b></p><div class="tt-list">${V.choices.map((c, i) => [c, i]).sort(([a], [b]) => b.truth - a.truth || b.picked.length - a.picked.length).map(([c, i]) => choice(c, i)).join('')}</div>${scores()}`;
    }
    if (over) {
      const won = V.champions.includes(V.you);
      main = `<div class="tt-end">${moodCat(ctx.catOf?.(V.you), won ? 'delighted' : 'disappointed', 'talltails')}<h2>${won && V.champions.length === 1 ? 'You win!' : `${names(V.champions)} ${V.champions.length > 1 ? 'tie for the win!' : 'wins!'}`}</h2></div>${scores()}`;
    }
    setHtml($('main'), main);
    let foot = '';
    if (V.phase === 'pick' && V.pick == null) foot = `<button class="btn primary" data-do="confirm" ${sel == null ? 'disabled' : ''}>${sel == null ? 'Tap the one you believe' : 'Lock it in'}</button>`;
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

  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('text').value.trim();
    if (!text) return say('Write something first.');
    send({ type: 'lie', text });
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled || !V) return;
    if (b.dataset.choice) { sel = Number(b.dataset.choice); ctx.cue({ sound: 'pickup', haptic: 'tick' }); return render(); }
    if (b.dataset.do === 'confirm' && sel != null) return send({ type: 'pick', choice: sel });
    if (b.dataset.do === 'moveOn') return send({ type: 'moveOn' });
  });

  return {
    update(v, m = {}) { V = v; meta = m; if (!m.sending) sentAt = 0; render(); renderClock(); },
    error(msg) { sentAt = 0; say(msg); },
    destroy() { clearInterval(clockInterval); clearTimeout(msgTimer); root.innerHTML = ''; root.classList.remove('tt', 'tt-phone'); },
  };
}
