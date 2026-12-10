// Which sound (and haptic) goes with which change in the game. Pure: compares
// the previous and next view and returns a list of cues, so bot moves sound
// exactly like human ones. Ported from the Scopa repo; delays are in seconds,
// and `flash` carries the banner text the shell shows.

const newEvent = (prev, next) => next?.lastEvent && next.lastEvent.seq !== prev?.lastEvent?.seq ? next.lastEvent : null;

/** Cues for the TV, from two public views. */
export function tableCues(prev, next) {
  if (!next) return [];
  const out = [];
  const e = prev ? newEvent(prev, next) : null;
  if (next.phase === 'playing' && e?.type === 'start') {
    out.push({ sound: 'gameStart' });
    return out;
  }
  if (!e) return out;
  if (e.type === 'play') {
    out.push({ sound: 'place' });
    if (e.took?.length) out.push({ sound: 'draw', delay: 0.14 });
    if (e.scopa) out.push({ sound: 'playerOut', delay: 0.3 });
    if (e.dealt) out.push({ sound: 'turnStart', delay: 0.9 });
  }
  if (e.matchOver) out.push({ sound: 'roundWon', delay: 0.7 });
  else if (e.handOver) out.push({ sound: 'roundOver', delay: 0.7 });
  return out;
}

/** Is it this phone's turn? */
export const mustAct = (v) => v?.phase === 'playing' && v.turn === v.you;

/** Cues for one phone, from two player views. */
export function phoneCues(prev, next) {
  if (!next || next.phase === 'lobby') return [];
  const out = [];
  if (mustAct(next) && !(mustAct(prev) && prev.seq === next.seq)) {
    out.push({ sound: 'yourTurn', haptic: 'turn', flash: 'Your turn' });
  }
  const e = prev ? newEvent(prev, next) : null;
  if (e?.type === 'play' && e.pid === next.you && e.scopa) out.push({ sound: 'won', haptic: 'triple', delay: 0.1 });
  else if (e?.type === 'play' && e.pid === next.you && e.took?.length) out.push({ sound: 'drew', haptic: 'tick', delay: 0.15 });
  if (e?.matchOver && e.winner === next.you) out.push({ sound: 'won', haptic: 'triple', delay: 0.4 });
  else if (e?.handOver) out.push({ haptic: 'double', delay: 0.4 });
  return out;
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
