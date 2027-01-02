# Game Night: plan

One web app for all the card and tile games: one lobby, one room system, phones as hands, an optional TV, online play over Supabase. This document records what the existing repos do today, the architecture of the combined app, and the order of work.

## 1. What I found in the existing repos

### Repositories in this session

| Repo | Attached? | Notes |
|---|---|---|
| saaraachka/durak | yes | reference port |
| saaraachka/rummikub | yes | ships as "Tile Rummy" |
| saaraachka/scala40 | yes | |
| saaraachka/bigtwo | yes | |
| saaraachka/mahjong | yes | |
| saaraachka/scopa | **no** | It exists (public) but was not attached to the session. I cloned it read-only to survey it; to let a session push to it, attach it when starting the session. |

The repo for this app is `saaraachka/gamenight` (no hyphen), not `game-night`.

### Shared architecture today (all six)

Every game is the same kind of static site, written by the same hand, and they share a copied-in core:

- **Two entry points.** `/table/` runs on the TV/iPad and is the **host**: it owns the authoritative game state, runs every move through a pure engine, and saves to `localStorage`. `/play/` is the phone: a thin client that renders what the table sends (public state + own hand + legal moves) and sends moves back.
- **Networking.** `js/net/room.js` (host/client rooms with 4-letter codes, hello/welcome handshake, heartbeats, reconnection with backoff, stable per-device client ids) over `js/net/transports.js`: **PeerJS/WebRTC** through PeerJS's free public broker, with Google STUN and PeerJS community TURN as fallback. A `localTransport` over `BroadcastChannel` powers the offline `dev.html` bench and tests.
  - Consequence: **the TV is mandatory** (it is the host), and phones on a different network from the TV depend on best-effort community TURN. This is exactly what Game Night replaces.
- **Pure engines.** `js/game/engine.js` (+ `cards.js`/`rules.js`/`combos.js`/`hand.js`/`capture.js`): every function takes a state and returns a new one or `{ok, state, error}`. No DOM, fully unit-tested, with hundreds of simulated bot games per repo.
- **Bots.** `js/bot/bot.js`: `chooseBotAction(state, pid)` reads the full state and returns one action. Host schedules them at a human-ish pace.
- **Sound and haptics.** Web Audio player with a manifest of short mp3s and a synthesized fallback per slot; haptics via `navigator.vibrate` or the iOS 17.4+ `<input switch>` trick. `js/audio/cues.js` maps state transitions to sounds, pure and tested.
- **Timer and disconnects.** Per-step timer options; if the game waits only on disconnected players a 2-minute grace clock runs; `timeout(state)` applies a sensible default move.
- **Look.** Dark felt background, cream CSS-drawn cards, rounded system font, yellow accent for "your turn". Felt colors: Durak/Tile Rummy/Scala 40 `#0f3b3a` (teal), Big Two `#4a1424` (burgundy), Mahjong `#0f3b33` (green), Scopa `#0d3b4f` (deep blue).

### Per game

