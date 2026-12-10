// Every game in the app. Adding a game: create src/games/<id>/ with an
// index.js that default-exports the plugin (see PLAN.md), then add it here.
import { makeRegistry } from '../core/registry.js';
import durak from './durak/index.js';

export const registry = makeRegistry([durak]);

/** Shown on the home screen, greyed out, until they're ported. */
export const COMING_SOON = [
  { id: 'bigtwo', name: 'Big Two', native: '鋤大D', icon: '♦', felt: '#4a1424', blurb: 'Shed your hand with pairs, straights and full houses.' },
  { id: 'scopa', name: 'Scopa', icon: '🏆', felt: '#0d3b4f', blurb: 'Capture cards that add up. Sweep the table.' },
  { id: 'scala40', name: 'Scala 40', icon: '♣', felt: '#0f3b3a', blurb: 'Italian rummy: open with 40, meld, go out.' },
  { id: 'mahjong', name: 'Mahjong', native: '麻雀', icon: '🀄', felt: '#0f3b33', blurb: 'Hong Kong style, four players, faan scoring.' },
  { id: 'tessera', name: 'Tessera', icon: '◆', felt: '#2a2440', blurb: 'Lay runs and groups of numbered tiles. (working title)' },
];
