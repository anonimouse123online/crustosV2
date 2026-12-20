import 'dotenv/config';

if (process.env.NODE_ENV !== 'production') {
  throw new Error('Cloud Run migrations require NODE_ENV=production.');
}
if (process.env.CRUSTOS_CONFIRM_MIGRATIONS !== 'YES') {
  throw new Error('Set CRUSTOS_CONFIRM_MIGRATIONS=YES to run Prisma migrate deploy against the configured database.');
}
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');

let database;
try {
  database = new URL(process.env.DATABASE_URL);
} catch {
  throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
}
if (!['postgres:', 'postgresql:'].includes(database.protocol) || !database.pathname.slice(1)) {
  throw new Error('DATABASE_URL must include a PostgreSQL database name.');
}

const databaseName = decodeURIComponent(database.pathname.slice(1));
const cloudSqlSocket = database.searchParams.get('host')?.startsWith('/cloudsql/') === true;
const localHost = ['localhost', '127.0.0.1', '::1'].includes(database.hostname);
if (localHost && !cloudSqlSocket && !/^crustos_v2_acceptance_test_[a-f0-9]{12}$/.test(databaseName)) {
  throw new Error('Refusing a local migration target other than a uniquely named isolated acceptance database.');
}
