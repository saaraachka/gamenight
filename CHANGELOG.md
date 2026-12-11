# Changelog

Newest first. Each entry is one commit or a small group of them.

## Unreleased

- Player cats: 24 cat faces to pick from. Home and the invite screen show your cat next to your name; tap it for the picker (or "Surprise me"). Everyone starts with a random cat, kept on the phone. Your cat travels with your seat, shows in the lobby and on the TV, and you can change it from your own row in the lobby. Bots get a cat nobody else has. Room test checks cats reach the host and back.
- Tessera ported (working title; the tile rummy game): original engine, set rules, bot search and their 150 tests, in Tessera's own colors. Room test plays a whole round with phones planning from what they can see, checks racks never leave the phone they belong to, that a broken board comes back with the rules' own message, and that "Next round" carries the scores. A browser test plays a round with every move made by tapping tiles into sets on the phone.
- Tessera's own tile: dark slate with a colored enamel band, a bright numeral and a shape per color (violet circle, coral triangle, teal square, saffron diamond), and a four-color mosaic wild tile for the joker, on an indigo felt.
- Tessera phone: the original editing board. Drag or tap tiles between your rack and the table, press-and-hold to lift a table tile so swipes still scroll, letters showing which set a tile came from with faint holes where it left, Split, Undo, Reset, a first-meld meter towards 30, sets that turn red and say why, and nothing sent until Commit. Rack sorting by color or number, kept on the phone. TV: the whole board sized to fit, the last play ringed and tagged with the player's name, seats with tiles left, meld status and places, and a places-and-points table between rounds.
- Tessera options: strict or loose joker rule, easy or normal bots, and a turn timer that changes from the next turn.
- Shell: a game's bot can answer with a Promise, so Tessera's bots think in a Web Worker and the host's phone stays smooth. All six games are on the home screen; nothing is "coming soon" any more.
- Mahjong ported: original engine, tiles, hand scoring and bot with their 22 tests. Room test plays hands with bots filling the empty seats, checks nobody's tiles leak to other phones or the TV, that points stay zero-sum and the deal rotates; a browser test plays several hands by tapping Mahjong, calls, Pass, Hint and Discard.
- Mahjong phone: your tiles with the new one set apart, the latest discard glowing when you can call it, Chow / Pung / Kong / Mahjong buttons with the tiles they'd make, a coaching line ("Throw the 3 Dot and you're ready! Wins on …"), Hint, and everyone's discards and sets in a compact list so a TV is optional. After a hand: the winning hand, its faan, and who paid what. TV: four seats round the felt in turn order, each player's discards in front of them, the latest discard and wall count in the middle, and the hand's scoring overlay.
- Mahjong options: minimum faan to win and a discard timer. Calling a discard always gets 12 seconds; "How to play" mentions the table's minimum.
- Shell: games can fill empty seats with bots at Start (the lobby says how many will), keep one shared clock running while several players answer, and rename "Deal again" (Mahjong's is "Next hand").
- Scala 40 ported: original engine, meld rules, bot and their 22 tests (the meld rules live in `melds.js` now, so `rules.js` can be the plugin like every other game). Room test plays a whole match to 101 with the phones planning their turns only from what a phone can see; a browser test plays a match by tapping through draws, melds, adds, joker swaps and borrowing from the table.
- Scala 40 phone: the original turn planner. Draw › Meld › Discard steps, an opening meter towards 40, melds checked as you pick cards, glowing melds you can add to, Undo, and nothing sent until you discard. TV: everyone's melds in their own zone, deck and discard with the last move, a side column with scores and how close each player is to being out, and leftover cards in the scores between hands.
- Scala 40 options in the lobby: House or Classic rules, out at 101 / 201 or a single hand, and a turn timer. "How to play" follows the chosen rules.
- Scopa ported: original engine, capture finder, scoring and bot unchanged with their 13 tests, plus a room test (host, phone, bot, privacy, Next hand between hands, wins carrying over) and a browser test that plays a whole match by tapping Hint and Play.
- Scopa phone: tap a card to see what it takes, tap table cards to pick between captures, Hint, a "takes" tag on cards that capture, scopa highlight. After each hand, a breakdown of cards, coins, settebello, primiera and scope. TV: seats with points and scope stars round a deep-blue felt, captures linger so everyone sees what was taken, and a full score table between hands.
- Shell: games can now pause between rounds of a match. The host gets a "Next hand" button, everyone else sees who they're waiting for. "How to play" follows the room's settings (Scopa shows Italian or French cards to match).
- Big Two ported: original engine, combos and bot unchanged with their 9 tests, plus a room test (host, phone, two bots, privacy, points carrying over) and a browser test that plays a whole game by tapping Hint and Play.
- Big Two phone: live "does this beat it" line, Hint, sort by rank or suit, the 3♦ marked on the first lead. TV: four seats round a burgundy felt, the trick in the middle, a cheat-sheet footer, score table at game over.
- "How to play" sheet in the shell, for games that have one: from the room menu and a link in the lobby's Rules panel. Big Two's is the original's, with real mini cards.
- Deploy: GitHub Actions workflow tests, builds and publishes to GitHub Pages. README with setup, local dev and the Supabase step.
- Dev bench (`/dev.html`) with host, phones and TV in one tab, plus a Playwright test that plays a full Durak game through the UI, including a refresh mid-game and the host stepping away.
- PWA: installable with manifest, icons and an offline-capable service worker.
- TV view at `/tv/`: enter a code, see the lobby with a QR code, then the shared table.
- Phone shell: home with the game picker, create and join by code or link, lobby with seats, bots and options, game stage, menu (sound, vibration, turn alerts, invite, live options), pause screen when the host drops.
- Durak fixes: action buttons no longer stay greyed out after a failed send.
- Supabase schema (`supabase/schema.sql`): rooms only reachable through three functions; RLS on with no direct table access.
- Core: rooms over Supabase Realtime (broadcast + presence) with an offline BroadcastChannel twin for tests; host-authoritative room with seats, bots, clock, disconnect grace and throttled saving; phones and TVs as clients.
- Hidden hands without accounts: ECDH + AES-GCM sealing per player; sealed actions prove who sent them.
- Durak ported as the first plugin: original engine, bot and cues unchanged, plus its 22 original tests.
- 32 tests, including full games over the offline bus, refresh mid-game, host leaving and returning, restore from the sealed DB copy, late joiners and spoofed moves.
- Plan: survey of the six game repos, architecture, plugin interface, Supabase schema and port order (`PLAN.md`).
