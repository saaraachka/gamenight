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

## How it fits together

- `src/core/`: rooms, host and client, transports (`net/supabase.js`, `net/local.js`), sealing of private hands, sounds, haptics and native hooks.
- `src/app/`: the phone shell (home, lobby, game stage, menu). `src/tv/`: the TV page.
- `src/games/<id>/`: one folder per game. `rules.js` is pure and runs in Node; `index.js` adds the phone and table views. Register it in `src/games/registry.js`.

See `PLAN.md` for the architecture, plugin interface and port order, and `CHANGELOG.md` for what changed.

## Deployment

`.github/workflows/deploy.yml` tests, builds and publishes to GitHub Pages on every push to `main` or the working branch. Pages must be set to "GitHub Actions" as its source.

## Native later

The build is plain static files with `BASE_PATH=/`, so Capacitor can wrap `dist/` as is. `src/core/native.js` already prefers the Capacitor Haptics, Share, LocalNotifications and KeepAwake plugins when they're present and falls back to web APIs otherwise.
