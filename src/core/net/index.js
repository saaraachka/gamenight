// Picks the transport: Supabase for real play, BroadcastChannel with ?net=local.
import { NET } from '../config.js';

export async function loadNet(kind = NET) {
  const mod = kind === 'local' ? await import('./local.js') : await import('./supabase.js');
  return { kind, openBus: mod.openBus, db: mod.createDb() };
}
