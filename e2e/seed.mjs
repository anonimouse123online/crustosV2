import { createRequire } from 'node:module';
import { prisma } from '../backend/src/db.js';

const requireBackend = createRequire(new URL('../backend/package.json', import.meta.url));
const bcrypt = requireBackend('bcryptjs');

const accounts = JSON.parse(process.env.E2E_TEST_ACCOUNTS_JSON || '{}');
for (const role of ['admin', 'owner', 'manager', 'cashier', 'production_staff']) {
  if (!accounts[role]?.username || !accounts[role]?.password) throw new Error(`Missing synthetic ${role} test account configuration`);
}

try {
  const alpha = await prisma.branch.create({
    data: {
      name: 'E2E Alpha Bakery',
      code: `E2E-A-${process.env.E2E_RUN_ID.slice(-8).toUpperCase()}`,
      shiftReportingStartDate: new Date('2020-01-01T00:00:00.000Z'),
      morningShiftEnabled: true,
      nightShiftEnabled: true,
    },
  });
  const beta = await prisma.branch.create({
    data: {
      name: 'E2E Beta Bakery',
      code: `E2E-B-${process.env.E2E_RUN_ID.slice(-8).toUpperCase()}`,
      shiftReportingStartDate: new Date('2020-01-01T00:00:00.000Z'),
      morningShiftEnabled: true,
      nightShiftEnabled: true,
    },
  });

  const makeUser = async (role, branchId) => prisma.staffUser.create({
    data: {
      fullName: `Synthetic ${role} account`,
      username: accounts[role].username,
      passwordHash: await bcrypt.hash(accounts[role].password, 10),
      role,
      branchId,
      status: 'active',
    },
  });
  const admin = await makeUser('admin', alpha.id);
  const owner = await makeUser('owner', alpha.id);
  const manager = await makeUser('manager', alpha.id);
  const cashier = await makeUser('cashier', alpha.id);
  const productionStaff = await makeUser('production_staff', alpha.id);
  await prisma.branch.update({ where: { id: alpha.id }, data: { ownerId: owner.id } });

  const pandesal = await prisma.product.create({
    data: { name: 'E2E Pandesal', sku: `E2E-P-${process.env.E2E_RUN_ID.slice(-8)}`, sellingPrice: '10.00', costPrice: '4.00', unit: 'piece', branchId: alpha.id, status: 'active' },
  });
  const ensaymada = await prisma.product.create({
    data: { name: 'E2E Ensaymada', sku: `E2E-E-${process.env.E2E_RUN_ID.slice(-8)}`, sellingPrice: '7.50', costPrice: '3.00', unit: 'piece', branchId: alpha.id, status: 'active' },
  });
  const editableProduct = await prisma.product.create({
    data: { name: 'E2E Editable Loaf', sku: `E2E-EDIT-${process.env.E2E_RUN_ID.slice(-8)}`, sellingPrice: '18.00', costPrice: '8.00', unit: 'piece', branchId: alpha.id, status: 'active' },
  });
  const betaProduct = await prisma.product.create({
    data: { name: 'E2E Branch B Roll', sku: `E2E-BP-${process.env.E2E_RUN_ID.slice(-8)}`, sellingPrice: '25.00', unit: 'piece', branchId: beta.id, status: 'active' },
  });
  const flour = await prisma.ingredient.create({
    data: { name: 'E2E Flour', sku: `E2E-F-${process.env.E2E_RUN_ID.slice(-8)}`, unit: 'kg', branchId: alpha.id, status: 'active', currentStock: '20.0000', reorderPoint: '5.0000', safetyStock: '2.0000' },
  });
  await prisma.branchInventoryBalance.create({
    data: { branchId: alpha.id, ingredientId: flour.id, quantity: '20.0000', reorderPoint: '5.0000', safetyStock: '2.0000', isReconciled: true, reconciledAt: new Date(), reconciledById: admin.id },
  });
  await prisma.appSetting.create({ data: { companyName: 'Crustos Synthetic E2E', taxRate: '12.000', currency: 'PHP', currencySymbol: '₱' } });

  console.log(JSON.stringify({
    branchAlpha: { id: alpha.id, name: alpha.name },
    branchBeta: { id: beta.id, name: beta.name },
    users: {
      admin: { id: admin.id }, owner: { id: owner.id }, manager: { id: manager.id },
      cashier: { id: cashier.id }, production_staff: { id: productionStaff.id },
    },
    products: {
      pandesal: { id: pandesal.id, name: pandesal.name, price: '10.00' },
      ensaymada: { id: ensaymada.id, name: ensaymada.name, price: '7.50' },
      editable: { id: editableProduct.id, name: editableProduct.name, price: '18.00' },
      betaProduct: { id: betaProduct.id, name: betaProduct.name },
    },
    ingredient: { id: flour.id, name: flour.name, initialQuantity: '20.0000' },
  }));
} finally {
  await prisma.$disconnect();
}
