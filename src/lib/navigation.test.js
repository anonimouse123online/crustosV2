import test from 'node:test';
import assert from 'node:assert/strict';
import { getVisibleNavItems } from './navigation.js';

const navItems = [
  { label: 'Dashboard' }, { label: 'Global Dashboard' }, { label: 'Point of Sale' },
  { label: 'Shift Reports' }, { label: 'Branches' }, { label: 'Analytics' },
  { label: 'Recipes & BOM' },
];

test('global dashboard and branch oversight navigation are Super Admin only', () => {
  const adminLabels = getVisibleNavItems(navItems, 'admin').map(item => item.label);
  assert.ok(adminLabels.includes('Global Dashboard'));
  assert.ok(adminLabels.includes('Branches'));
  for (const role of ['owner','manager','cashier','production_staff']) {
    const labels = getVisibleNavItems(navItems, role).map(item => item.label);
    assert.equal(labels.includes('Global Dashboard'), false, `${role} must not see global dashboard`);
    assert.equal(labels.includes('Branches'), false, `${role} must not see branch oversight`);
  }
});

test('normal bakery accounts keep the authorized branch operational navigation', () => {
  for (const role of ['owner','manager']) {
    const labels = getVisibleNavItems(navItems, role).map(item => item.label);
    for (const expected of ['Dashboard','Point of Sale','Shift Reports','Analytics']) assert.ok(labels.includes(expected));
  }
});

test('production staff keep access to recipes without production-order navigation', () => {
  const labels = getVisibleNavItems(navItems, 'production_staff').map(item => item.label);
  assert.ok(labels.includes('Recipes & BOM'));
  assert.equal(labels.includes('Production Orders'), false);
  assert.equal(labels.includes('Production'), false);
});

test('attendance navigation uses the label permitted for each attendance role', () => {
  const attendance = [
    { label: 'My Attendance', roles: ['cashier'] },
    { label: 'Staff Attendance', roles: ['owner'] },
    { label: 'Attendance', roles: ['admin'] },
  ];
  assert.deepEqual(getVisibleNavItems(attendance, 'cashier').map(item => item.label), ['My Attendance']);
  assert.deepEqual(getVisibleNavItems(attendance, 'owner').map(item => item.label), ['Staff Attendance']);
  assert.deepEqual(getVisibleNavItems(attendance, 'admin').map(item => item.label), ['Attendance']);
  assert.deepEqual(getVisibleNavItems(attendance, 'manager'), []);
});
