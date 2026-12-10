// A list of game plugins with lookup by id.
export function makeRegistry(games) {
  const byId = new Map(games.map((g) => [g.id, g]));
  return { list: () => games.slice(), get: (id) => byId.get(id) || null };
}
