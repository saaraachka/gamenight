// Every sound the games make. Samples live in public/sounds; any missing file
// falls back to a synthesized placeholder (audio/synth.js). `where` says which
// kind of screen plays it: 'table' sounds play on the TV, or on every phone
// when no TV is connected; 'phone' sounds only on the phone they concern.

import { createSoundPlayer } from './audio/player.js';
import { PLASTIC_SOUNDS } from './audio/plastic.js';
import { ROOT } from './paths.js';

export const SOUNDS = {
  gameStart:    { where: 'table', file: 'sounds/game-start.mp3',    volume: 0.8 },
  turnStart:    { where: 'table', file: 'sounds/turn-start.mp3',    volume: 0.6 },
  place:        { where: 'table', file: 'sounds/place.mp3',         volume: 0.9 },
  draw:         { where: 'table', file: 'sounds/draw.mp3',          volume: 0.7 },
  invalid:      { where: 'table', file: 'sounds/invalid.mp3',       volume: 0.6 },
  roundWon:     { where: 'table', file: 'sounds/round-won.mp3',     volume: 0.7 },
  playerOut:    { where: 'table', file: 'sounds/player-out.mp3',    volume: 0.85 },
  roundOver:    { where: 'table', file: 'sounds/round-over.mp3',    volume: 0.8 },
  timerWarning: { where: 'table', file: 'sounds/timer-warning.mp3', volume: 0.7 },
  playerJoin:   { where: 'table', file: 'sounds/player-join.mp3',   volume: 0.6 },
  playerLeave:  { where: 'table', file: 'sounds/player-leave.mp3',  volume: 0.5 },
  yourTurn:     { where: 'phone', file: 'sounds/your-turn.mp3',     volume: 1.0 },
  pickup:       { where: 'phone', file: 'sounds/pickup.mp3',        volume: 0.5 },
  snap:         { where: 'phone', file: 'sounds/snap.mp3',          volume: 0.7 },
  commitError:  { where: 'phone', file: 'sounds/commit-error.mp3',  volume: 0.7 },
  drew:         { where: 'phone', file: 'sounds/drew.mp3',          volume: 0.6 },
  won:          { where: 'phone', file: 'sounds/won.mp3',           volume: 0.9 },
  ...PLASTIC_SOUNDS, // Beadlock's pieces
};

/** Sound paths are relative to the page (works on GitHub Pages and in Capacitor). */
export function createSounds({ where = null, storageKey }) {
  const base = ROOT.href;
  const sfx = createSoundPlayer({ manifest: SOUNDS, baseUrl: base, where, storageKey });
  return {
    ...sfx,
    get unlocked() { return sfx.unlocked; },
    get muted() { return sfx.muted; },
    get volume() { return sfx.volume; },
    /** Cue delays are in seconds. */
    cue(c) {
      if (c?.sound) sfx.play(c.sound, { delay: (c.delay || 0) * 1000 });
    },
  };
}
