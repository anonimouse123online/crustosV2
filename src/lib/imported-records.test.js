import test from 'node:test';
import assert from 'node:assert/strict';
import { filterProductsForImport, filterReportsForImport, isConfirmedImportRecords } from './imported-records.js';

test('confirmed import filters select persisted product/report IDs and clear back to full lists', () => {
  const products = [{ id: 'imported' }, { id: 'unrelated' }];
  const reports = [{ id: 'saved-report' }, { id: 'other-report' }];
  const records = { job_id: 'job-1', status: 'confirmed', products: [{ id: 'imported' }], reports: [{ id: 'saved-report' }] };
  assert.deepEqual(filterProductsForImport(products, records, 'job-1'), [{ id: 'imported' }]);
  assert.deepEqual(filterReportsForImport(reports, records, 'job-1'), [{ id: 'saved-report' }]);
  assert.deepEqual(filterProductsForImport(products, records, ''), products);
  assert.deepEqual(filterReportsForImport(reports, records, ''), reports);
  assert.deepEqual(filterProductsForImport(products, records, 'different-job'), []);
  assert.equal(isConfirmedImportRecords({ id: 'job-1', status: 'review_ready' }, records), false);
  assert.equal(isConfirmedImportRecords({ id: 'job-1', status: 'confirmed' }, records), true);
});
