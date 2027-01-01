// Finding songs: Apple's public search first, Deezer's if that doesn't answer.
// Both are free, need no login, and give a clip of about 30 seconds. Apple
// allows roughly 20 searches a minute per network, and a whole party can share
// one Wi-Fi, so we search when asked (not on every letter) and remember results.

const cache = new Map();
const TIMEOUT = 7000;

/** Both services answer as a script, which works from any page. */
let n = 0;
function jsonp(url) {
  return new Promise((resolve, reject) => {
    const cb = `gnSongs${++n}`;
    const el = document.createElement('script');
    const done = (f, v) => { clearTimeout(t); window[cb] = () => {}; el.remove(); f(v); };
    const t = setTimeout(() => done(reject, new Error('timeout')), TIMEOUT);
    window[cb] = (v) => done(resolve, v);
    el.onerror = () => done(reject, new Error('blocked'));
    el.src = `${url}&callback=${cb}`;
    document.head.append(el);
  });
}

const appleUrl = (q) => `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=15`;
const fromApple = (d) => (d?.results || []).filter((r) => r.previewUrl).map((r) => ({ id: `a${r.trackId}`, title: r.trackName, artist: r.artistName, art: r.artworkUrl100 || '', url: r.previewUrl }));
const fromDeezer = (r) => ({ id: `d${r.id}`, title: r.title, artist: r.artist?.name || '', art: r.album?.cover_medium || '', url: r.preview });

async function apple(q) {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), TIMEOUT);
    try {
      const r = await fetch(appleUrl(q), { signal: c.signal });
      if (!r.ok) throw new Error(String(r.status));
      return fromApple(await r.json());
    } finally { clearTimeout(t); }
  } catch {
    return fromApple(await jsonp(appleUrl(q)));
  }
}
async function deezer(q) {
  const d = await jsonp(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=15&output=jsonp`);
  if (d?.error) throw new Error(d.error.message);
  return (d?.data || []).filter((r) => r.preview).map(fromDeezer);
}

/** Songs for a search, best match first. Throws when neither service answers. */
export async function search(text) {
  const q = text.trim().replace(/\s+/g, ' ').toLowerCase();
  if (cache.has(q)) return cache.get(q);
  let list = [];
  let answered = false;
  for (const from of [apple, deezer]) {
    try { list = await from(q); answered = true; } catch {}
    if (list.length) break;
  }
  if (!answered) throw new Error('offline');
  const seen = new Set();
  list = list.filter((x) => { const k = `${x.title}|${x.artist}`.toLowerCase(); return !seen.has(k) && seen.add(k); }).slice(0, 10);
  if (list.length) cache.set(q, list);
  return list;
}

/** Deezer's clip links run out after a while; get a new one for the same song. */
export async function freshUrl(song) {
  if (song.id[0] !== 'd') return null;
  const d = await jsonp(`https://api.deezer.com/track/${song.id.slice(1)}?output=jsonp`);
  return d?.preview || null;
}

/** A bigger cover for the TV. */
export const bigArt = (u) => u.replace(/\/\d+x\d+bb\./, '/600x600bb.').replace(/\/\d+x\d+-/, '/500x500-');
