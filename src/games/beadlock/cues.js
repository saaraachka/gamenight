// Which sound (and haptic) goes with which change. The pieces' own clacks come
// from the phone view; these are the race around them.

const fresh = (prev, next) => (next?.lastEvent && next.lastEvent.seq !== prev?.lastEvent?.seq ? next.lastEvent : null);

/** Cues for the TV, from two public views. */
export function tableCues(prev, next) {
  const e = prev || next?.lastEvent?.type === 'start' ? fresh(prev, next) : null;
  if (!e || !next.race) return [];
  if (e.type === 'start') return [{ sound: 'gameStart' }];
  if (e.type === 'win') return [{ sound: 'roundWon', delay: 0.5 }];
  if (e.type === 'finish') return [{ sound: 'playerOut', delay: 0.4 }];
  if (e.type === 'timeUp') return [{ sound: 'roundOver' }];
  return [];
}

/** Is this phone still working on the puzzle? */
export const mustAct = (v) => v?.phase === 'playing' && !v.players?.find((p) => p.id === v.you)?.result;

/** Cues for one phone, from two player views. */
export function phoneCues(prev, next) {
  if (!next?.race) return [];
  const e = fresh(prev, next);
  if (!e) return [];
  if (e.type === 'start') return [{ haptic: 'turn', flash: 'Go!' }];
  if (e.type === 'win' && e.pid === next.you) return [{ haptic: 'triple' }];
  if (e.type === 'win' && prev && mustAct(prev)) return [{ haptic: 'double' }];
  if (e.type === 'timeUp') return [{ haptic: 'double', flash: 'Time!' }];
  return [];
}
