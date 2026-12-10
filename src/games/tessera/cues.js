// Which sound (and, on phones, which haptic) each game event produces. Pure
// functions over two consecutive views, so bots sound exactly like people.
// Ported from the tile rummy repo's audio/cues.js; delays are in seconds and
// `flash` carries the banner text the shell shows.

import { analyzeSet } from './sets.js';

const newEvent = (prev, next) => {
  const ev = next?.lastEvent;
  return ev && ev.seq !== prev?.lastEvent?.seq ? ev : null;
};

/** 1 -> "1st", 2 -> "2nd", ... */
export function ordinal(n) {
  const v = n % 100;
  return n + (v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
}

/** TV cues from two public views. Nothing on the very first view, so a reload is silent. */
export function tableCues(prev, next) {
  if (!prev || !next) return [];
  const out = [];
  const ev = newEvent(prev, next);
  let lead = false; // an event sound played, so the turn chime waits a beat
  switch (ev?.type) {
    case 'roundStart':
      return [{ sound: 'gameStart' }]; // the fanfare stands in for the first turn chime
    case 'commit':
      out.push({ sound: 'place' });
      if (ev.out) out.push({ sound: 'playerOut', delay: 0.2 });
      lead = true;
      break;
    case 'draw':
    case 'timeout':
    case 'skip':
      if (ev.drew) out.push({ sound: 'draw' });
      lead = !!ev.drew;
      break;
    case 'roundOver':
      if (ev.viaCommit) out.push({ sound: 'place' });
      out.push({ sound: 'roundWon', delay: ev.viaCommit ? 0.25 : 0 });
      return out;
  }
  if (next.phase === 'playing' && next.currentPlayerId && next.turnNumber !== prev.turnNumber) {
    out.push({ sound: 'turnStart', delay: lead ? (ev?.out ? 1.1 : 0.45) : 0 });
  }
  return out;
}

/** Does this phone have something to do right now? */
export const mustAct = (v) => v?.phase === 'playing' && !!v.you && v.currentPlayerId === v.you;

/** Phone cues from two player views: your turn, your own draw, finishing, the round's end. */
export function phoneCues(prev, next) {
  if (!prev || !next) return [];
  const me = next.you;
  const out = [];
  const ev = newEvent(prev, next);
  if ((ev?.type === 'draw' || ev?.type === 'timeout' || ev?.type === 'skip') && ev.playerId === me && ev.drew) {
    out.push({ sound: 'drew', haptic: 'tick' });
  }
  const justFinished = (next.finished || []).includes(me) && !(prev.finished || []).includes(me);
  if (justFinished) out.push({ sound: 'won', haptic: 'double', flash: `You finished ${ordinal((next.finished || []).indexOf(me) + 1)}!` });
  if (next.phase === 'roundOver' && prev.phase !== 'roundOver') {
    if (!justFinished) out.push({ haptic: 'double' });
    return out;
  }
  if (justFinished) return out;
  const myTurnNow = mustAct(next);
  const myTurnBefore = mustAct(prev) && prev.turnNumber === next.turnNumber;
  if (myTurnNow && !myTurnBefore) out.push({ sound: 'yourTurn', haptic: 'turn', flash: 'Your turn', delay: out.length ? 0.3 : 0 });
  return out;
}

/**
 * Phone, while editing: the working board changed from `before` to `after`.
 * A set that just became valid snaps; otherwise a quiet tick.
 */
export function editCue(before, after) {
  const key = (s) => [...s].sort().join(',');
  const validKeys = (sets) => new Set(sets.filter((s) => s.length && analyzeSet(s).valid).map(key));
  const vb = validKeys(before);
  const va = validKeys(after);
  if ([...va].some((k) => !vb.has(k))) return { sound: 'snap', haptic: 'tick' };
  return { sound: 'pickup', haptic: 'tick' };
}
