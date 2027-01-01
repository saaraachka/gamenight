// Sounds and banners for Tall Tails, from two views.
const news = (a, b) => (b?.lastEvent && a && a.lastEvent?.seq !== b.lastEvent.seq ? b.lastEvent.type : null);

export function tableCues(prev, next) {
  const t = news(prev, next);
  if (prev && next && prev.phase !== next.phase) {
    return [{ sound: { write: 'turnStart', pick: 'snap', reveal: 'roundOver', over: 'won' }[next.phase] || 'snap' }];
  }
  return t === 'in' ? [{ sound: 'place' }] : [];
}

export const mustAct = (v) => !!v?.waiting?.includes(v.you);

export function phoneCues(prev, next) {
  if (!next) return [];
  const fresh = !prev || prev.phase !== next.phase || prev.no !== next.no;
  if (!fresh) return [];
  if (mustAct(next)) return [{ sound: 'yourTurn', haptic: 'turn', flash: next.phase === 'write' ? 'Write a bluff' : 'Find the truth' }];
  if (next.phase === 'over') return next.champions.includes(next.you) ? [{ sound: 'won', haptic: 'triple' }] : [{ haptic: 'double' }];
  if (next.phase === 'reveal') return [{ haptic: 'double' }];
  return [];
}
