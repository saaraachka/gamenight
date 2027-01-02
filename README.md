# Game Night

One web app for all the card, tile and puzzle games. Play solo on one phone (against bots, where the game has them), or start a room, share the four-letter code or link, and friends join from any network; a room can switch between any games that fit the group. The room creator's phone runs the game; everyone else's phone shows a compact table plus their own hand. A TV is optional: open `/tv/` on any big-screen browser and type the code.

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

## TV remotes

`src/core/ui/remote.js` handles arrows, OK and Back for every screen; the games have no key handling of their own. Use real buttons in a view and they work. Anything clickable that isn't a button (cards, tiles, drop spots) goes in `src/core/ui/remote-targets.js`. Focus is found again after a redraw by data attributes, so give repeated items one. The ring and the TV-sized layout are in `src/styles/remote.css`. Test with `node test/e2e/remote.e2e.cjs` against `npx vite preview --port 4173`.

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

## Whiskers: rules as implemented

A colour-matching shedding game for 2–8, every player for themselves. It plays like the UNO family of games but has its own name and card design (see PLAN.md, §7).

- **Deck.** 108 cards in four colours, each with an emblem so they read without colour vision: paw (orange), fish (teal), yarn (violet), mouse (pink). Per colour: one 0, two each of 1–9, two naps (skip), two zoomies (reverse), two swipes (+2). Plus four calicos (wild) and four calico +4s.
- **Deal.** 7 each. The top card is turned up; anything but a number goes back into the pile at random and the next is turned instead. The player left of the dealer starts; the deal moves one seat every round.
- **Play.** Match the top card's colour, or its number or symbol, or play a calico (any time) and pick the next colour. A calico +4 is allowed any time too (no challenge rule).
- **Draw.** You may draw instead of playing, even with a card that fits. If the drawn card fits you may play it or keep it; otherwise your turn ends. An empty pile is refilled from the discard (all but the top card).
- **Actions.** Nap: the next player is skipped. Zoomies: direction flips; with two players it acts as a nap. Swipe: the next player draws 2 and is skipped. Calico +4: the next player draws 4 and is skipped.
- **Stacking** (lobby option, off by default). A swipe can be answered with a swipe or a calico +4, a calico +4 only with another +4; the stack passes on until someone can't, and they draw the lot and lose the turn.
- **Meow.** Playing down to one card, you call meow (the Meow! button, armed before the play). Forget, and anyone at the table can catch you until the next player acts: you draw 2. A late meow before you're caught saves you. Bots catch on their own turn most of the time, and forget to meow about one time in eight.
- **Scoring.** The round ends the moment someone plays their last card (if it's a swipe or +4, the next player still draws, and those cards count). The winner scores every card left in the other hands: face value for numbers, 20 for naps, zoomies and swipes, 50 for calicos. First to the target (100 / 200 / 500, default 200) wins the match.
- **Timer** (off by default). Runs out: you draw (or take the stack, or keep the card you drew) and your turn ends.

## Three Rows (十三水): rules as implemented

Chinese poker for 2–4, one deck, 13 cards each, every player for themselves.

- **Rows.** Front 3, middle 5, back 5. Back at least as strong as middle, middle at least as strong as front; anything else can't be locked in, so there are no fouls.
- **Ranking.** Ordinary poker. Suits never break ties. A-2-3-4-5 is the lowest straight. The front is only three of a kind, a pair or high card; against the middle its missing cards count as nothing.
- **Scoring.** Each row against each other player's same row: 1 point from the loser, ties nothing. All three rows against someone: 3 more. Every hand sums to zero.
- **Bonuses** (lobby option, off by default), on top for a row you win: three of a kind in front +2, full house in the middle +1, four of a kind in the middle or back +3, straight flush in the middle or back +4. No special 13-card hands.
- **Match.** Most points after 1 / 3 / 5 / 10 hands (default 5).
- **Timer** (off by default). Runs out: the bot's split is used for anyone not locked in.
- **Bot.** Tries every legal split and adds up each row's chance of winning (`ladder.js`, measured from its own hands).

## The word games: rules as implemented

One dictionary for all three (see PLAN.md, §8).

- **Crosspatch**, 2–4. Seven tiles each from a bag of 100 (two blanks). First word through the middle, then every word joins the board; all new words have to be in the list, and a wrong one is refused, not punished. Letter and word bonuses count once. All seven tiles: 50 more. Swap (with 7 or more in the bag) or pass instead. Ends when someone is out with the bag empty, or after two rounds of nothing but swaps and passes; leftovers come off your score and go to whoever went out. Timer runs out: you pass.
- **Letter Litter**, 1–8. 11 / 15 / 21 tiles each and a pile of 5–25 more per player. Build your own crossword; when every tile is in it and every word is real, everyone draws one. Swap one tile for three any time. When the pile can't go round, the first to finish wins. Time limit (off by default): fewest loose tiles wins.
- **Anagrams**, 1–16. 6 or 7 letters, 30 s to 2 min, 1 / 3 / 5 rounds. Words of three letters or more: 100, 300, 700, 1,500, 2,500. The same word counts for everyone who finds it. People can join in the middle.

## Deployment

`.github/workflows/deploy.yml` tests, builds and publishes to GitHub Pages on every push to `main` or the working branch. Pages must be set to "GitHub Actions" as its source.

## Native later

The build is plain static files with `BASE_PATH=/`, so Capacitor can wrap `dist/` as is. `src/core/native.js` already prefers the Capacitor Haptics, Share, LocalNotifications and KeepAwake plugins when they're present and falls back to web APIs otherwise.
