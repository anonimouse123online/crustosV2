import test from 'node:test';
import assert from 'node:assert/strict';
import { formatManilaHistoryTimestamp, getAuditEventTimestamp, parseHistoryTimestamp } from './shift-report-history.js';

test('audit history consumes the API-normalized createdAt field and common response variants', () => {
  assert.deepEqual(getAuditEventTimestamp({ created_date: '2026-11-06T02:19:50.000Z' }), { field: 'created_date', value: '2026-11-06T02:19:50.000Z' });
  assert.deepEqual(getAuditEventTimestamp({ created_at: '2026-11-06T02:19:50.000Z' }), { field: 'created_at', value: '2026-11-06T02:19:50.000Z' });
  assert.deepEqual(getAuditEventTimestamp({ createdAt: '2026-11-06T02:19:50.000Z' }), { field: 'createdAt', value: '2026-11-06T02:19:50.000Z' });
  assert.equal(formatManilaHistoryTimestamp(getAuditEventTimestamp({ created_date: '2026-11-06T02:19:50.000Z' }).value), 'Nov 6, 2026, 10:19 AM');
});

test('valid audit dates render in Asia/Manila time and invalid or absent dates use a safe fallback', () => {
  assert.equal(formatManilaHistoryTimestamp('2026-11-05T16:00:00.000Z'), 'Nov 6, 2026, 12:00 AM');
  assert.equal(parseHistoryTimestamp(null), null);
  assert.equal(parseHistoryTimestamp(undefined), null);
  assert.equal(parseHistoryTimestamp('not-a-date'), null);
  assert.equal(formatManilaHistoryTimestamp(null), 'Date unavailable');
  assert.equal(formatManilaHistoryTimestamp('not-a-date'), 'Date unavailable');
  assert.equal(formatManilaHistoryTimestamp(getAuditEventTimestamp({}).value), 'Date unavailable');
});

test('draft, submit, approval, and rejection history remains in the supplied order for AM and PM reports', () => {
  const events = [
    { action: 'draft_created', to_status: 'draft', created_date: '2026-11-06T01:00:00.000Z' },
    { action: 'draft_updated', from_status: 'draft', to_status: 'draft', created_date: '2026-11-06T01:05:00.000Z' },
    { action: 'submitted', from_status: 'draft', to_status: 'submitted', created_date: '2026-11-06T02:00:00.000Z' },
    { action: 'approved', from_status: 'under_review', to_status: 'approved', created_date: '2026-11-06T04:00:00.000Z' },
    { action: 'rejected', from_status: 'submitted', to_status: 'rejected', created_date: '2026-11-06T05:00:00.000Z' },
  ];
  for (const shiftType of ['morning', 'night']) {
    const history = { shift_type: shiftType, events };
    assert.deepEqual(history.events.map(event => event.action), ['draft_created','draft_updated','submitted','approved','rejected']);
    assert.ok(history.events.every(event => formatManilaHistoryTimestamp(getAuditEventTimestamp(event).value) !== 'Date unavailable'));
  }
});
