import jwt from 'jsonwebtoken';
import { AppError } from '../errors.js';
import { prisma } from '../db.js';
import { principalFromStaff } from '../services/auth.js';

export async function getAuthorizedBranches(db, user) {
  const where = { status: 'active' };
  if (user.role === 'admin') return db.branch.findMany({ where, orderBy: { name: 'asc' } });
  if (user.role === 'owner') {
    const memberships = [{ ownerId: user.sub }];
    if (user.assignedBranchId) memberships.push({ id: user.assignedBranchId, OR: [{ ownerId: null }, { ownerId: user.sub }] });
    where.OR = memberships;
    const branches = await db.branch.findMany({ where, orderBy: { name: 'asc' } });
    const explicitId = user.assignedBranchId || user.ownedBranchId;
    if (explicitId) return branches.filter(branch => branch.id === explicitId);
    return branches.length === 1 ? branches : [];
  } else {
    if (!user.assignedBranchId) return [];
    where.id = user.assignedBranchId;
  }
  return db.branch.findMany({ where, orderBy: { name: 'asc' } });
}

export function getOperationalBranchId(user) {
  // branchId is request/view context (for example X-Branch-Context). It must
  // never be used as proof of the account's operational assignment.
  const assignedBranchId = user?.assignedBranchId || user?.operationalBranchId || user?.ownedBranchId;
  if (assignedBranchId && user.authorizedBranchIds?.includes(assignedBranchId)) return assignedBranchId;
  if (user?.role === 'owner' && user.authorizedBranchIds?.length === 1) return user.authorizedBranchIds[0];
  return null;
}

export function assertOperationalBranchAccess(user, branchId) {
  const operationalBranchId = getOperationalBranchId(user);
  if (!operationalBranchId) throw new AppError(403, 'This account has no valid assigned operational bakery.', 'OPERATIONAL_BRANCH_REQUIRED');
  if (branchId !== operationalBranchId || !(user?.authorizedBranchIds || []).includes(branchId)) {
    throw new AppError(403, 'Import operations are limited to the account assigned bakery.', 'BRANCH_FORBIDDEN');
  }
  return operationalBranchId;
}

export function authenticate(req, _res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return next(new AppError(401, 'Authentication required', 'UNAUTHENTICATED'));
  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET);
    prisma.staffUser.findUnique({ where: { id: claims.sub }, include: { branch: true, ownedBranch: true } }).then(async staff => {
      const principal = principalFromStaff(staff);
      const user = { ...principal, assignedBranchId: staff.branchId, ownedBranchId: staff.ownedBranch?.id ?? null, branchId: null, branchName: null, authorizedBranchIds: [] };
      const authorizedBranches = await getAuthorizedBranches(prisma, user);
      user.authorizedBranchIds = authorizedBranches.map(branch => branch.id);
      user.operationalBranchId = getOperationalBranchId(user);
      const operationalBranch = authorizedBranches.find(branch => branch.id === user.operationalBranchId) || null;
      user.operationalBranchName = operationalBranch?.name ?? null;
      // Keep legacy branch-scoped operational handlers on the account's bakery.
      user.branchId = user.operationalBranchId;
      user.branchName = user.operationalBranchName;
      const requestedBranchId = req.get('x-branch-context') || null;
      if (requestedBranchId) {
        const selected = authorizedBranches.find(branch => branch.id === requestedBranchId);
        if (user.role === 'admin') {
          if (!selected) throw new AppError(403, 'The viewed branch is not available to this account.', 'BRANCH_FORBIDDEN');
          user.viewedBranchId = selected.id;
          user.viewedBranchName = selected.name;
        } else if (!selected || selected.id !== user.operationalBranchId) {
          throw new AppError(403, 'Branch switching is not permitted for this account.', 'BRANCH_FORBIDDEN');
        }
      }
      req.user = user;
      next();
    }).catch(next);
  } catch { next(new AppError(401, 'Invalid or expired session', 'UNAUTHENTICATED')); }
}
export const allowRoles = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(new AppError(403, 'Permission denied', 'FORBIDDEN'));
  next();
};
export function assertBranchRecordAccess(user, branchId) {
  if (user?.role === 'admin') return;
  if (!user?.branchId || branchId !== user.branchId) throw new AppError(403, 'Branch access denied', 'BRANCH_FORBIDDEN');
}
export function branchScope(req, modelBranchId) {
  assertBranchRecordAccess(req.user, modelBranchId);
}

export function requireBranchRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return next(new AppError(403, 'Permission denied', 'FORBIDDEN'));
    if (req.user.role !== 'admin' && !req.user.branchId) return next(new AppError(403, 'Branch assignment required', 'BRANCH_FORBIDDEN'));
    next();
  };
}
