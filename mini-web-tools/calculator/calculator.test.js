import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ERROR, normalize, operate, initialState, reduce } from './calculator.js';

function run(actions, state = initialState) {
  return actions.reduce(reduce, state);
}

const digits = (s) => [...s].map((c) => (c === '.' ? { type: 'decimal' } : { type: 'digit', value: c }));
const op = (o) => ({ type: 'operator', op: o });
const equals = { type: 'equals' };
const percent = { type: 'percent' };
const negate = { type: 'negate' };
const backspace = { type: 'backspace' };
const clear = { type: 'clear' };

test('AC1: operate 사칙연산', () => {
  assert.equal(operate('+', 2, 3), 5);
  assert.equal(operate('-', 5, 3), 2);
  assert.equal(operate('*', 3, 4), 12);
  assert.equal(operate('/', 5, 2), 2.5);
});

test('AC2: 0으로 나누기는 ERROR sentinel (Infinity/NaN 아님)', () => {
  const result = operate('/', 5, 0);
  assert.equal(result, ERROR);
  assert.equal(result, 'Error');
  assert.notEqual(result, Infinity);
  assert.ok(!Number.isNaN(result));
});

test('AC9: 큰 정수는 12 유효숫자로 정규화 (정확값 아님)', () => {
  const result = operate('*', 9999999, 9999999);
  assert.equal(result, normalize(9999999 * 9999999));
  assert.notEqual(result, 99999980000001);
});

test('AC3: 좌→우 즉시계산 체이닝', () => {
  assert.equal(run([...digits('2'), op('+'), ...digits('3'), op('*'), ...digits('4'), equals]).display, '20');
  assert.equal(run([...digits('1'), op('+'), ...digits('2'), op('+'), ...digits('3'), equals]).display, '6');
});

test('AC4: 부동소수점 표시 정규화', () => {
  assert.equal(run([...digits('0.1'), op('+'), ...digits('0.2'), equals]).display, '0.3');
  assert.equal(run([...digits('0.3'), op('-'), ...digits('0.1'), equals]).display, '0.2');
});

test('AC5: 퍼센트와 부호 전환', () => {
  const pct = run([...digits('50'), percent]);
  assert.equal(pct.display, '0.5');
  assert.equal(pct.display, String(normalize(50 / 100)));

  const neg = run([...digits('5'), negate]);
  assert.equal(neg.display, '-5');
  assert.equal(neg.display, String(normalize(-5)));
});

test('AC5: %/± 가 연산자의 좌측 피연산자로 이어짐 (accumulator 누락 회귀 방지)', () => {
  // 50 % + 3 = → 0.5 + 3 = 3.5  (overwrite 단독 분기 버그였음)
  assert.equal(run([...digits('50'), percent, op('+'), ...digits('3'), equals]).display, '3.5');
  // 2 + 3 = ± + 1 = → -5 + 1 = -4
  assert.equal(
    run([...digits('2'), op('+'), ...digits('3'), equals, negate, op('+'), ...digits('1'), equals]).display,
    '-4',
  );
  // 결과 직후 새 연산자 체이닝은 그대로: 2 + 3 = × 4 = → 20
  assert.equal(
    run([...digits('2'), op('+'), ...digits('3'), equals, op('*'), ...digits('4'), equals]).display,
    '20',
  );
});

test('AC6: 입력 상태 모델', () => {
  assert.equal(run(digits('05')).display, '5');

  const dec = run([...digits('1'), { type: 'decimal' }, ...digits('5'), { type: 'decimal' }, ...digits('2')]);
  assert.equal(dec.display, '1.52');

  assert.equal(run([...digits('123'), backspace]).display, '12');

  assert.equal(run([...digits('123'), clear]).display, '0');

  // 결과 직후(overwrite=true) 소수점은 새 입력으로 시작 ('0.'), '20.' 아님
  assert.equal(
    run([...digits('2'), op('+'), ...digits('3'), equals, { type: 'decimal' }]).display,
    '0.',
  );
});

test('AC7: 연산자 교체와 equals 후처리', () => {
  assert.equal(run([...digits('2'), op('+'), op('*'), ...digits('5'), equals]).display, '10');

  const afterEquals = run([...digits('2'), op('+'), ...digits('3'), equals]);
  assert.equal(afterEquals.pendingOp, null);
  assert.equal(afterEquals.overwrite, true);

  assert.equal(run([...digits('2'), op('+'), ...digits('3'), equals, equals]).display, '8');

  assert.equal(run([...digits('5'), equals]).display, '5');
});

test('AC8: 에러 복구', () => {
  const errored = run([...digits('5'), op('/'), ...digits('0'), equals]);
  assert.equal(errored.error, true);
  assert.equal(errored.display, ERROR);

  const recovered = reduce(errored, { type: 'digit', value: '7' });
  assert.equal(recovered.display, '7');
  assert.equal(recovered.error, false);

  assert.equal(reduce(errored, clear).display, '0');

  assert.equal(reduce(errored, percent), errored);
});
