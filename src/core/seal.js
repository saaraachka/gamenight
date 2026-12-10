// End-to-end sealing between the host and each player, over a public channel.
//
// Every device has an ECDH P-256 key pair (kept in localStorage). The host and
// a player each combine their own private key with the other's public key to
// get the same AES-GCM key; nobody else on the channel can. The host seals each
// player's private view (their hand) with it, and players seal their actions,
// which also proves who sent them. The host seals its own saved state with the
// key it shares with itself.

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('This page needs a secure (https) connection.');
  return s;
};

const ECDH = { name: 'ECDH', namedCurve: 'P-256' };

export const cryptoAvailable = () => !!globalThis.crypto?.subtle;

/** Load or create this device's key pair. Returns {publicJwk, privateKey}. */
export async function deviceKeys(store) {
  const saved = store.get('keys');
  if (saved?.pub && saved?.priv) {
    try {
      const privateKey = await subtle().importKey('jwk', saved.priv, ECDH, false, ['deriveKey']);
      return { publicJwk: saved.pub, privateKey };
    } catch {
      // fall through and make new keys
    }
  }
  const pair = await subtle().generateKey(ECDH, true, ['deriveKey']);
  const pub = await subtle().exportKey('jwk', pair.publicKey);
  const priv = await subtle().exportKey('jwk', pair.privateKey);
  const publicJwk = { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y };
  store.set('keys', { pub: publicJwk, priv });
  const privateKey = await subtle().importKey('jwk', priv, ECDH, false, ['deriveKey']);
  return { publicJwk, privateKey };
}

export const keyId = (jwk) => (jwk && jwk.x && jwk.y ? `${jwk.x}.${jwk.y}` : '');

export function isPublicJwk(j) {
  return !!j && typeof j === 'object' && j.kty === 'EC' && j.crv === 'P-256'
    && typeof j.x === 'string' && typeof j.y === 'string' && j.x.length < 80 && j.y.length < 80;
}

/** Derives (and caches) the AES key shared with whoever owns `peerJwk`. */
export function createKeyring(privateKey) {
  const cache = new Map();
  return function shared(peerJwk) {
    const id = keyId(peerJwk);
    if (!id) return Promise.reject(new Error('No key'));
    if (!cache.has(id)) {
      cache.set(id, (async () => {
        const pub = await subtle().importKey('jwk', { kty: 'EC', crv: 'P-256', x: peerJwk.x, y: peerJwk.y, ext: true }, ECDH, false, []);
        return subtle().deriveKey({ name: 'ECDH', public: pub }, privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      })());
      cache.get(id).catch(() => cache.delete(id));
    }
    return cache.get(id);
  };
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(bytes) {
  let s = '';
  const b = new Uint8Array(bytes);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Encrypt any JSON value. */
export async function seal(aesKey, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, aesKey, enc.encode(JSON.stringify(value)));
  return { iv: toB64(iv), ct: toB64(ct) };
}

/** Decrypt; throws if the box was tampered with or sealed for someone else. */
export async function open(aesKey, box) {
  if (!box || typeof box.iv !== 'string' || typeof box.ct !== 'string') throw new Error('Bad box');
  const pt = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, aesKey, fromB64(box.ct));
  return JSON.parse(dec.decode(pt));
}
