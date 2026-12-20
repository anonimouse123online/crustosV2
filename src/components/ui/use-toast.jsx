import { useEffect, useState } from 'react';
import { resolveToastDuration, resolveToastType, toastReducer } from '@/lib/toast-utils';

const EXIT_ANIMATION_MS = 260;

function exitAnimationDuration() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : EXIT_ANIMATION_MS;
}

const actionTypes = {
  ADD_TOAST: 'ADD_TOAST',
  UPDATE_TOAST: 'UPDATE_TOAST',
  DISMISS_TOAST: 'DISMISS_TOAST',
  REMOVE_TOAST: 'REMOVE_TOAST',
};

let count = 0;
const removeTimeouts = new Map();
const listeners = [];
let memoryState = { toasts: [] };

function genId() {
  count += 1;
  return `toast-${count}`;
}

function dispatch(action) {
  if (action.type === actionTypes.DISMISS_TOAST) {
    const targets = memoryState.toasts.filter(toast => (!action.toastId || toast.id === action.toastId) && toast.open);
    for (const toast of targets) {
      if (removeTimeouts.has(toast.id)) continue;
      const timeout = setTimeout(() => {
        removeTimeouts.delete(toast.id);
        dispatch({ type: actionTypes.REMOVE_TOAST, toastId: toast.id });
      }, exitAnimationDuration());
      removeTimeouts.set(toast.id, timeout);
    }
  } else if (action.type === actionTypes.REMOVE_TOAST) {
    const timeout = removeTimeouts.get(action.toastId);
    if (timeout) clearTimeout(timeout);
    removeTimeouts.delete(action.toastId);
  }

  const previousToastIds = new Set(memoryState.toasts.map(item => item.id));
  memoryState = toastReducer(memoryState, action);
  const currentToastIds = new Set(memoryState.toasts.map(item => item.id));
  for (const toastId of previousToastIds) {
    if (currentToastIds.has(toastId)) continue;
    const timeout = removeTimeouts.get(toastId);
    if (timeout) clearTimeout(timeout);
    removeTimeouts.delete(toastId);
  }
  listeners.forEach(listener => listener(memoryState));
}

function toast(props = {}) {
  const id = genId();
  const type = resolveToastType(props);
  const duration = Number.isFinite(props.duration) ? Math.max(0, props.duration) : resolveToastDuration(type);

  const update = nextProps => dispatch({
    type: actionTypes.UPDATE_TOAST,
    toast: { ...nextProps, id },
  });
  const dismiss = () => dispatch({ type: actionTypes.DISMISS_TOAST, toastId: id });

  dispatch({
    type: actionTypes.ADD_TOAST,
    toast: {
      ...props,
      id,
      type,
      duration,
      open: true,
      onOpenChange: open => { if (!open) dismiss(); },
    },
  });

  return { id, dismiss, update };
}

function dismissToast(toastId) {
  dispatch({ type: actionTypes.DISMISS_TOAST, toastId });
}

function useToast() {
  const [state, setState] = useState(memoryState);

  useEffect(() => {
    listeners.push(setState);
    return () => {
      const index = listeners.indexOf(setState);
      if (index >= 0) listeners.splice(index, 1);
    };
  }, []);

  return { ...state, toast, dismiss: dismissToast };
}

export { useToast, toast };
