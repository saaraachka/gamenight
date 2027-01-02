// The things in the games' phone views that are pressed but aren't <button>s,
// for the TV remote (remote.js). `when` leaves out the ones that would do
// nothing right now, so the arrows only stop at real choices.

const has = (sel) => !!document.querySelector(sel);
const picked = '.hand .card.sel';
const pickedTile = '.ts-play.my-turn .tile.selected';

export const GAME_CONTROLS = [
  // Your cards and tiles (Durak, Big Two, Scopa, Scala 40; Mahjong).
  { sel: '.game-root .hand .card[data-card]' },
  { sel: '.game-root .hand .tile[data-i]' },
  // Durak: the attack cards you could beat. Scopa: what your card can take.
  { sel: '.dk-phone .table-cards .card.target' },
  { sel: '.sc-phone .table-cards .card[data-card]', when: () => has(picked) },
  // Scala 40: whole melds while you hold cards to add, single cards to borrow otherwise.
  { sel: '.s4-phone .melds .meld[data-meld]', when: () => has(picked) },
  { sel: '.s4-phone .my-play .melds .meld .card[data-card]', when: () => !has(picked) },
  // Three Rows: cards already in a row (the rows themselves are buttons).
  { sel: '.tr-phone .tr-row .card[data-card]', when: () => has('.must-act') },
  // Tessera: tiles to pick, then sets (and the new-set strip) to put them in.
  { sel: '.ts-phone .rack .tile[data-id]' },
  { sel: '.ts-phone .my-turn .sets .tile[data-id]', when: () => !has(pickedTile) },
  { sel: '.ts-phone .my-turn .sets .set[data-set]', when: () => has(pickedTile) },
  { sel: '.ts-phone .my-turn .new-set', when: () => has(pickedTile) },
];
