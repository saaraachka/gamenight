// Sounds and banners for Pass the Aux. Quiet while a clip is playing.
export function tableCues(prev, next) {
  if (!prev || !next) return [];
  if (prev.phase !== next.phase) {
    const sound = { pick: 'turnStart', vote: 'snap', over: 'won' }[next.phase];
    return sound ? [{ sound }] : [];
  }
  return next.lastEvent?.type === 'in' && prev.lastEvent?.seq !== next.lastEvent.seq ? [{ sound: 'place' }] : [];
}

export const mustAct = (v) => !!v?.waiting?.includes(v.you);

export function phoneCues(prev, next) {
  if (!next || (prev && prev.phase === next.phase && prev.no === next.no)) return [];
  if (mustAct(next)) return [{ sound: 'yourTurn', haptic: 'turn', flash: next.phase === 'pick' ? 'Pick a song' : 'Vote' }];
  if (next.phase === 'over') return next.champions.includes(next.you) ? [{ sound: 'won', haptic: 'triple' }] : [{ haptic: 'double' }];
  return next.phase === 'reveal' ? [{ haptic: 'double' }] : [];
}
