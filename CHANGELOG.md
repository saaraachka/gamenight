# Changelog

Newest first. Each entry is one commit or a small group of them.

## Unreleased

- Core: rooms over Supabase Realtime (broadcast + presence) with an offline BroadcastChannel twin for tests; host-authoritative room with seats, bots, clock, disconnect grace and throttled saving; phones and TVs as clients.
- Hidden hands without accounts: ECDH + AES-GCM sealing per player; sealed actions prove who sent them.
- Durak ported as the first plugin: original engine, bot and cues unchanged, plus its 22 original tests.
- 32 tests, including full games over the offline bus, refresh mid-game, host leaving and returning, restore from the sealed DB copy, late joiners and spoofed moves.
- Plan: survey of the six game repos, architecture, plugin interface, Supabase schema and port order (`PLAN.md`).
