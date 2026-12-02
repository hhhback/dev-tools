export const ERROR = 'Error';

export function normalize(n) {
  return Number(n.toPrecision(12));
}

export function operate(op, a, b) {
  if (op === '/' && b === 0) return ERROR;

  let result;
  switch (op) {
    case '+':
      result = a + b;
      break;
    case '-':
      result = a - b;
      break;
    case '*':
      result = a * b;
      break;
    case '/':
      result = a / b;
      break;
  }
  return normalize(result);
}

export const initialState = {
  display: '0',
  accumulator: null,
  pendingOp: null,
  overwrite: true,
  error: false,
  lastOp: null,
  lastOperand: null,
};

const errorState = { ...initialState, display: ERROR, error: true };

export function reduce(state, action) {
  if (state.error) {
    if (action.type === 'clear') return { ...initialState };
    if (action.type === 'digit') {
      return { ...initialState, display: action.value, overwrite: false };
    }
    return state;
  }

  switch (action.type) {
    case 'digit': {
      if (state.overwrite) {
        return { ...state, display: action.value, overwrite: false };
      }
      if (state.display === '0') {
        return { ...state, display: action.value };
      }
      return { ...state, display: state.display + action.value };
    }

    case 'decimal': {
      if (state.overwrite) {
        return { ...state, display: '0.', overwrite: false };
      }
      if (!state.display.includes('.')) {
        return { ...state, display: state.display + '.' };
      }
      return state;
    }

    case 'operator': {
      if (state.pendingOp && !state.overwrite) {
        const result = operate(state.pendingOp, state.accumulator, Number(state.display));
        if (result === ERROR) return { ...errorState };
        return {
          ...state,
          accumulator: result,
          display: String(result),
          pendingOp: action.op,
          overwrite: true,
        };
      }
      if (state.pendingOp && state.overwrite) {
        return { ...state, pendingOp: action.op, overwrite: true };
      }
      return {
        ...state,
        accumulator: Number(state.display),
        pendingOp: action.op,
        overwrite: true,
      };
    }

    case 'equals': {
      let result;
      let lastOp;
      let lastOperand;
      if (state.pendingOp) {
        result = operate(state.pendingOp, state.accumulator, Number(state.display));
        lastOp = state.pendingOp;
        lastOperand = Number(state.display);
      } else if (state.lastOp) {
        result = operate(state.lastOp, Number(state.display), state.lastOperand);
        lastOp = state.lastOp;
        lastOperand = state.lastOperand;
      } else {
        return state;
      }

      if (result === ERROR) return { ...errorState };
      return {
        ...state,
        display: String(result),
        accumulator: result,
        pendingOp: null,
        overwrite: true,
        lastOp,
        lastOperand,
      };
    }

    case 'percent': {
      return {
        ...state,
        display: String(normalize(Number(state.display) / 100)),
        overwrite: true,
      };
    }

    case 'negate': {
      return {
        ...state,
        display: String(normalize(-Number(state.display))),
      };
    }

    case 'backspace': {
      if (state.overwrite) return state;
      let next = state.display.slice(0, -1);
      if (next === '' || next === '-') next = '0';
      return { ...state, display: next };
    }

    case 'clear': {
      return { ...initialState };
    }

    default:
      return state;
  }
}
