// Which sound (and haptic) goes with which change in the game. Pure: compares
// the previous and next view and returns a list of cues, so bot moves sound
// exactly like human ones. Delays are in seconds; `flash` is the banner text
// the shell shows on the phone.

const newEvent = (prev, next) => (next?.lastEvent && next.lastEvent.seq !== prev?.lastEvent?.seq ? next.lastEvent : null);

/** Cues for the TV, from two public views. */
export function tableCues(prev, next) {
  if (!next) return [];
  const out = [];
  const e = prev ? newEvent(prev, next) : null;
  if (!e) return out;
  if (e.type === 'start') return [{ sound: e.round === 1 ? 'gameStart' : 'turnStart' }];
  if (e.type === 'play') {
    out.push({ sound: 'place' });
    if (e.double) out.push({ sound: 'place', delay: 0.12 });
  }
  if (e.type === 'draw') out.push({ sound: 'draw' });
  if (e.type === 'pass') out.push({ sound: 'playerLeave' });
  if (e.goat) out.push({ sound: 'roundOver', delay: 0.5 }, { sound: 'playerOut', delay: 1.6 });
  else if (e.fish) out.push({ sound: 'roundOver', delay: 0.5 });
  else if (e.roundOver) out.push({ sound: 'roundWon', delay: 0.6 });
  return out;
}

/** Is it this phone's turn? */
export const mustAct = (v) => v?.phase === 'playing' && v.turn === v.you;

/** Cues for one phone, from two player views. */
export function phoneCues(prev, next) {
  if (!next || next.phase === 'lobby') return [];
  const out = [];
  // A new turn (drawing keeps it the same turn: no second "your turn").
  if (mustAct(next) && !(mustAct(prev) && prev.turnNo === next.turnNo)) {
    out.push({ sound: 'yourTurn', haptic: 'turn', flash: next.legal?.leadTile ? 'You lead' : 'Your turn' });
  }
  const e = prev ? newEvent(prev, next) : null;
  if (e?.type === 'draw' && e.pid === next.you) out.push({ sound: 'drew', haptic: 'tick' });
  if (e?.goat?.includes(next.you)) out.push({ sound: 'commitError', haptic: 'double', delay: 0.6 });
  else if (e?.roundOver && e.winners?.includes(next.you)) out.push({ sound: 'won', haptic: 'triple', delay: 0.4 });
  else if (e?.roundOver) out.push({ haptic: 'double', delay: 0.4 });
  return out;
}
