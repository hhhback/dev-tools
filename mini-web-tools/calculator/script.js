import { initialState, reduce } from './calculator.js';

const display = document.getElementById('display');
const keys = document.querySelector('.keys');

let state = initialState;

function dispatch(action) {
  state = reduce(state, action);
  render();
}

function render() {
  display.textContent = state.display;
}

function actionFromButton(button) {
  if (button.dataset.digit !== undefined) {
    return { type: 'digit', value: button.dataset.digit };
  }
  if (button.dataset.op !== undefined) {
    return { type: 'operator', op: button.dataset.op };
  }
  if (button.dataset.action !== undefined) {
    return { type: button.dataset.action };
  }
  return null;
}

const keyActions = {
  '.': () => ({ type: 'decimal' }),
  '+': () => ({ type: 'operator', op: '+' }),
  '-': () => ({ type: 'operator', op: '-' }),
  '*': () => ({ type: 'operator', op: '*' }),
  '/': () => ({ type: 'operator', op: '/' }),
  '%': () => ({ type: 'percent' }),
  '=': () => ({ type: 'equals' }),
  Enter: () => ({ type: 'equals' }),
  Backspace: () => ({ type: 'backspace' }),
  Escape: () => ({ type: 'clear' }),
};

function actionFromKey(key) {
  if (key >= '0' && key <= '9') {
    return { type: 'digit', value: key };
  }
  return keyActions[key]?.() ?? null;
}

keys.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const action = actionFromButton(button);
  if (action) dispatch(action);
});

document.addEventListener('keydown', (event) => {
  const action = actionFromKey(event.key);
  if (!action) return;
  if (event.key === 'Enter' || event.key === 'Backspace') {
    event.preventDefault();
  }
  dispatch(action);
});

render();
