const test = require('node:test');
const assert = require('node:assert/strict');
const Picker = require('../picker.js');

test('parseNames splits on newlines and commas, trims, drops blanks', () => {
  assert.deepEqual(Picker.parseNames('a\nb,c\n\n  d  '), ['a', 'b', 'c', 'd']);
});

test('parseNames keeps duplicates as independent entries', () => {
  assert.deepEqual(Picker.parseNames('amy\namy'), ['amy', 'amy']);
});

test('parseNames returns [] for empty or whitespace-only input', () => {
  assert.deepEqual(Picker.parseNames(''), []);
  assert.deepEqual(Picker.parseNames('   \n  '), []);
});

test('validateNames requires at least 2 names', () => {
  assert.equal(Picker.validateNames([]).ok, false);
  assert.equal(Picker.validateNames(['a']).ok, false);
  assert.equal(Picker.validateNames(['a', 'b']).ok, true);
});

test('pickIndex always returns an integer in [0, count)', () => {
  for (let i = 0; i < 1000; i += 1) {
    const idx = Picker.pickIndex(5);
    assert.ok(Number.isInteger(idx) && idx >= 0 && idx < 5);
  }
});

test('pickIndex can return the last index — no off-by-one', () => {
  assert.equal(Picker.pickIndex(5, () => 0.999999), 4);
});

test('pickIndex returns 0 when rng is 0', () => {
  assert.equal(Picker.pickIndex(5, () => 0), 0);
});

test('pickIndex is uniform — every index is reachable', () => {
  const n = 4;
  const seen = new Set();
  let seed = 0;
  const rng = () => {
    seed = (seed + 0.137) % 1;
    return seed;
  };
  for (let i = 0; i < 400; i += 1) seen.add(Picker.pickIndex(n, rng));
  assert.equal(seen.size, n);
});

test('pickWinner returns the name at the chosen index', () => {
  const names = ['a', 'b', 'c'];
  assert.equal(Picker.pickWinner(names, () => 0), 'a');
  assert.equal(Picker.pickWinner(names, () => 0.999999), 'c');
});

test('pickWinner throws on fewer than 2 names', () => {
  assert.throws(() => Picker.pickWinner(['solo']));
});
