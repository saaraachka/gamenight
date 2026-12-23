// TV remotes (Fire TV in Silk, and any other browser with only arrow keys, OK
// and Back). One layer for every screen, so the games need no key handling:
//
//   arrows  move the focus to the nearest control in that direction
//   OK      presses the focused control (a real click), or opens a text field
//   Back    closes the open dialog, or goes to the previous screen
//
// It sleeps until it's needed: it wakes on a TV, or at the first arrow key, and
// steps aside at the first touch or mouse click, so phones never notice it.
//
// The views redraw themselves with innerHTML, which drops the focus. After each
// redraw we find the same control again by its data attributes, or the nearest
// one, or the screen's default.

import { pickNext, pickNearest } from './spatial.js';

const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex="0"]';
const BOXES = '[data-scroll], .table-area, .board-area'; // long content that may hold nothing to press
const ID_KEYS = ['card', 'tile', 'id', 'do', 'game', 'm', 'kick', 'cat', 'set', 'meld', 'end', 'color', 'standin', 'act', 'code', 'claim', 'tiles', 'target'];
const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Up: 'up', Down: 'down', Left: 'left', Right: 'right' };
const ARROW_CODES = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
const BACK_KEYS = new Set(['Escape', 'GoBack', 'BrowserBack']);
const BACK_CODES = new Set([27, 4, 461, 10009]); // Escape, Android, webOS, Tizen

/** Fire TV devices are "AFT…" (AFTT, AFTKA, AFTMM…) in the user agent. */
export const isTvBrowser = (ua = globalThis.navigator?.userAgent || '') => /\bAFT[A-Z0-9]*\b|GoogleTV|Android TV|SMART-?TV|SmartTV|Web0S|Tizen.*TV|BRAVIA/i.test(ua);

const isField = (el) => !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(button|checkbox|radio|submit|range)$/.test(el.type)));

/**
 * @param o.scope     () => element the focus must stay inside (open dialog, or the screen)
 * @param o.page      () => string naming what's on screen; a change re-focuses
 * @param o.defaults  () => selectors to focus first, best first ([] = leave it alone)
 * @param o.extras    clickable things that aren't buttons: [{sel, when?: () => bool}]
 * @param o.canBack   () => is there somewhere to go back to
 * @param o.back      () => go there
 */
