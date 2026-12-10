# Changelog

Newest first. Each entry is one commit or a small group of them.

## Unreleased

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