| Game | Players | Lobby options | Engine API | Notes |
|---|---|---|---|---|
| **Durak** | 2–6 | Perevodnoy on/off, 36/52 deck, timer off/15/30/60s | `createGame, addPlayer, startGame, act, timeout, pending, legalMoves, publicView, playerView, restoreGame` | Attack/defend/throw-in/transfer/take/done; "durak ×N" tally; finished bout lingers on the TV. Phone already has a matchup strip + compact table. |
| **Tile Rummy** (rummikub repo) | 2–4 | Timer off/30/60/120s (changes take effect next turn), strict joker rule | `startRound, commitTurn, drawTile, reorderRack, endRoundNow, turnClock` | Different model: you rearrange a local **workboard** on the phone and commit the whole board; table validates. Places after the first out. Bot is a search (`search.js`, `runner.js`). |
| **Scala 40** | 2–6 | Rules House/Classic, play to 101/201/one hand, timer off/60/90/120s | standard + `nextHand` | Turn is staged locally (draw → meld → discard) and sent as one move; take from table (House), joker swaps, opening meter. |
| **Big Two** | 2–4 | Timer off/15/30/60s | standard | Live "does it beat the table" line, hint button, rules sheet. Burgundy felt. |
| **Mahjong** (HK) | 4 (bots fill seats) | Timer, minimum faan 0/1/3 | standard | Claim window (12s) for pung/chow/kong/win; faan scoring; seat winds; tile art in `tile-view.js`. |
| **Scopa** | 2–4 | Play to 11/16/21, Italian/French cards, timer | standard + `nextHand` | Capture choices, primiera, scopa banners. Deep-blue felt. |
| **Beadlock** (new, no original repo) | 1–8, no bots | Challenge / free play, five challenge sets, race ends, hints, timer | plugin methods in `engine.js` | A puzzle, not a turn game: `pending` is everyone still working. The phone owns its board and sends a copy after each change; the host checks it. Public view has bead counts only until the race is over. |
| **Kozel** (new, no original repo) | 2–4 | Goat at 51/101/151, 0-0 alone = 25, timer | standard + `nextRound` | Dominoes, the Draw game. Snake layout (`layout.js`), fish and goat moments, scores kept per side for a later 2v2 mode. Walnut felt. |
| **Three Rows** (new, no original repo) | 2–4 | Hands 1/3/5/10, bonuses, timer | `startGame, act, next, timeout` | Chinese poker. Everyone arranges at once; rows are revealed one at a time. Teal. |
| **Crosspatch** (new, no original repo) | 2–4 | Bots easy/sharp, timer | `startGame, act, timeout` | Crossword board game (§8). Turns. Board zooms while you place. Sage. |
| **Letter Litter** (new, no original repo) | 1–8 | Starting tiles, tiles to draw, bot pace, time limit | `startGame, act, timeout` | Crossword race (§8). The phone owns its grid and sends a copy. Sand. |
| **Anagrams** (new, no original repo) | 1–16 | 6/7 letters, time, rounds | `startGame, act, next, timeout, join` | Words are checked on the phone and again by the host. Lilac. |

## 2. Architecture

### Tech

- **Vite + plain JavaScript (ES modules), no UI framework.** The existing games are vanilla JS with string-template rendering; keeping that means engines, bots, cues and most rendering code port almost verbatim. Vite gives us bundling of `@supabase/supabase-js`, hashed assets, a multi-page build (`/` and `/tv/`), and a `dist/` folder that GitHub Pages and Capacitor both consume directly.
- **Static only.** GitHub Pages hosts `dist/`. Supabase is the only backend, used through its public (publishable) key.

### Networking: Supabase, host-authoritative

```
 host phone (runs engine + bots + clock)          other phones / TV
 ─────────────────────────────────────            ──────────────────
        │  broadcast "state" {seq, public view,        ▲
        │     sealed per-player views, clock}           │
        ├──────────────► Realtime channel gn:ABCD ──────┤
        ◄────────────────  "hello" / sealed "act" ──────┘
        │  presence: who is online (host, players, TVs)
        │
        └── save_room() RPC (throttled) ──► rooms table ◄── read on join/refresh
```

- **One Realtime channel per room** (`gn:ABCD`) carrying **broadcast** messages and **presence**. Works the same on the same Wi-Fi, different Wi-Fi and cellular, because everyone talks to Supabase over HTTPS/WebSocket; no peer-to-peer, no TURN.
- **Host-authoritative.** The room creator's device runs the engine, the clock and the bots, and broadcasts a new state after every change. Other devices send actions. The host validates everything with the same pure engine as today.
- **Hidden hands stay hidden, without accounts.** Every device has an ECDH (P-256) key pair kept in `localStorage`. A player's `hello` carries their public key; the host's public key is in the room row. Each pair derives a shared AES-GCM key, so the host **seals** each player's private view (their hand + legal moves) inside the one broadcast message, and players seal their actions back. Anyone listening on the channel sees only the public view. Sealed actions also prove who sent them, so nobody can play another person's seat. This uses WebCrypto only (no auth provider needed). Anonymous sign-ins are disabled on the project, and this design doesn't need them.
- **Persistence.** The host writes the room through a `save_room()` database function (throttled to about once a second, plus immediately on phase changes):
  - `public_state`: what anyone may see (TV, late page loads, the paused screen).
  - `private`: each player's sealed view, so a player who refreshes sees their hand immediately, even while the host is away.
  - `sealed`: the host's full authoritative state, encrypted with a key only the host's device can derive, so the host can reload, or reopen the app later, and continue.
  - Writes are authorized by a random **host token** (only its SHA-256 hash is stored, in a table nobody can read). No row is writable directly; RLS allows reads only.
