// Sounds and banners for Hairball, from two views.
export const mustAct = (v) => !!v?.waiting?.includes(v.you);

export function tableCues(prev, next) {
  if (!prev || !next) return [];
  if (prev.step !== next.step) return [{ sound: { write: 'turnStart', vote: 'snap', result: next.sweep ? 'roundWon' : 'roundOver', over: 'won' }[next.phase] }];
  return prev.seq !== next.seq && next.lastEvent?.type === 'in' ? [{ sound: 'place' }] : [];
}

export function phoneCues(prev, next) {
  if (!next || (prev && prev.gameNo === next.gameNo && prev.step === next.step)) return [];
  if (mustAct(next)) return [{ sound: 'yourTurn', haptic: 'turn', flash: next.phase === 'write' ? 'Cough one up' : 'Vote' }];
  if (next.phase === 'over') return next.champions.includes(next.you) ? [{ sound: 'won', haptic: 'triple' }] : [{ haptic: 'double' }];
  return next.phase === 'result' ? [{ haptic: 'double' }] : [];
}
