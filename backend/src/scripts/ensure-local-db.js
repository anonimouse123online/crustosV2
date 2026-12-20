import 'dotenv/config';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const database = new URL(url);
if (!['localhost','127.0.0.1','::1'].includes(database.hostname)
  || database.searchParams.has('host')
  || database.pathname !== '/crustos_v2') {
  throw new Error('Refusing database access: development commands are restricted to the local crustos_v2 database.');
}
