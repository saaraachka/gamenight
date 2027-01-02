// The word games' dictionary: one list for every phone, so a word is a word
// everywhere. It's half a megabyte, so it only loads when a word game is
// picked. Until then `wordsReady()` is false and the games won't start.

let D = null; // {all: Set, common: Set, trie: null|Int32Array}
let loading = null;

/** Undo the packing in data.js (see scripts/make-words.mjs). */
export function unpack(text) {
  const all = new Set();
  const common = new Set();
  const re = /([0-9A-V])([a-z]*)/g;
  let prev = '';
  for (let m; (m = re.exec(text));) {
    const n = parseInt(m[1], 32);
    const w = prev.slice(0, n % 16) + m[2];
    all.add(w);
    if (n >= 16) common.add(w);
    prev = w;
  }
  return { all, common, trie: null };
}

export const wordsReady = () => !!D;
export function loadWords() {
  loading ||= import('./data.js').then((m) => { D = unpack(m.default); }, (e) => { loading = null; throw e; });
  return loading;
}

export const isWord = (w) => !!D?.all.has(w.toLowerCase());
export const isCommon = (w) => !!D?.common.has(w.toLowerCase());
export const commonWords = () => (D ? [...D.common] : []);

const A = 97;
export const END = 26;
/** The common words as a tree, for the bots: 27 slots a node (a–z -> node, 26 -> ends here). */
export function trie() {
  if (!D) return null;
  if (D.trie) return D.trie;
  let size = 1;
  let t = new Int32Array(27 * 120000);
  for (const w of D.common) {
    let n = 0;
    for (let i = 0; i < w.length; i++) {
      const at = n * 27 + w.charCodeAt(i) - A;
      if (!t[at]) {
        if ((size + 1) * 27 > t.length) { const bigger = new Int32Array(t.length * 2); bigger.set(t); t = bigger; }
        t[at] = size++;
      }
      n = t[at];
    }
    t[n * 27 + END] = 1;
  }
  return (D.trie = t.slice(0, size * 27));
}

/** Every word in the list you can spell with these letters, longest first. */
export function wordsFrom(letters, min = 3) {
  if (!D) return [];
  const have = count(letters);
  const out = [];
  for (const w of D.all) if (w.length >= min && w.length <= letters.length && fits(w, have)) out.push(w);
  return out.sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
}
const count = (letters) => {
  const n = new Array(26).fill(0);
  for (const l of letters) n[l.toLowerCase().charCodeAt(0) - A]++;
  return n;
};
function fits(w, have) {
  for (let i = 0; i < w.length; i++) {
    let n = 0;
    for (let j = 0; j <= i; j++) if (w[j] === w[i]) n++;
    if (n > have[w.charCodeAt(i) - A]) return false;
  }
  return true;
}
export const canSpell = (w, letters) => fits(w.toLowerCase(), count(letters));
