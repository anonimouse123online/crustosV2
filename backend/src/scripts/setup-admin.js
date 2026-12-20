import 'dotenv/config';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import bcrypt from 'bcryptjs';
import { prisma } from '../db.js';
const rl = readline.createInterface({ input, output });
try {
  const username = (await rl.question('Admin username: ')).trim();
  const fullName = (await rl.question('Admin full name: ')).trim();
  const password = await rl.question('Admin password (minimum 12 characters): ');
  if (!username || !fullName || password.length < 12) throw new Error('Username/name required and password must be at least 12 characters.');
  const record = await prisma.staffUser.create({ data: { username, fullName, passwordHash: await bcrypt.hash(password, 12), role: 'admin' } });
  console.log(`Created administrator ${record.username} (${record.id})`);
} catch (err) { console.error(err.message); process.exitCode = 1; }
finally { rl.close(); await prisma.$disconnect(); }
