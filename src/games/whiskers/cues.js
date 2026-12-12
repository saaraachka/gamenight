// Which sound (and haptic) goes with which change in the game. Pure: compares
// the previous and next view and returns a list of cues, so bot moves sound
// exactly like human ones. Delays are in seconds; `flash` is the banner text
// the shell shows on the phone.

const newEvent = (prev, next) => (next?.lastEvent && next.lastEvent.seq !== prev?.lastEvent?.seq ? next.lastEvent : null);

/** Cues for the TV, from two public views. */
export function tableCues(prev, next) {
  if (!next) return [];
  const e = prev ? newEvent(prev, next) : null;
  if (!e) return [];
  if (e.type === 'start') return [{ sound: e.round === 1 ? 'gameStart' : 'turnStart' }];
  const out = [];
  if (e.type === 'play') {
    out.push({ sound: 'place' });
    if (e.drew) out.push({ sound: 'draw', delay: 0.25 }, { sound: 'draw', delay: 0.4 });
    if (e.reversed) out.push({ sound: 'snap', delay: 0.15 });
  }
  if (e.type === 'draw' || e.type === 'take') out.push({ sound: 'draw' });
  if (e.type === 'caught') out.push({ sound: 'commitError' }, { sound: 'draw', delay: 0.3 });
  if (e.champion) out.push({ sound: 'roundOver', delay: 0.5 }, { sound: 'won', delay: 1.4 });
  else if (e.roundOver) out.push({ sound: 'roundWon', delay: 0.6 });
  return out;
}

/** Is it this phone's turn? */
export const mustAct = (v) => v?.phase === 'playing' && v.turn === v.you;

/** Cues for one phone, from two player views. */
export function phoneCues(prev, next) {
  if (!next || next.phase === 'lobby') return [];
  const out = [];
  // A new turn (drawing a card that fits keeps it the same turn).
  if (mustAct(next) && !(mustAct(prev) && prev.turnNo === next.turnNo)) {
    out.push({ sound: 'yourTurn', haptic: 'turn', flash: next.stack ? `Stack or draw ${next.stack}` : 'Your turn' });
  }
  const e = prev ? newEvent(prev, next) : null;
  if (!e) return out;
  const me = next.you;
  if ((e.type === 'draw' || e.type === 'take') && e.pid === me) out.push({ sound: 'drew', haptic: 'tick' });
  if (e.type === 'play' && e.drew?.pid === me) out.push({ sound: 'drew', haptic: 'double', delay: 0.2 });
  if (e.type === 'play' && e.skipped === me && !e.drew) out.push({ haptic: 'double', flash: 'Skipped!' });
  if (e.type === 'caught' && e.pid === me) out.push({ sound: 'commitError', haptic: 'double', flash: 'Caught! +2' });
  if (e.type === 'caught' && e.by === me) out.push({ sound: 'won', haptic: 'tick' });
  if (next.legal?.canCatch && !prev?.legal?.canCatch) out.push({ haptic: 'tick' });
  if (e.champion === me) out.push({ sound: 'won', haptic: 'triple', delay: 0.4 });
  else if (e.roundOver && e.winner === me) out.push({ sound: 'won', haptic: 'triple', delay: 0.4 });
  else if (e.roundOver) out.push({ haptic: 'double', delay: 0.4 });
  return out;
}
