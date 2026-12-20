import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELD_HELP, SHIFT_REPORT_GUIDE, walkthroughReducer } from './shift-report-guidance.js';

test('walkthrough has six localized steps and can navigate, skip, and restart', () => {
  assert.equal(SHIFT_REPORT_GUIDE.en.length, 6);
  assert.equal(SHIFT_REPORT_GUIDE.ceb.length, 6);
  assert.ok(SHIFT_REPORT_GUIDE.en.every(step => step.title && step.body && step.target));
  assert.ok(FIELD_HELP.beginning.en && FIELD_HELP.beginning.ceb);
  let state = walkthroughReducer({ open: false, step: 0 }, { type: 'open' });
  assert.deepEqual(state, { open: true, step: 0 });
  state = walkthroughReducer(state, { type: 'next', lastStep: 5 });
  assert.deepEqual(state, { open: true, step: 1 });
  state = walkthroughReducer(state, { type: 'previous' });
  assert.deepEqual(state, { open: true, step: 0 });
  state = walkthroughReducer(state, { type: 'skip' });
  assert.deepEqual(state, { open: false, step: 0 });
  assert.deepEqual(walkthroughReducer(state, { type: 'restart' }), { open: true, step: 0 });
});
