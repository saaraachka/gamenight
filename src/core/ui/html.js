// Tiny DOM helpers shared by the shell and the game views.

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const BOT_ICON = '<svg class="bot-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="8" width="14" height="11" rx="3.5"/><path d="M12 4.5V8"/><circle cx="9.5" cy="13.5" r="1" fill="currentColor"/><circle cx="14.5" cy="13.5" r="1" fill="currentColor"/></svg>';

/** Set innerHTML only when it changed (keeps focus and animations stable). */
export function setHtml(el, html) {
  if (el && el._html !== html) {
    el.innerHTML = html;
    el._html = html;
  }
}

export function plural(n, word, many = `${word}s`) {
  return `${n} ${n === 1 ? word : many}`;
}

export function fmtClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
}

/** Destructive buttons need a second tap within 4 seconds. */
export function confirmTwice(btn, armedText) {
  if (btn.dataset.armed) {
    delete btn.dataset.armed;
    btn.innerHTML = btn._label ?? btn.textContent;
    return true;
  }
  btn._label = btn.innerHTML;
  btn.dataset.armed = '1';
  btn.textContent = armedText;
  setTimeout(() => {
    if (!btn.dataset.armed) return;
    delete btn.dataset.armed;
    btn.innerHTML = btn._label;
  }, 4000);
  return false;
}
