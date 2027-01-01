// Hairball on a phone. The text box lives outside the redrawn parts, so other
// people finishing never interrupts someone typing.
import { catImg, moodCat } from '../../core/ui/cats.js';
import { setHtml, escapeHtml, fmtClock, plural } from '../../core/ui/html.js';
import { MAX_TEXT } from './engine.js';
import { mustAct } from './cues.js';

/** What to call a result: shared with the TV. */
export const verdict = (v) => (v.choices.length === 1 ? (v.choices[0].by.length > 1 ? 'Jinx! Same answer, no points' : 'No competition: half the pot') : v.sweep ? 'Clean sweep!' : '');
export const roundName = (v) => (v.final ? 'The final' : `Round ${v.round}`);

export function createPhoneView(root, ctx) {
  root.classList.add('hb', 'hb-phone');
  root.innerHTML = `
    <div class="hb-body" data-scroll>
      <header><b data-r="title"></b><span data-r="clock" class="hb-clock" hidden></span></header>
      <p data-r="q" class="hb-q"></p>
      <form data-r="form" hidden>
        <textarea data-r="text" rows="2" maxlength="${MAX_TEXT}" placeholder="Your answer" aria-label="Your answer" autocomplete="off" enterkeyhint="send"></textarea>
        <button class="btn primary" type="submit">Cough it up</button>
      </form>
      <p data-r="msg" class="hb-msg" aria-live="polite"></p>
      <div data-r="main"></div>
    </div>
    <footer data-r="foot" class="hb-foot"></footer>`;
  const $ = (r) => root.querySelector(`[data-r="${r}"]`);
  let V = null; let meta = {}; let sel = null; let shown = ''; let sentAt = 0; let msgTimer = null;
  const nameOf = (pid) => (pid === V.you ? 'You' : V.players.find((p) => p.id === pid)?.name ?? 'Someone');
  const names = (ids) => ids.map((p) => escapeHtml(nameOf(p))).join(', ');

  function say(t) {
    $('msg').textContent = t;
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => ($('msg').textContent = ''), 4000);
  }
  async function send(a) {
    if (sentAt && Date.now() - sentAt < 3000) return;
    sentAt = Date.now();
    ctx.cue({ sound: 'snap', haptic: 'tick' });
    const ok = await ctx.send({ ...a, step: V.step });
    if (!ok) { sentAt = 0; say('Not connected right now. Try again in a moment.'); }
  }

  const voteBtn = (c, i) => {
    const off = !V.mayVote || V.own === i || V.vote != null;
    return `<button type="button" class="hb-answer${sel === i || V.vote === i ? ' sel' : ''}" data-choice="${i}" aria-pressed="${sel === i || V.vote === i}" ${off ? 'disabled' : ''}>${escapeHtml(c.text)}${V.own === i ? '<small>Yours</small>' : ''}</button>`;
  };
  const resultCard = (c, best) => `<div class="hb-answer${best && c.points === best ? ' best' : ''}">${escapeHtml(c.text)}<small>${names(c.by)} · ${plural(c.votes.length, 'vote')}${c.votes.length ? ` (${names(c.votes)})` : ''} · <b>+${c.points}</b></small></div>`;
  const scores = () => `<ol class="hb-scores">${V.players.slice().sort((a, b) => b.score - a.score).map((p) => `<li class="${p.id === V.you ? 'me' : ''}">${catImg(ctx.catOf?.(p.id), { cls: 'hb-cat', game: 'hairball', fallback: '' })}<span>${escapeHtml(nameOf(p.id))}</span>${p.gain ? `<small>+${p.gain}</small>` : ''}<b>${p.score}</b></li>`).join('')}</ol>`;

  function render() {
    const job = V.phase === 'write' ? V.todo[0] : null;
    const now = `${V.gameNo}-${V.step}-${job?.duel ?? ''}`;
    if (now !== shown) {
      shown = now; sel = null; $('text').value = ''; $('msg').textContent = '';
      root.querySelector('.hb-body').scrollTop = 0;
      if (!job) $('text').blur();
    }
    const over = V.phase === 'over';
    const sub = V.phase === 'write' ? `${V.pot} points a question` : V.final ? '' : `${V.duel} of ${V.duels}`;
    $('title').textContent = over ? 'Final scores' : [roundName(V), sub].filter(Boolean).join(' · ');
    const q = job ? job.prompt : V.phase === 'write' ? '' : V.prompt;
    $('q').hidden = !q;
    $('q').textContent = q || '';
    $('form').hidden = !job;
    let main = '';
    if (V.phase === 'write') {
      if (job && V.todo.length + V.mine.length > 1) main = `<p class="hb-note">Question ${V.mine.length + 1} of ${V.todo.length + V.mine.length}</p>`;
      if (!job) main = V.mine.length ? `<p class="hb-note"><b>You’re in.</b> Here’s what you coughed up:</p><div class="hb-list">${V.mine.map((m) => `<div class="hb-answer"><small>${escapeHtml(m.prompt)}</small>${escapeHtml(m.text)}</div>`).join('')}</div>` : '<p class="hb-note">You’re back in time for the voting.</p>';
    }
    if (V.phase === 'vote') {
      const note = !V.mayVote ? 'One of these is yours. Look innocent.' : V.vote != null ? 'Your vote is in.' : 'Which is funnier?';
      main = `<p class="hb-note">${V.mayVote && V.final && V.vote == null ? 'Which is the funniest?' : note}</p><div class="hb-list">${V.choices.map(voteBtn).join('')}</div>`;
    }
    if (V.phase === 'result') {
      const best = Math.max(...V.choices.map((c) => c.points));
      const note = verdict(V);
      main = `${note ? `<p class="hb-note"><b>${note}</b></p>` : ''}<div class="hb-list">${V.choices.slice().sort((a, b) => b.points - a.points).map((c) => resultCard(c, best)).join('')}</div>${scores()}`;
    }
    if (over) {
      const won = V.champions.includes(V.you);
      const title = !V.champions.length ? 'Nobody coughed anything up' : won && V.champions.length === 1 ? 'You win!' : `${names(V.champions)} ${V.champions.length > 1 ? 'tie for the win!' : 'wins!'}`;
      main = `<div class="hb-end">${moodCat(ctx.catOf?.(V.you), won ? 'delighted' : 'disappointed', 'hairball')}<h2>${title}</h2></div>${scores()}`;
    }
    setHtml($('main'), main);
    let foot = '';
    if (V.phase === 'vote' && V.mayVote && V.vote == null) foot = `<button class="btn primary" data-do="confirm" ${sel == null ? 'disabled' : ''}>${sel == null ? 'Tap your favourite' : 'Vote'}</button>`;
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
    if (V?.todo?.[0]) send({ type: 'answer', duel: V.todo[0].duel, text });
  });
  // Enter sends: answers are one line, the box only wraps.
  $('text').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('form').requestSubmit(); }
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled || !V) return;
    if (b.dataset.choice) { sel = Number(b.dataset.choice); ctx.cue({ sound: 'pickup', haptic: 'tick' }); return render(); }
    if (b.dataset.do === 'confirm' && sel != null) return send({ type: 'vote', choice: sel });
    if (b.dataset.do === 'moveOn') return send({ type: 'moveOn' });
  });

  return {
    update(v, m = {}) { V = v; meta = m; if (!m.sending) sentAt = 0; render(); renderClock(); },
    error(msg) { sentAt = 0; say(msg); },
    destroy() { clearInterval(clockInterval); clearTimeout(msgTimer); root.innerHTML = ''; root.classList.remove('hb', 'hb-phone'); },
  };
}
