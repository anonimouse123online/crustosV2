import { z } from 'zod';
import { AppError } from '../errors.js';
import { assertBranchRecordAccess } from '../middleware/auth.js';

const rowSchema = z.object({
  branchId: z.string().min(1),
  checkDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a business date in YYYY-MM-DD format.'),
  idempotencyKey: z.string().uuid(),
  itemType: z.literal('ingredient'),
  itemId: z.string().min(1),
  itemNameSnapshot: z.string().trim().min(1).max(200),
  unit: z.string().trim().min(1).max(40),
  beginningQty: z.number().nonnegative().max(9999999999.9999),
  endingQty: z.number().nonnegative().max(9999999999.9999),
  notes: z.string().max(2000).nullable().optional(),
}).strict();

export function normalizedBusinessDate(value) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new AppError(400, 'Invalid business date.', 'INVALID_CHECK_DATE');
  return date;
}

export async function createDailyChecks(tx, user, rows, assertBranchOwner) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 1000) throw new AppError(400, 'Submit between 1 and 1000 daily checks.');
  const parsed = z.array(rowSchema).safeParse(rows);
  if (!parsed.success) throw new AppError(400, parsed.error.issues[0]?.message || 'Daily check data is invalid.', 'INVALID_DAILY_CHECK');
  const inputs = parsed.data;
  const first = inputs[0];
  if (inputs.some(row => row.branchId !== first.branchId || row.checkDate !== first.checkDate)) throw new AppError(400, 'A daily check submission must contain one branch and one business date.');
  if (new Set(inputs.map(row => row.itemId)).size !== inputs.length) throw new AppError(400, 'Each ingredient may be recorded only once per business date.');
  for (const row of inputs) normalizedBusinessDate(row.checkDate);
  const operationalBranchId = user.operationalBranchId || user.branchId;
  if (!operationalBranchId) throw new AppError(403, 'This account has no valid operational bakery assignment.', 'OPERATIONAL_BRANCH_REQUIRED');
  if (first.branchId !== operationalBranchId) throw new AppError(403, 'Daily checks are limited to the account operational bakery.', 'BRANCH_FORBIDDEN');
  assertBranchRecordAccess(user, first.branchId);
  await assertBranchOwner(user, first.branchId, tx);

  const keys = inputs.map(row => `${row.idempotencyKey}:${first.branchId}:${row.itemId}`);
  const prior = await tx.inventoryCheck.findMany({ where: { idempotencyKey: { in: keys } } });
  if (prior.length) {
    const sameSubmission = prior.length === inputs.length && inputs.every(row => {
      const saved = prior.find(check => check.idempotencyKey === `${row.idempotencyKey}:${first.branchId}:${row.itemId}`);
      return saved && saved.branchId === first.branchId && saved.itemId === row.itemId && saved.itemType === row.itemType
        && saved.businessDate.getTime() === normalizedBusinessDate(row.checkDate).getTime()
        && Number(saved.beginningQty) === row.beginningQty && Number(saved.endingQty) === row.endingQty && saved.unit === row.unit;
    });
    if (sameSubmission) return { records: prior, duplicate: true };
    throw new AppError(409, 'This daily check retry does not match the original submission.', 'IDEMPOTENCY_KEY_REUSED');
  }

  const checkDate = normalizedBusinessDate(first.checkDate);
  const itemIds = inputs.map(row => row.itemId);
  const [ingredients, existing] = await Promise.all([
    tx.ingredient.findMany({ where: { id: { in: itemIds }, status: 'active', OR: [{ branchId: null }, { branchId: first.branchId }] }, select: { id: true, name: true, unit: true } }),
    tx.inventoryCheck.findMany({ where: { branchId: first.branchId, itemType: 'ingredient', itemId: { in: itemIds }, businessDate: checkDate } }),
  ]);
  if (existing.length) throw new AppError(409, 'A daily check already exists for one or more ingredients on this date. Refresh the page before making corrections.', 'DAILY_CHECK_EXISTS');
  if (ingredients.length !== itemIds.length) throw new AppError(403, 'One or more ingredients are unavailable to this branch.', 'BRANCH_FORBIDDEN');
  const byId = new Map(ingredients.map(item => [item.id, item]));
  const records = [];
  for (const row of inputs) {
    const ingredient = byId.get(row.itemId);
    if (ingredient.unit !== row.unit) throw new AppError(400, `The count unit for ${ingredient.name} must be ${ingredient.unit}.`, 'INVENTORY_UNIT_MISMATCH');
    records.push(await tx.inventoryCheck.create({ data: {
      idempotencyKey: `${row.idempotencyKey}:${first.branchId}:${row.itemId}`,
      branchId: first.branchId, checkDate, businessDate: checkDate, itemType: 'ingredient', itemId: ingredient.id,
      itemNameSnapshot: ingredient.name, unit: ingredient.unit, beginningQty: row.beginningQty,
      endingQty: row.endingQty, variance: row.endingQty - row.beginningQty,
      recordedBy: user.sub, notes: row.notes ?? null,
    } }));
  }
  return { records, duplicate: false };
}
