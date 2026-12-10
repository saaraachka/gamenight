// Which sound (and haptic) goes with which change in the game. Pure: compares
// the previous and next view and returns a list of cues, so bot moves sound
// exactly like human ones. Ported from the Big Two repo; delays are in seconds,
// and `flash` carries the banner text the shell shows.

const newEvent = (prev, next) => next?.lastEvent && next.lastEvent.seq !== prev?.lastEvent?.seq ? next.lastEvent : null;

/** Cues for the TV, from two public views. */
export function tableCues(prev, next) {
  if (!next) return [];
  const out = [];
  if (next.phase === 'playing' && prev && (prev.phase !== 'playing' || prev.gameNumber !== next.gameNumber)) {
    out.push({ sound: 'gameStart' });
    return out;
  }
  const e = prev ? newEvent(prev, next) : null;
  if (!e) return out;
  if (e.type === 'play') {
    out.push({ sound: 'place' });
    if (e.cards.length === 5) out.push({ sound: 'place', delay: 0.09 });
    if (e.left === 1 && !e.gameOver) out.push({ sound: 'playerOut', delay: 0.3 });
  }
  if (e.type === 'pass' && e.trickWon) out.push({ sound: 'roundWon', delay: 0.1 });
  if (e.gameOver) out.push({ sound: 'roundOver', delay: 0.6 });
  return out;
}

/** Is it this phone's turn? */
export const mustAct = (v) => v?.phase === 'playing' && v.turn === v.you;

/** Cues for one phone, from two player views. */
export function phoneCues(prev, next) {
  if (!next || (next.phase !== 'playing' && next.phase !== 'over')) return [];
  const out = [];
  if (mustAct(next) && !(mustAct(prev) && prev.seq === next.seq)) {
    const leading = !next.last;
    out.push({ sound: 'yourTurn', haptic: 'turn', flash: leading ? 'Your lead' : 'Your turn' });
  }
  const e = prev ? newEvent(prev, next) : null;
  if (e?.type === 'pass' && e.trickWon === next.you) out.push({ sound: 'drew', haptic: 'tick', delay: 0.2 });
  if (e?.gameOver && e.winner === next.you) out.push({ sound: 'won', haptic: 'triple' });
  else if (e?.gameOver) out.push({ haptic: 'double' });
  return out;
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
