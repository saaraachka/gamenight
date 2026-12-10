// Every game in the app. Adding a game: create src/games/<id>/ with an
// index.js that default-exports the plugin (see PLAN.md), then add it here.
import { makeRegistry } from '../core/registry.js';
import durak from './durak/index.js';
import bigtwo from './bigtwo/index.js';
import scopa from './scopa/index.js';
import scala40 from './scala40/index.js';

export const registry = makeRegistry([durak, bigtwo, scopa, scala40]);

/** Shown on the home screen, greyed out, until they're ported. */
export const COMING_SOON = [
  { id: 'mahjong', name: 'Mahjong', native: '麻雀', icon: '🀄', felt: '#0f3b33', blurb: 'Hong Kong style, four players, faan scoring.' },
  { id: 'tessera', name: 'Tessera', icon: '◆', felt: '#2a2440', blurb: 'Lay runs and groups of numbered tiles. (working title)' },
];
