// The home page sends Fire TV and smart-TV browsers to the TV page. This runs
// the real inline script from index.html against a fake browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function visit(ua, search = '', stored = {}) {
  const ls = { ...stored };
  let went = null;
  const location = { search, replace: (u) => (went = u) };
  const localStorage = { getItem: (k) => ls[k] ?? null, setItem: (k, v) => (ls[k] = String(v)) };
  vm.runInNewContext(script, { location, localStorage, navigator: { userAgent: ua }, URLSearchParams });
  return { went, ls };
}

const FIRE_STICK = 'Mozilla/5.0 (Linux; Android 9; AFTKA Build/PS7633; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36';
const FIRE_SILK = 'Mozilla/5.0 (Linux; Android 11; AFTKRT) AppleWebKit/537.36 (KHTML, like Gecko) Silk/130.4.1 like Chrome/130.0.0.0 Safari/537.36';
const SAMSUNG_TV = 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) 94.0.4606.31/7.0 TV Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const KINDLE_FIRE = 'Mozilla/5.0 (Linux; Android 11; KFTRWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/130.4.1 like Chrome/130.0.0.0 Safari/537.36';

test('Fire TV and smart TVs go to the TV page', () => {
  assert.equal(visit(FIRE_STICK).went, 'tv/');
  assert.equal(visit(FIRE_SILK).went, 'tv/');
  assert.equal(visit(SAMSUNG_TV).went, 'tv/');
});

test('an invite link on a TV opens that room on the TV page', () => {
  assert.equal(visit(FIRE_STICK, '?join=ABCD').went, 'tv/?room=ABCD');
});

test('phones, tablets and Fire tablets stay on the phone app', () => {
  for (const ua of [IPHONE, ANDROID, KINDLE_FIRE]) assert.equal(visit(ua).went, null, ua);
});

test('"phone version" keeps a TV on the phone app', () => {
  const first = visit(FIRE_STICK, '?phone=1');
  assert.equal(first.went, null);
  assert.equal(first.ls['gn:phoneOnTv'], '1');
  assert.equal(visit(FIRE_STICK, '', first.ls).went, null);
});
