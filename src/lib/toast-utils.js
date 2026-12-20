/** @param {{ type?: string, variant?: string, title?: string }} [options] */
export function resolveToastType({ type, variant, title } = {}) {
  if (type === 'success' || type === 'error' || type === 'warning' || type === 'info') return type;
  if (variant === 'success') return 'success';
  if (variant === 'destructive' || variant === 'error') return 'error';
  if (variant === 'warning') return 'warning';
  if (variant === 'info' || variant === 'information') return 'info';

  const text = String(title || '').toLowerCase();
  if (/could not|failed|error|unavailable|invalid|denied/.test(text)) return 'error';
  if (/warning|low stock|overdue|discrepancy/.test(text)) return 'warning';
  if (/success|saved|created|updated|complete|recorded|deleted|removed|assigned|imported|ready|received|submitted|approved|activated|sent|added|generated|reconciled|processed|marked as/.test(text)) return 'success';
  return 'info';
}

export function resolveToastDuration(type) {
  if (type === 'success') return 4000;
  if (type === 'error' || type === 'warning') return 6000;
  return 5000;
}

export function toastReducer(state, action) {
  switch (action.type) {
    case 'ADD_TOAST':
      return { ...state, toasts: [action.toast, ...state.toasts].slice(0, 20) };
    case 'UPDATE_TOAST':
      return { ...state, toasts: state.toasts.map(toast => toast.id === action.toast.id ? { ...toast, ...action.toast } : toast) };
    case 'DISMISS_TOAST':
      return { ...state, toasts: state.toasts.map(toast => (!action.toastId || toast.id === action.toastId) ? { ...toast, open: false } : toast) };
    case 'REMOVE_TOAST':
      return { ...state, toasts: state.toasts.filter(toast => toast.id !== action.toastId) };
    default:
      return state;
  }
}

export function createPausableTimer(callback, duration, scheduler = {}) {
  const now = scheduler.now || Date.now;
  const setTimer = scheduler.setTimeout || setTimeout;
  const clearTimer = scheduler.clearTimeout || clearTimeout;
  let remaining = Math.max(0, duration);
  let startedAt = 0;
  let timer = null;

  const resume = () => {
    if (timer !== null) return;
    startedAt = now();
    timer = setTimer(() => {
      timer = null;
      remaining = 0;
      callback();
    }, remaining);
  };
  const pause = () => {
    if (timer === null) return;
    clearTimer(timer);
    timer = null;
    remaining = Math.max(0, remaining - (now() - startedAt));
  };
  const clear = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  resume();
  return { pause, resume, clear, getRemaining: () => remaining };
}
