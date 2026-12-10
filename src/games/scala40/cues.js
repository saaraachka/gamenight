// Which sound (and haptic) goes with which change in the game. Pure: compares
// the previous and next view and returns a list of cues, so bot moves sound
// exactly like human ones. Ported from the Scala 40 repo; delays are in
// seconds, and `flash` carries the banner text the shell shows.

const newEvent = (prev, next) => next?.lastEvent && next.lastEvent.seq !== prev?.lastEvent?.seq ? next.lastEvent : null;
const dealt = (prev, next) => next.phase === 'playing' && (prev?.phase !== 'playing' || prev.round !== next.round || prev.matchNumber !== next.matchNumber);

/** Cues for the TV, from two public views. */
export function tableCues(prev, next) {
  if (!next) return [];
  const out = [];
  if (prev && dealt(prev, next)) return [...out, { sound: 'gameStart' }];
  const e = prev ? newEvent(prev, next) : null;
  if (!e) return out;
  switch (e.type) {
    case 'draw': out.push({ sound: 'draw' }); break;
    case 'putBack': out.push({ sound: 'place' }); break;
    case 'turn':
      out.push({ sound: 'place' });
      if (e.opened) out.push({ sound: 'roundWon', delay: 0.2 });
      else if (e.swaps) out.push({ sound: 'invalid', delay: 0.2 });
      break;
  }
  if (e.handOver) out.push({ sound: e.matchOver ? 'roundOver' : 'playerOut', delay: 0.5 });
  return out;
}

/** Is it this phone's turn? */
export const isMyTurn = (v) => v?.phase === 'playing' && v.turn?.pid === v.you;

/** Cues for one phone, from two player views. */
export function phoneCues(prev, next) {
  if (!next || next.phase === 'lobby') return [];
  const out = [];
  if (isMyTurn(next) && !next.turn.drawn && !(isMyTurn(prev) && prev.round === next.round)) {
    out.push({ sound: 'yourTurn', haptic: 'turn', flash: 'Your turn' });
  }
  const e = prev ? newEvent(prev, next) : null;
  if (e?.type === 'draw' && e.pid === next.you) out.push({ sound: 'drew', haptic: 'tick' });
  if (e?.handOver && e.winner === next.you) out.push({ sound: 'won', haptic: 'triple' });
  else if (e?.handOver && e.champion === next.you && e.matchOver) out.push({ sound: 'won', haptic: 'triple' });
  return out;
}
