// Tonight's standings: one points system over every game in the room. Each
// finished game pays by finishing place, whatever its own scoring looks like
// (lowest wins in Big Two, Durak only has a loser…). Pure.

export const PAY = [5, 3, 2]; // 1st, 2nd, 3rd; anyone else, and last place, gets 1
export const RULE = '5 points for a win, 3 for second, 2 for third, 1 for everyone else. Last place always gets 1.';

/** Players to finishing places (1, 2, 2, 4…), best first by `value`, highest wins. */
export function placesBy(players, value) {
  const list = players.map((p) => ({ id: p.id, v: value(p) }));
  return Object.fromEntries(list.map((a) => [a.id, 1 + list.filter((b) => b.v > a.v).length]));
}

/** {pid: place} -> {pid: points}. */
export function payOut(places) {
  const last = Math.max(...Object.values(places));
  return Object.fromEntries(Object.entries(places).map(([pid, n]) => [pid, n > 1 && n === last ? 1 : PAY[n - 1] ?? 1]));
}

export const newNight = () => ({ games: 0, people: {}, last: null });

/** Add a finished game. `seats` are the room's players; bots take places but aren't listed. */
export function addGame(night, { gameId, places, seats }) {
  const people = seats.filter((p) => p.dev && places?.[p.id]);
  if (!people.length || Object.keys(places).length < 2) return night;
  const pay = payOut(places);
  const next = { games: night.games + 1, people: { ...night.people }, last: { gameId, gains: {} } };
  for (const p of people) {
    const was = next.people[p.dev] || { points: 0, wins: 0, played: 0 };
    next.people[p.dev] = { name: p.name, cat: p.cat || 0, points: was.points + pay[p.id], wins: was.wins + (places[p.id] === 1 ? 1 : 0), played: was.played + 1 };
    next.last.gains[p.dev] = pay[p.id];
  }
  return next;
}

/** Someone came back on another phone or browser: their points follow them. */
export function movePerson(night, from, to) {
  if (!night?.people?.[from] || from === to || night.people[to]) return night;
  const swap = (o) => Object.fromEntries(Object.entries(o).map(([dev, v]) => [dev === from ? to : dev, v]));
  return { ...night, people: swap(night.people), last: night.last && { ...night.last, gains: swap(night.last.gains) } };
}

/** For everyone to see, best first: {games, last, rows: [{dev, name, cat, points, wins, played, gain, place}]}. */
export function nightView(night, seats = []) {
  if (!night?.games) return null;
  const rows = Object.entries(night.people).map(([dev, p]) => {
    const seat = seats.find((s) => s.dev === dev); // names and cats can change
    return { dev, ...p, ...(seat ? { name: seat.name, cat: seat.cat || 0 } : {}), gain: night.last.gains[dev] || 0 };
  }).sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name));
  for (const r of rows) r.place = 1 + rows.filter((x) => x.points > r.points).length;
  return { games: night.games, last: night.last.gameId, rows };
}
