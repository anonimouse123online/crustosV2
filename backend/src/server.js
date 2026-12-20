import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { app } from './app.js';
import { logger } from './logger.js';
import { prisma } from './db.js';
import { recoverSpreadsheetImports } from './services/spreadsheet-import-queue.js';
import { purgeExpiredImportSources } from './services/spreadsheet-import-retention.js';
const requestedPort = Number(process.env.PORT || 5001);
const host = process.env.HOST || undefined;
if (!process.env.DATABASE_URL || !process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  logger.error('DATABASE_URL and a JWT_SECRET of at least 32 characters are required'); process.exit(1);
}
try {
  const database = new URL(process.env.DATABASE_URL);
  if (!['localhost','127.0.0.1','::1'].includes(database.hostname) || !/^\/crustos_v2$/.test(database.pathname)) {
    throw new Error('Only the local crustos_v2 development database is allowed');
  }
} catch (error) {
  logger.error({ message: error.message }, 'Refusing non-local or invalid database configuration'); process.exit(1);
}

function localHostFor(address) {
  const boundHost = host || address.address;
  if (boundHost === '0.0.0.0' || boundHost === '::' || boundHost === '::1') return 'localhost';
  return boundHost.includes(':') ? `[${boundHost}]` : boundHost;
}

function findListenerPid(port) {
  if (process.platform === 'win32') {
    const result = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
    for (const line of result.stdout?.split(/\r?\n/) ?? []) {
      const match = line.match(/^\s*TCP\s+\S+:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$/i);
      if (match && Number(match[1]) === port) return Number(match[2]);
    }
    return null;
  }

  const result = spawnSync('lsof', [`-tiTCP:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
  const pid = Number(result.stdout?.trim().split(/\s+/)[0]);
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

function printStartupBanner({ url, apiBaseUrl, healthUrl, databaseStatus }) {
  console.log([
    '',
    '=========================================',
    '          CRUSTOS V2 BACKEND',
    '=========================================',
    '',
    'Status:        Running',
    `Server URL:    ${url}`,
    `API Base URL:  ${apiBaseUrl}`,
    `Health Check:  ${healthUrl}`,
    'Database:      PostgreSQL (crustos_v2)',
    `DB Status:     ${databaseStatus}`,
    '',
    '=========================================',
    '',
  ].join('\n'));
}

if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) {
  logger.error({ requestedPort }, 'Invalid backend port');
  process.exit(1);
}

const server = host ? app.listen(requestedPort, host) : app.listen(requestedPort);
server.once('listening', async () => {
  const address = server.address();
  if (!address || typeof address === 'string') {
    logger.error({ address }, 'Crustos API listener returned an unsupported address');
    return;
  }

  const urlHost = localHostFor(address);
  const baseUrl = `http://${urlHost}:${address.port}`;
  let databaseStatus = 'Unavailable';
  try {
    await prisma.$queryRaw`SELECT 1`;
    databaseStatus = 'Connected';
  } catch (error) {
    logger.error({ database: 'crustos_v2', errorCode: error.code }, 'PostgreSQL readiness check failed');
  }

  logger.info({ port: address.port, url: baseUrl, database: databaseStatus }, 'Crustos API listening');
  printStartupBanner({
    url: baseUrl,
    apiBaseUrl: `${baseUrl}/api`,
    healthUrl: `${baseUrl}/api/health`,
    databaseStatus,
  });
  if (databaseStatus === 'Connected') {
    recoverSpreadsheetImports().catch(error => logger.error({ message: error.message }, 'Could not recover queued spreadsheet imports'));
    const sourceCleanupTimer = setInterval(() => purgeExpiredImportSources().catch(error => logger.error({ message: error.message }, 'Could not purge expired spreadsheet sources')), 6 * 60 * 60 * 1000);
    sourceCleanupTimer.unref();
  }
});

server.on('error', error => {
  const urlHost = host && !['0.0.0.0', '::'].includes(host) ? host : 'localhost';
  const url = `http://${urlHost.includes(':') ? `[${urlHost}]` : urlHost}:${requestedPort}`;
  if (error.code === 'EADDRINUSE') {
    const pid = findListenerPid(requestedPort);
    logger.error({ port: requestedPort, url, pid }, 'Backend port is already in use; refusing duplicate startup');
    console.error(`Crustos V2 backend is already using ${url}${pid ? ` (PID ${pid})` : ''}.`);
    process.exitCode = 1;
    void prisma.$disconnect();
    return;
  }
  logger.error({ err: error, port: requestedPort }, 'Crustos API failed to start');
  process.exitCode = 1;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    logger.info({ signal }, 'Crustos API shutting down');
    server.close(async error => {
      if (error) logger.error({ err: error }, 'Crustos API shutdown encountered an error');
      try {
        await prisma.$disconnect();
      } catch (disconnectError) {
        logger.error({ err: disconnectError }, 'Prisma disconnect failed during shutdown');
        process.exitCode = 1;
      }
    });
  });
}
