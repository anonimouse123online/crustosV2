import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPeso, formatPesoCents, parsePesoCents } from './shift-report-currency.js';

test('peso currency formatting handles exact cents and negative discrepancies', () => {
  assert.equal(parsePesoCents('20.05'), 2005n);
  assert.equal(parsePesoCents('-0.45'), -45n);
  assert.equal(parsePesoCents('1.005'), null);
  assert.equal(formatPesoCents(2005n), '₱20.05');
  assert.equal(formatPesoCents(-45n), '−₱0.45');
  assert.equal(formatPeso('12.30'), '₱12.30');
  assert.equal(formatPeso(null), 'Not counted');
});
