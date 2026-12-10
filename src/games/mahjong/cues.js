// Which sound (and haptic) goes with which change in the game. Pure: compares
// the previous and next view and returns a list of cues, so bot moves sound
// exactly like human ones. Ported from the Mahjong repo; delays are in
// seconds, and `flash` carries the banner text the shell shows.

const newEvent = (prev, next) => next?.lastEvent && next.lastEvent.seq !== prev?.lastEvent?.seq ? next.lastEvent : null;

/** Cues for the TV, from two public views. */
export function tableCues(prev, next) {
  if (!next) return [];
  const out = [];
  if (prev && next.phase === 'playing' && (prev.phase !== 'playing' || prev.gameNumber !== next.gameNumber)) {
    out.push({ sound: 'gameStart' });
    return out;
  }
  const e = prev ? newEvent(prev, next) : null;
  if (!e) return out;
  if (e.type === 'discard') out.push({ sound: 'place' });
  if (e.type === 'claim' || e.type === 'kong') out.push({ sound: 'roundWon' }, { sound: 'place', delay: 0.12 });
  if (e.bonus) out.push({ sound: 'draw', delay: 0.25 });
  if (e.type === 'win') out.push({ sound: 'playerOut' }, { sound: 'roundOver', delay: 0.7 });
  if (e.type === 'drawn') out.push({ sound: 'roundOver', delay: 0.3 });
  return out;
}

/** Does this phone have something to do right now? */
export const mustAct = (v) => v?.phase === 'playing' && !!v.legal && (v.legal.myTurn || (!!v.legal.claim && !v.legal.responded));

/** Cues for one phone, from two player views. */
export function phoneCues(prev, next) {
  if (!next || (next.phase !== 'playing' && next.phase !== 'over')) return [];
  const out = [];
  const L = next.legal || {};
  const wasActing = mustAct(prev) && prev.seq === next.seq;
  if (L.myTurn && !(prev?.legal?.myTurn && prev.turn === next.turn && prev.stage === next.stage)) {
    const text = L.canWin ? 'Mahjong?' : 'Your turn';
    out.push({ sound: 'yourTurn', haptic: 'turn', flash: text });
  } else if (L.claim && !L.responded && !wasActing && !(prev?.legal?.claim && prev?.claimTile?.tile === next.claimTile?.tile && prev?.claimTile?.from === next.claimTile?.from)) {
    const win = L.claim.some((o) => o.claim === 'win');
    const names = [...new Set(L.claim.map((o) => o.claim))].map((c) => ({ win: 'Mahjong', pung: 'Pung', kong: 'Kong', chow: 'Chow' }[c]));
    out.push({ sound: 'yourTurn', haptic: win ? 'triple' : 'double', flash: win ? 'Mahjong!?' : `${names.join(' / ')}?` });
  }
  const e = prev ? newEvent(prev, next) : null;
  if (e?.type === 'claim' && e.pid === next.you) out.push({ sound: 'drew', haptic: 'tick' });
  if (e?.gameOver && e.pid === next.you && e.type === 'win') out.push({ sound: 'won', haptic: 'triple' });
  else if (e?.gameOver) out.push({ haptic: 'double' });
  return out;
}
