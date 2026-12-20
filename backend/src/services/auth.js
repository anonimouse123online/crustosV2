import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../db.js';
import { AppError } from '../errors.js';

export function principalFromStaff(staff) {
  if (!staff || staff.status !== 'active') throw new AppError(401, 'Authentication required', 'UNAUTHENTICATED');
  return { sub: staff.id, username: staff.username, fullName: staff.fullName, role: staff.role, branchId: staff.branchId };
}

export async function login(username, password) {
  const staff = await prisma.staffUser.findUnique({ where: { username }, include: { branch: true, ownedBranch: true } });
  if (!staff || staff.status !== 'active' || !(await bcrypt.compare(password, staff.passwordHash))) {
    throw new AppError(401, 'Invalid username or password', 'INVALID_CREDENTIALS');
  }
  const user = principalFromStaff(staff);
  const token = jwt.sign(user, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });
  const operationalBranch = staff.branchId
    ? (staff.branch?.status === 'active' ? staff.branch : null)
    : (staff.ownedBranch?.status === 'active' ? staff.ownedBranch : null);
  return { token, user: { ...user, operationalBranchId: operationalBranch?.id ?? null, operationalBranchName: operationalBranch?.name ?? null, branchName: staff.branch?.name ?? null } };
}
