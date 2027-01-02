// Which sound (and haptic) goes with which change. Pure. Delays are in seconds.
import { ROWS } from './poker.js';

/** The rows turn over one at a time, then the points: seconds after the reveal starts. */
export const REVEAL_AT = [0.5, 2.3, 4.1, 5.9];

const newEvent = (prev, next) => (prev && next?.lastEvent && next.lastEvent.seq !== prev.lastEvent?.seq ? next.lastEvent : null);

export function tableCues(prev, next) {
  const e = newEvent(prev, next);
  if (!e) return [];
  if (e.type === 'deal') return [{ sound: e.hand === 1 ? 'gameStart' : 'turnStart' }];
  if (e.type === 'set') return [{ sound: 'place' }];
  if (e.type === 'reveal') return [...ROWS.map((_, i) => ({ sound: 'snap', delay: REVEAL_AT[i] })), { sound: 'roundWon', delay: REVEAL_AT[3] }];
  if (e.type === 'over') return [{ sound: 'roundOver' }];
  return [];
}

/** Is this phone's player still arranging? */
export const mustAct = (v) => v?.phase === 'arrange' && !v.set;

export function phoneCues(prev, next) {
  if (!next) return [];
  const out = [];
  if (mustAct(next) && !(mustAct(prev) && prev.handNo === next.handNo && prev.gameNo === next.gameNo)) {
    // Changing your mind isn't a new turn.
    const again = prev?.phase === 'arrange' && prev.handNo === next.handNo && prev.gameNo === next.gameNo;
    if (!again) out.push({ sound: 'yourTurn', haptic: 'turn', flash: 'Arrange your cards' });
  }
  const e = newEvent(prev, next);
  if (e?.type === 'reveal') {
    const won = next.result.points[next.you]?.total > 0;
    out.push(won ? { sound: 'drew', haptic: 'tick', delay: REVEAL_AT[3] } : { haptic: 'tick', delay: REVEAL_AT[3] });
  }
  if (e?.type === 'over') out.push(next.champions.includes(next.you) ? { sound: 'won', haptic: 'triple' } : { haptic: 'double' });
  return out;
}