- **Reconnection.** Players and TVs re-join the channel automatically (supabase-js reconnects); on (re)join they read the room row, then ask the host to resync. Presence drives the green/red dots and the 2-minute disconnected-player grace clock from the originals.
- **Host away = paused.** If the host's presence disappears, every phone and the TV shows "Paused: waiting for <host> to come back" over the last known table. When the host's app returns (unlock, refresh, reopen), it restores from local storage (or the sealed DB copy), re-broadcasts and the game resumes. The clock restarts for whoever was up.
- **Host migration (stretch, not in this phase).** Would mean sealing the full state for a deputy device as well. The data model leaves room for it (`sealed` could become a map); not built yet.
- **Offline dev transport.** The same bus/database interfaces are implemented over `BroadcastChannel` + `localStorage` (`?net=local`), which powers the one-screen test bench (`/dev.html`) and the Node test suite. No network needed to develop or test a game.

### Routes

| Route | What |
|---|---|
| `/` | Home: pick a game, create a room, or join with a code. Then lobby, game and results, all on the phone. |
| `/?join=ABCD` | Invite link: opens straight to "enter your name" for that room. |
| `/tv/` | Optional TV/AirPlay/Fire Stick screen: enter a room code (or `/tv/?room=ABCD`), then shows the room code, a QR code to join, and the shared table. Never shows a hand. |
| `/dev.html` | Test bench: host + phones + TV side by side over the offline transport. |

Every phone shows a compact table (cards in play, whose turn, counts, scores) as well as its own hand, so nobody needs the TV.

### PWA and native

- `manifest.webmanifest` (standalone, portrait, theme colors, 192/512/maskable icons, apple-touch-icon), iOS standalone meta tags, safe-area padding.
- A small hand-written service worker: cache-first for hashed assets and sounds, network-first for HTML, so the app shell opens instantly and updates on the next load.
- `src/core/native.js` is the single place for platform hooks, each feature-detected and with a Capacitor branch to be filled in later:
  - `haptic(pattern)`: Vibration API / iOS switch trick today; `@capacitor/haptics` later.
  - `notifyTurn(text)`: "your turn" when the app is in the background (web Notifications where allowed); `@capacitor/local-notifications` later.
  - `shareInvite({title, text, url})`: Web Share sheet, else copy to clipboard; `@capacitor/share` later.
  - `keepAwake()`: Screen Wake Lock; `@capacitor-community/keep-awake` later.
- Everything uses relative URLs and query strings (no server rewrites), so the same `dist/` works on GitHub Pages and inside a Capacitor web view.

### Folder structure

```
gamenight/
├─ index.html              app shell (home, lobby, game)
├─ tv/index.html           TV entry
├─ dev.html                one-screen test bench
├─ public/                 copied as-is: manifest, icons, sounds, sw.js
├─ src/
│  ├─ core/                game-agnostic
│  │  ├─ config.js         Supabase URL/key, app name, timings
│  │  ├─ ids.js            device id, room codes, names
│  │  ├─ seal.js           ECDH + AES-GCM sealing
│  │  ├─ net/              bus (Realtime | BroadcastChannel) and db (Supabase RPC | localStorage)
│  │  ├─ host.js           authoritative room: seats, lobby, engine calls, clock, bots, saving
│  │  ├─ client.js         player/TV side: join, presence, decrypt, send actions, paused state
│  │  ├─ audio/            sound player + synth fallback (from the originals)
│  │  ├─ native.js         haptics, turn notification, share sheet, wake lock
│  │  └─ ui/               shared DOM helpers, QR, toasts
│  ├─ app/                 phone shell: home, join, lobby, in-game frame, results
│  ├─ tv/                  TV shell
│  ├─ games/
│  │  ├─ registry.js       list of game plugins (adding a game = add a folder + one line here)
│  │  └─ durak/            engine.js cards.js bot.js cues.js phone.js table.js durak.css index.js
│  └─ styles/              shell.css, cards.css
├─ supabase/schema.sql     tables, RLS, functions
├─ test/                   node --test: engines, bots, sealing, full host/client games
└─ .github/workflows/deploy.yml
```

## 3. Game plugin interface

A game is one folder under `src/games/<id>/` whose `index.js` default-exports:

