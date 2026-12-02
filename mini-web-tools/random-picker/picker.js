// picker.js — L0 pure logic. No DOM access, so it is unit-testable under `node --test`.
const Picker = (() => {
  'use strict';

  // Split on newlines or commas, trim, drop blanks. Duplicates are kept on purpose:
  // each entry is an independent participant with equal odds.
  function parseNames(raw) {
    if (!raw) return [];
    return raw
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }

  function validateNames(names) {
    if (!Array.isArray(names) || names.length < 2) {
      return { ok: false, reason: '최소 2명 이상 입력하세요.' };
    }
    return { ok: true, reason: '' };
  }

  // Uniform index in [0, count). Math.floor over rng() in [0,1) — no modulo bias,
  // and the last index is reachable. rng is injectable so tests can be deterministic.
  function pickIndex(count, rng = Math.random) {
    if (!Number.isInteger(count) || count < 1) {
      throw new RangeError('count must be a positive integer');
    }
    return Math.floor(rng() * count);
  }

  function pickWinner(names, rng = Math.random) {
    const { ok, reason } = validateNames(names);
    if (!ok) throw new Error(reason);
    return names[pickIndex(names.length, rng)];
  }

  return { parseNames, validateNames, pickIndex, pickWinner };
})();

// Node-export footer so `node --test` can import this file. Ignored in the browser.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Picker;
}
