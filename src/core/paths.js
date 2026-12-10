// Where the app lives: "/" locally, "/gamenight/" on GitHub Pages.
import { NET } from './config.js';

export const BASE = import.meta.env?.BASE_URL || '/';
export const ROOT = new URL(BASE, globalThis.location?.origin || 'http://localhost/');

/** A link to the app (keeps ?net=local while developing). */
export function appLink(query = {}) {
  const u = new URL(ROOT);
  if (NET === 'local') u.searchParams.set('net', 'local');
  for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
  return u;
}
export const inviteLink = (code) => appLink({ join: code }).href;
export const tvLink = () => new URL('tv/', ROOT).href;
