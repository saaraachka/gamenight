# Game Night

One web app for all the card and tile games. Play solo against bots on one phone, or start a room, share the four-letter code or link, and friends join from any network; a room can switch between any games that fit the group. The room creator's phone runs the game; everyone else's phone shows a compact table plus their own hand. A TV is optional: open `/tv/` on any big-screen browser and type the code.

Live: https://saaraachka.github.io/gamenight/ (TV: https://saaraachka.github.io/gamenight/tv/)

## One-time Supabase setup

Run `supabase/schema.sql` once in the Supabase dashboard (SQL Editor → New query → paste → Run) before you play for real. It's safe to run again. Without it, games still work over Realtime, but rooms aren't saved, so a phone that refreshes has to wait for the host to resend, and a host who closes the app loses the room. The host's lobby shows a note while the table is missing.

## Running locally

```sh
npm install
npm run dev          # http://localhost:5173, also on your LAN IP for phones
npm test             # rules, bots, rooms, sealing (Node, no network)
npm run build        # static site in dist/ (set BASE_PATH=/gamenight/ for Pages)
```

`/dev.html` is a test bench that puts the host phone, extra phones and a TV side by side in one browser tab over an in-browser bus (`?net=local`), with no internet needed. Add `&botspeed=0.2` to speed up bots.

The Playwright end-to-end test drives that bench through the real UI (joining, a refresh mid-game, the host going away and coming back, game over, deal again):

```sh
npm run build && npx vite preview --port 4173 &
node test/e2e/bench.e2e.cjs
```

Each game has its own browser test next to it (`test/e2e/<game>.e2e.cjs`, e.g. `kozel.e2e.cjs`); set `SHOTS=/some/dir/` to save screenshots along the way.

## How it fits together

- `src/core/`: rooms, host and client, transports (`net/supabase.js`, `net/local.js`), sealing of private hands, sounds, haptics and native hooks.
- `src/app/`: the phone shell (home, lobby, game stage, menu). `src/tv/`: the TV page.
- `src/games/<id>/`: one folder per game. `rules.js` is pure and runs in Node; `index.js` adds the phone and table views. Register it in `src/games/registry.js`.

See `PLAN.md` for the architecture, plugin interface and port order, and `CHANGELOG.md` for what changed.

## Kozel (Козёл): rules as implemented

Dominoes, the Draw game, 2–4 players, every player for themselves. The engine keeps scores per *side* (each player is their own side for now), so a 2v2 team mode only needs to pair players up.

- **Set and deal.** Double-six, 28 tiles. 7 each; the rest go face down into the bazaar (14 with two players, 7 with three, none with four).
- **Lead.** Whoever holds the 1-1 opens with it; otherwise the lowest double (0-0, then 2-2, …); with no doubles dealt at all, the heaviest tile. The leader has to open with that tile. This applies to every round.
- **Play.** One tile per turn, matching an open end. Doubles lie crosswise, and the line carries on straight from them: there are only ever two ends. A tile that fits both (different) ends asks which.
- **Can't play.** Draw from the bazaar one tile at a time until something fits. Bazaar empty and nothing fits: pass.
- **Round end.** Someone lays their last tile ("out"), or nobody can play any more, counting every hand and the bazaar (рыба, fish; checked after every play, so a blocked line ends the round at once). On a fish, the fewest pips win; a tie for fewest means all of them win and score nothing.
- **Scoring.** Everyone except the winner(s) adds the pips left in their hand. Lobby option, on by default: a hand of the 0-0 alone counts 25.
- **Goat.** At or over the target (51 / 101 / 151, default 101) after a round's scores, you're the козёл and the match ends. Two over in the same round: the higher score is the goat; exactly tied, both are.
- **Timer** (off by default). Runs out: draws until something fits and plays the heaviest tile that does, or passes. Drawing several tiles is still one turn on one clock.

## Deployment

`.github/workflows/deploy.yml` tests, builds and publishes to GitHub Pages on every push to `main` or the working branch. Pages must be set to "GitHub Actions" as its source.

## Native later

The build is plain static files with `BASE_PATH=/`, so Capacitor can wrap `dist/` as is. `src/core/native.js` already prefers the Capacitor Haptics, Share, LocalNotifications and KeepAwake plugins when they're present and falls back to web APIs otherwise.
