import test from 'node:test';
import assert from 'node:assert/strict';
import { createPausableTimer, resolveToastDuration, resolveToastType, toastReducer } from './toast-utils.js';

function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => now,
    setTimeout(callback, delay) {
      const id = nextId++;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    advance(ms) {
      now += ms;
      while (true) {
        const due = [...timers.entries()].filter(([, item]) => item.at <= now).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        due[1].callback();
      }
    },
    pending: () => timers.size,
  };
}

test('toast durations match success, error, warning, and information defaults', () => {
  assert.equal(resolveToastDuration('success'), 4000);
  assert.equal(resolveToastDuration('error'), 6000);
  assert.equal(resolveToastDuration('warning'), 6000);
  assert.equal(resolveToastDuration('info'), 5000);
  assert.equal(resolveToastType({ title: 'Branch owner created and assigned' }), 'success');
  assert.equal(resolveToastType({ title: 'Could not assign branch owner' }), 'error');
});

test('hover pause and resume preserves the remaining timeout', () => {
  const clock = fakeClock();
  let dismissed = 0;
  const timer = createPausableTimer(() => { dismissed += 1; }, 4000, clock);
  clock.advance(1500);
  timer.pause();
  assert.equal(timer.getRemaining(), 2500);
  clock.advance(9000);
  assert.equal(dismissed, 0);
  timer.resume();
  clock.advance(2499);
  assert.equal(dismissed, 0);
  clock.advance(1);
  assert.equal(dismissed, 1);
  assert.equal(clock.pending(), 0);
});

test('independent timers dismiss only their own notification', () => {
  const clock = fakeClock();
  const dismissed = [];
  const first = createPausableTimer(() => dismissed.push('first'), 4000, clock);
  const second = createPausableTimer(() => dismissed.push('second'), 6000, clock);
  clock.advance(4000);
  assert.deepEqual(dismissed, ['first']);
  second.clear();
  clock.advance(3000);
  assert.deepEqual(dismissed, ['first']);
  assert.equal(clock.pending(), 0);
});

test('dismissing and removing one toast leaves unrelated notifications open', () => {
  const state = { toasts: [{ id: 'one', open: true }, { id: 'two', open: true }] };
  const dismissed = toastReducer(state, { type: 'DISMISS_TOAST', toastId: 'one' });
  assert.equal(dismissed.toasts.find(item => item.id === 'one').open, false);
  assert.equal(dismissed.toasts.find(item => item.id === 'two').open, true);
  const removed = toastReducer(dismissed, { type: 'REMOVE_TOAST', toastId: 'one' });
  assert.deepEqual(removed.toasts, [{ id: 'two', open: true }]);
});