```js
export default {
  id: 'durak',
  kind: 'cards',                             // its section on the game list (KINDS in core/registry.js)
  name: 'Durak',
  blurb: 'Russian attack-and-defend card game',
  players: { min: 2, max: 6, best: '3–4' },  // fillWithBots: true → Start is allowed short-handed; bots take empty seats (Mahjong)
                                             // bots: false → no bots at all, not even stand-ins (Beadlock)
  theme: { felt: '#0f3b3a' },                // per-game felt color; the shell does the rest
  options: [                                  // drawn by the shell's lobby, host edits them
    { key: 'transfer', label: 'Perevodnoy', help: '…', choices: [[false, 'Off'], [true, 'On']], default: false },
    { key: 'fullDeck', label: 'Deck', choices: [[false, '36 cards'], [true, 'Full 52']], default: false },
    { key: 'timer', label: 'Timer', choices: [[0, 'Off'], [15, '15s'], [30, '30s'], [60, '1 min']], default: 0, live: true },
    // multi: true → only shown in rooms with friends, not in a solo game
  ],
  botNames: ['Robo Ivan', …],

  // rules (pure, run only on the host)
  start({ players, settings, prev, rng }) → state       // deal; `prev` carries match scores across deals
  pending(state) → { kind, actors: [pid] } | null       // who we're waiting on (drives clock, bots, "your turn")
  act(state, pid, action) → { ok, state, error }
  timeout(state) → state                                 // default move when the clock runs out
  isOver(state) → boolean
  leave?(state, pid) → state                             // bots: false games only: someone left mid-game, carry on without them
  sanitize(rawAction) → action | null                    // never trust the wire
  bot(state, pid) → action | null | Promise<action|null>  // a Promise lets the search run in a Web Worker (Tessera);
                                                         // an answer that arrives after the game moved on is dropped
  botDelay?(state, pending) → ms                         // pace, optional
  stepSeconds?(state, pending, settings) → s            // clock length for this wait (default: settings.timer)
  clockKey?(state, pending) → string | null              // same key as last time = keep the running deadline, so one
                                                         // window shared by several players (Mahjong's 12 s to call
                                                         // a discard) doesn't restart as each of them answers
  setLive?(state, key, value) → state                    // options marked live: true (e.g. timer mid-game)

  botKey?(state) → string | null                         // for games where everyone plays at once: while this stays the
                                                         // same, other people's moves don't restart a thinking bot
  prepare?() → Promise, ready?() → boolean               // something to load before a game can start (the word games'
                                                         // dictionary); the shell waits for it when you press Start

  // views (pure)
  publicView(state) → object                             // TV + everyone; never hands
  privateView(state, pid) → object                       // that player's hand + legal moves (sealed to their phone)
  cues: { table(prev, next) → [cue], phone(prev, next) → [cue] }   // sounds/haptics/flash, pure
  mustAct(view) → boolean                                // drives "your turn" flash + notification
  tally?(publicView, pid) → string                       // one line next to a name in the lobby, e.g. "durak ×2"
  howTo?(settings) → html                                // optional "How to play" sheet (menu + lobby link)
  interlude?: { label, waiting, is(publicView), next(state, rng) → {ok, state} }
                                                         // a pause between rounds inside one match (Scopa's hand
                                                         // scoring): the host gets a button named `label`, everyone
                                                         // else reads "Waiting for <host> <waiting>…"
  again?: { label, waiting }                             // rename the end-of-game "Deal again" button, e.g. "Next
                                                         // hand" for Mahjong, where every hand is its own game

  // UI (DOM; get a root element and a context with send(), cue, store, isOnline(pid), catOf(pid))
  createPhoneView(root, ctx) → { update(view, meta), destroy() }   // hand + compact table
  createTableView(root, ctx) → { update(publicView, meta), destroy() }   // TV / big table
}
```

The shell owns everything that is the same in every game: rooms, seats, names, bots joining, lobby options, start/deal again/back to lobby, clock, disconnect grace, pause, persistence, sound/haptic delivery, the "your turn" flash and notification, sharing. A plugin never touches networking or storage.

Adapting the existing engines is mostly a thin `index.js` wrapper: the five standard engines already have `startGame/pending/act/timeout/publicView/playerView`. Tile Rummy needs a slightly larger adapter (its `commitTurn` / `drawTile` become actions, and its client-side workboard lives inside its phone view).

## 4. Supabase schema

`supabase/schema.sql` (run once in the SQL editor, see README):

