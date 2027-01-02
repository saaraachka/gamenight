// Which sound (and haptic) goes with which change. Pure. Delays are in seconds.
const newEvent = (prev, next) => (prev && next?.lastEvent && next.lastEvent.seq !== prev.lastEvent?.seq ? next.lastEvent : null);

export function tableCues(prev, next) {
  const e = newEvent(prev, next);
  if (e?.type === 'deal') return [{ sound: 'gameStart' }];
  if (e?.type === 'play') return e.big ? [{ sound: 'place' }, { sound: 'roundWon', delay: 0.15 }] : [{ sound: 'place' }];
  if (e?.type === 'swap') return [{ sound: 'draw' }];
  if (e?.type === 'pass' || e?.type === 'timeout') return [{ sound: 'turnStart' }];
  if (e?.type === 'over') return [{ sound: 'roundOver' }];
  return [];
}

export const mustAct = (v) => v?.phase === 'playing' && v.turn === v.you;

export function phoneCues(prev, next) {
  if (!next) return [];
  if (mustAct(next) && !(mustAct(prev) && prev.turnNo === next.turnNo && prev.gameNo === next.gameNo)) return [{ sound: 'yourTurn', haptic: 'turn', flash: 'Your turn' }];
  const e = newEvent(prev, next);
  if (e?.type === 'over') return next.champions.includes(next.you) ? [{ sound: 'won', haptic: 'triple' }] : [{ haptic: 'double' }];
  return [];
}
