const localDatabaseHosts = new Set(['localhost', '127.0.0.1', '::1']);
const weakSecretMarkers = ['change-me', 'changeme', 'example', 'password', 'replace-with', 'your-secret'];

export function frontendOrigins(env = process.env) {
  return (env.FRONTEND_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);
}

function parsePostgresUrl(value) {
  let database;
  try {
    database = new URL(value);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(database.protocol) || !database.pathname.slice(1)) {
    throw new Error('DATABASE_URL must include a PostgreSQL database name.');
  }
  return database;
}

function isSecureJwtSecret(secret) {
  if (typeof secret !== 'string' || secret.length < 32 || new Set(secret).size < 12) return false;
  return !weakSecretMarkers.some(marker => secret.toLowerCase().includes(marker));
}

function assertProductionOrigins(origins) {
  if (!origins.length) throw new Error('FRONTEND_ORIGIN must contain at least one HTTPS frontend origin in production.');
  for (const origin of origins) {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error('FRONTEND_ORIGIN must contain comma-separated origin URLs without paths.');
    }
    if (parsed.protocol !== 'https:' || parsed.origin !== origin || origin === '*') {
      throw new Error('FRONTEND_ORIGIN must contain exact HTTPS origins without paths or wildcards in production.');
    }
  }
}

export function getRuntimeConfig(env = process.env) {
  const isProduction = env.NODE_ENV === 'production';
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const database = parsePostgresUrl(env.DATABASE_URL);
  const databaseName = decodeURIComponent(database.pathname.slice(1));
  if (!isProduction && (
    !localDatabaseHosts.has(database.hostname)
    || database.searchParams.has('host')
    || databaseName !== 'crustos_v2'
  )) {
    throw new Error('Development server access is restricted to the local crustos_v2 database.');
  }
  if (!isSecureJwtSecret(env.JWT_SECRET)) {
    throw new Error('JWT_SECRET must be a non-placeholder secret with at least 32 characters and 12 distinct characters.');
  }

  const origins = frontendOrigins(env);
  if (isProduction) assertProductionOrigins(origins);

  const port = Number(env.PORT || 5001);
  if (!Number.isInteger(port) || port < 0 || port > 65535 || (isProduction && port === 0)) {
    throw new Error('PORT must be an integer between 1 and 65535 in production.');
  }

  return {
    isProduction,
    databaseName,
    host: isProduction ? '0.0.0.0' : env.HOST || undefined,
    port,
    frontendOrigins: origins,
  };
}
