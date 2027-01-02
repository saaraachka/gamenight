// Every game in the app. Adding a game: create src/games/<id>/ with an
// index.js that default-exports the plugin (see PLAN.md), then add it here.
import { makeRegistry } from '../core/registry.js';
import durak from './durak/index.js';
import bigtwo from './bigtwo/index.js';
import threerows from './threerows/index.js';
import scopa from './scopa/index.js';
import scala40 from './scala40/index.js';
import mahjong from './mahjong/index.js';
import tessera from './tessera/index.js';
import kozel from './kozel/index.js';
import whiskers from './whiskers/index.js';
import beadlock from './beadlock/index.js';
import talltails from './talltails/index.js';
import hairball from './hairball/index.js';
import aux from './aux/index.js';
import crosspatch from './crosspatch/index.js';
import litter from './litter/index.js';
import anagrams from './anagrams/index.js';

export const registry = makeRegistry([durak, kozel, bigtwo, threerows, scopa, scala40, mahjong, tessera, whiskers, beadlock, talltails, hairball, aux, crosspatch, litter, anagrams]);

/** Shown on the home screen, greyed out, until they're ported. */
export const COMING_SOON = [];
