// Which sound (and haptic) goes with which change. Pure. Delays are in seconds.
import { LEAD } from './engine.js';

const newEvent = (prev, next) => (prev && next?.lastEvent && next.lastEvent.seq !== prev.lastEvent?.seq ? next.lastEvent : null);

export function tableCues(prev, next) {
  const e = newEvent(prev, next);
  if (e?.type === 'deal') return [{ sound: 'gameStart', delay: LEAD }];
  if (e?.type === 'reveal') return [{ sound: 'roundWon' }];
  if (e?.type === 'over') return [{ sound: 'roundOver' }];
  return [];
}

export const mustAct = (v) => v?.phase === 'play';

export function phoneCues(prev, next) {
  if (!next) return [];
  const started = next.phase === 'play' && !(prev?.phase === 'play' && prev.roundNo === next.roundNo && prev.gameNo === next.gameNo);
  if (started) return [{ haptic: 'turn', sound: 'yourTurn' }];
  const e = newEvent(prev, next);
  if (e?.type === 'reveal') return [{ haptic: 'double' }];
  if (e?.type === 'over') return next.players.length > 1 && !next.champions.includes(next.you) ? [{ haptic: 'double' }] : [{ sound: 'won', haptic: 'triple' }];
  return [];
}
