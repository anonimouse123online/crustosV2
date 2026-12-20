import 'dotenv/config';
import { createServer } from 'node:http';
import { getRuntimeConfig } from './runtime-config.js';
import { logger } from './logger.js';
import { prisma } from './db.js';
import { dispatchQueuedSpreadsheetImports, recoverSpreadsheetImports } from './services/spreadsheet-import-queue.js';
import { purgeExpiredImportSources } from './services/spreadsheet-import-retention.js';

process.env.IMPORT_WORKER_MODE = 'true';

let runtime;
try {
  runtime = getRuntimeConfig();
} catch (error) {
  logger.error({ message: error.message }, 'Refusing invalid import worker configuration');
  process.exit(1);
}

const server = createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/healthz') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('{"status":"ok"}');
    return;
  }
  if (request.method === 'GET' && request.url === '/readyz') {
    try {
      await prisma.$queryRaw`SELECT 1`;
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"status":"ready"}');
    } catch {
      response.writeHead(503, { 'content-type': 'application/json' });
      response.end('{"status":"database_unavailable"}');
    }
    return;
  }
  response.writeHead(404, { 'content-type': 'application/json' });
  response.end('{"error":"not_found"}');
});

let recoveryRunning = false;
async function recover() {
  if (recoveryRunning) return;
  recoveryRunning = true;
  try {
    await recoverSpreadsheetImports({ purgeSources: false });
  } catch (error) {
    logger.error({ message: error.message }, 'Import worker recovery failed; it will retry');
  } finally {
    recoveryRunning = false;
  }
}

const pollTimer = setInterval(() => {
  dispatchQueuedSpreadsheetImports().catch(error => logger.error({ message: error.message }, 'Import queue poll failed; it will retry'));
}, 5_000);
const recoveryTimer = setInterval(recover, 60_000);
const cleanupTimer = setInterval(() => {
  purgeExpiredImportSources().catch(error => logger.error({ message: error.message }, 'Could not purge expired spreadsheet sources'));
}, 6 * 60 * 60 * 1000);
pollTimer.unref();
recoveryTimer.unref();
cleanupTimer.unref();

server.listen(runtime.port, runtime.host, () => {
  const address = server.address();
  logger.info({ port: address?.port, host: runtime.host || 'default' }, 'Crustos spreadsheet import worker listening');
  void recover();
});

server.on('error', error => {
  logger.error({ err: error }, 'Spreadsheet import worker service failed to listen');
  process.exitCode = 1;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    logger.info({ signal }, 'Spreadsheet import worker shutting down');
    clearInterval(pollTimer);
    clearInterval(recoveryTimer);
    clearInterval(cleanupTimer);
    server.close(async error => {
      if (error) logger.error({ err: error }, 'Spreadsheet import worker shutdown encountered an error');
      await prisma.$disconnect().catch(disconnectError => {
        logger.error({ err: disconnectError }, 'Prisma disconnect failed during worker shutdown');
        process.exitCode = 1;
      });
    });
  });
}