export function createRemote({ scope, page, defaults, extras = [], canBack, back }) {
  const tv = isTvBrowser();
  let on = false;
  let editing = null; // the text field being typed in
  let lastPage = null;
  let lastScope = null;
  let last = null; // where the focus was: {el, key, rect, zone, parent}
  const memory = new WeakMap(); // scope -> its last focus, for when a dialog closes
  let pressedAt = 0;
  let queued = false;
  let auto = false; // the focus is where we put it, and nobody has pressed anything since

  // ---------------------------------------------------------------- what can be focused

  /** Cards, tiles and drop spots are divs: make them focusable buttons. */
  function decorate() {
    for (const { sel } of extras) {
      for (const el of document.querySelectorAll(sel)) {
        if (el.hasAttribute('tabindex')) continue;
        el.tabIndex = 0;
        if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
      }
    }
  }

  function usable(el) {
    if (!el?.isConnected || el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    if (el.tabIndex < 0) return false;
    if (!el.getClientRects().length) return false;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.pointerEvents === 'none') return false;
    const rules = extras.filter((x) => el.matches(x.sel));
    return !rules.length || rules.some((x) => !x.when || x.when(el));
  }

  const scrolls = (el) => el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY);

  function candidates(root = scope()) {
    if (!root) return [];
    const list = [...root.querySelectorAll(FOCUSABLE)].filter((el) => !el.matches(BOXES) && usable(el));
    // Something long with nothing to press in it (the discards, the rules):
    // the box itself takes the focus so the arrows can scroll it.
    for (const box of root.querySelectorAll(BOXES)) {
      if (box.getClientRects().length && scrolls(box) && !list.some((el) => box.contains(el))) {
        box.tabIndex = 0;
        list.push(box);
      }
    }
    return list;
  }

  // ---------------------------------------------------------------- moving the focus

  function keyOf(el) {
    if (el.id) return `#${el.id}`;
    if (el.dataset.r) return `r:${el.dataset.r}`;
    const bits = ID_KEYS.filter((k) => el.dataset[k] !== undefined).map((k) => `${k}=${el.dataset[k]}`);
    if (el.dataset.opt) bits.push(`opt=${el.dataset.opt}`, el.getAttribute('role') === 'switch' ? '' : el.dataset.i);
    return bits.length ? bits.join('|') : `${el.tagName}.${el.className}:${el.textContent.trim().slice(0, 30)}`;
  }

  /** The part of the screen an element is in, by a selector that survives redraws. */
  function zoneOf(el) {
    const z = el.parentElement?.closest('[data-r], [id]');
    return z ? (z.id ? `#${z.id}` : `[data-r="${z.dataset.r}"]`) : null;
  }

  function remember(el) {
    last = { el, key: keyOf(el), rect: el.getBoundingClientRect(), zone: zoneOf(el) };
    const s = scope();
    if (s) memory.set(s, { ...last, page: page() });
  }

  function focus(el, { reveal = true } = {}) {
    if (!el) return false;
    if (isField(el) && el !== editing) lockField(el);
    el.focus({ preventScroll: true });
    if (reveal) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    remember(el);
    return document.activeElement === el;
  }

  function focusDefault() {
    const el = defaultEl();
    auto = !!el;
    return focus(el);
  }
  function defaultEl() {
    for (const sel of defaults()) {
      const el = [...(scope()?.querySelectorAll(sel) || [])].find(usable);
      if (el) return el;
    }
    return null;
  }

  function findAgain(was) {
    if (!was) return null;
    const list = candidates();
    const same = list.filter((el) => keyOf(el) === was.key);
    if (same.length) return same[pickNearest(was.rect, same.map((el) => el.getBoundingClientRect()))];
    const near = was.zone ? list.filter((el) => zoneOf(el) === was.zone) : [];
    if (near.length) return near[pickNearest(was.rect, near.map((el) => el.getBoundingClientRect()))];
    return null;
  }

  /** After any change on screen: keep the focus somewhere sensible. */
  function settle() {
    queued = false;
    decorate();
    if (!on) return;
    armBack();
    const s = scope();
    const p = page();
    if (!s) return;
    const cur = document.activeElement;
    const alive = cur && cur !== document.body && s.contains(cur) && (cur === editing || usable(cur) || (cur.matches(BOXES) && scrolls(cur)));
    const samePlace = p === lastPage && s === lastScope;
    const returning = !samePlace && s !== lastScope && memory.get(s)?.page === p ? memory.get(s) : null;
    const newPage = p !== lastPage;
    lastPage = p;
    lastScope = s;
    // A better starting point just became available (Start, once a bot sits down).
    if (alive && samePlace && auto && !isField(cur) && defaultEl() && defaultEl() !== cur) return void focusDefault();
    if (alive && !newPage) return void (last?.el !== cur && remember(cur));
    if (editing) stopEditing();
    if (!defaults().length) return;
    // The same, when that redraw also dropped the focus.
    if (samePlace && auto && focusDefault()) return;
    // A dialog closed: back to the button that opened it.
    const again = findAgain(returning || (newPage ? null : last));
    if (again) return void focus(again, { reveal: !!returning });
    if (focusDefault()) return;
    if (alive) return;
    const list = candidates();
    if (!list.length) return;
    auto = true;
    focus(last ? list[pickNearest(last.rect, list.map((el) => el.getBoundingClientRect()))] : list[0]);
  }
  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(settle);
  }

  /** The box an element scrolls or sticks with; the focus tries that first. */
  function boxOf(el, root) {
    for (let p = el; p && p !== root; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (st.position === 'sticky' || st.position === 'fixed' || scrolls(p)) return p;
    }
    return root;
  }

  /** Where an element is as far as the eye can tell: scrolled-away parts of
   *  another box count as sitting at that box's edge. */
  function visualRect(el, root, box) {
    const r = el.getBoundingClientRect();
    const own = boxOf(el, root);
    if (own === box || own === root || own === el) return r;
    const b = own.getBoundingClientRect();
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    return { left: clamp(r.left, b.left, b.right), right: clamp(r.right, b.left, b.right), top: clamp(r.top, b.top, b.bottom), bottom: clamp(r.bottom, b.top, b.bottom) };
  }

  function move(dir) {
    const root = scope();
    if (!root) return;
    const cur = document.activeElement;
    const list = candidates(root).filter((el) => el !== cur);
    if (!cur || cur === document.body || !root.contains(cur)) {
      if (!focusDefault() && list.length) focus(list[0]);
      return;
    }
    const from = cur.getBoundingClientRect();
    const vertical = dir === 'up' || dir === 'down';
    const sign = dir === 'down' ? 1 : -1;
    const tryPick = (pool, box, opts) => {
      const i = pickNext(from, pool.map((el) => visualRect(el, root, box)), dir, opts);
      return i < 0 ? null : pool[i];
    };

    if (!vertical) {
      // Same row first; then wrap to the next row of the same hand or grid;
      // then anything roughly that way.
      const row = tryPick(list, boxOf(cur, root), { strict: true });
      if (row) return focus(row);
      const sibs = [...cur.parentElement.children].filter((el) => el === cur || list.includes(el));
      const next = sibs[sibs.indexOf(cur) + (dir === 'right' ? 1 : -1)];
      if (sibs.length > 2) return next && focus(next); // the end of a hand is the end
      const any = tryPick(list, boxOf(cur, root));
      return any && focus(any);
    }

    // Up/down: inside the box we're in, scrolling it when the next control is
    // far off (so there's text to read on the way), then out into the rest.
    for (let box = boxOf(cur, root); ; box = boxOf(box.parentElement, root)) {
      const pool = list.filter((el) => box.contains(el) && (box === root || boxOf(el, root) === box || box === boxOf(el.parentElement, root)));
      let hit = tryPick(pool, box);
      if (hit?.matches(BOXES)) {
        // A box of text is wide, so it's always in line. A real control on the
        // way to it (Hint, above the hand) comes first.
        const edge = hit.getBoundingClientRect();
        const before = pool.filter((el) => {
          const r = el.getBoundingClientRect();
          return el !== hit && (sign > 0 ? r.bottom <= edge.top + 2 : r.top >= edge.bottom - 2);
        });
        hit = tryPick(before, box) || hit;
      }
      if (scrolls(box)) {
        const b = box.getBoundingClientRect();
        const h = hit?.getBoundingClientRect();
        const far = !h || boxOf(hit, root) !== box ? true : sign > 0 ? h.top > b.bottom + b.height * 0.5 : h.bottom < b.top - b.height * 0.5;
        const before = box.scrollTop;
        // Going down past the last control, a button that's in view (Start)
        // comes before whatever text is left to scroll.
        const outside = !hit && sign > 0 && box !== cur && box !== root && tryPick(list.filter((el) => !box.contains(el) || boxOf(el, root) !== box), root);
        if (outside) return focus(outside);
        if (far) {
          box.scrollTop += sign * b.height * 0.6;
          if (Math.abs(box.scrollTop - before) > 2) return;
        }
      }
      if (hit) return focus(hit);
      if (box === root) return;
    }
  }

  // ---------------------------------------------------------------- OK

  function press(el) {
    if (!el || el === document.body) return move('down');
    if (isField(el)) return startEditing(el);
    if (!usable(el)) return;
    pressedAt = Date.now();
    // Views that work with pointers instead of clicks (Tessera) answer this.
    const custom = new CustomEvent('gn:press', { bubbles: true, cancelable: true });
    if (el.dispatchEvent(custom)) el.click();
    queue();
  }

  // ---------------------------------------------------------------- text fields
  // A field that's only passed over must not pop the on-screen keyboard, so it
  // is read-only until OK is pressed on it.

  function lockField(el) {
    el.readOnly = true;
    el.dataset.locked = '1';
  }
  function unlockField(el) {
    if (!el.dataset.locked) return;
    el.readOnly = false;
    delete el.dataset.locked;
  }
  function startEditing(el, { reopen = true } = {}) {
    unlockField(el);
    editing = el;
    if (reopen) {
      // Focusing afresh, inside the key press, is what raises the keyboard.
      el.blur();
      el.focus();
      el.click();
      try { navigator.virtualKeyboard?.show?.(); } catch {}
    }
    const n = el.value.length;
    try { el.setSelectionRange(n, n); } catch {}
    remember(el);
  }
  function stopEditing() {
    const el = editing;
    editing = null;
    if (el && on) lockField(el);
  }

  /** Keys while typing. Returns true when the key is dealt with. */
  function fieldKey(e, dir) {
    const el = editing;
    if (isEnter(e)) {
      stopEditing();
      if (el.form) el.form.requestSubmit();
      else focusAfterField(el);
      return true;
    }
    if (dir === 'up' || dir === 'down') { stopEditing(); move(dir); return true; }
    if (dir) {
      const at = el.selectionStart;
      const edge = dir === 'left' ? 0 : el.value.length;
      if (at !== edge || el.selectionEnd !== edge) return false; // move the caret
      stopEditing();
      move(dir);
      return true;
    }
    return false;
  }
  function focusAfterField(el) {
    focus(el);
    move('down');
  }

  // ---------------------------------------------------------------- Back
  // Silk's Back button is the browser's: it walks the history. While there is
  // somewhere to go back to inside the app we keep one extra history entry, so
  // Back lands here instead of leaving the page.

  let url = globalThis.location?.href;
  const armed = () => !!history.state?.gnBack;
  function armBack() {
    url = location.href;
    if (canBack() && !armed()) history.pushState({ gnBack: 1 }, '', url);
  }
  function goBack() {
    if (editing) { const el = editing; stopEditing(); focus(el); return; }
    back();
    queue();
  }
  window.addEventListener('popstate', () => {
    if (!on || armed()) return;
    history.replaceState(null, '', url);
    if (!canBack()) return history.back(); // nothing left here: really leave
    goBack();
    armBack();
  });

  // ---------------------------------------------------------------- events

  const isEnter = (e) => e.key === 'Enter' || e.key === 'Select' || e.key === 'Accept' || e.keyCode === 13 || e.keyCode === 23;

  function wake() {
    if (on) return;
    on = true;
    document.body.classList.add('remote', 'tv-fit'); // tv-fit stays, so the layout never jumps back
    decorate();
    const el = document.activeElement;
    if (isField(el)) startEditing(el, { reopen: false }); // already typing in it
  }
  function sleep() {
    if (!on) return;
    on = false;
    editing = null;
    document.body.classList.remove('remote');
    document.querySelectorAll('[data-locked]').forEach(unlockField);
  }

  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229 || e.ctrlKey || e.altKey || e.metaKey) return;
    const dir = ARROWS[e.key] || ARROW_CODES[e.keyCode];
    const enter = isEnter(e);
    if (!on) {
      if (!dir) return;
      wake();
      const cur = document.activeElement;
      if (!cur || cur === document.body) { // the first press just shows where you are
        e.preventDefault();
        lastPage = null;
        return settle();
      }
    }
    auto = false;
    if (editing && document.activeElement === editing) {
      if (fieldKey(e, dir)) { e.preventDefault(); e.stopPropagation(); }
      else if (BACK_KEYS.has(e.key) || BACK_CODES.has(e.keyCode)) { e.preventDefault(); goBack(); }
      return;
    }
    if (dir) {
      e.preventDefault();
      e.stopPropagation();
      move(dir);
    } else if (enter) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) press(document.activeElement);
    } else if (BACK_KEYS.has(e.key) || BACK_CODES.has(e.keyCode)) {
      if (!canBack()) return;
      e.preventDefault();
      goBack();
    } else if (e.key?.length === 1 && e.key !== ' ' && isField(document.activeElement)) {
      startEditing(document.activeElement, { reopen: false }); // a real keyboard: just type
    }
  }, { capture: true });

  // A browser that also turns OK into a click must not press things twice.
  window.addEventListener('click', (e) => {
    if (e.isTrusted && Date.now() - pressedAt < 350) { e.preventDefault(); e.stopPropagation(); }
  }, { capture: true });
  window.addEventListener('pointerdown', (e) => {
    if (e.isTrusted && Date.now() - pressedAt >= 350) sleep();
  }, { capture: true });
  document.addEventListener('focusin', (e) => {
    if (!on) return;
    // Focus set by the app itself (an empty name field) isn't typing yet.
    if (isField(e.target) && e.target !== editing) lockField(e.target);
    if (scope()?.contains(e.target)) remember(e.target);
  });
  document.addEventListener('focusout', (e) => {
    if (e.target === editing) setTimeout(() => { if (editing === e.target && document.activeElement !== editing) { stopEditing(); queue(); } });
    else if (on) queue();
  });
  // A view can say what to focus once it has redrawn.
  document.addEventListener('gn:focus', (e) => {
    if (!on) return;
    requestAnimationFrame(() => {
      decorate();
      const el = [...(scope()?.querySelectorAll(e.detail) || [])].find(usable);
      if (el) focus(el);
    });
  });

  new MutationObserver(queue).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'disabled'] });
  decorate();
  if (tv) wake();

  return { get active() { return on; }, refresh: queue };
}
