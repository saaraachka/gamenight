// Which sound (and haptic) goes with which change. Pure.
const newEvent = (prev, next) => (prev && next?.lastEvent && next.lastEvent.seq !== prev.lastEvent?.seq ? next.lastEvent : null);

export function tableCues(prev, next) {
  const e = newEvent(prev, next);
  if (e?.type === 'deal') return [{ sound: 'gameStart' }];
  if (e?.type === 'draw') return [{ sound: 'turnStart' }];
  if (e?.type === 'swap') return [{ sound: 'draw' }];
  if (e?.type === 'over') return [{ sound: 'roundOver' }];
  return [];
}

export const mustAct = (v) => v?.phase === 'play';

export function phoneCues(prev, next) {
  if (!next) return [];
  if (next.phase === 'play' && !(prev?.phase === 'play' && prev.gameNo === next.gameNo)) return [{ sound: 'yourTurn', haptic: 'turn', flash: 'Go!' }];
  const e = newEvent(prev, next);
  if (e?.type === 'draw') return [{ sound: 'drew', haptic: 'double' }];
  if (e?.type === 'swap' && e.pid === next.you) return [{ sound: 'drew', haptic: 'tick' }];
  if (e?.type === 'over') return next.champions.includes(next.you) ? [{ sound: 'won', haptic: 'triple' }] : [{ haptic: 'double' }];
  return [];
}
