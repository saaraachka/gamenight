// A list of game plugins with lookup by id, and the sections they're shown in.

/** The game list's sections, in order. Every plugin names one as its `kind`. */
export const KINDS = [['cards', 'Cards'], ['tiles', 'Tiles'], ['words', 'Words'], ['party', 'Party'], ['puzzles', 'Puzzles']];

export function makeRegistry(games) {
  const byId = new Map(games.map((g) => [g.id, g]));
  return {
    list: () => games.slice(),
    get: (id) => byId.get(id) || null,
    /** [{kind, label, games}], leaving out empty sections. */
    sections: () => KINDS.map(([kind, label]) => ({ kind, label, games: games.filter((g) => g.kind === kind) })).filter((x) => x.games.length),
  };
}
