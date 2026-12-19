// App-wide settings. Everything here ends up in the public bundle; the
// Supabase key is the *publishable* key, which is designed to be public.
// What it can do is limited by the row level security in supabase/schema.sql.

export const APP_NAME = 'Game Night';
export const APP_ID = 'gn'; // prefix for storage keys and realtime topics

// Accepts the project URL with or without the /rest/v1/ suffix.
const RAW_SUPABASE_URL = 'https://ifnagymtmzkvvsxpawhh.supabase.co/rest/v1/';
export const SUPABASE_URL = RAW_SUPABASE_URL.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
export const SUPABASE_ANON_KEY = 'sb_publishable_URY5K7D7KxRxHVvtF2U3HA_aG8in_7k';

export const CODE_LENGTH = 4;
export const MAX_NAME = 16;

// Timings (ms)
export const SAVE_EVERY_MS = 1200; // host writes the room row at most this often
export const OFFLINE_GRACE_MS = 120000; // a disconnected player the game waits on is timed out after this
export const HELLO_RETRY_MS = 2500; // a phone repeats its hello until the host seats it
export const HOST_GONE_AFTER_MS = 4000; // host missing from presence this long = paused
export const ROOM_CHECK_MS = 10000; // while the host is away, re-read the room row this often to notice it closed

/** Query-string flags shared by every page. */
export const params = new URLSearchParams(globalThis.location?.search || '');
/** ?net=local: talk over BroadcastChannel (offline dev bench and tests) instead of Supabase. */
export const NET = params.get('net') === 'local' ? 'local' : 'supabase';
/** ?slot=2: lets several tabs of one browser act as different devices. */
export const SLOT = (params.get('slot') || '').replace(/[^a-z0-9]/gi, '').slice(0, 8);
