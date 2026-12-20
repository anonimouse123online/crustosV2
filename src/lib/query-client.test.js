import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountQueryClient } from './query-client.js';

test('operational cache is isolated when authenticated account identity changes', () => {
  const ownerA = createAccountQueryClient();
  ownerA.setQueryData(['purchase_orders'], [{ id: 'private-A' }]);
  ownerA.setQueryData(['production_orders'], [{ id: 'production-A' }]);

  const ownerB = createAccountQueryClient();
  const superAdmin = createAccountQueryClient();
  assert.equal(ownerB.getQueryData(['purchase_orders']), undefined);
  assert.equal(ownerB.getQueryData(['production_orders']), undefined);
  assert.equal(superAdmin.getQueryData(['purchase_orders']), undefined);
  assert.deepEqual(ownerA.getQueryData(['purchase_orders']), [{ id: 'private-A' }]);

  ownerA.clear();
  ownerB.clear();
  superAdmin.clear();
});