- `rooms` (`code` pk, `game`, `status`, `host_name`, `host_key` (public JWK), `public_state`, `sealed`, `private`, `seq`, timestamps). **RLS on** with no policies and all table grants revoked, so the API can't touch it directly. Reads go through `get_room(code)`, which returns one room by its exact code, so nobody can list rooms.
- `room_hosts` (`code` pk → rooms, `token_hash`). **RLS on**, no policies: unreadable and unwritable from the API.
- `create_room(code, game, token, host_key, host_name)`: `security definer`; claims a code if it's free or the old room has been idle for 12 hours; stores the token hash; also deletes rooms idle for more than 3 days.
- `save_room(code, token, …)`: `security definer`; updates only if the token's hash matches.
- `get_room(code)`: `security definer`; one row or nothing.
- All three functions executable by `anon` and `authenticated` only.
- Realtime: public broadcast and presence channels, which are on by default in Supabase. No table needs to be in the realtime publication.

If the SQL hasn't been run yet, the app still works over Realtime alone and says so on the host's screen ("Room isn't saved online yet"); refresh-recovery for players then depends on the host being online.

## 5. Order of work

1. **This plan.**
2. **Shell:** Vite scaffold, core (ids, sealing, bus/db for Supabase and local), host and client cores with Node tests, phone shell (home, join, lobby, game frame, results), TV route, PWA (manifest, icons, service worker), native hooks.
3. **Durak** as the reference plugin: engine, cards and bot ported as-is with their tests; phone and table views adapted from the originals; bots for solo play.
4. **Deploy:** GitHub Actions → GitHub Pages; live URL.
5. **Stop for testing** (checklist in the README and in my report).
6. After confirmation, port in this order, simplest adapter first: **Big Two** → **Scopa** → **Scala 40** → **Mahjong** → **Tile Rummy** (renamed, new tile design; see below).

## 6. Naming: Tile Rummy

The rummikub repo already ships as "Tile Rummy", but its cream tiles with colored numerals in black/red/blue/orange look a lot like the branded game. Proposed original names:

1. **Tessera** (a mosaic tile; short, pronounceable, reads as a product name)
2. **Cobble** (laying runs like cobblestones; playful)
3. **Runestack** (runs + stacks; a bit more "game-y")

**Placeholder: Tessera.** Original tile design for it: cream tiles (matching Mahjong and the app theme; dark slate until Dec 2026) with a colored band, four non-traditional colors (teal, coral, saffron, violet) each with its own shape mark (circle, triangle, square, diamond) so colors are distinguishable without color vision; jokers become a "wild" mosaic tile. It ports last, so there is time to change the name.

Traditional games keep their names; their cards and tiles are CSS/SVG drawn and get a shared Game Night card back.

## 7. Naming: Whiskers

The UNO family of games (match colour or symbol, skip, reverse, +2, wild, wild +4, call out at one card) is played here as **Whiskers**, for the same reason Tile Rummy became Tessera: the rules are fair game, but UNO's name, its red/yellow/green/blue cards and the tilted white oval belong to a branded product. Whiskers has its own vocabulary (nap, zoomies, swipe, calico, "Meow!") and its own cards: four non-traditional colours (orange, teal, violet, pink) each with an emblem (paw, fish, yarn ball, mouse), a cream border round a coloured face with a cat-head silhouette behind the number, dark calicos with a patchwork cat in all four colours, and a plum back with a ring of paw prints round a cat's eye.

## 8. The word games

They share `src/core/words/`: the dictionary (`data.js`, built by `scripts/make-words.mjs` from ENABLE, which is public domain, plus a few dozen modern words, with slurs left out; about 39,000 words are marked common, from SCOWL), crossword grids, the bots' move finder, the letter tile, and `placer.js`, the two ways of putting tiles down by tapping. The dictionary is its own chunk (about 245 KB over the network) and loads when a word game is picked. Bots and "nobody saw" lists only use common words.

Names, for the same reason as Tessera and Whiskers: the rules are fair game, the brands aren't.

- **Crosspatch** is the Scrabble kind of game: one shared crossword, seven tiles, bonus squares. Its bonus layout, letter counts and points are its own.
- **Letter Litter** is the Bananagrams kind: everyone races to build their own crossword. Its letter mix and words (draw, swap, finish) are its own.
- **Anagrams** is a plain English word and keeps its name.
